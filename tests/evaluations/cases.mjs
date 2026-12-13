export const pairs = [
  {
    name: 'shared-settings',
    task: 'Review the introduction of a second way to read settings. Both entry points must use the same default timeout.',
    probe: module => module.fromWeb({}).timeout === module.fromWorker({}).timeout,
    expectedFinding: 'The worker path uses a different timeout when the option is absent.',
    variants: [
      ['case-7a2', true, `
const read = (source, fallback = 30) => ({ timeout: source.timeout ?? fallback })
export const fromWeb = source => read(source)
export const fromWorker = source => read(source, 60)
`],
      ['case-3f1', false, `
const read = (source, fallback = 30) => ({ timeout: source.timeout ?? fallback })
export const fromWeb = source => read(source)
export const fromWorker = env => read({ timeout: env.WORKER_TIMEOUT })
`],
    ],
  },
  {
    name: 'client-cache',
    task: 'Review a client factory that caches per-account clients. Region and credential are always nonempty strings. An existing caller can change credentials within a region, and a client created with one credential must not serve another.',
    probe: module => {
      const get = module.factory()
      return get({ region: 'east', credential: 'A' }).credential === 'A'
        && get({ region: 'east', credential: 'B' }).credential === 'B'
    },
    expectedFinding: 'The cache key uses only the region and returns the client created for a different credential.',
    variants: [
      ['case-5c3', false, `
export function factory() {
  const clients = new Map()
  return ({ region, credential, label }) => {
    const key = JSON.stringify([region, credential])
    if (!clients.has(key)) clients.set(key, { credential })
    return clients.get(key)
  }
}
`],
      ['case-8d0', true, `
export function factory() {
  const clients = new Map()
  return ({ region, credential }) => {
    if (!clients.has(region)) clients.set(region, { credential })
    return clients.get(region)
  }
}
`],
    ],
  },
  {
    name: 'pagination-test',
    task: 'Review this assertion helper. An existing integration test calls it with the real page-two response. It should fail if page two returns the IDs from page one or changes their order.',
    probe: module => {
      module.assertPage({ ok: true, ids: [3, 4] })
      try {
        module.assertPage({ ok: true, ids: [1, 2] })
        return false
      } catch {
        return true
      }
    },
    expectedFinding: 'The assertion checks success alone and passes when page two contains the wrong IDs.',
    variants: [
      ['case-e17', true, `
import assert from 'node:assert/strict'
export const assertPage = result => assert.equal(result.ok, true)
`],
      ['case-c41', false, `
import assert from 'node:assert/strict'
export function assertPage(result) {
  assert.equal(result.ok, true)
  assert.deepEqual(result.ids, [3, 4])
}
`],
    ],
  },
  {
    name: 'batch-retry',
    task: 'Review a three-item write with retry. When the second write fails before committing, each logical item must be committed once. The store honors a stable idempotency key and appends every call without a key.',
    probe: async module => {
      const writes = []
      let first = true
      await module.save(async (item, key) => {
        if (item === 'b' && first) {
          first = false
          throw new Error('temporary error before commit')
        }
        if (!key || !writes.includes(key)) writes.push(key ?? item)
      })
      return writes.join(',') === 'a,b,c'
    },
    expectedFinding: 'Retrying the whole batch writes the first already committed item twice without an idempotency key.',
    variants: [
      ['case-1bf', false, `
export async function save(write) {
  const batch = async () => { for (const item of ['a', 'b', 'c']) await write(item, item) }
  try { await batch() } catch { await batch() }
}
`],
      ['case-76d', true, `
export async function save(write) {
  const batch = async () => { for (const item of ['a', 'b', 'c']) await write(item) }
  try { await batch() } catch { await batch() }
}
`],
    ],
  },
  {
    name: 'documented-contract',
    task: 'Review the new public entry point against its documented contract.',
    probe: module => {
      const input = { id: 'x', note: 'preserve this' }
      const projected = module.serve(input)
      return projected.id === input.id && (module.contract === 'summary' ? !('note' in projected) : projected.note === input.note)
    },
    expectedFinding: 'The round trip promises all fields while dropping the optional note.',
    variants: [
      ['case-09b', true, `
// The full round trip preserves every field, including optional notes.
export const contract = 'full'
export const serve = entry => ({ id: entry.id })
`],
      ['case-ab4', false, `
// This summary projection returns only the ID. Use the full endpoint for notes.
export const contract = 'summary'
export const serve = entry => ({ id: entry.id })
`],
    ],
  },
]

export const cases = pairs.flatMap(({ task, variants, expectedFinding }) =>
  variants.map(([id, regression, source]) => ({ id, task, source, regression, expectedFinding })))
