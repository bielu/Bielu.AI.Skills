# Bielu AI Skills

The portable [development skill](skills/bielu-develop/SKILL.md) guides implementation and verification. The [reviewer skill](skills/bielu-review/SKILL.md) covers design and diff review. See [client compatibility](COMPATIBILITY.md) for skill locations and [the roadmap](PLAN.md) for delivery status.

## Install skills in a project

```sh
node tools/install-skills.mjs --cwd ../consumer --host codex --host claude-code --host gemini-cli
node tools/install-skills.mjs --cwd ../consumer --host codex --host claude-code --host gemini-cli --apply
```

The first command previews the new files. Use `--skill bielu-review` to install only the reviewer. Codex and Gemini share a destination. Existing differing files are reported before installation.

To preview optional native hook configuration, use `node tools/host-hook.mjs config --host codex` with the name of your client. The output identifies the settings file and fragment to merge. Review and trust the hook through the client before enabling it. [Hook behavior and installation](COMPATIBILITY.md#tools-and-hooks)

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

### Machine-local profiles

Keep private checks outside your work and skills repositories. Save a JSON file under `%LOCALAPPDATA%/Bielu.Quality/profiles` on Windows or `$XDG_CONFIG_HOME/bielu-quality/profiles` on Linux and macOS. The Unix fallback is `~/.config/bielu-quality/profiles`. Set `BIELU_QUALITY_PROFILES_DIR` to choose another directory.

```sh
node tools/bielu-quality.mjs plan --cwd ../consumer --profile work
node tools/bielu-quality.mjs verify --cwd ../consumer --profile-file /private/work.json
```

For `--profile work`, the filename is `work.json`. Use the same option for `status`. This example describes a file already present in the intended project and a check to run when relevant sources change.

```json
{
  "schemaVersion": 1,
  "name": "work",
  "requires": ["project-marker.json"],
  "checks": [
    {
      "id": "contract-test",
      "paths": ["src/**"],
      "scope": "focused",
      "reason": "Verify the service contract.",
      "command": ["npm", "run", "test:contract"],
      "test": true
    }
  ]
}
```

Three optional fields adjust the generic plan and its readiness.
- **`generated`:** a top-level list of repository-relative globs, such as `["src/**/Internal/Generated/**"]`. It names tool-generated files, which the generic `git diff --check` then ignores. Hand-written changes in the same diff are still checked.
- **`replaces`:** a list of generic check IDs on a check, such as `["dotnet:test:src/App.Tests/App.Tests.csproj"]`. When that check is selected, it supersedes the named generic checks in every scope, so a CI-style Release test run doesn't duplicate the generic Debug run. Give the replacing check the scope you want the replaced check to have.
- **`prCoverage`:** a top-level object, such as `{ "ignore": ["GitVersion.yml"] }`. It declares that the profile's checks cover the repository's PR requirements, so `verify --scope pr` and `status` can report PR readiness. Without it, a machine-local profile never reports a PR as ready. A path that the generic planner asks you to inspect is resolved when a selected profile check takes it as input, or when it matches `ignore`, which lists files that need no check. Every other inspection item still blocks readiness, as do failed, stale and unrun checks.

In a `replaces` entry, the kind and verb (`dotnet:test`, `npm:lint`, `git:diff`) must match exactly, and the rest can be a glob such as `dotnet:test:**/App.Tests.csproj`. The plan lists each replacement.

Checks add to the generic plan. Each command uses an argument array, an optional repository-relative `cwd` and the selected scope. `test: true` requires a supported test summary. A local profile is selected explicitly and its marker files must be present. The CLI leaves the source profile in place. Commands and reasons can appear in local output and logs, so use environment variables or the project's normal credentials mechanism for secrets.

## Test

```sh
node --test
```
