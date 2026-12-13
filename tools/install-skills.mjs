import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const destinations = { codex: '.agents', 'claude-code': '.claude', 'gemini-cli': '.agents' }
const canonical = fileURLToPath(new URL('../skills/', import.meta.url))

function sourceFiles(directory, prefix = '') {
  return readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap(entry => {
    const relative = join(prefix, entry.name)
    if (entry.isDirectory()) return sourceFiles(directory, relative)
    if (entry.isFile()) return [relative]
    throw new Error('Unexpected source entry ' + relative + '.')
  })
}

function inspect(root, parts) {
  let current = root
  let last
  for (const [index, part] of parts.entries()) {
    current = join(current, part)
    if (!existsSync(current) && !isLink(current)) return null
    last = lstatSync(current)
    if (last.isSymbolicLink()) throw new Error('Destination uses a symlink at ' + current + '.')
    if (index < parts.length - 1 && !last.isDirectory()) throw new Error('Expected a directory at ' + current + '.')
  }
  return last
}

function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false
    throw error
  }
}

try {
  const { values } = parseArgs({ options: {
    cwd: { type: 'string', default: process.cwd() },
    host: { type: 'string', multiple: true },
    skill: { type: 'string', multiple: true },
    apply: { type: 'boolean' },
  } })
  if (!values.host?.length || values.host.some(host => !Object.hasOwn(destinations, host))) {
    throw new Error('Choose --host codex, --host claude-code or --host gemini-cli. Use --apply to write files.')
  }
  const requested = [...new Set(values.skill ?? ['bielu-develop', 'bielu-review'])]
  if (requested.some(skill => !['bielu-develop', 'bielu-review'].includes(skill))) throw new Error('Select an available skill.')
  const root = resolve(values.cwd)
  if (!lstatSync(root).isDirectory()) throw new Error('Choose an existing project directory.')
  const writes = []
  for (const placement of new Set(values.host.map(host => destinations[host]))) {
    for (const skill of requested) {
      const source = join(canonical, skill)
      for (const file of sourceFiles(source)) {
        const parts = [placement, 'skills', skill, ...file.split(/[\\/]/)]
        const target = join(root, ...parts)
        const info = inspect(root, parts)
        const content = readFileSync(join(source, file))
        if (!info) writes.push({ target, content })
        else if (!info.isFile() || !readFileSync(target).equals(content)) throw new Error('Local skill file differs at ' + target + '.')
      }
    }
  }
  for (const { target, content } of writes) {
    console.log((values.apply ? 'Install ' : 'Would install ') + target)
    if (values.apply) {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, content, { flag: 'wx' })
    }
  }
  if (!writes.length) console.log('Requested skill files are current.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
