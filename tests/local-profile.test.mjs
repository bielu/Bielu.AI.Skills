import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { cli, fixture, runPlan } from './fixture.mjs'

function privateProfile(t) {
  const directory = mkdtempSync(join(tmpdir(), 'private profiles '))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'work.json')
  const value = {
    schemaVersion: 1, name: 'work', requires: ['work-layout.txt'],
    checks: [{
      id: 'check-schema', command: ['node', 'tools/check-schema.mjs'], scope: 'focused',
      paths: ['src/**'], reason: 'Validate the local schema.',
    }],
  }
  writeFileSync(path, JSON.stringify(value))
  return { directory, path, value }
}

test('loads a machine profile by name without disclosing its location or running commands', t => {
  const repo = fixture(t, { 'work-layout.txt': 'work', 'src/schema.txt': 'first' })
  const external = privateProfile(t)
  repo.write('src/schema.txt', 'second')
  const plan = execFileSync(process.execPath, [cli, 'plan', '--cwd', repo.root, '--base', 'HEAD', '--profile', 'work', '--json'], {
    encoding: 'utf8', env: { ...process.env, BIELU_QUALITY_PROFILES_DIR: external.directory },
  })
  const output = JSON.parse(plan)
  assert.equal(output.profile, 'work')
  assert.ok(output.checks.some(check => check.id === 'local:work:check-schema'))
  assert.ok(!plan.includes('private profiles'))
  assert.equal(runPlan(repo.root, '--base', 'HEAD', '--profile-file', external.path).profileRevision, output.profileRevision)
  assert.equal(runPlan(repo.root, '--base', 'HEAD').profile, 'generic')
})

test('rejects a wrong checkout and a profile-defined shell command string', t => {
  const repo = fixture(t)
  const external = privateProfile(t)
  const args = [cli, 'plan', '--cwd', repo.root, '--profile-file', external.path]
  const run = () => execFileSync(process.execPath, args, { encoding: 'utf8', stdio: 'pipe' })
  assert.throws(run, /missing the selected local profile/)
  repo.write('work-layout.txt', 'work')
  external.value.checks[0].command = ['echo a shell command']
  writeFileSync(external.path, JSON.stringify(external.value))
  assert.throws(run, /supported command/)
})
