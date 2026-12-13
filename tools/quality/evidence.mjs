import { createHash } from 'node:crypto'
import { closeSync, lstatSync, openSync, readlinkSync, readSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { git, records } from './git.mjs'
import { within } from './projects.mjs'

export function stateDirectory(root) {
  return resolve(git(root, ['rev-parse', '--absolute-git-dir']).trimEnd(), 'bielu-quality')
}

function appendFile(hash, path) {
  const input = openSync(path, 'r')
  const buffer = Buffer.allocUnsafe(64 * 1024)
  try {
    for (let count; (count = readSync(input, buffer, 0, buffer.length, null));) {
      hash.update(buffer.subarray(0, count))
    }
  } finally {
    closeSync(input)
  }
}

export function fingerprint(root) {
  const hash = createHash('sha256')
  hash.update(git(root, ['ls-files', '--stage', '-z']))
  hash.update(git(root, ['rev-parse', '--verify', 'HEAD'], { optional: true }) ?? '')
  hash.update(process.version)
  const files = [...new Set(records(git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z'])))].sort()
  const realRoot = realpathSync(root)
  for (const file of files) {
    hash.update('\0' + file + '\0')
    const path = resolve(root, file)
    try {
      const info = lstatSync(path)
      if (info.isSymbolicLink()) hash.update('link\0' + readlinkSync(path))
      else if (info.isDirectory() && within(realRoot, realpathSync(path))) {
        hash.update('directory\0')
        // A submodule can advance without its gitlink being staged.
        if (git(path, ['rev-parse', '--show-prefix'], { optional: true }) === '\n') {
          hash.update(fingerprint(path))
        }
      } else if (info.isFile() && within(realRoot, realpathSync(path))) {
        hash.update('file\0' + (info.mode & 0o111) + '\0')
        appendFile(hash, path)
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
      hash.update('missing\0')
    }
  }
  return hash.digest('hex')
}

export function evidenceKey(plan, check, inputHash, executable) {
  return createHash('sha256').update(JSON.stringify([
    plan.schemaVersion, plan.root, plan.base, plan.profile, plan.profileRevision, check, inputHash,
    executable && [executable.file, executable.size, executable.mtime, executable.args],
  ])).digest('hex')
}

export function checkDirectory(root, cwd) {
  const directory = resolve(root, cwd)
  if (!within(root, directory) || !within(realpathSync(root), realpathSync(directory))) {
    throw new Error('Check runs outside the worktree: ' + cwd)
  }
  return directory
}
