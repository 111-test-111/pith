# Context statistics

The context pane distinguishes three measurements. Cumulative billing comes from SDK session statistics over every file entry, including abandoned branches, summaries, standalone usage and outer tool billing. Reported reasoning and image output are subsets of output. Neither increases the billed total. Only explicitly reported counts contribute to each breakdown, including zero. A missing breakdown stays unknown. Session details, trajectory records, usage trends and the per-turn CSV preserve this distinction. The usage cache version changed to rebuild historical aggregates from the original entries. Cache hit rate divides cache reads by fresh input plus cache reads and writes; generated output is excluded.

Pi supplies the session totals without a local SDK patch. Pith labels the cost as provider-reported only when there is at least one charge record and every billed entry carries that flag. A reported zero qualifies. The live composer caches this flag by session manager, session ID and entry count. A new charge on another branch still invalidates it. Disk snapshots apply the same rule.

During tool loops, Todo uses the existing committed tool results to carry its state. If compaction removes an unfinished list, the request copy of that compaction summary includes the list at the saved boundary. The snapshot remains fixed as later results append, and those results supersede it. Goal guidance is added once with the initiating input of an active Goal run. The pinned SDK patch preserves the position of existing system and tool updates when a legacy `context` hook only appends messages. This lets transports with in-conversation tool updates reuse the previous request through its last stable tool result.

The composer retains SDK live context usage, with an in-flight output estimate and a canonical post-compaction fallback. That fallback replays system content appends, section replacement/deletion and tool removal/addition once, then estimates the remaining projection messages. It does not sum superseded prompts or schemas. The ring is an approximation of current context, not an exact count of a provider payload. The live detail in `session-context.ts` shares one SDK statistics sample between cumulative billing and the ring, and shares the canonical projection with the fallback estimate.

Clicking the composer ring opens a beUI popover. Hovering does nothing. The Context Meter bar and list use the latest captured request or the selected branch projection. Each row shows its share of the model window, with free space calculated from that same estimate. The live readout above it can differ. The rail picker and shortcut still open the full context pane.

Composition has its own estimate total. Its difference from provider usage is shown separately and is never attributed to system text. `context-composition.ts` splits folded system sections, project instruction files, skill descriptions, tool declarations, user/assistant text, visible reasoning, tool-call arguments, tool output, images, summaries and custom messages. It uses the SDK estimate per message and apportions rounding so categories and role buckets share one total. Images retain the SDK fixed estimate; opaque reasoning signatures and base64 size are excluded. Section/tool names are bounded and omitted names retain their tokens in the category total.

## Observed requests

The existing trajectory stream boundary observes every agent request after Plan, image safety, budgeting, extension context handlers and conversion to LLM messages. It retains only bounded composition metadata in main. Auxiliary compaction/tree-summary requests do not replace the last agent request. Retry attempts have separate identities; reported input includes fresh input and cache reads/writes, excluding generated output. Running or zero-usage failed requests leave reported input unknown.

Exact converted content and timestamp matches, consuming duplicate messages once each, preserve summary/custom/shell provenance. Unmatched request user content is labelled as added/edited request content of unknown origin. Replacements are counted once from the actual request, not added on top of their saved originals. This comparison does not claim which extension supplied a change.

Composition estimates describe the transformed SDK request before provider serialization. The recorder also captures the final `onPayload` value; provider serialization, callbacks and provider-specific framing can change that payload. A payload capture flag is evidence of observing the callback, not proof that category estimates equal wire tokens. The provider's reported input and its difference from the estimate remain independent.

For a primary request, the recorder compares the final callback payload with the previous successful request on the same live branch. It hashes model identity, tools, instructions, selected cache and output settings, and ordered `messages`, `input` or `contents` items. Moving ephemeral cache breakpoints on supported content blocks are ignored. Tool arguments remain intact. Deltas, unsupported formats and arrays over 8,192 items are unavailable for comparison. Failures and retries never advance the baseline. Compaction, a new recorder or leaving the recorded branch starts a new baseline.

The pane displays matched items against the previous request count. A changed header reports zero shared items. Input item counts do not measure token overlap. Actual cache reads, writes, fresh input and the per-request hit rate use Pi usage. A stable prefix cannot guarantee a particular provider will retain or serve cached input. The diagnostic adds only counts and a reason to persisted statistics. Digests stay in memory and expire with the baseline.

Metadata persists alongside trajectory records. A dedicated worker query uses the same selected-branch/fork ancestry checks as body inspection, reads no request documents and returns only the latest authorized capture. Rewind excludes off-branch captures in both the live recorder and storage. Ordinary timeline pages omit composition metadata. Older logs without captures explicitly fall back to `buildSessionProjection()`, including compaction checkpoints, summaries, custom messages and context edits. Model/thinking metadata follows the selected branch, while billing keeps all branches.

Sequence-free context metadata includes an independent leaf/request revision so a capture/model/category change refreshes the pane even when usage numbers stay equal or the model window is unknown. Unknown windows retain unknown tokens/percent without hiding billing or request revisions. The pane labels the composition source and request time/model, retains independent current-projection estimates, and rejects stale asynchronous reads when switching sessions.

The pane displays current context and composition before the separate latest-request and cumulative-session sections. Named category entries and detailed estimate explanations are collapsed initially; category totals always remain visible. Instructions/tools and conversation content use independent wide-pane columns with aligned token/share fields. Expansion survives same-session polling and CSS-only resizing, and resets for a different session. See [responsive sidebar panes](sidebar-pane-layout.md) for the layout contract.

## Cache warming

The context tab reads Pi's `cacheWarmingStatus` and configured mode from the current session. It displays a pending decision time, a refresh in progress or a localized inactive reason. Pi may decline a scheduled refresh. Estimated cost and net savings describe one decision when pricing is available. Viewing the tab only reads statistics. It schedules a local refresh near a pending decision because a stop can occur without another receipt.

The warming count and bill include only SDK `usage` entries with kind `cache_warm` across the session file. They already contribute to the session total. Pricing provenance is independent of other calls, a reported zero is preserved, and a missing cost leaves the aggregate unavailable. A disk-only view shows historical charges without a live status. No prompt, raw SDK reason, request credentials or message content is included. The app keeps Pi's existing warming mode, safety windows and extension policies, including the stop for [memory-bearing requests](global-memory.md).

## Settings → Usage

This cross-session view reads a process-owned snapshot independent of the live context pane. At launch the usage worker restores the last valid snapshot for the active agent directory, then scans its session files. A single five-minute timer starts another worker scan when none is running. Failed refreshes leave the last successful snapshot intact, and the compact aggregate is persisted for the next launch. The renderer subscribes at startup and Usage reads memory only; opening the section never starts a scan. A new profile with no snapshot shows a non-blocking empty state until its first background result.

## Verification

```sh
npm run typecheck && npm run build
npm test -- --no-prepare --suite context-detail,context-estimate,context-budget,context-detail-ui,present-trajectory,present-trajectory-ui,session-replay,usage-stats --strict-skips
```

Checks use real offline SDK requests, storage restart and fork/Rewind ancestry, evolving extension transformations, budgeted request copies versus complete history, cache accounting and isolated Electron rendering in all three locales. They do not claim model-tokenizer or live-provider accuracy.
