#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { plan, formatPlan } from './quality/plan.mjs'
import { formatStatus, status, verify } from './quality/verify.mjs'
import { beginTask, endTask } from './quality/task.mjs'

function main() {
  const [command, ...args] = process.argv.slice(2)
  const usage = 'Usage: node bielu-quality.mjs <plan|verify|status> [--cwd <directory>] [--base <ref>] [--profile <name>|--profile-file <path>] [--json]\n'
    + '       verify accepts --scope focused|pr (default focused).\n'
    + '       plan accepts --begin or --end with --task <token> for hook tracking.'
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(usage)
    return
  }
  if (!['plan', 'verify', 'status'].includes(command)) throw new Error(`Unknown command ${JSON.stringify(command)}. ${usage}`)

  const { values } = parseArgs({
    args,
    options: {
      cwd: { type: 'string' }, base: { type: 'string' }, profile: { type: 'string' },
      'profile-file': { type: 'string' }, json: { type: 'boolean' },
      ...(command === 'verify' && { scope: { type: 'string', default: 'focused' } }),
      ...(command === 'plan' && { begin: { type: 'boolean' }, end: { type: 'boolean' }, task: { type: 'string' } }),
    },
  })
  if (values.begin && values.end) throw new Error('Choose either --begin or --end.')
  if (values.task && !values.begin && !values.end) throw new Error('Use --task with --begin or --end.')
  const proposed = plan(values)
  if (values.begin) beginTask(proposed, values)
  if (values.end) endTask(proposed.root, values.task)
  const result = command === 'plan' ? proposed : command === 'status' ? status(proposed) : verify(proposed, values.scope)
  console.log(values.json ? JSON.stringify(result, null, 2) : command === 'plan' ? formatPlan(result) : formatStatus(result))
  if (command === 'verify' && !(values.scope === 'pr' ? result.prReady : result.focusedReady)) process.exitCode = 1
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
