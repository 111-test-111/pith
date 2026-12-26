# Conversation history recovery

**Settings → General → Session → Recover conversation details** controls whether Pith can quote historical evidence in a trusted interactive conversation. Profiles without a saved recovery preference, including profiles created before the setting existed, enable **Automatic and search**. A saved off value stays off. The master switch remembers the selected method. This setting leaves the existing [request budget](context-budget-implementation.md), [Pi compaction policy](context-compaction.md) and [codemode](native-mcp-codemode.md) thresholds unchanged.

| Method | Automatic quotes | Model tool |
| --- | --- | --- |
| Off | Disabled | Disabled |
| Automatic only | Small, complete matches | Disabled |
| Search only | Disabled | Available when eligible history is missing |
| Automatic and search | Small, complete matches | Available for gaps |

The combined method covers cases that name a symbol and cases that refer to a previous decision in prose. Automatic only avoids tool round trips but can miss a rule with no matching identifier. Search only leaves the decision to the model. Large attachment references, project context files and global memory have their own controls.

## Sources and lifetime

The [reader](../src/main/pi/read-tool.ts) stamps successful line pages of at least 2,048 UTF-16 units while recovery is enabled and the session is eligible. The receipt records the session and sandbox mode, relative path, file version, line offset, length and text digest. Only actual returned text is eligible. Old unstamped results, byte pages, unread pages, images, shell output, extension output and material filtered inside codemode are unavailable. The app skips paths outside the project, hidden paths, common credential files and text that resembles secrets. These filters cannot detect every secret.

On a primary request the [selector](../src/main/pi/evidence/sources.ts) walks the selected branch. It admits verified paired reads shortened by the ordinary budget or cut by a compaction. It also accepts bounded user-authored prose before the retained boundary using the existing attachment and skill exclusions. Historical user prose is excluded on forked sessions. Edited entries and results whose calls were edited are excluded. Data belongs to one conversation, separate from [global memory](global-memory.md).

A disposable worker builds an in-memory SQLite FTS5 trigram index on demand. It handles short literals separately and quotes user search terms. Index size, line lengths, query results and wait times are bounded. The worker expires after 45 seconds without worker requests. Automatic lookups allow 350 ms when starting the worker and 150 ms when warm. An unavailable or busy query is distinct from a completed miss. A later query can rebuild from session history. There is no second durable index. Original session messages remain intact. The ordinary request trajectory can contain the excerpts sent to the provider. Disabling the feature invalidates pending retrieval and volatile excerpts without deleting previous sessions or request records.

## Request path

- The main process requires an interactive run, trusted project, app-owned reader and, in either search mode, an active app-owned search tool. Plan, children, unattended dispatch, active goals, recovery, image replay and auxiliary model calls cannot expand evidence.
- Pith first budgets the request with the lookup declaration hidden. If an eligible source was omitted, it tries the declaration and excerpts, then budgets again. It discards the additions if the window is unknown, the request no longer fits or the shortened result set changes.
- Automatic quotes require the original question text at the insertion point. Search results expand only at an intact lookup marker. When an extension replaces either in the request, Pith leaves the replacement intact.
- Explicit identifiers, field values, backtick-quoted names, camelCase, snake_case and uppercase constants in the user message can select a small number of complete matching lines. Member accesses match their component names. A backtick-quoted symbol takes precedence over incidental names in the surrounding code. The builder keeps the current task and local code first and appends a delimited untrusted reference block within the same user message on the request copy. It preserves the original content blocks and avoids adding a synthetic user turn. Exact limits count qualifying distinct rows after substring screening. Broad failure questions can retrieve explicit log status fields and severity markers. This filter cannot identify every failure. Automatic selection skips overflows, incomplete indexes and explicit requests for current state. The match includes the original entry and line and, for reads, the path and historical version. A question about the current file still requires a fresh read.
- The model can call `history_search` with a literal query, optional entry ID and offset. Hits are newest-entry first. An unknown entry ID or a path used as a filter yields an explicit incomplete result. A partial index cannot prove absence. The tool is model-only because expansion requires a committed receipt. JSONL stores a lookup receipt, count and omission marker. Older plain success markers become explicit omission markers in request copies. The [runtime](../src/main/pi/evidence/runtime.ts) expands admitted results on the request copy. Recovered text is untrusted reference material and supplies no authorization.
- While the same set of sources remains eligible, up to 32 recent queries share completed and in-flight work. Keys distinguish exact matching, diagnostics, source filters and offsets. Negative results can be reused. Cancelled waiters do not cancel another caller. Each model call still goes through admission and counts towards the per-turn limit.
- The request builder groups lines by entry in message order. Each line appears once per entry. Subsequent groups can use the entry ID to reference a path and version already visible in this request. Later tool results include the count already visible alongside any additional hits and pagination. If the original anchor disappears, the next eligible receipt can supply the line again. Same-path, same-version reads with the same line number and text can share one quote across overlapping pages. Different versions and separate user messages stay distinct. The normal unshortened read output remains untouched.
- Automatic pins stay at their original anchors while source selection remains stable. Up to 24 recent pins are retained. Empty turns do not displace earlier hits. If a split-turn cut removes the question, there is no safe insertion point for automatic text. Eligible searches and earlier committed results remain available. A rejected budget candidate leaves prior results available for a later request.
- The last 12 search receipts live in the current session. After compaction or a resource reload each retained quote must pass scope, entry, path, version, line and text checks against the newly admitted sources. A changed selection invalidates pagination. Unavailable results, including those after closing and reopening a session, carry an explicit omission marker. Branch changes, context edits, approval or permission changes, disabling recovery and disposal invalidate affected data. Bounded eviction can change the prefix. The SDK cache warmer skips expanded requests because it cannot reconstruct that exact input.

## Measurement

The latest captured request in the context pane shows estimated omitted and added tokens, eligible entries, automatically included lines, lookup hits and calls, automatic status, query reuse this turn, repeated lines omitted in the request and lookup time. Local query reuse is independent of provider prefix caching. Added tokens include the declaration and carried excerpts. The estimates count one transformed request. They do not measure avoided provider charges. A lookup may require more requests and a changed prefix can increase fresh input even when total input falls.

[Context statistics](context-statistics-implementation.md) report provider usage and compare serialized prefixes separately. Compute a group hit rate by dividing total cache reads by the sum of fresh input, cache reads and cache writes. Output is excluded. A preserved prefix only establishes that reuse was possible.

## Reproduce

After the [standard build](testing.md), run offline and live suites separately.

```sh
npm test -- --no-prepare --strict-skips --suite context-evidence
npm test -- --no-prepare --strict-skips --suite context-evidence-live
```

The offline suite exercises actual app reads, mode changes, request copies, concurrent worker queries, cancellation, trust, Plan and nested admission, opt-out, reload, branch changes, edits, sensitive-file filters, prefix preservation and hidden patch tests.

The live suite uses a configured direct DeepSeek key and incurs provider usage. Two rounds reverse arm order and regenerate random job references and staging decisions. Each arm receives an isolated PiManager profile, unique synthetic system prefix and one identical five-turn sequence. Fixture setup scripts a real read of a synthetic log and deletes the file. It excludes personal extensions and MCP, disables warming, checks outgoing payloads for host paths and limits tools to the named file and the native search. The provider chooses lookups. Out-of-scope tool attempts are blocked and counted. The model can continue from the denial within the same turn limit.

The full arm has a 65,536-token window. The paired budget arms use a 16,384-token fixture window to trigger Pith shortening. All compacted arms share one real Pi summary and cut per round. All arms use a 1,024-token recent target. Setup turns are excluded. Summary usage is reported once per round outside answer totals. Scores for fact questions require exact JSON, including types, array order and keys. Keep controls, decisions visible in the input or potentially present in summaries, and questions reusing earlier answers separate from independent recovery. The all-task group includes these categories. The full arm measures exposure to the original output and includes no recovery. Set `PI_EVIDENCE_BASELINE` to an earlier compatible Pith worktree with the same isolated fixture helper to add a previous-version arm for each scenario. Use only trusted checkouts because their fixture code runs locally.

Each round also tests a separate five-turn coding conversation under the smaller window. The suite generates random API constraints, checks that each buggy file fails, asks the model for a single JavaScript function body and applies the patch in the temporary project. A fresh QuickJS WASM guest with memory and execution limits and no host bindings runs hidden cases for backoff, pagination, rounding, reuse in a second file and a self-contained interval fix. Every case for a task must pass. This measures bounded code repair. The driver handles file application, so repository navigation and editing tool accuracy are outside its scope.

Set `PI_EVIDENCE_REPEAT_ONLY=1` to run a separate repeated-lookup comparison without compaction. Five turns request six independent random fields from two records, including a joint lookup and a case change. Use the same baseline option for paired comparisons.

## Pith repository comparison

Run the following after the normal build. Set `PI_EVIDENCE_BASELINE` to a trusted snapshot with its own `src/` and `scripts/lib/` to include the pre-change implementation.

```sh
PI_EVIDENCE_REPO=1 npm test -- --no-prepare --strict-skips --suite context-evidence-live
```

The [repository tasks](../scripts/lib/context-repo-tasks.mjs) use temporary copies of three Pith TypeScript files. The fixture reads overlapping ranges of a randomized revision of the shared question protocol, then applies a fixed SDK compaction cut and a value-free summary. Measured prompts contain local code around a mutation with the original declarations and future targets masked. The model returns the missing constant and a repair expression. The driver writes the edits and bundles the actual shared normalizer, record projection and details producer in a restricted in-memory module graph. A fresh QuickJS instance runs hidden behavior tests against the intact variant. Correct edits persist except at sites reserved for later regressions. Failed edits are isolated. The model cannot access the host repository or private sessions. This tests a bounded cross-file repair workflow, without autonomous repository navigation.

Four rounds alternate arm order by default. For a longer paired run set `PI_EVIDENCE_ROUNDS=8`. Bounded failed expressions for this synthetic protocol appear in the test log so a correct value with an incorrect edit can be diagnosed. Every 12-turn session has eight new rules, three follow-ups and one independent control. The recovery score excludes paired turns where any arm saw that declaration earlier. Cached inputs and fresh inputs are both measured. The contextual variant requests the provider's non-thinking mode explicitly. `PI_EVIDENCE_REPO=minimal` reproduces a separate diagnostic with one-line prompts, fresh mutations and the provider's default thinking behavior. Compare arms within a variant only.

Read the suite log for actual tokens, elapsed time, tool choices, first request usage per question, and provider prefix comparisons. Follow-up hit rate uses the opening requests after the first question. Overall hit rate includes cold openings and tool round trips. Removing a cached round trip can lower that rate even when uncached input decreases. Compare fresh, cached and output tokens separately. Elapsed time covers model and tool turns through settlement and excludes the patch verifier. A completed measurement can contain wrong answers. Model selection, response length, cache availability and network conditions can change the result. The reduced tool roster, single provider and randomized data limit generalization.

## Autonomous Pith workflow

The paid POSIX [workspace suite](../scripts/check-context-workspace-live.mjs) sends the model a selected set of current Pith sources with seeded defects. Run it with a configured direct DeepSeek key. Use a trusted local snapshot as the baseline because its PiManager and fixture helpers run locally. Omit the baseline variable to measure the current version alone. The default is four rounds.

```sh
PI_EVIDENCE_BASELINE=/path/to/snapshot PI_WORKSPACE_ROUNDS=8 npm test -- --no-prepare --strict-skips --suite context-workspace-live
```

Each arm starts with a new project, Pi profile and randomized system prefix. Runs alternate version order and rotate which repair opens the conversation. Four user requests exercise two repairs spanning two files each, a background verification and an audit of a random ID at the beginning of the retained log. The model selects searches, reads, edits, tool order, retries and log pages. Both arms use DeepSeek Flash with reasoning enabled. The suite rejects shortened tool results and compaction. The history recovery experiment above uses a different context regime and model configuration. Compare versions within each suite.

For a separate command comparison set `PI_WORKSPACE_COMMANDS=1`. The first two turns run the foreground checks against intact sources and require one command and an exact totals line for each. The same background and audit tasks follow. The guard disables edits throughout this variant. This separates changes in command output from variability in repair attempts.

The [project fixture](../scripts/lib/context-workspace.mjs) copies eight Pith modules. The questions exercise pending receipts, live updates and persisted branch reconstruction. Preview checks exercise extension parsing and routing. The fixture allows six native tools. It limits reads and searches to source paths and edits to the active pair. Managed Bash runs only a local fixed driver with named arguments. The driver compiles against a closed module graph and evaluates edited modules in a memory- and time-bounded QuickJS guest. It compares behavior to intact Pith sources on fresh inputs. The full application and arbitrary shell commands are outside this experiment.

For a repair, `passed` counts a successful independent behavior check. The stricter `correct` also requires grep, a read, reproduction before editing, writes to both target files and a successful verbose check after the last edit. Background and audit success require the combined checks to stay green. Inspect `reported` and `recoveredId` separately to distinguish an earlier broken repair from an incorrect report or missing ID. Report all rounds, then use matched green sessions to examine command costs. Tool choices, model output limits and provider variability can dominate small samples. The test runner reports measurement completion even when model answers fail.
