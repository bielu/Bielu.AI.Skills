import { readFileSync, realpathSync, statSync } from 'node:fs'
import { posix, relative, resolve, isAbsolute, matchesGlob } from 'node:path'

export function within(root, target) {
  const path = relative(root, target)
  return path !== '..' && !path.startsWith('../') && !path.startsWith('..\\') && !isAbsolute(path)
}

export function repositoryFile(root, path) {
  const candidate = resolve(root, path)
  if (!within(root, candidate)) return null
  try {
    const actual = realpathSync(candidate)
    if (!within(realpathSync(root), actual) || !statSync(actual).isFile()) return null
    return readFileSync(actual, 'utf8').replace(/^\uFEFF/, '')
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null
    throw error
  }
}

const cleanXml = content => content.replace(/<!--[\s\S]*?-->/g, '')
const elements = (content, name) => [...content.matchAll(new RegExp('<' + name + '\\b[^>]*>([^<]*)</' + name + '\\s*>', 'gi'))]
  .map(match => match[1].trim())
const includes = (content, name) => [...content.matchAll(new RegExp('<' + name + '\\b[^>]*?\\bInclude\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'gi'))]
  .flatMap(match => (match[1] ?? match[2]).split(';').map(value => value.trim()).filter(Boolean))
const literals = value => !/[$@%]\(|[*?]/.test(value)
const xmlDecode = value => value.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) => ({
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
})[entity])

export function contains(directory, file) {
  return directory === '.' || file === directory || file.startsWith(directory + '/')
}

const testPackages = /^(Microsoft\.NET\.Test\.Sdk|Microsoft\.Testing\.Platform(?:\..+)?|xunit(?:\.v3(?:\..+)?)?|NUnit|MSTest(?:\.TestFramework)?)$/i

function readDotnet(file, raw) {
  const content = cleanXml(raw)
  const directory = posix.dirname(file)
  const frameworks = [...elements(content, 'TargetFrameworks'), ...elements(content, 'TargetFramework')]
    .flatMap(value => value.split(';').map(item => item.trim()).filter(Boolean))
  return {
    file, directory, frameworks: [...new Set(frameworks)],
    test: elements(content, 'IsTestProject').at(-1)?.toLowerCase() === 'true'
      || (elements(content, 'IsTestProject').at(-1)?.toLowerCase() !== 'false'
        && includes(content, 'PackageReference').some(name => testPackages.test(name))),
    references: includes(content, 'ProjectReference').filter(literals)
      .map(value => posix.normalize(posix.join(directory, xmlDecode(value).replaceAll('\\', '/')))),
    dynamicReferences: includes(content, 'ProjectReference').some(value => !literals(value)),
  }
}

function readPackage(repo, file, raw) {
  try {
    const manifest = JSON.parse(raw)
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error()
    const scripts = ['typecheck', 'lint', 'test', 'build'].filter(name => typeof manifest.scripts?.[name] === 'string' && manifest.scripts[name].trim())
    const workspaces = Array.isArray(manifest.workspaces) ? manifest.workspaces : manifest.workspaces?.packages
    const dependencies = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
      .flatMap(key => Object.keys(manifest[key] ?? {}))
    return {
      file, directory: posix.dirname(file), name: manifest.name ?? null, scripts,
      workspaces: Array.isArray(workspaces) ? workspaces.filter(item => typeof item === 'string') : [],
      dependencies: [...new Set(dependencies)], node: manifest.engines?.node ?? null,
    }
  } catch {
    repo.warnings.push('Could not parse package manifest ' + JSON.stringify(file) + '.')
    return null
  }
}

export function discoverProjects(repo) {
  const dotnet = []
  const packages = []
  for (const file of repo.files) {
    if (!/\.(?:csproj|fsproj|vbproj)$/i.test(file) && posix.basename(file) !== 'package.json') continue
    const rootContent = repositoryFile(repo.root, file)
    if (rootContent === null) continue
    if (posix.basename(file) === 'package.json') {
      const pkg = readPackage(repo, file, rootContent)
      if (pkg) packages.push(pkg)
    } else {
      const project = readDotnet(file, rootContent)
      dotnet.push(project)
    }
  }

  for (const pkg of packages) {
    pkg.workspaceRoot = packages.filter(owner => owner !== pkg && contains(owner.directory, pkg.directory)
      && owner.workspaces.some(pattern => matchesGlob(
        posix.relative(owner.directory, pkg.directory), pattern.replace(/^\.\//, '').replace(/\/+$/, ''),
      )))
      .sort((left, right) => right.directory.length - left.directory.length)[0]?.file ?? null
  }

  const global = repositoryFile(repo.root, 'global.json')
  let dotnetSdk = null
  let dotnetRunner = process.env.DOTNET_TEST_RUNNER ?? null
  if (global) {
    try {
      const settings = JSON.parse(global)
      dotnetSdk = settings?.sdk?.version ?? null
      dotnetRunner ??= settings?.test?.runner ?? null
    } catch {
      repo.warnings.push('Could not parse global.json. Check the SDK selection manually.')
    }
  }
  return { dotnet, packages, dotnetSdk, dotnetRunner, ci: repo.files.filter(path => (
    /^\.github\/workflows\/.+\.ya?ml$/i.test(path) || /^(azure-pipelines\.ya?ml|\.gitlab-ci\.yml|Jenkinsfile)$/i.test(path)
  )) }
}
