# What to catch before review

**Research note for the reviewer plan · 13 December 2026**

Start with ownership before writing code. Then select probes based on what changes. The [portable reviewer draft](drafts/bielu-review/SKILL.md) contains the prompts. This research note stays here so work projects can use the reviewer without importing project names, links or assumptions.

## What the maintainer kept asking for

**In 9 of the 11 PRs where `bielu` opened an inline thread, at least one comment concerned redundant code or misplaced responsibility.** Those nine PRs span all six repositories where the account opened a thread in this sample. The useful early question is “Which existing component owns this rule, and what new behavior warrants a second one?”

- [BetterSearch #125](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573716273) questioned coupling the cache to the indexing path. [PersistentQueues #13](https://github.com/bielu/Bielu.PersistentQueues/pull/13#discussion_r3032388483) asked for independent workers. Check who owns each concern and whether existing extension points still work.
- [Entity Framework extensions #1](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106576976) questioned a repository layer duplicating the context. [TDSharp extensions #2](https://github.com/bielu/bielu.tdsharp.extensions/pull/2#discussion_r2822337560) asked to reuse an existing type. Ask what contract the proposed abstraction adds.
- [BetterSearch #73](https://github.com/bielu/bielu.bettersearch/pull/73#discussion_r4542494353) identified an assertion whose setup bypassed the method at issue. [BetterSearch #179](https://github.com/bielu/bielu.bettersearch/pull/179#discussion_r4659398800) pointed out that hit membership alone would miss a discarded boost. Ask which assertion fails if the new behavior disappears.

Treat library preferences as local. A specific DI library, a blanket ban on background tasks or a requirement to merge similar code would overgeneralize these comments. A source of duplicated behavior is a design prompt. It becomes a defect when a reachable path is wrong.

## Recurrence across reviewers

Ranked by number of repositories, then PRs. Each theme counts at most once per PR. A single PR can illustrate several themes. Frequency guides investigation. Severity depends on the actual impact in the current change.

| Theme raised in review | Repos | PRs | Early check |
| --- | ---: | ---: | --- |
| C · Claims and observable behavior differ | 8 | 14 | Find one caller or provider for which the promised guarantee is false. |
| V · Boundary values lose meaning | 8 | 13 | Trace two values that could collapse together through write, read and lookup. |
| B · Consumer build or integration gaps | 8 | 8 | Build or exercise a consumer with a non-default name, overload or delivery path. |
| L · State, concurrency and lifetime mistakes | 6 | 14 | Complete requests in reverse order, retry initialization or dispose during use. |
| S · Repetition or misplaced responsibility | 6 | 10 | Locate the existing owner and identify what would be maintained twice. |
| T · Tests or measurements give weak evidence | 6 | 8 | Name the plausible wrong behavior that still passes the assertion. |
| F · Failures or cancellation handled incorrectly | 4 | 8 | Fail midway and compare committed state, the caller’s result and a retry. |
| P · Cost grows with input or repeated use | 4 | 5 | Count queries, objects retained or items fetched to serve one page. |
| R · Data or permissions cross a trust boundary | 4 | 4 | Trace what reaches each recipient on a failure, including logs. |

### Cross-checks against merged patches

These examples are separate from the thread counts. They show how to turn a concern into a concrete check.

| Merged change | What to try on another project |
| --- | --- |
| [Aspire.Common #3](https://github.com/bielu/Bielu.Aspire.Common/pull/3) centralized settings parsing and separated the name for wiring existing resources. [TDSharp extensions #13](https://github.com/bielu/bielu.tdsharp.extensions/pull/13) reused an existing decorator. | Trace both entry points. Does a caller get the same validation and policy through either path? |
| [PersistentQueues #69](https://github.com/bielu/Bielu.PersistentQueues/pull/69) passed the first retry into the second failure. [PersistentQueues #87](https://github.com/bielu/Bielu.PersistentQueues/pull/87) replaced a benchmark comparison that compared nothing. | Prove the input actually changes and the test distinguishes a regression from a pass. |
| [Orchestrator #36](https://github.com/bielu/bielu.microservices.orchestrator/pull/36) accounted for a library-specific cancellation result while preserving caller cancellation. | Drive a dependency timeout and an explicit caller cancellation separately. Verify side effects as well as exception types. |
| [LangChain.NET #62](https://github.com/bielu/bielu.langchain.net/pull/62) added nullable conformance cases after a compiler path converted null to a number. | Exercise missing, zero and null values across real serialization or compilation boundaries. |
| [GitHub Actions templates #10](https://github.com/bielu/bielu.GithubActions.Templates/pull/10) broadened coverage discovery. [GitHub Actions templates #12](https://github.com/bielu/bielu.GithubActions.Templates/pull/12) unpacked the published package metadata too. | Verify which reports reached the aggregate and that the artifact actually contains the version referred to by its consumer. |
| [PersistentQueues #83](https://github.com/bielu/Bielu.PersistentQueues/pull/83) documented an ignored argument and deprecated a no-op public method. | Read the published API from a caller’s perspective. Check whether a method promising a change has an observable effect. |

## Method and limits

I selected 73 merged PRs across 13 public Bielu projects beyond API Descriptions. The sample mixes recent changes with earlier feature work, tests, provider changes and release tooling. It is deliberately varied and non-random. BetterSearch contributes 10 of the 30 PRs with inline discussion. Three large PRs contribute 122 of the 252 threads. Weighting by repository and PR reduces this imbalance.

I read the opening concern in each inline thread, included resolved and outdated threads and checked replies for context. The author breakdown is 47 from `bielu`, 114 from Copilot, 74 from CodeRabbit and 17 from Tessl. The other 43 PRs had no inline threads returned. A PR without inline comments may still have review summaries, issues or follow-up fixes. No conclusion about its quality follows from silence.

I manually grouped reported concerns, keeping a representative thread per PR and theme. These are observations about review attention. The counts do not measure verified defects, acceptance of a suggestion or the probability of a bug at work. For example, a reviewer [withdrew a suggestion about an apparently unreachable catch](https://github.com/bielu/bielu.bettersearch/pull/179#discussion_r4659398805) after checking numeric edge cases. That suggestion is excluded. Test the claim before flagging it.

### Coding guide

- **C** — A guarantee, example, comment or name contradicts behavior. Include omitted exceptions, exclude spelling or missing comments alone.
- **V** — Inputs collide, a conversion drops information, a default is inherited incorrectly or a boundary value takes the wrong path.
- **B** — A concrete call, generated output, provider or build job is described as ambiguous, incomplete or unusable. Exclude speculative changes to future dependencies.
- **L** — Concerns about ownership of concurrent work, stale caches, cross-client state, in-flight cancellation or disposal.
- **S** — A concrete owner already exists, the same policy is repeated, or a concern is mixed into the wrong layer. Exclude style alone.
- **T** — The changed behavior is unexercised or a test, fixture, skip condition or benchmark fails to distinguish the intended result.
- **F** — A failed, partial or cancelled operation is misreported, prevents recovery or corrupts prior work.
- **P** — Unbounded collection, repeated work or excessive retrieval is tied to a concrete path.
- **R** — A specific change raises a privacy, access or authority concern. Historical comments are leads that need independent verification.

### Audit trail

Each letter links to a representative thread. A star marks a linked comment by `bielu`. The two middle columns count all thread starters and those by `bielu`, respectively. A dash means the discussion fell outside the nine grouped themes.

| Pull request | All | Maintainer | Themes |
| --- | ---: | ---: | --- |
| [bielu.bettersearch #182](https://github.com/bielu/bielu.bettersearch/pull/182) | 1 | 0 | [C](https://github.com/bielu/bielu.bettersearch/pull/182#discussion_r4659680334) |
| [bielu.bettersearch #181](https://github.com/bielu/bielu.bettersearch/pull/181) | 4 | 3 | [C★](https://github.com/bielu/bielu.bettersearch/pull/181#discussion_r4659593017) · [V★](https://github.com/bielu/bielu.bettersearch/pull/181#discussion_r4659593028) · [S★](https://github.com/bielu/bielu.bettersearch/pull/181#discussion_r4659593033) |
| [bielu.bettersearch #179](https://github.com/bielu/bielu.bettersearch/pull/179) | 8 | 7 | [V★](https://github.com/bielu/bielu.bettersearch/pull/179#discussion_r4659398791) · [S★](https://github.com/bielu/bielu.bettersearch/pull/179#discussion_r4659398797) · [T★](https://github.com/bielu/bielu.bettersearch/pull/179#discussion_r4659398800) |
| [bielu.bettersearch #177](https://github.com/bielu/bielu.bettersearch/pull/177) | 1 | 0 | [C](https://github.com/bielu/bielu.bettersearch/pull/177#discussion_r4578644045) |
| [bielu.bettersearch #174](https://github.com/bielu/bielu.bettersearch/pull/174) | 1 | 0 | [L](https://github.com/bielu/bielu.bettersearch/pull/174#discussion_r4576186970) |
| [bielu.bettersearch #157](https://github.com/bielu/bielu.bettersearch/pull/157) | 2 | 0 | [V](https://github.com/bielu/bielu.bettersearch/pull/157#discussion_r4575506723) · [L](https://github.com/bielu/bielu.bettersearch/pull/157#discussion_r4575506717) · [F](https://github.com/bielu/bielu.bettersearch/pull/157#discussion_r4575506717) |
| [bielu.bettersearch #143](https://github.com/bielu/bielu.bettersearch/pull/143) | 2 | 0 | [C](https://github.com/bielu/bielu.bettersearch/pull/143#discussion_r4573907573) · [L](https://github.com/bielu/bielu.bettersearch/pull/143#discussion_r4573907573) · [F](https://github.com/bielu/bielu.bettersearch/pull/143#discussion_r4573907567) |
| [bielu.bettersearch #125](https://github.com/bielu/bielu.bettersearch/pull/125) | 9 | 4 | [C](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573623912) · [V](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573623900) · [L](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573623903) · [S★](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573716273) · [F](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573623907) · [P](https://github.com/bielu/bielu.bettersearch/pull/125#discussion_r4573623911) |
| [bielu.bettersearch #73](https://github.com/bielu/bielu.bettersearch/pull/73) | 6 | 5 | [V★](https://github.com/bielu/bielu.bettersearch/pull/73#discussion_r4542494348) · [L★](https://github.com/bielu/bielu.bettersearch/pull/73#discussion_r4542494338) · [T★](https://github.com/bielu/bielu.bettersearch/pull/73#discussion_r4542494353) · [F★](https://github.com/bielu/bielu.bettersearch/pull/73#discussion_r4542494344) |
| [bielu.bettersearch #36](https://github.com/bielu/bielu.bettersearch/pull/36) | 2 | 0 | [C](https://github.com/bielu/bielu.bettersearch/pull/36#discussion_r4503968572) · [F](https://github.com/bielu/bielu.bettersearch/pull/36#discussion_r4503968572) · [P](https://github.com/bielu/bielu.bettersearch/pull/36#discussion_r4503968569) |
| [Bielu.PersistentQueues #51](https://github.com/bielu/Bielu.PersistentQueues/pull/51) | 2 | 0 | [L](https://github.com/bielu/Bielu.PersistentQueues/pull/51#discussion_r3523023653) |
| [Bielu.PersistentQueues #26](https://github.com/bielu/Bielu.PersistentQueues/pull/26) | 34 | 0 | [C](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069621452) · [V](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069621430) · [B](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069532238) · [L](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069583187) · [T](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069704316) · [F](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069532254) · [P](https://github.com/bielu/Bielu.PersistentQueues/pull/26#discussion_r3069551771) |
| [Bielu.PersistentQueues #18](https://github.com/bielu/Bielu.PersistentQueues/pull/18) | 5 | 5 | [S★](https://github.com/bielu/Bielu.PersistentQueues/pull/18#discussion_r3036052900) |
| [Bielu.PersistentQueues #13](https://github.com/bielu/Bielu.PersistentQueues/pull/13) | 5 | 5 | [L★](https://github.com/bielu/Bielu.PersistentQueues/pull/13#discussion_r3032386791) · [S★](https://github.com/bielu/Bielu.PersistentQueues/pull/13#discussion_r3032388483) |
| [Bielu.PersistentQueues #9](https://github.com/bielu/Bielu.PersistentQueues/pull/9) | 1 | 1 | — |
| [bielu.microservices.orchestrator #8](https://github.com/bielu/bielu.microservices.orchestrator/pull/8) | 6 | 0 | [C](https://github.com/bielu/bielu.microservices.orchestrator/pull/8#discussion_r3069259791) · [V](https://github.com/bielu/bielu.microservices.orchestrator/pull/8#discussion_r3069259779) · [L](https://github.com/bielu/bielu.microservices.orchestrator/pull/8#discussion_r3069259774) · [F](https://github.com/bielu/bielu.microservices.orchestrator/pull/8#discussion_r3069259784) |
| [bielu.microservices.orchestrator #1](https://github.com/bielu/bielu.microservices.orchestrator/pull/1) | 8 | 8 | [B★](https://github.com/bielu/bielu.microservices.orchestrator/pull/1#discussion_r3036608570) · [S★](https://github.com/bielu/bielu.microservices.orchestrator/pull/1#discussion_r3036608145) |
| [bielu.staticcode.analyzers #15](https://github.com/bielu/bielu.staticcode.analyzers/pull/15) | 5 | 0 | [V](https://github.com/bielu/bielu.staticcode.analyzers/pull/15#discussion_r3081806857) · [B](https://github.com/bielu/bielu.staticcode.analyzers/pull/15#discussion_r3081806857) |
| [bielu.staticcode.analyzers #13](https://github.com/bielu/bielu.staticcode.analyzers/pull/13) | 7 | 0 | [V](https://github.com/bielu/bielu.staticcode.analyzers/pull/13#discussion_r3069267233) · [T](https://github.com/bielu/bielu.staticcode.analyzers/pull/13#discussion_r3069267254) · [P](https://github.com/bielu/bielu.staticcode.analyzers/pull/13#discussion_r3069267225) |
| [bielu.aspnetcore.identity #1](https://github.com/bielu/bielu.aspnetcore.identity/pull/1) | 51 | 0 | [C](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105347935) · [V](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105347973) · [B](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105477857) · [L](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105347966) · [T](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3104636414) · [F](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105477862) · [P](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105380811) · [R](https://github.com/bielu/bielu.aspnetcore.identity/pull/1#discussion_r3105347902) |
| [bielu.entityframework.extensions #3](https://github.com/bielu/bielu.entityframework.extensions/pull/3) | 1 | 0 | — |
| [bielu.entityframework.extensions #2](https://github.com/bielu/bielu.entityframework.extensions/pull/2) | 8 | 0 | [C](https://github.com/bielu/bielu.entityframework.extensions/pull/2#discussion_r3106748824) · [B](https://github.com/bielu/bielu.entityframework.extensions/pull/2#discussion_r3106748853) · [L](https://github.com/bielu/bielu.entityframework.extensions/pull/2#discussion_r3106748849) · [T](https://github.com/bielu/bielu.entityframework.extensions/pull/2#discussion_r3106748820) |
| [bielu.entityframework.extensions #1](https://github.com/bielu/bielu.entityframework.extensions/pull/1) | 37 | 5 | [C](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106656330) · [V](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106656380) · [L](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106659568) · [S★](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106576976) · [T](https://github.com/bielu/bielu.entityframework.extensions/pull/1#discussion_r3106659586) |
| [Bielu.Aspire.Common #4](https://github.com/bielu/Bielu.Aspire.Common/pull/4) | 3 | 0 | [R](https://github.com/bielu/Bielu.Aspire.Common/pull/4#discussion_r3098248972) |
| [Bielu.Aspire.Common #2](https://github.com/bielu/Bielu.Aspire.Common/pull/2) | 4 | 2 | [C](https://github.com/bielu/Bielu.Aspire.Common/pull/2#discussion_r3096058863) · [S★](https://github.com/bielu/Bielu.Aspire.Common/pull/2#discussion_r3095901651) |
| [bielu.GithubActions.Templates #5](https://github.com/bielu/bielu.GithubActions.Templates/pull/5) | 5 | 0 | [V](https://github.com/bielu/bielu.GithubActions.Templates/pull/5#discussion_r3740228990) · [B](https://github.com/bielu/bielu.GithubActions.Templates/pull/5#discussion_r3740228987) · [R](https://github.com/bielu/bielu.GithubActions.Templates/pull/5#discussion_r3740228989) |
| [bielu.tdsharp.extensions #13](https://github.com/bielu/bielu.tdsharp.extensions/pull/13) | 6 | 0 | [L](https://github.com/bielu/bielu.tdsharp.extensions/pull/13#discussion_r3085639475) · [S](https://github.com/bielu/bielu.tdsharp.extensions/pull/13#discussion_r3085639536) |
| [bielu.tdsharp.extensions #12](https://github.com/bielu/bielu.tdsharp.extensions/pull/12) | 4 | 0 | [C](https://github.com/bielu/bielu.tdsharp.extensions/pull/12#discussion_r3073293408) · [B](https://github.com/bielu/bielu.tdsharp.extensions/pull/12#discussion_r3073293361) · [L](https://github.com/bielu/bielu.tdsharp.extensions/pull/12#discussion_r3073293439) · [T](https://github.com/bielu/bielu.tdsharp.extensions/pull/12#discussion_r3073293466) |
| [bielu.tdsharp.extensions #2](https://github.com/bielu/bielu.tdsharp.extensions/pull/2) | 2 | 2 | [S★](https://github.com/bielu/bielu.tdsharp.extensions/pull/2#discussion_r2822337560) |
| [bielu.dotnet.templates #1](https://github.com/bielu/bielu.dotnet.templates/pull/1) | 22 | 0 | [C](https://github.com/bielu/bielu.dotnet.templates/pull/1#discussion_r3070071504) · [V](https://github.com/bielu/bielu.dotnet.templates/pull/1#discussion_r3070071435) · [B](https://github.com/bielu/bielu.dotnet.templates/pull/1#discussion_r3070071472) · [R](https://github.com/bielu/bielu.dotnet.templates/pull/1#discussion_r3070071440) |

### Full sample

- [bielu.bettersearch](https://github.com/bielu/bielu.bettersearch) — #182, #181, #179, #177, #174, #157, #143, #125, #73, #36
- [Bielu.PersistentQueues](https://github.com/bielu/Bielu.PersistentQueues) — #90, #88, #87, #86, #85, #83, #69, #51, #26, #18, #13, #9
- [bielu.microservices.orchestrator](https://github.com/bielu/bielu.microservices.orchestrator) — #37, #36, #35, #33, #32, #8, #7, #6, #5, #2, #1
- [bielu.staticcode.analyzers](https://github.com/bielu/bielu.staticcode.analyzers) — #15, #13, #1
- [bielu.aspnetcore.identity](https://github.com/bielu/bielu.aspnetcore.identity) — #1
- [bielu.entityframework.extensions](https://github.com/bielu/bielu.entityframework.extensions) — #3, #2, #1
- [Bielu.Aspire.Common](https://github.com/bielu/Bielu.Aspire.Common) — #4, #3, #2
- [bielu.GithubActions.Templates](https://github.com/bielu/bielu.GithubActions.Templates) — #12, #11, #10, #9, #8, #5, #3, #1
- [bielu.tdsharp.extensions](https://github.com/bielu/bielu.tdsharp.extensions) — #13, #12, #11, #10, #9, #7, #2
- [bielu.dotnet.templates](https://github.com/bielu/bielu.dotnet.templates) — #1
- [Bielu.Common.Libraries](https://github.com/bielu/Bielu.Common.Libraries) — #1
- [bielu.langchain.net](https://github.com/bielu/bielu.langchain.net) — #63, #62, #61, #60, #59, #35, #34, #32, #28, #26, #25, #5
- [Bielu.EcoSystem](https://github.com/bielu/Bielu.EcoSystem) — #1

Reassess the ranking on each work project's own approved examples. Keep those examples, identifiers and review histories within that project. Evaluate the generic questions with synthetic pairs of broken and correct changes before adding any automated warnings.
