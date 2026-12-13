import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const cli = fileURLToPath(new URL('../tools/bielu-quality.mjs', import.meta.url))

export function fixture(t, files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'quality fixture '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const write = (path, contents) => {
    const filename = join(root, path)
    mkdirSync(dirname(filename), { recursive: true })
    writeFileSync(filename, contents)
  }
  const commit = message => {
    run('add', '--all')
    run('commit', '-qm', message)
    return run('rev-parse', 'HEAD')
  }
  run('init', '-q', '-b', 'main')
  run('config', 'user.name', 'Fixture')
  run('config', 'user.email', 'fixture@example.test')
  run('config', 'core.autocrlf', 'false')
  run('config', 'commit.gpgsign', 'false')
  write('README.md', '# Fixture\n')
  for (const [path, contents] of Object.entries(files)) write(path, contents)
  commit('Initial fixture')
  return { root, run, write, commit }
}

export function runPlan(root, ...args) {
  const stdout = execFileSync(process.execPath, [cli, 'plan', '--cwd', root, '--json', ...args], { encoding: 'utf8' })
  return JSON.parse(stdout)
}
