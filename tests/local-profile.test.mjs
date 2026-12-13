import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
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

function profileFile(t, value) {
  const directory = mkdtempSync(join(tmpdir(), 'private profiles '))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, value.name + '.json')
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, requires: ['work-layout.txt'], ...value }))
  return path
}

function verifyJson(root, ...args) {
  const result = spawnSync(process.execPath, [cli, 'verify', '--cwd', root, '--json', ...args], { encoding: 'utf8' })
  return JSON.parse(result.stdout)
}

const marker = { id: 'marker', command: ['node', '--version'], scope: 'focused', paths: ['src/**'], reason: 'Keep the profile selectable.' }

test('skips generated paths in the whitespace check while still checking hand-written changes', t => {
  const repo = fixture(t, { 'work-layout.txt': 'work', 'gen/Handler.cs': 'class A {}\n', 'src/app.txt': 'one\n' })
  const withGenerated = profileFile(t, { name: 'work', generated: ['gen/**'], checks: [marker] })
  const without = profileFile(t, { name: 'work', checks: [marker] })
  repo.write('gen/Handler.cs', 'class A {}   \n')
  repo.write('src/app.txt', 'two\n')

  const plan = runPlan(repo.root, '--base', 'HEAD', '--profile-file', withGenerated)
  const diff = plan.checks.find(check => check.id === 'git:diff:unstaged')
  assert.deepEqual(diff.inputs, ['src/app.txt'])
  assert.equal(diff.command.at(-1), ':(exclude,glob)gen/**')
  const status = id => check => check.id === id
  assert.equal(verifyJson(repo.root, '--base', 'HEAD', '--profile-file', withGenerated).checks.find(status('git:diff:unstaged')).status, 'passed')
  assert.equal(verifyJson(repo.root, '--base', 'HEAD', '--profile-file', without).checks.find(status('git:diff:unstaged')).status, 'failed')

  repo.write('src/app.txt', 'one\n')
  assert.ok(!runPlan(repo.root, '--base', 'HEAD', '--profile-file', withGenerated).checks.some(check => check.id.startsWith('git:diff:')))
  repo.write('src/app.txt', 'two   \n')
  assert.equal(verifyJson(repo.root, '--base', 'HEAD', '--profile-file', withGenerated).checks.find(status('git:diff:unstaged')).status, 'failed')
})

test('replaces named generic checks only when the replacing check is selected', t => {
  const repo = fixture(t, {
    'work-layout.txt': 'work',
    'src/App/App.csproj': '<Project Sdk="Microsoft.NET.Sdk"></Project>\n',
    'src/App/Service.cs': 'class Service {}\n',
    'tests/App.Tests/App.Tests.csproj': '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup>'
      + '<PackageReference Include="Microsoft.NET.Test.Sdk" />'
      + '<ProjectReference Include="../../src/App/App.csproj" /></ItemGroup></Project>\n',
    'tools/run.txt': 'one\n',
  })
  const release = {
    id: 'release-tests', command: ['dotnet', 'test', 'tests/App.Tests/App.Tests.csproj', '-c', 'Release'], scope: 'focused',
    paths: ['src/**'], reason: 'Run the tests the way CI does.', test: true, replaces: ['dotnet:test:**/App.Tests.csproj'],
  }
  const path = profileFile(t, { name: 'work', checks: [release] })
  repo.write('src/App/Service.cs', 'class Service { }\n')

  const plan = runPlan(repo.root, '--base', 'HEAD', '--profile-file', path)
  const ids = plan.checks.map(check => check.id)
  assert.ok(ids.includes('dotnet:build:src/App/App.csproj'))
  assert.ok(!ids.includes('dotnet:test:tests/App.Tests/App.Tests.csproj'))
  assert.deepEqual(plan.replaced, [{ id: 'dotnet:test:tests/App.Tests/App.Tests.csproj', by: 'local:work:release-tests' }])
  assert.deepEqual(plan.checks.find(check => check.id === 'local:work:release-tests').inputs, ['src/App/Service.cs'])
  const text = execFileSync(process.execPath, [cli, 'plan', '--cwd', repo.root, '--base', 'HEAD', '--profile-file', path], { encoding: 'utf8' })
  assert.match(text, /Replaced dotnet:test:tests\/App\.Tests\/App\.Tests\.csproj with local:work:release-tests/)

  const unselected = profileFile(t, { name: 'work', checks: [{ ...release, paths: ['tools/**'] }] })
  const kept = runPlan(repo.root, '--base', 'HEAD', '--profile-file', unselected)
  assert.ok(kept.checks.some(check => check.id === 'dotnet:test:tests/App.Tests/App.Tests.csproj'))
  assert.deepEqual(kept.replaced, [])
})

test('rejects replacing a profile check and malformed generated paths', t => {
  const repo = fixture(t, { 'work-layout.txt': 'work' })
  const run = path => () => execFileSync(process.execPath, [cli, 'plan', '--cwd', repo.root, '--profile-file', path], { encoding: 'utf8', stdio: 'pipe' })
  assert.throws(run(profileFile(t, { name: 'work', checks: [{ ...marker, replaces: ['local:work:other'] }] })), /only replace generic/)
  assert.throws(run(profileFile(t, { name: 'work', generated: ['../outside/**'], checks: [marker] })), /generated paths/)
})

test('reports PR readiness only for a profile that declares coverage and accounts for every changed path', t => {
  const repo = fixture(t, {
    'work-layout.txt': 'work', 'src/app.txt': 'one\n', 'GitVersion.yml': 'mode: Mainline\n',
    '.github/workflows/ci.yml': 'name: CI\n',
  })
  const ci = { ...marker, id: 'ci-check', scope: 'pr', paths: ['src/**', '.github/workflows/ci.yml'] }
  const declared = (ignore) => profileFile(t, { name: 'work', prCoverage: ignore ? { ignore } : {}, checks: [ci] })
  repo.write('src/app.txt', 'two\n')
  repo.write('.github/workflows/ci.yml', 'name: CI checks\n')
  const prReady = path => verifyJson(repo.root, '--base', 'HEAD', '--scope', 'pr', '--profile-file', path)

  const undeclared = prReady(profileFile(t, { name: 'work', checks: [ci] }))
  assert.equal(undeclared.checks.every(check => check.status === 'passed'), true)
  assert.equal(undeclared.prReady, false)
  const covered = prReady(declared())
  assert.deepEqual(covered.pending, [])
  assert.equal(covered.prReady, true)

  repo.write('GitVersion.yml', 'mode: ContinuousDelivery\n')
  const uncovered = prReady(declared())
  assert.deepEqual(uncovered.pending.map(item => item.path), ['GitVersion.yml'])
  assert.equal(uncovered.prReady, false)
  assert.equal(prReady(declared(['GitVersion.yml'])).prReady, true)
})

test('rejects a malformed PR coverage declaration', t => {
  const repo = fixture(t, { 'work-layout.txt': 'work' })
  const run = path => () => execFileSync(process.execPath, [cli, 'plan', '--cwd', repo.root, '--profile-file', path], { encoding: 'utf8', stdio: 'pipe' })
  assert.throws(run(profileFile(t, { name: 'work', prCoverage: true, checks: [marker] })), /prCoverage/)
  assert.throws(run(profileFile(t, { name: 'work', prCoverage: { ignore: ['/etc/**'] }, checks: [marker] })), /prCoverage/)
})
