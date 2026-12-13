import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { fixture } from './fixture.mjs'
import { hostConfig, hosts } from '../adapters/hooks.mjs'
import { plan } from '../tools/quality/plan.mjs'
import { beginTask, endTask, readTask } from '../tools/quality/task.mjs'
import { handleEvent } from '../adapters/hooks.mjs'
import { verify } from '../tools/quality/verify.mjs'

const tool = name => fileURLToPath(new URL('../tools/' + name, import.meta.url))
const start = root => ({ session_id: 'synthetic', cwd: root, hook_event_name: 'SessionStart', source: 'resume' })
const token = context => context.hookSpecificOutput.additionalContext.match(/--begin --task ([a-f0-9]+)/)[1]
const complete = (root, host) => ({ ...start(root), hook_event_name: hosts[host].completion })

test('installs byte-identical skills in two locations, previews and preserves local modifications', t => {
  const repo = fixture(t)
  const install = (...options) => spawnSync(process.execPath, [
    tool('install-skills.mjs'), '--cwd', repo.root, '--host', 'codex', '--host', 'gemini-cli', '--host', 'claude-code', ...options,
  ], { encoding: 'utf8' })
  const preview = install()
  assert.equal(preview.status, 0)
  assert.equal(preview.stdout.match(/Would install /g).length, 4)
  assert.equal(existsSync(join(repo.root, '.agents')), false)
  assert.equal(install('--apply').status, 0)
  for (const skill of ['bielu-develop', 'bielu-review']) {
    const file = join('skills', skill, 'SKILL.md')
    assert.deepEqual(readFileSync(join(repo.root, '.agents', file)), readFileSync(join(repo.root, '.claude', file)))
  }
  assert.match(install('--apply').stdout, /current/)
  const changed = '.claude/skills/bielu-review/SKILL.md'
  repo.write(changed, '# Local changes\n')
  const conflict = install('--apply')
  assert.equal(conflict.status, 1)
  assert.equal(readFileSync(join(repo.root, changed), 'utf8'), '# Local changes\n')
})

test('generates native completion events and timeout units for three hosts', () => {
  assert.equal(hostConfig('codex').config.hooks.Stop[0].hooks[0].timeout, 10)
  assert.equal(hostConfig('claude-code').settings, '.claude/settings.json')
  assert.equal(hostConfig('gemini-cli').config.hooks.AfterAgent[0].hooks[0].timeout, 10000)
  assert.match(hostConfig('gemini-cli', true).config.hooks.AfterAgent[0].hooks[0].command, /--continue-once/)
  assert.throws(() => hostConfig('constructor'), /Choose codex/)
})

for (const [host, settings] of Object.entries(hosts)) {
  test(host + ' continues at most once for an active changed task and ignores review-only stops', t => {
    const repo = fixture(t)
    const context = handleEvent(host, start(repo.root))
    const task = token(context)
    const current = () => plan({ cwd: repo.root, base: 'HEAD' })
    const event = complete(repo.root, host)

    repo.write('README.md', '# Pre-existing edit\n')
    assert.deepEqual(handleEvent(host, event, true), {})
    beginTask(current(), { task, base: 'HEAD' })
    assert.deepEqual(handleEvent(host, event, true), {})
    repo.write('README.md', '# Implementation edit\n')
    assert.deepEqual(handleEvent(host, { ...event, user_requested_stop: true }, true), {})
    assert.equal(handleEvent(host, event, true).decision, settings.decision)
    assert.deepEqual(handleEvent(host, { ...event, stop_hook_active: true }, true), {})
    assert.deepEqual(handleEvent(host, event, true), {})
    repo.write('README.md', '# Subsequent edit\n')
    const later = handleEvent(host, event, true)
    assert.equal(later.decision, undefined)
    assert.match(later.systemMessage, /unverified/)
    assert.equal(readTask(repo.root, task).continued, true)
    endTask(repo.root, task)
    assert.deepEqual(handleEvent(host, event, true), {})
  })
}

test('stale evidence prompts once and fresh evidence stays quiet with advisory defaults', t => {
  const repo = fixture(t)
  const host = 'codex'
  const task = token(handleEvent(host, start(repo.root)))
  const current = () => plan({ cwd: repo.root, base: 'HEAD' })
  beginTask(current(), { task, base: 'HEAD' })
  repo.write('README.md', '# Checked\n')
  verify(current())
  assert.deepEqual(handleEvent(host, complete(repo.root, host)), {})
  repo.write('README.md', '# Unchecked\n')
  assert.match(handleEvent(host, complete(repo.root, host)).systemMessage, /unverified/)
  assert.deepEqual(handleEvent(host, complete(repo.root, host)), {})
})

test('a known failing check gives advice without automatic continuation', t => {
  const repo = fixture(t)
  const host = 'gemini-cli'
  const task = token(handleEvent(host, start(repo.root)))
  const current = () => plan({ cwd: repo.root, base: 'HEAD' })
  beginTask(current(), { task, base: 'HEAD' })
  repo.write('README.md', '# Trailing space \n')
  const result = verify(current())
  assert.equal(result.checks[0].status, 'failed')
  const advice = handleEvent(host, complete(repo.root, host), true)
  assert.equal(advice.decision, undefined)
  assert.match(advice.systemMessage, /unverified/)
})

test('malformed native event payload produces valid neutral JSON', () => {
  const result = spawnSync(process.execPath, [tool('host-hook.mjs'), 'run', '--host', 'codex'], {
    input: '{bad', encoding: 'utf8',
  })
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), {})
})
