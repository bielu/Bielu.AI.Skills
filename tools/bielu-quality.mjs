#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { plan, formatPlan } from './quality/plan.mjs'

function main() {
  const [command, ...args] = process.argv.slice(2)
  const usage = 'Usage: node bielu-quality.mjs plan [--cwd <directory>] [--base <ref>] [--json]'
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(usage)
    return
  }
  if (command !== 'plan') throw new Error(`Unknown command ${JSON.stringify(command)}. ${usage}`)

  const { values } = parseArgs({
    args,
    options: { cwd: { type: 'string' }, base: { type: 'string' }, json: { type: 'boolean' } },
  })
  const result = plan(values)
  console.log(values.json ? JSON.stringify(result, null, 2) : formatPlan(result))
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
