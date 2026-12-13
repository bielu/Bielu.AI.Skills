import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, matchesGlob } from 'node:path'
import { repositoryFile } from './projects.mjs'

const profileName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const allowedTools = new Set(['git', 'dotnet', 'npm', 'bash', 'node', 'mise', 'pwsh', 'python', 'python3'])

function projectPath(value) {
  return typeof value === 'string' && value.length && !isAbsolute(value)
    && !/[\\:\0]/.test(value) && value.split('/').every(part => part !== '..')
}

function textArray(value) {
  return Array.isArray(value) && value.every(item => typeof item === 'string' && item.length && !item.includes('\0'))
}

function registry() {
  if (process.env.BIELU_QUALITY_PROFILES_DIR) return process.env.BIELU_QUALITY_PROFILES_DIR
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Bielu.Quality', 'profiles')
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'bielu-quality', 'profiles')
}

export function loadLocalProfile(name, path) {
  if (!path && !profileName.test(name)) throw new Error('Use a lowercase hyphenated profile name.')
  const filename = path ?? join(registry(), name + '.json')
  let data, input
  try {
    input = readFileSync(filename, 'utf8').replace(/^\uFEFF/, '')
    data = JSON.parse(input)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('The selected local profile contains invalid JSON.')
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw new Error('The selected local profile file does not exist.')
    throw error
  }
  if (data?.schemaVersion !== 1 || !profileName.test(data?.name ?? '') || (!path && data.name !== name)
    || ['auto', 'generic', 'api-descriptions'].includes(data.name)
    || !textArray(data.requires) || !data.requires.length || !data.requires.every(projectPath)
    || !Array.isArray(data.checks) || !data.checks.length) {
    throw new Error('Use schemaVersion 1, a unique profile name, repository marker files and at least one check.')
  }

  const ids = new Set()
  const checks = data.checks.map(check => {
    if (!profileName.test(check?.id ?? '') || ids.has(check.id) || !textArray(check.command)
      || !allowedTools.has(check.command[0]) || !['focused', 'pr'].includes(check.scope)
      || !textArray(check.paths) || !check.paths.length || !check.paths.every(projectPath)
      || !projectPath(check.cwd ?? '.') || typeof check.reason !== 'string' || !check.reason.trim()
      || (check.test !== undefined && typeof check.test !== 'boolean')) {
      throw new Error('Each local profile check needs a unique ID, supported command, scope, paths and reason.')
    }
    ids.add(check.id)
    return {
      id: 'local:' + data.name + ':' + check.id, command: check.command, cwd: check.cwd ?? '.', scope: check.scope,
      reason: check.reason, paths: check.paths, prerequisites: [check.command[0]], cost: 'build', test: check.test,
    }
  })
  return { name: data.name, requires: data.requires, checks, revision: createHash('sha256').update(input).digest('hex') }
}

export function applyLocalProfile(plan, profile) {
  if (!profile.requires.every(path => repositoryFile(plan.root, path) !== null)) {
    throw new Error('This checkout is missing the selected local profile’s repository markers.')
  }
  const changes = [...new Set(plan.paths.flatMap(change => change.from ? [change.from, change.path] : [change.path]))].sort()
  plan.profile = profile.name
  plan.profileRevision = profile.revision
  for (const { paths, ...check } of profile.checks) {
    const inputs = changes.filter(file => paths.some(pattern => matchesGlob(file, pattern)))
    if (inputs.length) plan.checks.push({ ...check, inputs })
  }
}
