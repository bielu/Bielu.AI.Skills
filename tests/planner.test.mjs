import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fixture, runPlan } from './fixture.mjs'

test('a stacked base excludes lower changes and reports all local diff layers without touching the index', t => {
  const repo = fixture(t, { 'old name.txt': 'keep\n', 'delete.txt': 'remove\n', 'local.txt': 'before\n' })
  repo.run('switch', '-qc', 'lower')
  repo.write('lower.txt', 'lower PR\n')
  const parent = repo.commit('Lower PR')
  repo.run('switch', '-qc', 'upper')
  repo.write('upper.txt', 'upper PR\n')
  repo.commit('Upper PR')
  repo.run('mv', 'old name.txt', 'new name.txt')
  repo.write('local.txt', 'staged\n')
  repo.run('add', 'local.txt')
  repo.write('local.txt', 'unstaged\n')
  repo.write('new.txt', 'untracked\n')
  rmSync(join(repo.root, 'delete.txt'))
  const indexPath = join(repo.root, '.git/index')
  const before = readFileSync(indexPath)
  const result = runPlan(repo.root, '--base', 'lower')
  assert.equal(result.base.mergeBase, parent)
  assert.equal(result.base.complete, true)
  assert.deepEqual(result.paths, [
    { source: 'committed', status: 'A', path: 'upper.txt' },
    { source: 'staged', status: 'M', path: 'local.txt' },
    { source: 'staged', status: 'R100', from: 'old name.txt', path: 'new name.txt' },
    { source: 'unstaged', status: 'D', path: 'delete.txt' },
    { source: 'unstaged', status: 'M', path: 'local.txt' },
    { source: 'untracked', status: 'A', path: 'new.txt' },
  ])
  assert.deepEqual(readFileSync(indexPath), before)
  assert.equal(readFileSync(join(repo.root, 'local.txt'), 'utf8'), 'unstaged\n')
  assert.ok(result.pending.some(item => item.path === 'old name.txt'))
})

test('uses an available origin default and reports an unresolved explicit base as incomplete', t => {
  const repo = fixture(t)
  const main = repo.run('rev-parse', 'main')
  repo.run('update-ref', 'refs/remotes/origin/main', main)
  repo.run('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
  repo.run('switch', '-qc', 'feature')
  repo.write('code.txt', 'committed\n')
  repo.commit('feature')
  repo.write('local.txt', 'local\n')
  const fallback = runPlan(repo.root)
  assert.equal(fallback.base.mergeBase, main)
  assert.ok(fallback.paths.some(diff => diff.source === 'committed'))
  const missing = runPlan(repo.root, '--base', 'does-not-exist')
  assert.equal(missing.base.complete, false)
  assert.ok(missing.warnings.some(warning => warning.includes('could not be resolved')))
  assert.deepEqual(missing.paths.map(diff => diff.path), ['local.txt'])
})

test('selects .NET tests by project reference and includes explicitly edited tests', t => {
  const repo = fixture(t, {
    'global.json': '{"sdk":{"version":"10.0.100"}}',
    'src/Reader/Reader.csproj': '<Project><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>',
    'src/Reader/Read.cs': 'class Reader {}',
    'test/Model/Model.csproj': '<Project><ItemGroup><ProjectReference Include="..\\..\\src\\Reader\\Reader.csproj" /><PackageReference Include="xunit" /></ItemGroup></Project>',
    'test/Other/Other.csproj': "<Project><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>",
    'test/Other/Suite.cs': 'class Suite {}',
    'test/Unrelated/Unrelated.csproj': '<Project><ItemGroup><PackageReference Include="NUnit" /></ItemGroup></Project>',
  })
  repo.write('src/Reader/Read.cs', 'class Reader { }')
  repo.write('test/Other/Suite.cs', 'class Suite { }')
  const result = runPlan(repo.root, '--base', 'HEAD')
  const checks = result.checks.filter(check => check.command[0] === 'dotnet')
  assert.deepEqual(checks.map(check => check.command), [
    ['dotnet', 'build', './src/Reader/Reader.csproj'],
    ['dotnet', 'test', './test/Model/Model.csproj'],
    ['dotnet', 'test', './test/Other/Other.csproj'],
  ])
  assert.match(checks[1].reason, /references src\/Reader\/Reader/)
  assert.equal(checks[0].frameworks[0], 'net10.0')
  assert.equal(checks[1].prerequisites[0], '.NET SDK 10.0.100')
})

test('discovers declared npm workspace checks without executing the scripts', t => {
  const repo = fixture(t, {
    'package.json': '{"workspaces":["packages/*"]}',
    'packages/shared/package.json': '{"name":"shared","scripts":{"test":"exit 9"}}',
    'packages/shared/index.js': 'export const x = 1',
    'packages/client/package.json': '{"name":"client","dependencies":{"shared":"*"},"scripts":{"typecheck":"exit 9","build":"exit 9"}}',
    'packages/other/package.json': '{"name":"other","scripts":{"build":"exit 9"}}',
  })
  repo.write('packages/shared/index.js', 'export const x = 2')
  const result = runPlan(repo.root, '--base', 'HEAD')
  assert.deepEqual(result.checks.filter(check => check.command[0] === 'npm').map(check => [check.cwd, check.command[2]]), [
    ['packages/client', 'typecheck'],
    ['packages/client', 'build'],
    ['packages/shared', 'test'],
  ])
  assert.deepEqual(result.projects.packages.map(pkg => pkg.workspaceRoot), [null, 'package.json', 'package.json', 'package.json'])
})

test('a clean tree selects no checks and documentation-only edits avoid builds', t => {
  const repo = fixture(t, { 'package.json': '{"scripts":{"build":"exit 9"}}' })
  assert.deepEqual(runPlan(repo.root, '--base', 'HEAD').checks, [])
  repo.write('README.md', '# New documentation\n')
  assert.deepEqual(runPlan(repo.root, '--base', 'HEAD').checks.map(check => check.id), ['git:diff:unstaged'])
})
