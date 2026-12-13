import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, delimiter, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { checkDirectory, evidenceKey, fingerprint, stateDirectory } from './evidence.mjs'
import { commandResult, stripTerminal } from './results.mjs'
import { evaluateApiDescriptionsRule } from '../../profiles/api-descriptions/index.mjs'

function readState(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return data.version === 1 && Array.isArray(data.checks) ? data.checks : []
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return []
    throw error
  }
}

export function writeState(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = file + '.' + randomUUID() + '.tmp'
  writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  renameSync(temporary, file)
}

const supported = new Set(['git', 'dotnet', 'npm', 'bash', 'node', 'mise'])

function runner(command, env = process.env) {
  const [tool, ...args] = command
  if (!supported.has(tool)) return null
  const pathEntries = (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)
  const candidates = pathEntries.map(path => resolve(path, process.platform === 'win32'
    ? tool + (tool === 'npm' ? '.cmd' : '.exe') : tool))
  if (tool === 'node') candidates.unshift(process.execPath)
  for (const candidate of candidates) {
    let file = candidate
    let argv = args
    if (tool === 'npm' && process.platform === 'win32') {
      const script = join(dirname(file), 'node_modules/npm/bin/npm-cli.js')
      if (!existsSync(file) || !existsSync(script)) continue
      file = process.execPath
      argv = [script, ...args]
    }
    try {
      const info = statSync(file)
      if (info.isFile()) return { file, args: argv, size: info.size, mtime: info.mtimeMs }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
    }
  }
  return null
}

function selectChecks(plan, scope) {
  if (!['focused', 'pr'].includes(scope)) throw new Error('Scope must be focused or pr.')
  return plan.checks.filter(check => check.scope === 'focused' || scope === 'pr')
}

function identify(plan, check, hash) {
  const execution = runner(check.command)
  return { execution, key: evidenceKey(plan, check, hash, execution) }
}

function execute(plan, check, directory, execution) {
  if (check.rule) return evaluateApiDescriptionsRule(plan, check.rule)
  if (check.platforms && !check.platforms.includes(process.platform)) {
    return { status: 'blocked', reason: 'Run this check on ' + check.platforms.join(' or ') + '.' }
  }
  if (!execution) return { status: 'blocked', reason: 'Required command is unavailable on PATH.' }
  const cwd = checkDirectory(plan.root, check.cwd)
  const log = join(directory, randomUUID() + '.log')
  const fd = openSync(log, 'wx')
  const scratch = execution.args.includes('{scratch}') ? mkdtempSync(join(directory, 'scratch-')) : null
  let executed
  try {
    const args = execution.args.map(arg => arg === '{scratch}' ? scratch : arg)
    executed = spawnSync(execution.file, args, { cwd, stdio: ['ignore', fd, fd], windowsHide: true,
      timeout: check.timeoutMs ?? 10 * 60 * 1000 })
  } finally {
    closeSync(fd)
    if (scratch) rmSync(scratch, { recursive: true, force: true })
  }
  const test = check.test ?? (check.command[0] === 'dotnet' && check.command[1] === 'test'
    || check.command[0] === 'npm' && check.command[2] === 'test')
  const output = readFileSync(log, 'utf8')
  const result = commandResult({
    code: executed.status, error: executed.error, output, test, frameworks: check.frameworks,
  })
  if (result.status === 'passed' && check.minimumLineCoverage !== undefined) {
    const reported = [...stripTerminal(output).matchAll(/^\s*Line coverage:\s*(\d+(?:\.\d+)?)\s*%/gmi)].at(-1)
    if (!reported) Object.assign(result, { status: 'blocked', reason: 'No merged line coverage was reported.' })
    else {
      result.lineCoverage = Number(reported[1])
      if (result.lineCoverage < check.minimumLineCoverage) Object.assign(result, {
        status: 'failed', reason: 'Merged line coverage is below ' + check.minimumLineCoverage + '%.',
      })
    }
  }
  return { ...result, log, exitCode: executed.status }
}

export function verify(plan, scope = 'focused') {
  const selection = selectChecks(plan, scope)
  if (!selection.length) return status(plan)
  const state = stateDirectory(plan.root)
  const logfile = join(state, 'results.json')
  const logs = join(state, 'logs')
  mkdirSync(logs, { recursive: true })
  const original = fingerprint(plan.root)
  const results = selection.map(check => {
    const { execution, key } = identify(plan, check, original)
    return { ...execute(plan, check, logs, execution), id: check.id, key, finishedAt: new Date().toISOString() }
  })
  const combined = new Map(readState(logfile).map(record => [record.id, record]))
  for (const record of results) combined.set(record.id, record)
  writeState(logfile, { version: 1, checks: [...combined.values()] })
  return status(plan)
}

export function status(plan) {
  const results = new Map(readState(join(stateDirectory(plan.root), 'results.json')).map(record => [record.id, record]))
  const current = plan.checks.length ? fingerprint(plan.root) : ''
  const checks = plan.checks.map(check => {
    const recorded = results.get(check.id)
    const { key } = identify(plan, check, current)
    const { command, cwd, scope } = check
    if (!recorded) return { id: check.id, status: 'not-run', command, cwd, scope }
    const { status: state, key: previous, ...details } = recorded
    return { ...details, status: previous === key ? state : 'stale', command, cwd, scope }
  })
  return {
    schemaVersion: 1, root: plan.root, profile: plan.profile, base: plan.base,
    focusedReady: checks.filter(check => check.scope === 'focused').every(check => check.status === 'passed'),
    prReady: Boolean(plan.prCoverageComplete && plan.base.complete && !plan.pending.length
      && checks.length && checks.every(check => check.status === 'passed')),
    checks, warnings: plan.warnings, pending: plan.pending,
  }
}

export function formatStatus(result) {
  return [
    ...result.checks.map(check => check.status + ' ' + check.id
      + (check.reason ? ' — ' + check.reason : '')
      + (check.counts ? ' (' + check.counts.passed + ' passed, ' + check.counts.skipped + ' skipped)' : '')),
    ...result.pending.map(item => 'Inspect ' + JSON.stringify(item.path) + ' — ' + item.reason),
    'Focused checks ' + (result.focusedReady ? 'complete' : 'incomplete') + '. PR verification ' + (result.prReady ? 'complete' : 'incomplete') + '.',
  ].join('\n')
}
