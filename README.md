# Bielu AI Skills

The portable [development skill](skills/bielu-develop/SKILL.md) guides implementation and verification. The [reviewer draft](drafts/bielu-review/SKILL.md) covers design and diff review. See [client compatibility](COMPATIBILITY.md) for skill locations and [the roadmap](PLAN.md) for planned work.

## Plan checks

Use Node.js 22.20 or later and Git. Run the planner from the consumer checkout or pass its path.

```sh
node tools/bielu-quality.mjs plan --cwd ../consumer --base origin/main
node tools/bielu-quality.mjs plan --cwd ../consumer --base origin/main --json
```

Use the actual parent branch in a stack. Without `--base`, the planner tries the local `origin/HEAD` and reports incomplete scope if it cannot establish a merge base. Committed, staged, unstaged and untracked changes appear separately. A first run provides the baseline to compare with later output.

Planning reads Git and project manifests without running checks, installing dependencies or evaluating build files. It locates direct .NET project references, npm workspace scripts and CI definitions. It reports ambiguous paths for inspection. Dynamic MSBuild imports, transitive consumers and inferred PR requirements still need repository context.

## Run checks and inspect evidence

```sh
node tools/bielu-quality.mjs verify --cwd ../consumer --base origin/main --scope focused
node tools/bielu-quality.mjs status --cwd ../consumer --base origin/main --json
```

`verify` executes planned commands from the selected worktree. Use it in a repository whose build and test scripts you trust. Check logs and results live under the worktree's Git metadata. `status` reports stale results when inputs or check commands change. A test command that found no tests, skipped its entire suite or lacks a supported summary is unverified. The generic planner cannot establish PR readiness without the repository's required checks.

The API Descriptions profile activates when the checkout contains its solution, workflow and AOT script. It reads the framework and merged coverage policy from that checkout and selects repository-owned format, Vue, packaging and build-time checks. The PR plan lists CI evidence still needed for the current head. Pass `--profile generic` to use only the cross-project planner or `--profile api-descriptions` to require the profile.

## Test

```sh
node --test
```
