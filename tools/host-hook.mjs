import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { handleEvent, hostConfig } from '../adapters/hooks.mjs'

const [command, ...args] = process.argv.slice(2)

try {
  const { values } = parseArgs({ args, options: { host: { type: 'string' }, 'continue-once': { type: 'boolean' } } })
  if (command === 'config') console.log(JSON.stringify(hostConfig(values.host, values['continue-once']), null, 2))
  else if (command === 'run') {
    let response = {}
    try {
      const input = JSON.parse(readFileSync(0, 'utf8'))
      response = handleEvent(values.host, input, values['continue-once'])
    } catch {
      // The host can continue when Git, workspace access or event input is unavailable.
    }
    console.log(JSON.stringify(response))
  } else throw new Error('Usage: node tools/host-hook.mjs config --host <codex|claude-code|gemini-cli> [--continue-once]')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
