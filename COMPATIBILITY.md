# Using the same skills across coding agents

**Decision for the first release · 13 December 2026**

Maintain one [Agent Skills](https://agentskills.io/specification) folder per workflow. Ship the same files to each host. Keep discovery paths and optional hooks outside the review instructions. The first targets are Claude Code, Codex and Gemini CLI. This plan concerns coding clients that read local files. Availability in a browser chat, a hosted runner or an enterprise deployment needs a separate check.

## Try the reviewer without installing anything

In an approved environment, point an agent at the [reviewer skill](skills/bielu-review/SKILL.md) and the change. If it cannot open the path, supply the Markdown body as instructions through an approved channel. A suitable prompt is

> Use the attached reviewer instructions to review the current diff against its actual base. Keep the checkout unchanged. Look for behavior that could be wrong despite passing tests. Give the triggering input, impact and location for each finding. State what you could not verify.

This also works as a fallback for an agent without native skill discovery. Give it the relevant diff and context if it has no repository access. A review based only on supplied text must identify that limitation.

## Where a project would install the skill

The source is `skills/bielu-review/` in this repository. Each path below is relative to the **consuming** project's root. Use the same layout for `bielu-develop`.

| Client | Destination | How to check or request it |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/bielu-review/SKILL.md` | Invoke `/bielu-review` with the review request. |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `.agents/skills/bielu-review/SKILL.md` | Find it in `/skills` or mention `$bielu-review` in the CLI. |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `.agents/skills/bielu-review/SKILL.md` | Run `gemini skills list --all`, then ask Gemini to use `bielu-review`. Respect the client's activation prompt. |

Gemini CLI also reads `.gemini/skills/`. Prefer the shared directory and avoid installing the same skill twice for Gemini. For a team using all three, distribute two byte-identical copies from one source, one under `.agents` and one under `.claude`. Copy the complete folder so future relative references work. Copies work on Windows without requiring symlink support.

[GitHub Copilot](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) recognizes both project paths. Check duplicate discovery in mixed installations before claiming support. [Google Antigravity](https://antigravity.google/docs/skills/) also reads the shared path. Include it as a separate test target for teams [migrating from Gemini CLI](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals). Validate each client's behavior independently.

### Packaging rules

- Keep only `name` and `description` in the shared YAML frontmatter. Match the folder name, use lowercase ASCII letters, digits and single internal hyphens, and stay within 64 characters. Put the use case first in a description of 1–1,024 characters. Use UTF-8 and a plain Markdown body.
- Keep commands, tool identifiers, model choices, automatic shell expansion, access grants and event handlers specific to one client out of the shared instructions. Bundle only resources needed by the skill. Do not embed research links, credentials, corporate examples or private paths.
- Build the destination list from the user's selected hosts. For a future installer, preview changes, skip identical files and stop on local modifications. Record source revision and relative file hashes outside the skill. Verify copies in CI and test repeat installation. Avoid modifying global configuration, approval settings or existing project instructions.
- A clean install should support review from files alone. When the optional CLI is unavailable, use the consumer's existing checks where permitted and disclose gaps. Do not require a plugin or MCP server.

### Project instructions are separate

Keep the team's existing source of truth. For new shared guidance, start with `AGENTS.md` when the project permits it.

- [Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md) reads project guidance along the path to the working directory. Check local overrides.
- [Claude Code](https://code.claude.com/docs/en/memory) can read `AGENTS.md` directly from version 2.1.277. Existing Claude instructions and project settings affect what loads. Check the effective instructions before proposing an import.
- [Gemini CLI](https://geminicli.com/docs/cli/gemini-md/) defaults to `GEMINI.md`. A project can import shared instructions there or configure `context.fileName`. Use one route so instructions are not loaded twice.

Test this with a harmless project convention in a synthetic repository. A client can find the skill while missing the project's guidance.

## Tools and hooks

Keep one versioned JSON contract for `bielu-quality plan`, `verify` and `status`. The CLI owns change detection and check results. Give each check a stable ID, scope, reason, status and input fingerprint. Clients can summarize the same data differently. Reserve stdout for JSON in machine mode and stderr for diagnostics. Keep command examples for individual hosts in their adapters.

| Proposed adapter | Project configuration | Session context | Before and after a tool | End of a turn |
| --- | --- | --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/hooks) | `.claude/settings.json` | `SessionStart` | `PreToolUse`, `PostToolUse` | `Stop` |
| [Codex](https://learn.chatgpt.com/docs/hooks) | `.codex/hooks.json` | `SessionStart` | `PreToolUse`, `PostToolUse` | `Stop` |
| [Gemini CLI](https://geminicli.com/docs/hooks/reference/) | [`.gemini/settings.json`](https://geminicli.com/docs/hooks/) | `SessionStart` | `BeforeTool`, `AfterTool` | `AfterAgent` |

Map each native payload into a small local event with a task ID, worktree, phase and retry state. Retain no prompts, transcripts or tool output. Handle missing fields conservatively. Match the client's actual edit tools. Recompute the relevant Git diff at verification time.

Keep adapters opt-in and advisory. Later, for an active implementation with a stale required check, the adapter may request **one** continuation. Claude Code and Codex use a `block` decision with a reason on `Stop`. Gemini CLI uses `deny` with a reason on `AfterAgent`. Never forward one host's response verbatim to another. Honor `stop_hook_active` and an independent per-task limit. If task identity is uncertain, return without retrying. No continuation for review-only work, user interruption, missing infrastructure or disabled hooks.

## Verification record

Local checks used a temporary Windows repository with a space in its name. Both destination folders were present. The source SHA-256 was `906cf0a951512ed95f78cdefe3fec0c0c4b30b3149434b23e5fc5b5db18924d1`.

| Check | Result |
| --- | --- |
| Shared format | Folder matched the name, description was a 260-character string and both copies matched the source byte for byte. |
| Codex CLI 0.177.1 | [App server](https://learn.chatgpt.com/docs/app-server) `skills/list` returned one enabled repository reviewer at the root and from `src/example`. |
| Claude Code 2.1.346 | `claude plugin validate .claude --strict` passed. A separate control with an array description failed. Malformed YAML in another control produced no validation error, so also parse the frontmatter independently. |
| Gemini CLI | No executable found on PATH. Discovery and activation remain unverified. |

The earlier checks above used the reviewer draft. In the subsequent standalone pilot, Codex identified all five seeded regressions and returned no findings on the five correct variants after two caller contracts were clarified and retested. Claude Code reported a subscription billing error. Gemini CLI was unavailable. This was a small, text-only behavioral evaluation.

### Acceptance before claiming support

1. **Discovery** — Test each client alone and all target folders together. Verify the expected source and one usable skill at the root and in a nested package. Test a conflicting local copy, a malformed skill and a repeat install. Record client version, OS and workspace trust.
2. **Activation** — Test a named invocation, an ordinary review request and an unrelated explanation. Record whether the intended workflow ran. Do not count a listing as activation.
3. **Behavior** — Run the [paired reviewer cases](PLAN.md#paired-reviewer-evaluations-for-work-projects) on the same synthetic changes with hooks disabled and the CLI absent. Score correct findings, false alarms, supporting evidence and zero unauthorized edits. Compare outcomes across clients without requiring identical wording.
4. **Optional integration** — Repeat with the CLI, then exercise each adapter with synthetic events for fresh, stale, blocked, interrupted and already-retried tasks. Confirm no changes to permissions, duplicate runs or loops. Report skill and hook support separately.
