import { posix } from 'node:path'
import { readRepository } from './git.mjs'
import { contains, discoverProjects } from './projects.mjs'
import { applyApiDescriptions, matchesApiDescriptions } from '../../profiles/api-descriptions/index.mjs'
import { applyLocalProfile, loadLocalProfile } from './local-profile.mjs'

const dotnetFile = /(?:\.(?:cs|fs|vb|csproj|fsproj|vbproj|resx|props|targets|slnx?|runsettings)$|(?:^|\/)(?:global\.json|nuget\.config)$)/i
const npmFile = /(?:\.(?:[cm]?[jt]sx?|vue|svelte|css|scss|less|html|json|ya?ml)$|(?:^|\/)(?:\.npmrc|yarn\.lock)$)/i
const documentation = /(?:\.mdx?$|\.rst$|(?:^|\/)(?:LICENSE|NOTICE)(?:\.[^/]+)?$)/i
const sharedDotnet = /(?:^|\/)(?:Directory\.(?:Build|Packages)\.(?:props|targets)|global\.json|nuget\.config)$/i
const automation = /^(?:\.github\/(?:workflows|actions)\/|\.gitlab-ci\.yml$|azure-pipelines\.ya?ml$|Jenkinsfile$)/i

function owner(projects, file) {
  return projects.filter(project => contains(project.directory, file))
    .sort((left, right) => right.directory.length - left.directory.length)[0]
}

function addReason(map, key, file) {
  if (!map.has(key)) map.set(key, new Set())
  map.get(key).add(file)
}

function check(id, command, reason, inputs, prerequisites, options = {}) {
  return { id, scope: 'focused', cost: 'build', cwd: '.', command, reason, inputs: [...inputs].sort(), prerequisites, ...options }
}

function planChecks(repo, projects) {
  const checks = []
  const pending = []
  const paths = [...new Set(repo.paths.flatMap(change => change.from ? [change.from, change.path] : [change.path]))].sort()
  for (const [source, args] of [['committed', [repo.base.mergeBase, repo.head]], ['staged', ['--cached']], ['unstaged', []]]) {
    const matching = repo.paths.filter(change => change.source === source)
    if (matching.length) {
      checks.push(check('git:diff:' + source, [
        'git', 'diff', '--check', '--no-ext-diff', '--no-textconv', ...args, '--',
      ], 'Check whitespace errors in ' + source + ' changes.', new Set(matching.map(change => change.path)), ['Git'], { cost: 'quick' }))
    }
  }

  const affectedDotnet = new Map()
  const affectedNpm = new Map()
  for (const file of paths) {
    if (documentation.test(file) && !file.startsWith('.changeset/')) continue
    if (automation.test(file)) {
      pending.push({ path: file, reason: 'Inspect the changed CI triggers, tasks and runner requirements.' })
      continue
    }
    if (dotnetFile.test(file)) {
      if (sharedDotnet.test(file)) {
        for (const project of projects.dotnet.filter(project => contains(posix.dirname(file), project.directory))) {
          addReason(affectedDotnet, project.file, file)
        }
      } else if (/\.(?:csproj|fsproj|vbproj)$/i.test(file)) {
        addReason(affectedDotnet, file, file)
      } else {
        const project = owner(projects.dotnet, file)
        if (project) addReason(affectedDotnet, project.file, file)
        else pending.push({ path: file, reason: 'Confirm the consumers of this .NET file, including linked sources and shared build inputs.' })
      }
      continue
    }
    if (npmFile.test(file)) {
      const pkg = owner(projects.packages, file)
      if (pkg) {
        addReason(affectedNpm, pkg.file, file)
        continue
      }
    }
    pending.push({ path: file, reason: 'Identify the owning project and any checks required by its instructions.' })
  }

  for (const project of projects.dotnet) {
    const own = affectedDotnet.get(project.file)
    const references = project.references.filter(file => affectedDotnet.has(file))
    const inputs = new Set([...(own ?? []), ...references.flatMap(file => [...affectedDotnet.get(file)])])
    if (!own && !(project.test && references.length)) continue
    const verb = project.test ? 'test' : 'build'
    const args = project.test && projects.dotnetRunner === 'Microsoft.Testing.Platform' ? ['--project'] : []
    checks.push(check('dotnet:' + verb + ':' + project.file, ['dotnet', verb, ...args, './' + project.file],
      own ? 'This project contains changed files.' : 'This test project references ' + references.join(', ') + '.',
      inputs, [projects.dotnetSdk ? '.NET SDK ' + projects.dotnetSdk : 'Repository .NET SDK', 'Project dependencies'],
      { frameworks: project.frameworks }))
  }
  for (const [file] of affectedDotnet) {
    if (!projects.dotnet.some(project => project.file === file)) {
      pending.push({ path: file, reason: 'This project file is unavailable. Check solution membership and surviving consumers.' })
    }
  }
  if (affectedDotnet.size && projects.dotnet.some(project => project.dynamicReferences)) {
    repo.warnings.push('Some .NET references are dynamic. Check evaluated MSBuild references before treating the selection as exhaustive.')
  }

  for (const pkg of projects.packages) {
    const own = affectedNpm.get(pkg.file)
    const suppliers = projects.packages.filter(dependency => dependency !== pkg && dependency.name
      && (dependency.workspaceRoot ?? dependency.file) === (pkg.workspaceRoot ?? pkg.file)
      && pkg.dependencies.includes(dependency.name) && affectedNpm.has(dependency.file))
    if (!own && !suppliers.length) continue
    if (!pkg.scripts.length) {
      pending.push({ path: pkg.file, reason: 'No supported npm scripts are declared here. Check workspace scripts or other tooling.' })
    }
    const inputs = new Set([...(own ?? []), ...suppliers.flatMap(dependency => [...affectedNpm.get(dependency.file)])])
    for (const name of pkg.scripts) {
      checks.push(check('npm:' + name + ':' + pkg.file, ['npm', 'run', name],
        own ? 'This package contains changed files.' : 'This workspace depends on ' + suppliers.map(dependency => dependency.name).join(', ') + '.',
        inputs, [pkg.node ? 'Node.js ' + pkg.node : 'Node.js', 'npm and workspace dependencies'],
        { cwd: pkg.directory, cost: name === 'lint' ? 'quick' : 'build' }))
    }
  }
  return { checks, pending }
}

export function plan({ cwd = process.cwd(), base, profile, 'profile-file': profileFile } = {}) {
  if (profile && profileFile) throw new Error('Choose either --profile or --profile-file.')
  profile ??= 'auto'
  const repo = readRepository(cwd, base)
  const projects = discoverProjects(repo)
  const { checks, pending } = planChecks(repo, projects)
  const { files, ...result } = repo
  const proposed = { schemaVersion: 1, profile: 'generic', ...result, projects, checks, pending, replaced: [] }
  if (profileFile || !['auto', 'generic', 'api-descriptions'].includes(profile)) {
    applyLocalProfile(proposed, loadLocalProfile(profile, profileFile))
    return proposed
  }
  const matches = matchesApiDescriptions(repo)
  if (profile === 'api-descriptions' && !matches) throw new Error('This checkout does not have the API Descriptions solution and workflow.')
  if (profile !== 'generic' && matches) applyApiDescriptions(proposed, repo)
  return proposed
}

export function formatPlan(result) {
  return [
    'Worktree ' + result.root,
    'Branch ' + (result.branch ?? '(detached HEAD)'),
    'Base ' + (result.base.ref ?? '(working-tree scope)') + (result.base.complete ? '' : ' (incomplete)'),
    'Profile ' + result.profile,
    ...result.warnings.map(warning => 'Warning — ' + warning),
    '',
    ...result.paths.map(change => change.source + ' ' + change.status + ' '
      + (change.from ? JSON.stringify(change.from) + ' → ' : '') + JSON.stringify(change.path)),
    ...(result.paths.length ? [''] : []),
    ...(result.checks.length ? result.checks.map(check => (check.command.map(arg => /\s/.test(arg) ? JSON.stringify(arg) : arg).join(' ') || check.id)
      + '  [' + check.cwd + ']  ' + check.reason) : ['No automated checks selected.']),
    ...result.replaced.map(item => 'Replaced ' + item.id + ' with ' + item.by),
    ...result.pending.map(item => 'Inspect ' + JSON.stringify(item.path) + ' — ' + item.reason),
  ].join('\n')
}
