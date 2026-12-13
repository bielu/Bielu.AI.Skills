import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluateApiDescriptionsRule } from '../profiles/api-descriptions/index.mjs'
import { fixture, runPlan } from './fixture.mjs'

const project = 'src/Bielu.AspNetCore.AsyncApi.SourceGenerators'
const plugin = 'src/Bielu.AspNetCore.Arazzo.Scalar/assets'
const workflow = '.github/workflows/buildAndPublishPackage.yml'

function apiFixture(t) {
  return fixture(t, {
    'src/Bielu.AspNetCore.AsyncApi.slnx': '<Solution/>',
    'Directory.Build.props': '<Project><BieluTargetFrameworks>net10.0;net11.0</BieluTargetFrameworks></Project>',
    [workflow]: 'jobs:\n  ci:\n    with:\n      minimum-line-coverage: 91\n',
    'mise.toml': '[tasks.coverage]\n[tasks.format-check]\n',
    'scripts/verify-aot.sh': '',
    'scripts/check-vue-whitespace.mjs': '',
    [project + '/Generator.cs']: 'class Generator {}',
    [project + '/Generator.csproj']: '<Project/>',
    [plugin + '/package.json']: '{"scripts":{"test":"vitest run"}}',
    [plugin + '/src/components/Steps.vue']: '<template>Before</template>',
    'test/Bielu.AspNetCore.Arazzo.Scalar.Tests/Host.csproj': '<Project><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>',
    'src/Bielu.Analyzers.Shared/Shared.cs': 'class Shared {}',
    'test/Bielu.AspNetCore.AsyncApi.Analyzers.Tests/Analyzer.csproj': '<Project><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>',
    'test/Bielu.AspNetCore.Arazzo.Analyzers.Tests/Analyzer.csproj': '<Project><PropertyGroup><IsTestProject>true</IsTestProject></PropertyGroup></Project>',
  })
}

test('derives the coverage floor and AOT matrix from the selected checkout', t => {
  const repo = apiFixture(t)
  repo.write(project + '/Generator.cs', 'class NewGenerator {}')
  const result = runPlan(repo.root, '--base', 'HEAD')
  assert.equal(result.profile, 'api-descriptions')
  assert.equal(result.policy.minimumLineCoverage, 91)
  assert.deepEqual(result.checks.filter(check => check.id.includes(':aot:')).map(check => check.command.at(-1)), ['net10.0', 'net11.0'])
  assert.equal(result.checks.find(check => check.id === 'api-descriptions:coverage').minimumLineCoverage, 91)
  assert.equal(evaluateApiDescriptionsRule(result, 'changeset').status, 'failed')
  assert.equal(runPlan(repo.root, '--base', 'HEAD', '--profile', 'generic').profile, 'generic')
})

test('routes a Scalar change to npm, its .NET host and whitespace comparison with the base', t => {
  const repo = apiFixture(t)
  repo.write(plugin + '/src/components/Steps.vue', '<template>After</template>')
  const result = runPlan(repo.root, '--base', 'main')
  assert.ok(result.checks.some(check => check.id === 'api-descriptions:consumer:test/Bielu.AspNetCore.Arazzo.Scalar.Tests/Host.csproj'))
  assert.ok(result.checks.some(check => check.id === 'npm:test:' + plugin + '/package.json'))
  assert.deepEqual(result.checks.find(check => check.id === 'api-descriptions:vue-whitespace').command,
    ['npm', 'run', 'check:vue-whitespace', '--', result.base.mergeBase])
})

test('linked analyzer source selects both analyzer suites', t => {
  const repo = apiFixture(t)
  repo.write('src/Bielu.Analyzers.Shared/Shared.cs', 'class NewShared {}')
  const result = runPlan(repo.root, '--base', 'HEAD')
  assert.equal(result.checks.filter(check => check.id.startsWith('api-descriptions:consumer:')).length, 2)
})

test('docs-only edits skip PR builds and a new changeset restores PR checks', t => {
  const repo = apiFixture(t)
  repo.write('README.md', '# Updated docs\n')
  const docs = runPlan(repo.root, '--base', 'HEAD')
  assert.equal(docs.policy.docsOnly, true)
  assert.equal(docs.checks.some(check => check.scope === 'pr'), false)
  repo.write('.changeset/update.md', '---\n---\n')
  const release = runPlan(repo.root, '--base', 'HEAD')
  assert.equal(release.policy.docsOnly, false)
  assert.equal(evaluateApiDescriptionsRule(release, 'changeset').status, 'passed')
  assert.equal(release.pending.some(item => item.path === workflow), true)
})
