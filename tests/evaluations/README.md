# Reproduce the reviewer pilot

List the anonymous case IDs and generate one fresh prompt per session.

```sh
node tests/evaluations/review.mjs ids
node tests/evaluations/review.mjs prompt case-7a2
node tests/evaluations/review.mjs score
```

Read the score key after running the review. Count a detection when a finding identifies the seeded behavior and a valid trigger. Count every confirmed finding on a correct variant as a false alarm. Run `node --test tests/reviewer-fixtures.test.mjs` to execute the synthetic probes independently.

The Codex CLI pilot identified five of five targeted regressions. After clarification and a rerun for the client and pagination cases, it returned no findings on five correct variants. The first client control lacked its credential type and the first pagination control omitted the test callsite. Clarifying the permitted data and caller in both variants removed the extra findings while preserving the intended detections.

These runs used synthetic snippets and the standalone reviewer instructions. Native activation, a no-skill baseline, a real-project review and the quantitative intervention target are separate evaluations. Claude Code returned a billing error and Gemini CLI was unavailable in the test environment.
