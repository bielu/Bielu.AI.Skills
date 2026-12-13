import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fingerprint, stateDirectory } from './evidence.mjs'
import { writeState } from './verify.mjs'

function taskFile(root, task) {
  if (typeof task !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(task)) {
    throw new Error('Supply a valid task token with --task.')
  }
  return join(stateDirectory(root), 'tasks', task + '.json')
}

export function readTask(root, task) {
  try {
    const record = JSON.parse(readFileSync(taskFile(root, task), 'utf8'))
    return record.version === 1 ? record : null
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
    throw error
  }
}

export function updateTask(root, task, record) {
  writeState(taskFile(root, task), record)
}

export function beginTask(plan, options) {
  if (readTask(plan.root, options.task)) throw new Error('This task is already active.')
  const selected = {
    ...(options.base && { base: options.base }),
    ...(options.profile && { profile: options.profile }),
    ...(options['profile-file'] && { 'profile-file': resolve(options['profile-file']) }),
  }
  updateTask(plan.root, options.task, {
    version: 1, baseline: fingerprint(plan.root), selected, continued: false, lastAdvice: null,
  })
}

export function endTask(root, task) {
  rmSync(taskFile(root, task), { force: true })
  rmSync(taskFile(root, task) + '.retry', { force: true })
}

export function claimRetry(root, task) {
  try {
    writeFileSync(taskFile(root, task) + '.retry', '', { flag: 'wx' })
    return true
  } catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  }
}
