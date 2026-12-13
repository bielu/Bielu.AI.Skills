import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cli, fixture, runPlan } from './fixture.mjs'
import { commandResult } from '../tools/quality/results.mjs'
import { verify } from '../tools/quality/verify.mjs'

function runCommand(repo, command, ...args) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const result = spawnSync(process.execPath, [cli, command, '--cwd', repo.root, '--base', 'HEAD', '--json', ...args], {
    encoding: 'utf8', env,
  })
  assert.equal(result.stderr, '')
  return { code: result.status, output: JSON.parse(result.stdout) }
}

test('preserves per-framework counts and reports a framework that executed no tests', () => {
  const output = 'Passed! - Failed: 0, Passed: 2, Skipped: 1, Total: 3 - Core.dll (net10.0)\n'
    + 'Skipped! - Failed: 0, Passed: 0, Skipped: 4, Total: 4 - Core.dll (net11.0)\n'
  const input = { code: 0, test: true, frameworks: ['net10.0', 'net11.0'] }
  assert.equal(commandResult({ ...input, output: output.split('\n')[0] }).status, 'blocked')
  const result = commandResult({ ...input, output })
  assert.equal(result.status, 'skipped')
  assert.deepEqual(result.suites.map(suite => suite.framework), ['net10.0', 'net11.0'])
  assert.equal(result.counts.skipped, 5)
})

test('separates passing, failing, skipped, unknown and empty test reports', () => {
  const result = (output, code = 0) => commandResult({ code, test: true, output })
  assert.equal(result('Tests  2 passed | 1 skipped (3)').status, 'passed')
  assert.equal(result('total: 2\nfailed: 0\nsucceeded: 2\nskipped: 0\n').status, 'passed')
  assert.equal(result('Error at test/example.js:12', 1).reason, 'Error at test/example.js:12')
  assert.equal(result('No test files found', 0).status, 'skipped')
  assert.equal(result('# pass 0\n# fail 0\n# skipped 1').status, 'skipped')
  assert.equal(result('', 0).status, 'blocked')
})

test('runs a real npm test, records logs and marks results stale after an edit', t => {
  const repo = fixture(t, {
    'package.json': '{"scripts":{"test":"node --test --test-reporter=tap test.mjs"}}',
    'test.mjs': "import { test } from 'node:test'\ntest('smoke', () => {})\n",
  })
  repo.write('test.mjs', "import { test } from 'node:test'\ntest('fixture', () => {})\n")
  const before = runCommand(repo, 'status')
  assert.equal(before.output.checks.find(check => check.id.startsWith('npm:')).status, 'not-run')
  const run = runCommand(repo, 'verify')
  assert.equal(run.code, 0, JSON.stringify(run.output.checks.map(check => [check, check.log && readFileSync(check.log, 'utf8')])))
  assert.equal(run.output.focusedReady, true)
  assert.equal(run.output.prReady, false)
  const executed = run.output.checks.find(check => check.id.startsWith('npm:'))
  assert.equal(executed.counts.passed, 1)
  assert.match(readFileSync(executed.log, 'utf8'), /TAP version/)
  repo.write('test.mjs', "import { test } from 'node:test'\ntest('fixture again', () => {})\n")
  assert.equal(runCommand(repo, 'status').output.checks.find(check => check.id.startsWith('npm:')).status, 'stale')
})

test('reports a missing prerequisite without attempting to execute it', t => {
  const repo = fixture(t)
  const proposed = runPlan(repo.root, '--base', 'HEAD')
  proposed.checks = [{
    id: 'unsupported:example', command: ['does-not-exist-bielu'], cwd: '.', scope: 'focused',
  }]
  const checked = verify(proposed)
  assert.equal(checked.checks[0].status, 'blocked')
  assert.equal(checked.focusedReady, false)
})

test('writes the results file only during verification and leaves the index unchanged', t => {
  const repo = fixture(t)
  const head = repo.run('rev-parse', 'HEAD')
  repo.write('README.md', '# Changed\n')
  const before = readFileSync(repo.root + '/.git/index')
  assert.equal(runCommand(repo, 'verify').code, 0)
  assert.deepEqual(readFileSync(repo.root + '/.git/index'), before)
  assert.equal(repo.run('rev-parse', 'HEAD'), head)
})
