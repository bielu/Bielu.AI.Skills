---
name: bielu-develop
description: Implement a code change, fix a bug or add a feature with focused regression tests and a verified handoff. Use when the user asks you to change a codebase.
---

# Develop and verify a change

Read the user request and the guidance that applies to the files you will touch. Identify the caller, intended behavior and one existing behavior to preserve. Find the nearest implementation and test before introducing another service, option or helper.

## Establish the scope

- Inspect the worktree before editing. Note staged, unstaged and untracked work. Preserve existing changes and identify overlapping files.
- Establish the actual base when reviewing a branch. A stacked branch starts at its parent PR. If no base is available, work from local changes and disclose the limit when it affects verification.
- If the workspace provides `bielu-quality`, use its `plan` command to locate projects, callers and candidate checks. The same command is available from a checkout of the tools as `node tools/bielu-quality.mjs plan --cwd <project> --json`. Pass `--base` when the parent is known. Confirm uncertain ownership and follow repository-specific checks.
- Without the planner, read the changed paths, project references, package scripts and CI. Include the test project that consumes the changed code even when it has a different name. Follow shared code or contract changes into affected downstream callers.
- When the optional hook integration supplies a task token, start tracking before editing with `plan --begin --task <token>`. Use the same base and profile for verification. Close the task with `plan --end --task <token>` after verification or after recording a blocker.

## Prove the behavior

For a bug, try a small reproducer before fixing it. For a feature, choose inputs for which the expected output differs from a plausible wrong implementation. Use the project's existing test conventions. For work that can fail partway or overlap, check what the caller sees and what state remains before a retry.

Make the smallest change at the existing owner of the behavior. Verify provider paths, stored data, public API and packaging where the diff affects them. Run the closest checks first and widen to the checks required by the task and repository. Distinguish executed tests from skips and zero matches. Repair failures introduced by the change and rerun the affected checks.

## Finish the change

Read the diff from the caller's perspective. Confirm the new promise, how a test would catch its regression, what existing callers still receive, and whether runtime, documentation and release metadata agree. Include any needed assumptions or unresolved compatibility decisions in the handoff.

Share the delivered behavior, the checks and their outcomes, and specific gaps. Resolve routine implementation choices with local evidence. Ask for a decision when a meaningful product choice or authorization is required.
