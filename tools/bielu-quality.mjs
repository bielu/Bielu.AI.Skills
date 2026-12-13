#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { plan, formatPlan } from './quality/plan.mjs'
import { formatStatus, status, verify } from './quality/verify.mjs'

function main() {
  const [command, ...args] = process.argv.slice(2)
  const usage = 'Usage: node bielu-quality.mjs <plan|verify|status> [--cwd <directory>] [--base <ref>] [--profile <name>] [--json]\n'
    + '       verify accepts --scope focused|pr (default focused).'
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
    },
  })
  const proposed = plan(values)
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
