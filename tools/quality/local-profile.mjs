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

const optionalPaths = value => value === undefined || (textArray(value) && value.every(projectPath))
const genericCheck = value => /^(?:git|dotnet|npm):/.test(value)
const optionalReplacements = value => value === undefined || (textArray(value) && value.every(genericCheck))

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
  if (!optionalPaths(data.generated)) throw new Error('List generated paths as repository-relative glob patterns.')
  if (data.prCoverage !== undefined && (!data.prCoverage || typeof data.prCoverage !== 'object' || Array.isArray(data.prCoverage)
    || !optionalPaths(data.prCoverage.ignore))) {
    throw new Error('Use prCoverage as an object with an optional ignore list of repository-relative glob patterns.')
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
    if (!optionalReplacements(check.replaces)) {
      throw new Error('A check can only replace generic git, dotnet or npm checks by ID or glob pattern.')
    }
    ids.add(check.id)
    return {
      id: 'local:' + data.name + ':' + check.id, command: check.command, cwd: check.cwd ?? '.', scope: check.scope,
      reason: check.reason, paths: check.paths, prerequisites: [check.command[0]], cost: 'build', test: check.test,
      ...(check.replaces && { replaces: check.replaces }),
    }
  })
  return {
    name: data.name, requires: data.requires, generated: data.generated ?? [], checks,
    prCoverage: data.prCoverage && { ignore: data.prCoverage.ignore ?? [] },
    revision: createHash('sha256').update(input).digest('hex'),
  }
}

// Generated files keep the generator's whitespace, so the generic diff check skips them.
function excludeGenerated(plan, generated) {
  if (!generated.length) return
  plan.checks = plan.checks.flatMap(check => {
    if (!check.id.startsWith('git:diff:')) return [check]
    const inputs = check.inputs.filter(file => !generated.some(pattern => matchesGlob(file, pattern)))
    if (!inputs.length) return []
    return [{ ...check, inputs, command: [...check.command, ...generated.map(pattern => ':(exclude,glob)' + pattern)] }]
  })
}

// Generic IDs are kind:verb:target. The kind and verb match exactly and the glob applies to the target path.
function splitCheck(value) {
  const index = value.indexOf(':', value.indexOf(':') + 1)
  return index < 0 ? [value, ''] : [value.slice(0, index), value.slice(index + 1)]
}

function matchesCheck(id, pattern) {
  if (id === pattern) return true
  const [kind, target] = splitCheck(id)
  const [patternKind, patternTarget] = splitCheck(pattern)
  return kind === patternKind && patternTarget !== '' && matchesGlob(target, patternTarget)
}

// A selected profile check supersedes the generic checks it names, in every scope.
function replaceGeneric(plan, selected) {
  for (const check of selected.filter(entry => entry.replaces)) {
    const replaced = plan.checks.filter(entry => !entry.id.startsWith('local:')
      && check.replaces.some(pattern => matchesCheck(entry.id, pattern)))
    if (!replaced.length) continue
    check.inputs = [...new Set([...check.inputs, ...replaced.flatMap(entry => entry.inputs)])].sort()
    plan.checks = plan.checks.filter(entry => !replaced.includes(entry))
    plan.replaced.push(...replaced.map(entry => ({ id: entry.id, by: check.id })))
  }
}

export function applyLocalProfile(plan, profile) {
  if (!profile.requires.every(path => repositoryFile(plan.root, path) !== null)) {
    throw new Error('This checkout is missing the selected local profile’s repository markers.')
  }
  const changes = [...new Set(plan.paths.flatMap(change => change.from ? [change.from, change.path] : [change.path]))].sort()
  plan.profile = profile.name
  plan.profileRevision = profile.revision
  excludeGenerated(plan, profile.generated)
  const selected = []
  for (const { paths, ...check } of profile.checks) {
    const inputs = changes.filter(file => paths.some(pattern => matchesGlob(file, pattern)))
    if (inputs.length) selected.push({ ...check, inputs })
  }
  replaceGeneric(plan, selected)
  plan.checks.push(...selected)
  if (profile.prCoverage) coverPr(plan, selected, profile.prCoverage.ignore)
}

// A profile that declares PR coverage resolves the inspection items its selected checks or ignore list account for.
function coverPr(plan, selected, ignore) {
  const verified = new Set(selected.flatMap(check => check.inputs))
  plan.prCoverageComplete = true
  plan.pending = plan.pending.filter(item => !verified.has(item.path) && !ignore.some(pattern => matchesGlob(item.path, pattern)))
}
