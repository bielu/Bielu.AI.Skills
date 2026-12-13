export const stripTerminal = output => output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')

const total = (passed = 0, failed = 0, skipped = 0) => ({ passed, failed, skipped })
const sum = (left, right) => total(left.passed + right.passed, left.failed + right.failed, left.skipped + right.skipped)

export function readTestEvidence(output) {
  const text = stripTerminal(output)
  const vstest = [...text.matchAll(/\bFailed:\s*(\d+),\s*Passed:\s*(\d+),\s*Skipped:\s*(\d+),\s*Total:\s*(\d+)[^\r\n]*/gi)]
  if (vstest.length) {
    return vstest.map(match => ({
      ...total(+match[2], +match[1], +match[3]),
      framework: match[0].match(/\((net[\w.-]+)\)\s*$/i)?.[1] ?? null,
    }))
  }

  const mtp = [...text.matchAll(/^\s*total:\s*(\d+)\s*\r?\n\s*failed:\s*(\d+)\s*\r?\n\s*succeeded:\s*(\d+)\s*\r?\n\s*skipped:\s*(\d+)\s*$/gmi)]
  if (mtp.length) return mtp.map(match => total(+match[3], +match[2], +match[4]))

  const npm = [...text.matchAll(/^\s*Tests\s*:?\s*((?:\d+\s+(?:passed|failed|skipped|pending|todo)(?:\s*,|\s+\|)?\s*)+)/gim)]
  if (npm.length) return npm.map(match => {
    const counts = Object.fromEntries([...match[1].matchAll(/(\d+)\s+(passed|failed|skipped|pending|todo)/gi)].map(([, count, state]) => [state.toLowerCase(), +count]))
    return total(counts.passed, counts.failed, (counts.skipped ?? 0) + (counts.pending ?? 0) + (counts.todo ?? 0))
  })

  const tap = [...text.matchAll(/^(?:#|ℹ)\s*(pass|fail|skipped|todo)\s+(\d+)\s*$/gmi)]
  if (tap.length) {
    const counts = Object.fromEntries(tap.map(([, state, count]) => [state.toLowerCase(), +count]))
    return [total(counts.pass, counts.fail, (counts.skipped ?? 0) + (counts.todo ?? 0))]
  }
  if (/no (?:test files|tests) (?:found|matched|to run|available)/i.test(text)) return [total()]
  return []
}

export function commandResult({ code, error, output, test, frameworks = [] }) {
  if (error) return { status: 'blocked', reason: error.message }
  const suites = test ? readTestEvidence(output) : []
  const counts = suites.reduce(sum, total())
  const failureLine = stripTerminal(output).split(/\r?\n/).map(line => line.trim()).find(line =>
    /(?:\berror\b|\bfail(?:ed|ure)?\b|\bnot ok\b)/i.test(line) && !/^#\s*fail\s+0$/i.test(line))
  if (test && suites.length && counts.passed === 0 && counts.failed === 0 && (code === 0 || code === 9)) {
    return { status: 'skipped', reason: counts.skipped ? 'All reported tests were skipped.' : 'No tests ran.', counts, suites }
  }
  if (code !== 0 || counts.failed > 0) {
    return { status: 'failed', reason: failureLine || 'Command exited with code ' + code + '.', ...(test && { counts, suites }) }
  }
  if (!test) return { status: 'passed' }
  if (!suites.length) return { status: 'blocked', reason: 'The command succeeded, but no supported test summary was found.' }
  const declared = frameworks.filter(framework => /^net[\w.-]+$/i.test(framework))
  const confirmed = suites.map(suite => suite.framework).filter(Boolean)
  if (declared.length > 1 && (suites.length < declared.length || (confirmed.length && !declared.every(framework => confirmed.includes(framework))))) {
    return { status: 'blocked', reason: 'Some declared target frameworks produced no test summary.', counts, suites }
  }
  if (suites.some(suite => !suite.passed)) {
    return { status: 'skipped', reason: 'At least one reported test suite executed no passing tests.', counts, suites }
  }
  return { status: 'passed', counts, suites }
}
