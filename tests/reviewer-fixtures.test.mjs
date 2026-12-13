import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { pairs } from './evaluations/cases.mjs'

for (const { name, variants, probe } of pairs) {
  test('paired review fixtures discriminate the behavior for ' + name, async () => {
    for (const [id, hasRegression, source] of variants) {
      const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
      assert.equal(await probe(module), !hasRegression, id)
    }
  })
}

test('the prompt exposes only the named case and omits scoring labels', () => {
  const entry = fileURLToPath(new URL('./evaluations/review.mjs', import.meta.url))
  const prompt = execFileSync(process.execPath, [entry, 'prompt', 'case-7a2'], { encoding: 'utf8' })
  assert.match(prompt, /Both entry points must use the same default timeout/)
  assert.doesNotMatch(prompt, /case-3f1|worker path uses a different timeout|defect rate/i)
})
