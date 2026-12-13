import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { plan } from '../tools/quality/plan.mjs'
import { fingerprint } from '../tools/quality/evidence.mjs'
import { claimRetry, readTask, updateTask } from '../tools/quality/task.mjs'
import { status } from '../tools/quality/verify.mjs'

export const hosts = {
  codex: { settings: '.codex/hooks.json', completion: 'Stop', decision: 'block', timeout: 10 },
  'claude-code': { settings: '.claude/settings.json', completion: 'Stop', decision: 'block', timeout: 10 },
  'gemini-cli': { settings: '.gemini/settings.json', completion: 'AfterAgent', decision: 'deny', timeout: 10000 },
}

const hookFile = fileURLToPath(new URL('../tools/host-hook.mjs', import.meta.url))

export function hostConfig(host, continueOnce = false) {
  const settings = Object.hasOwn(hosts, host) ? hosts[host] : null
  if (!settings) throw new Error('Choose codex, claude-code or gemini-cli.')
  const path = process.platform === 'win32' ? hookFile.replaceAll('\\', '/') : hookFile
  if (/["\r\n$%!`\\]/.test(path)) throw new Error('Move the tools checkout to a path suitable for a shell hook.')
  const command = 'node "' + path + '" run --host ' + host + (continueOnce ? ' --continue-once' : '')
  const event = () => [{ hooks: [{ type: 'command', command, timeout: settings.timeout }] }]
  return { settings: settings.settings, config: { hooks: { SessionStart: event(), [settings.completion]: event() } } }
}

function sessionTask(host, id) {
  return createHash('sha256').update(host + '\0' + id).digest('hex').slice(0, 24)
}

export function handleEvent(host, event, continueOnce = false) {
  if (!Object.hasOwn(hosts, host) || !event || typeof event.cwd !== 'string' || !event.cwd
    || typeof event.session_id !== 'string' || !event.session_id) return {}
  const phase = event.hook_event_name
  if (!['SessionStart', hosts[host].completion].includes(phase) || event.stop_hook_active || event.user_requested_stop) return {}
  const task = sessionTask(host, event.session_id)

  if (phase === 'SessionStart') {
    const proposed = plan({ cwd: event.cwd })
    return {
      hookSpecificOutput: {
        hookEventName: phase,
        additionalContext: 'Quality profile ' + proposed.profile + ' in ' + (proposed.branch ?? 'detached HEAD')
          + ' with ' + proposed.paths.filter(path => path.source !== 'committed').length + ' local change records.'
          + ' For authorized implementation, the quality CLI can mark this task with plan --begin --task ' + task
          + '. Close it with plan --end --task ' + task + ' at handoff. Review-only work does not start a task.',
      },
    }
  }

  const proposed = plan({ cwd: event.cwd })
  const active = readTask(proposed.root, task)
  if (!active) return {}
  const current = fingerprint(proposed.root)
  if (active.baseline === current || active.lastAdvice === current) return {}
  const selected = plan({ cwd: proposed.root, ...active.selected })
  const missing = status(selected).checks.filter(check => check.scope === 'focused' && check.status !== 'passed')
  if (!missing.length) return {}
  const message = missing.length + ' focused quality checks are unverified. Run bielu-quality status for the details.'
  const retry = continueOnce && !active.continued && missing.every(check => ['not-run', 'stale'].includes(check.status))
    && claimRetry(proposed.root, task)
  updateTask(proposed.root, task, { ...active, lastAdvice: current, continued: Boolean(active.continued || retry) })
  return retry ? { decision: hosts[host].decision, reason: message } : { systemMessage: message }
}
