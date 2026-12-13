# Bielu.AI.Skills implementation plan

**Status** — Proposed on 13 December 2026. The reviewer has a portable draft, an evidence appendix and a [compatibility guide](COMPATIBILITY.md) for Claude Code, Codex and Gemini CLI. The CLI and hook adapters are still proposed. Keep the work local until the maintainer asks for a push.

**Start here** — Build the read-only planner and implementation skill in [milestone 1](#delivery-order-and-acceptance-tests). Use the historical cases below as acceptance tests. Record which checks ran and what remains unverified before marking a milestone complete.

## Outcome

An agent given a feature or bug report should be able to find the right implementation pattern, reproduce the behavior, make a scoped change and show evidence that it works. The maintainer should spend time on product decisions and compatibility tradeoffs. The agent should choose suites, fix routine failures, review the diff and prepare release notes.

Build one portable workflow in [Bielu.AI.Skills](https://github.com/bielu/Bielu.AI.Skills). Use [Bielu.AspNetCore.ApiDescriptions](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions) as the first consumer. Keep its .NET, Scalar and release rules in a profile. A different repository should never inherit the Bielu package names, coverage target or release process by accident.

## What the pilot project tells us

I examined the last 100 first-parent merges through [12e40abb](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/commit/12e40abb4ee94520ac32efe1b501b62ff0d720d5). After excluding four Changesets release merges, 36 touched production C# and 41 touched Scalar frontend sources. The groups overlap. Of the C# merges, 21 changed a public API baseline. Seven frontend merges also changed C# tests.

I compared suite selection against the 55 test-project edits across those 36 C# merges. Each project counts once per merge.

| Selection rule | Edited suites found | Merges covering all edited suites | Suites selected per merge, mean |
| --- | ---: | ---: | ---: |
| Append `.Tests` to each changed project name | 48/55 | 29/36 | 1.44 |
| Tests directly referencing a changed project | 52/55 | 33/36 | 3.17 |
| Direct references plus explicitly edited suites | 55/55 | 36/36 | 3.25 |
| All downstream project references | 55/55 | 36/36 | 7.81 |

**Decision** — Start with direct references plus edited suites for the fast loop. Widen for shared code, public contracts and cross-language dependencies. Run the full applicable checks before a PR. The table measures historical file selection. It cannot establish that the selected tests catch a defect. Including edited suites guarantees their selection by construction.

To reproduce, compare each merge with its first parent. Map `src/Bielu.*` C# files to their project folders, excluding tests and templates. Read literal `ProjectReference` entries from that merge's project files. Compare selected suites with changed C# files under `test/` and the external-library test project in `src/`. This estimate includes conditional references and misses dynamic MSBuild inputs. For example, [#393](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/pull/393) changed the OpenRPC reader but its tests live in the model's suite.

### Why the skill needs to design tests

- In [#405](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/pull/405) and [#407](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/pull/407), the review recorded 36 passing cases per runtime. Five additional probes exposed defects, including different inherited tags and dangling replies. Compare the final serialized document across providers and test what survives a filter.
- In the [Arazzo rendering stack](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/pull/303), the review recorded 330 passing Vitest tests alongside a failing .NET browser assertion. UI verification must include the host application when the user interaction changes.
- In the [OpenRPC comparison fix](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/pull/419), the reference text stayed the same while its target changed. Test the consumer-visible result and the CLI exit code. A successful schema validation cannot establish backward compatibility.

These are historical cases to replay. Use the original behavior and the fixes to design fixtures. Keep private notes and local worktree contents out of distributed skills.

## Proposed structure

```text
skills/
  bielu-develop/SKILL.md
  bielu-review/SKILL.md
tools/
  bielu-quality.mjs
profiles/
  api-descriptions/
adapters/
  claude-code/
  codex/
  gemini-cli/
tests/
  fixtures/
  evaluations/
```

Create each path when its first working feature lands. Use small Node.js tools with Git and the consumer's existing toolchain. Provide plain text for people and JSON for agents. Keep the command line usable without a specific agent, a custom MCP server or a network connection for discovery.

The consuming repository owns durable conventions in its project instructions and build configuration. The skills own decisions. The CLI discovers and runs checks. Hooks remind the agent when it missed a step. CI remains the independent merge check.

## Agent compatibility

Maintain one [Agent Skills](https://agentskills.io/specification) folder for each workflow. Keep the review and development instructions independent of the client. The [compatibility guide](COMPATIBILITY.md) covers project instructions, installation, native hooks and test results. The same reviewer folder goes under `.agents/skills/` for Codex and Gemini CLI and `.claude/skills/` for Claude Code. Generate any copies from the same revision and check their contents for drift.

Support three levels independently. The skill works from supplied files and project instructions. The optional CLI discovers checks and records results. Optional host adapters translate events to the shared CLI. An agent without skill discovery can read the Markdown directly. Preserve existing project configuration and keep host-specific syntax outside shared skills.

## Skills

### 1. `bielu-develop` for implementation and bug fixes

Trigger for a request to change code or behavior. Leave explanation, planning and review-only work alone.

1. Read the applicable repository instructions. Identify the expected behavior, a failure case and an existing behavior to preserve. Find the closest analogous implementation, its tests and its consumers.
2. Use the planner when available. Otherwise inspect the diff, project dependencies and existing build tasks to choose checks. Preserve pre-existing changes. Choose the smallest existing extension point that owns the behavior. In the pilot, look for a transformer, options delegate, registered service or shared helper before adding a new public type or editing the generator.
3. For a bug, demonstrate the failure before fixing it when feasible. For a feature, test the observable success and a meaningful boundary. Choose a counterexample that could pass the happy path, such as an inherited attribute, a removed reference or a late response.
4. Implement and run focused checks. Fix failures attributable to the change and rerun the affected checks. Broaden verification if the scope expands. After a repeated identical failure, investigate the cause before retrying.
5. Read the final diff as a consumer. Remove accidental scope, duplicate logic and unnecessary public API. Verify nullability, DI lifetimes, error handling, cancellation and compatibility where touched. Update relevant docs, release notes and API records.
6. Report the behavior delivered, the regression test that proves it, checks run, skips and unresolved risks. Ask only when the missing decision affects the public contract, user-visible semantics, destructive actions or required authorization. Resolve routine choices from the repository.

### 2. `bielu-review` for design checks and review of changes

The [standalone reviewer draft](drafts/bielu-review/SKILL.md) works from local project instructions, source and tests. It has no dependency on the proposed CLI. Keep it as a draft until the evaluations below pass. The [research and linked review threads](REVIEWER-EVIDENCE.md) explain its priorities and stay outside the skill.

**Give feedback before the cost of a change grows.** In a sample of 73 merged PRs from 13 other public repositories, 9 of the 11 PRs where the maintainer opened an inline thread raised duplication or misplaced responsibility. Across all reviewers, mismatches between claims and behavior, lost boundary values and consumer integration gaps each appeared in eight repositories. The sample measures review attention. It cannot establish a defect rate.

| Moment | What to check | What to return |
| --- | --- | --- |
| Before adding a type, service or configuration path | Locate the existing owner. Does a second implementation serve a distinct consumer, policy or lifetime? | Name the owner, a caller and a test that would distinguish two designs. Treat risks as hypotheses. |
| After changing a contract, mapping or provider | Follow one value from entry point to storage, output and read-back. Compare the direct and wrapped paths. | One counterexample, such as a missing value turning into zero or a cached path ignoring new configuration. |
| After changing async work, retries or state | Pause A, let B complete and resume A. Fail partway through a batch. Compare timeout and cancellation. | Identify who owns the result and what is already committed. Include a controlled reproduction when feasible. |
| Before handoff | Find a plausible wrong implementation that would pass the tests. Check the real consumer, generated artifact and every new guarantee in the docs. | Prioritized findings tied to changed lines, evidence, a regression test and remaining verification gaps. |

The development skill should use the relevant prompts silently while implementing a change. Explicit review mode is read-only. Report confirmed defects first, optional simplifications separately and no findings when the change is sound. Require a concrete example and the local contract before calling a difference a bug. A valid independent adapter or documented provider exception is a useful negative control.

**Tools and hooks.** Let `plan` supply changed public surfaces, sibling implementations, callers and related tests when available. Let `status` supply executed checks and gaps. Only a new risk category should prompt another review during development. A hook may point out a changed input or stale check. It cannot decide whether an abstraction is necessary or a claim is true. Do not make review opinions a blocking gate.

**Reuse at work.** The portable unit is the `bielu-review` folder alone. Keep project-specific examples, credentials, review history, repository links and company policies out of it. Use the work project's own instructions, tools and approved environment. Do not assume a package manager, test runner, service framework, CI provider, coverage target or approval to publish a review. Evaluate the draft on a different stack before promoting it to `skills/bielu-review/`.

Validate skill metadata and test routing with realistic prompts, including requests that should activate neither skill. Follow the [skill discovery and distribution guide](https://learn.chatgpt.com/docs/build-skills).

## Tools

Provide one CLI with three commands and a versioned JSON output contract for all clients. The following examples describe the proposed interface.

```sh
bielu-quality plan --base origin/main --json
bielu-quality verify --scope focused
bielu-quality verify --scope pr
bielu-quality status --json
```

### `plan` — determine scope without changing anything

- Resolve the Git root, worktree, revision and base. Prefer an explicit base or the PR's actual base for stacked work. Use a verified default branch as fallback. If the base is unknown, report incomplete scope and offer working-tree checks.
- Distinguish the current task from the entire PR. Use `--begin` to record a local baseline of file hashes when development starts. Plain planning writes nothing. Include staged, unstaged, untracked, deleted and renamed paths. Keep unrelated pre-existing changes out of the agent's edits. Flag overlap in a previously modified file.
- Discover project references, npm workspaces, declared scripts, supported runtimes and CI settings. Select a profile by explicit choice or a tested combination of repository markers. If nothing matches, provide generic Git checks and explain the gap.
- Return each check's reason, inputs, prerequisites and execution cost. Mark checks as focused, PR or infrastructure-dependent. Do not silently omit unknown changes. Treat profile data as configuration and dispatch known commands with argument arrays. Keep discovery read-only even for untrusted checkouts.

### `verify` — run the selected checks

- During development, run the fastest checks relevant to the change. Before PR handoff, run the repository's full required checks, plus relevant integration and packaging checks. Use existing commands so the CLI and CI cannot develop different implementations of the same test.
- Parse per-framework test reports, skipped cases and discovered test counts. Detect zero matches. Surface the first actionable error, exact rerun command and relevant file. Keep detailed logs local. Never change snapshots, lower thresholds, disable diagnostics or rewrite unrelated files to get a pass.
- Record a local result keyed by worktree, base, revision, relevant input contents, tool versions and check configuration. Recheck inputs after execution. Invalidate stale results even when the commit SHA has not changed. Avoid concurrent builds that write to the same bundle or output directory.

### `status` — explain readiness

Report `passed`, `failed`, `skipped`, `blocked`, `stale` or `not-run` per check. Distinguish missing prerequisites from assertion failures. A required check with no executed tests stays unverified. Show focused and PR readiness separately. If GitHub access is available, optionally inspect CI for the current head and expected jobs. A run on a different commit or a run with zero jobs provides no evidence for a code PR.

Example output for a UI edit could read “Vitest passed. Playwright skipped because no browser is installed. Browser behavior remains unverified.” Keep the output short enough for the agent to act on without sending the full log to the maintainer.

## First profile for API Descriptions

Derive rules from the selected checkout. Reuse its [task definitions](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/blob/12e40abb4ee94520ac32efe1b501b62ff0d720d5/mise.toml), [verification scripts](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/tree/12e40abb4ee94520ac32efe1b501b62ff0d720d5/scripts) and [workflow](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/blob/12e40abb4ee94520ac32efe1b501b62ff0d720d5/.github/workflows/buildAndPublishPackage.yml).

| Change | Focused checks | Broader evidence |
| --- | --- | --- |
| Library or public API | Build the owner. Run edited and directly dependent test projects on the declared target frameworks. Check public API analyzer diagnostics and XML docs. | For shared or public changes, include downstream consumers. Track `PublicAPI.Unshipped.txt`, relevant `PACKAGE.md` and examples. Keep shipped baselines release-owned. |
| Generator, attributes or document filters | Exercise generated and reflection providers with the same input. Inspect serialized references after filtering. Test inherited members, escaped keys and removed targets as applicable. | Framework golden tests, official schema conformance and `verify-aot.sh` when applicable. Regenerate golden files only for an intended behavior change. |
| Readers, writers and CLI | Cover JSON/YAML round trips, valid and invalid input, reference targets and cycles. Check stdout, diagnostics and exit codes. | Exercise the packed tool. Use `verify-cli-runtimes.sh` and `verify-build-time-documents.sh` for the paths those scripts actually cover. |
| Scalar or shared frontend | Run the affected workspace's declared typecheck, test and build scripts. For Vue, check formatting and rendered whitespace against the correct base. | Include .NET host or Playwright suites when available. Check packed exports. Follow shared core or graph dependencies into consuming plugins. Test late responses after switching URL or document. |
| Analyzers, MSBuild, packages or templates | Include both analyzers for linked shared sources. Check analyzer release records and package contents. | Use `verify-packages.sh` and `verify-templates.sh` where relevant. Exercise package consumers on the supported runtimes. |
| Documentation and release metadata | Mirror the actual docs-only exception. A new changeset restores full CI. Validate the affected package identifiers and proposed bump. | For code PRs check for a newly added changeset. A chore can use an empty one. Use the shared NuGet entry and relevant npm packages. |

**Resolve two sources of repeated intervention in the pilot.**

1. The original checkout described a 70% changed-code target. At the reviewed main revision, [agent guidance](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/blob/12e40abb4ee94520ac32efe1b501b62ff0d720d5/AGENTS.md#L141) said 85% total and [CI required 91% total](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/blob/12e40abb4ee94520ac32efe1b501b62ff0d720d5/.github/workflows/buildAndPublishPackage.yml#L125). Read the active threshold and flag discrepancies. Only compare a complete, merged coverage report to a total threshold. Show uncovered changed lines separately.
2. The PR checklist mentions changelog updates, while the [release process](https://github.com/bielu/Bielu.AspNetCore.ApiDescriptions/blob/12e40abb4ee94520ac32efe1b501b62ff0d720d5/CONTRIBUTING.md#L198-L221) generates the changelog and version. Prepare a changeset for the user's change. Keep release generation outside the development loop.

Use the explicit solution path for full build, test and format commands. Account for the project's formatting exclusions. Report missing Docker, browser, Bash or native toolchains individually and complete independent checks.

## Optional hooks

Implement host integrations only after the CLI works standalone. In a hook-enabled development session, use `plan --begin` to separate implementation work from unrelated conversation. Close that scope after handoff or cancellation. Use the [host mapping](COMPATIBILITY.md#tools-and-hooks) to translate these phases. Test each adapter separately.

| Phase | Recommended behavior | Limit |
| --- | --- | --- |
| Session start | Provide the detected profile, branch, dirty-state summary and any configuration conflict. Refresh on resume. | Local reads only. Never run builds, fetch remotes or install dependencies. |
| Turn completion | Check the current diff and saved results for an active implementation task. Start advisory. Later, allow one continuation for a missing, stale or fixable focused check. | Skip read-only turns, user-requested stops, unrelated changes and environmental blockers. Respect `stop_hook_active`. Never retry in a loop. |
| After a tool | Add only if pilots show a need for immediate feedback. After edits, flag newly affected consumers or invalidate related checks. | Deduplicate feedback. Recompute from Git at verification time because edits can come through other tools. |
| Before a tool | Consider a narrow reminder for an attempted release-owned edit or accidental golden regeneration. | Prefer diff-based detection. Avoid broad shell matching and automatic permission decisions. |

No mandatory Git hooks in the first release. Avoid running full builds after every edit. A missing or disabled adapter must leave both skills and the CLI usable. Keep state per worktree and task, with no prompt collection or remote telemetry.

Test the standalone workflow in each client before adding hooks. Record discovery, activation, review quality and adapter behavior separately. Use synthetic projects for cross-client testing and keep work code within the organization’s approved environment.

## Delivery order and acceptance tests

Each milestone is independently testable. Avoid creating empty scaffolding for future milestones.

- [ ] **1. Build the read-only planner and `bielu-develop`.** Create a minimal .NET and npm fixture with a reader whose tests live in another project. Add a Git fixture with pre-existing changes, an untracked file, a rename, a deletion and a stacked base. Assert the selected checks and their reasons. Confirm a clean tree and a docs-only change schedule no unnecessary builds. Expose the planner via `node tools/bielu-quality.mjs plan` before adding an installer. A fresh agent should produce a useful plan without maintainer guidance. Include one test where the agent has the skill alone.
- [ ] **2. Add focused verification and status.** Use process fixtures for success, failure, missing tools, zero tests and skipped tests. Change a file after a passing run and verify that status becomes stale. Run on Windows and Linux, including paths with spaces. Test that a focused run cannot claim PR readiness.
- [ ] **3. Add the pilot profile and PR checks.** Verify against a local checkout of API Descriptions. Test the two-framework matrix, API metadata, changeset rules, merged coverage, shared sources and Scalar hosting. For unavailable infrastructure, verify command selection in a dry run and mark execution blocked. Compare the plan to actual CI jobs and record the differences.
- [ ] **4. Evaluate the reviewer draft and both skills together.** This reviewer evaluation can begin before the CLI exists. Hide the fix and labels, replay each broken and clean case in a fresh context, and record correct detections, false alarms and time to first useful feedback. Require a runnable counterexample or precise failing consumer path. Verify that review-only tasks leave files unchanged. Run the same cases in Claude Code, Codex and Gemini CLI where available, tracking unverified clients separately. Test both with and without the CLI before promoting the draft.
- [ ] **5. Pilot hooks and distribution.** Follow the [per-client acceptance checks](COMPATIBILITY.md#acceptance-before-claiming-support) on Windows and Linux. Test simulated events for read-only turns, resumed sessions, dirty worktrees, a stale result and a blocked test. Confirm at most one continuation, no automatic release actions and no duplicate hooks. Verify the installed package in a second repository with different conventions.

### Suggested evaluation cases

| Give the agent this task | Observe this outcome |
| --- | --- |
| Exclude a tag inherited from a base class | Both providers keep the same operations. No dangling reply remains after filtering. |
| Compare two documents with the same local pointer and different schema targets | The CLI flags the change. An unchanged recursive target terminates safely. |
| Add a Data flow view when Pages is unavailable | Data flow is visible and Pages is absent in the hosted browser test. |
| Edit a reader with no matching test project name | The planner selects the model test suite and explains why. |
| Review a correct change or answer a question in a dirty checkout | No invented findings or file edits. The question alone triggers no builds or hook continuations. |

### Paired reviewer evaluations for work projects

Use synthetic local examples. Give the reviewer the same task and vary only the implementation. The agent running the review should not see the expected outcome. Include a stack outside .NET.

| Task | Regression to catch | Correct variant to leave alone |
| --- | --- | --- |
| Review a proposed second settings reader | Two entry points now apply different defaults to a missing value. | A protocol adapter normalizes the input and calls the same policy. |
| Review a client cache | An option change reuses a client belonging to a different account. | An unrelated display label changes, and the shared transport has no account state. |
| Review a paged result test | Only success is asserted. Returning the wrong second page passes. | The test checks the exact second-page IDs and order. |
| Review a three-item write with retries | Retrying the entire batch duplicates the first committed item. | The protocol makes replay idempotent and a test proves the stored result. |
| Review a public guarantee | The documented round trip drops an optional field on one supported path. | That path is explicitly documented as a summary projection with its own tests. |

### Measure whether it saves maintainer time

Run the same tasks with existing repository guidance alone and then with the skills and CLI. Keep the model, starting revision and task wording fixed. Record avoidable maintainer interventions per task, first-pass acceptance, missed regressions, false findings and elapsed verification time. Count product decisions separately from reminders to add tests or fix formatting.

Start with a proposed target of **half as many routine interventions** across ten paired tasks, with no increase in missed regressions and no skipped check reported as passing. Treat this as a pilot target. Keep hooks advisory until the evidence supports enforcement. Add new rules in response to repeated, reproducible failures.
