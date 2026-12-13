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

## Test

```sh
node --test
```
