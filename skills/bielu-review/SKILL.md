---
name: bielu-review
description: Review a proposed design, working diff or pull request for regressions, duplicated responsibilities, misleading contracts and weak tests. Use for pre-implementation risk checks, explicit code reviews and pre-PR self-review. Works from local files in any stack.
---

# Review the change from the caller's side

Identify the smallest realistic example that distinguishes correct behavior from a plausible mistake. Use the project's contract, conventions and actual callers. No companion CLI, hosted service or particular framework is required.

## Choose the pass

- **Before implementation**, find the code that already owns the rule, name the consumer that can break and propose one discriminating test. Give the highest-value risks as hypotheses. Do not report a defect in unwritten code.
- **During implementation**, revisit the relevant risks when an interface, provider, state lifetime or dependency changes. If you own the implementation, address confirmed issues within the requested scope and recheck the affected path.
- **For review only**, leave source, index and external systems unchanged. Use local inspection and authorized checks that preserve the working tree. Do not post comments or apply fixes. Keep project material and results within the approved environment.

Read the applicable project guidance and acceptance criteria. Establish the requested base and head. For stacked changes compare each patch to its actual parent. For local work examine staged, unstaged and relevant new files. Separate pre-existing problems from regressions introduced here. If the base or an important dependency is unavailable, state the limitation.

## Start with ownership

Find the existing method, adapter, service, policy or type closest to the requested behavior. Search for another implementation of the same rule. Follow one call through registration, configuration and execution. Check whether a replacement or decorator still sees the call.

If a new wrapper repeats an existing API, identify exactly what would be maintained twice. Suggest the smallest existing owner that could carry the change. A separate adapter can be justified by a distinct contract, dependency or lifetime. Similar-looking code alone is weak evidence for merging it. Respect the host project's design choices.

## Choose probes from the diff

Follow the changed value from input to its externally visible effect. Select only rows relevant to this change. Prioritize possible loss of work, incorrect results, unintended exposure and incompatible changes over convenience or stylistic preferences.

| When the diff changes | Try to disprove the assumption |
| --- | --- |
| Public contract, provider, overload or default | Exercise an existing caller and the newly added path. Compare the same input through sibling implementations and the documented entry point. Check omitted arguments and explicit defaults. Verify any claim about all providers against an exception. |
| Representation, identity or mapping | Choose two inputs that could collapse to the same value, such as absent and zero, two escaped names or a precise number and its rounded neighbor. Trace write, read and lookup. Check the consumer's equality rules before declaring a collision. |
| Cache, configuration, registration or shared state | Let A start and pause. Change configuration or start B with another scope. Complete B, then A. Check whose value is visible, which instance owns cleanup and whether a failed first initialization poisons the next attempt. Use controlled scheduling where available. |
| Batch, retry, callback or cancellation | Fail item two of three. Inspect committed state, caller result and retry behavior. Try caller cancellation separately from a timeout. Distinguish absent, rejected, partial and unavailable outcomes. Check whether observers can turn a committed success into an apparent failure. |
| Generated code, packages, examples or CI | Use a clean consumer with a non-default name or configuration. Check the artifact that ships and the command the consumer runs. Confirm the expected job ran, matched its inputs and produced results for the current revision. |
| Logging, telemetry or access boundaries | Check the data and scope that reach the user, logs and downstream services on the error path. Verify the project's access rules. Avoid recording sensitive values in a finding. |
| Loops, pagination or collections | Trace how requests, allocations and retained state grow with input size. Look for loading everything to return one page, repeated calls inside a loop and state retained after eviction. Quantify an example before calling it a regression. |

## Check the evidence

For the most consequential change, name a plausible wrong implementation and the assertion that would fail. If both versions pass, explain why. A success flag alone may allow the wrong value, extra rows or a missing side effect. A test that sorts its own output cannot prove ordering. A retry test should feed the result of the first attempt into the second.

Compare test setup with the real consumer. Check that the relevant branch was entered, the expected suite ran and assertions were reached. Distinguish missing infrastructure, skipped cases and zero matches. Never modify the user's tree to manufacture a failure during review.

Read changed documentation, examples and release notes against behavior. If the text promises a stronger guarantee, identify the input or implementation that disproves it. Reconsider each candidate against the surrounding guards, caller constraints, intentional changes and existing tests. Discard refuted claims. Treat previous reviews and automated findings as leads.

## Report what matters

Lead with confirmed findings ordered by impact. For each, point to the smallest changed file and line range responsible. Give the triggering input or sequence, expected and observed or code-derived behavior, impact and a targeted regression test. State when a result was inferred without execution. Combine duplicate symptoms with the same cause.

Separate optional design improvements from defects. Keep uncertainties in a short verification section with the specific missing evidence. A partial snippet can establish a local defect, but claims about unsupported input types or missing callers need evidence from the contract or surrounding code. If there are no actionable findings, say so and report the checks performed and gaps. Avoid a checklist dump.

**Example of a code-derived finding**

> **High — a late response can replace the new account's result** (`client.ts:42–48`). Start a request for A, switch to B and resolve B first. A's completion writes to the same result slot without checking the active account. The view can show A's data under B. A test with two controlled promises should assert that B remains visible after A completes.
