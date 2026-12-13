import { posix } from 'node:path'
import { repositoryFile } from '../../tools/quality/projects.mjs'
import { git } from '../../tools/quality/git.mjs'

const solution = 'src/Bielu.AspNetCore.AsyncApi.slnx'
const workflow = '.github/workflows/buildAndPublishPackage.yml'
const core = /^src\/Bielu\.AspNetCore\.AsyncApi(?:\.[^/]+)?\//
const scalar = /^src\/Bielu\.AspNetCore\.[^/]*Scalar[^/]*\/assets\//
const analyzerShared = /^src\/Bielu\.Analyzers\.Shared\//
const changesetName = /^\.changeset\/[^/]+\.md$/
const changesetMetadata = /^\.changeset\/(?:README|config)\./i
const docs = /(?:\.md$|^docs\/|^LICENSE|^\.github\/ISSUE_TEMPLATE\/)/
const releaseOwned = /(?:^version\.props$|(?:^|\/)(?:PublicAPI\.Shipped\.txt|CHANGELOG\.md)$)/
const testFrameworks = /<BieluTargetFrameworks>(net[\d.]+(?:;net[\d.]+)*)<\/BieluTargetFrameworks>/

export function matchesApiDescriptions(repo) {
  return repo.files.includes(solution) && repo.files.includes(workflow)
    && repo.files.includes('scripts/verify-aot.sh')
}

const check = (id, command, reason, inputs, options = {}) => ({
  id: 'api-descriptions:' + id, command, reason, inputs, cwd: '.', scope: 'pr', cost: 'build',
  prerequisites: [command[0]], ...options,
})

const hasTask = (text, name) => text.includes('[tasks.' + name + ']')

export function applyApiDescriptions(result, repo) {
  const paths = [...new Set(repo.paths.flatMap(change => change.from ? [change.from, change.path] : [change.path]))].sort()
  const addedChangesets = [...new Set(repo.paths.filter(change => change.status === 'A').map(change => change.path))]
    .filter(path => changesetName.test(path) && !changesetMetadata.test(path) && repositoryFile(result.root, path) !== null
      && (!repo.base.mergeBase || git(repo.root, ['cat-file', '-e', repo.base.mergeBase + ':' + path], { optional: true }) === null))
  const docsOnly = !addedChangesets.length && paths.every(path => docs.test(path))
  const ci = repositoryFile(result.root, workflow) ?? ''
  const tasks = repositoryFile(result.root, 'mise.toml') ?? ''
  const threshold = ci.match(/^\s*minimum-line-coverage:\s*(\d+(?:\.\d+)?)\s*(?:#.*)?$/m)
  const coverage = threshold ? Number(threshold[1]) : null
  const frameworks = (repositoryFile(result.root, 'Directory.Build.props') ?? '').match(testFrameworks)?.[1].split(';') ?? []
  const vue = paths.filter(path => scalar.test(path) && path.endsWith('.vue'))
  const sharedScalar = paths.some(path => scalar.test(path) && /(?:Bielu\.AspNetCore\.(?:AsyncApi\.Scalar|Scalar\.Graph))\/assets\//.test(path))
  const releasePaths = paths.filter(path => releaseOwned.test(path))
  result.profile = 'api-descriptions'
  result.policy = { frameworks, minimumLineCoverage: coverage, workflow, docsOnly, addedChangesets: [...new Set(addedChangesets)].sort() }
  result.pending = result.pending.filter(item => !changesetName.test(item.path))
  result.prCoverageComplete = docsOnly
  if (paths.length === 0 || docsOnly) return

  const full = { scope: 'pr', timeoutMs: 30 * 60 * 1000 }
  result.checks.push(check('changeset', [], 'The workflow requires a newly added changeset for code PRs.', paths,
    { rule: 'changeset', cost: 'quick', prerequisites: [] }))
  if (releasePaths.length) {
    result.pending.push({ path: releasePaths.join(', '), reason: 'Verify release-owned baselines and version files are appropriate for this PR.' })
  }

  const build = ['dotnet', 'build', './' + solution]
  const test = ['dotnet', 'test', ...(result.projects.dotnetRunner === 'Microsoft.Testing.Platform' ? ['--solution'] : []), './' + solution]
  result.checks.push(check('solution-build', build, 'Build the full solution for PR verification.', paths, full))
  if (coverage !== null && hasTask(tasks, 'coverage')) {
    result.checks.push(check('coverage', ['mise', 'run', 'coverage'], 'Run all solution tests and compare merged line coverage with CI.', paths,
      { ...full, test: true, minimumLineCoverage: coverage }))
  } else {
    result.checks.push(check('solution-test', test, 'Run the full solution tests across configured frameworks.', paths, { ...full, test: true }))
    if (coverage !== null) result.pending.push({ path: workflow, reason: 'Confirm merged line coverage against the CI floor of ' + coverage + '%.' })
  }
  if (hasTask(tasks, 'format-check')) {
    result.checks.push(check('format', ['mise', 'run', 'format-check'], 'Use the repository formatting task and its diagnostics exclusions.', paths, full))
  } else {
    result.pending.push({ path: 'mise.toml', reason: 'Find the active .NET and Vue formatting checks in this checkout.' })
  }

  for (const project of result.projects.dotnet) {
    const analyzer = paths.some(path => analyzerShared.test(path)) && /\.Analyzers\.Tests\//.test(project.file)
    const browser = paths.some(path => scalar.test(path)) && /\.Scalar(?:\.[^/]+)?\.Tests\//.test(project.file)
    if (!project.test || (!analyzer && !browser) || result.checks.some(entry => entry.id === 'dotnet:test:' + project.file)) continue
    if (browser && !sharedScalar && !paths.some(path => path.startsWith('src/' + posix.basename(project.directory).replace(/\.Tests$/, '') + '/assets/'))) continue
    const mode = result.projects.dotnetRunner === 'Microsoft.Testing.Platform' ? ['--project'] : []
    result.checks.push(check('consumer:' + project.file, ['dotnet', 'test', ...mode, './' + project.file],
      analyzer ? 'This analyzer test project exercises the linked shared analyzer source.' : 'Run the .NET host tests for the affected Scalar package.',
      paths, { scope: 'focused', frameworks: project.frameworks, test: true }))
  }
  if (sharedScalar) {
    for (const pkg of result.projects.packages.filter(pkg => scalar.test(pkg.file))) {
      for (const script of pkg.scripts) {
        const id = 'npm:' + script + ':' + pkg.file
        if (result.checks.some(entry => entry.id === id)) continue
        result.checks.push({ ...check('workspace:' + pkg.file + ':' + script, ['npm', 'run', script],
          'Exercise Scalar packages that consume shared frontend code.', paths, { cwd: pkg.directory, scope: 'focused' }), id })
      }
    }
  }
  if (vue.length && repo.files.includes('scripts/check-vue-whitespace.mjs')) {
    if (result.base.mergeBase) result.checks.push(check('vue-whitespace', ['npm', 'run', 'check:vue-whitespace', '--', result.base.mergeBase],
      'Compare rendered Vue whitespace with the actual PR base.', vue, { scope: 'focused', cost: 'quick' }))
    else result.pending.push({ path: workflow, reason: 'Supply the actual PR base to check rendered Vue whitespace.' })
  }

  function linuxScript(name, args, reason, id = name) {
    const script = 'scripts/verify-' + name + '.sh'
    if (repo.files.includes(script)) result.checks.push(check(id, ['bash', script, ...args], reason, paths,
      { ...full, platforms: ['linux'], prerequisites: ['Bash', 'Repository SDKs and dependencies'], cost: 'infrastructure' }))
  }
  if (paths.some(path => core.test(path) && /SourceGenerators|Attributes|Schema|Metadata|DocumentService/.test(path))) {
    for (const framework of frameworks) linuxScript('aot', ['linux-x64', framework], 'Compare generated and reflection documents after Native AOT publish.', 'aot:' + framework)
    if (!frameworks.length) result.pending.push({ path: 'Directory.Build.props', reason: 'Resolve supported target frameworks for the AOT matrix.' })
  }
  if (paths.some(path => /(?:Cli\/|ApiDescription(?:s|\.Server)\/|verify-cli-runtimes|verify-build-time-documents)/.test(path))) {
    linuxScript('cli-runtimes', [], 'Exercise packed CLI runtime selection.')
    linuxScript('build-time-documents', [], 'Exercise real build-time generation and invalid reference checks.')
  }
  if (paths.some(path => /Templates\/|verify-templates/.test(path))) linuxScript('templates', [], 'Instantiate and build the packaged templates.')
  if (paths.some(path => /(?:\.(?:csproj|props|targets)$|verify-packages|assets\/package\.json$)/.test(path))) {
    linuxScript('packages', ['pack', '{scratch}'], 'Pack and inspect the published NuGet assets.')
    result.pending.push({ path: workflow, reason: 'Run the CI package-consumer matrix with each consumer SDK isolated.' })
  }
  result.pending.push({ path: workflow, reason: 'Verify applicable CI jobs at the current PR head, including container and browser prerequisites.' })
}

export function evaluateApiDescriptionsRule(plan, rule) {
  if (rule !== 'changeset') throw new Error('Unknown API Descriptions check ' + rule)
  if (!plan.base.complete) return { status: 'blocked', reason: 'Supply the PR base to verify added changesets.' }
  if (plan.policy.addedChangesets.length) return { status: 'passed' }
  return { status: 'failed', reason: 'Add a changeset for the touched packages, or an empty changeset for a chore.' }
}
