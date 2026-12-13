import { readFileSync } from 'node:fs'
import { cases } from './cases.mjs'

const [mode, id] = process.argv.slice(2)
const selected = cases.find(item => item.id === id)

if (mode === 'ids') console.log(cases.map(item => item.id).sort().join('\n'))
else if (mode === 'score') console.log(JSON.stringify(Object.fromEntries(cases.map(item => [item.id, {
  regression: item.regression, ...(item.regression && { finding: item.expectedFinding }),
}])), null, 2))
else if (mode === 'prompt' && selected) {
  const skill = readFileSync(new URL('../../skills/bielu-review/SKILL.md', import.meta.url), 'utf8')
  const guidance = skill.split(/^---\s*$/m)[2].trim()
  console.log(guidance + '\n\n' + selected.task
    + '\n\nThe review covers the complete new file name example.mjs below. Review the supplied text only. '
    + 'Return a JSON object with fields findings (an array of confirmed findings) and verification (a string).\n\n'
    + selected.source.trim())
} else {
  console.error('Usage: node tests/evaluations/review.mjs <ids|score|prompt case-id>')
  process.exitCode = 1
}
