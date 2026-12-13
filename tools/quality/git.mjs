import { execFileSync } from 'node:child_process'

export function git(cwd, args, { optional = false } = {}) {
  try {
    return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
      cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    if (optional && [1, 128].includes(error.status)) return null
    throw new Error(error.stderr?.trim() || error.message)
  }
}

export const records = value => value.split('\0').filter(Boolean)
const diffOptions = ['diff', '--name-status', '-z', '--no-ext-diff', '--no-textconv', '--find-renames', '--ignore-submodules=dirty']

function changes(root, source, args) {
  const fields = records(git(root, [...diffOptions, ...args, '--']))
  const result = []
  for (let i = 0; i < fields.length;) {
    const status = fields[i++]
    const first = fields[i++]
    if (status.startsWith('R') || status.startsWith('C')) {
      result.push({ source, status, from: first, path: fields[i++] })
    } else {
      result.push({ source, status, path: first })
    }
  }
  return result
}

export function readRepository(cwd, requestedBase) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trimEnd()
  const head = git(root, ['rev-parse', '--verify', 'HEAD'], { optional: true })?.trim() ?? null
  const branch = git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { optional: true })?.trim() ?? null
  const defaultBase = () => git(root, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], { optional: true })?.trim() ?? null
  const ref = requestedBase ?? defaultBase()
  const commit = ref && git(root, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], { optional: true })?.trim() || null
  const mergeBase = head && commit
    ? git(root, ['merge-base', head, commit], { optional: true })?.trim() ?? null
    : null
  const warnings = []
  if (!head) warnings.push('HEAD has no commit. Only index and working-tree changes are included.')
  else if (!ref) warnings.push('No local origin/HEAD is available. Pass --base with the actual PR base to include committed changes.')
  else if (!commit) warnings.push('The base ref could not be resolved locally. Only index and working-tree changes are included.')
  else if (!mergeBase) warnings.push('HEAD and the base have no available common ancestor. Only index and working-tree changes are included.')

  const untracked = records(git(root, ['ls-files', '--others', '--exclude-standard', '-z']))
  const paths = [
    ...(mergeBase ? changes(root, 'committed', [mergeBase, head]) : []),
    ...changes(root, 'staged', ['--cached']),
    ...changes(root, 'unstaged', []),
    ...untracked.map(path => ({ source: 'untracked', status: 'A', path })),
  ]
  const files = new Set([...records(git(root, ['ls-files', '--cached', '-z'])), ...untracked])
  return { root, head, branch, base: { ref, commit, mergeBase, complete: Boolean(mergeBase) }, paths, files: [...files].sort(), warnings }
}
