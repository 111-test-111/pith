# Global memory

Settings → Memory manages notes shared by the user's chats. A user can create a note there or choose Remember from a committed user message or final assistant reply. A saved note may point to its source using the actual SDK entry ID. Source navigation validates the current branch, opens that conversation and focuses the row. A note confirmed by the user remains independently editable when the source is unavailable.

## Storage and policy

`src/main/pi/memory/` runs SQLite in a worker with a profile-local `memory.sqlite`. Title and alias normalization, version checks, note and FTS index writes share one transaction. Notes can have optional search aliases in different languages. The library searches titles, bodies and aliases and supports pagination. One note may be pinned for recall. Settings → Memory shows the database location and opens its parent folder. `AppSettings` owns the global switch. Older per-chat pause records are ignored.

The runtime serves user-admitted primary requests, including those in Plan. It uses proven user prose with attachment and skill expansion boundaries. Search ranks complete titles and aliases before partial keyword matches. A single plain body keyword or one part of a longer alias can support explicit search. Automatic recall requires stronger evidence and waits up to 100 ms for retrieval. Keyword search and automatic recall share an allowance of up to three distinct entries under a 500-token estimate. On the first request of the turn, a pin gets space first, followed by automatic matches. An explicit keyword lookup can add new matches in the remaining allowance. It returns `alreadyShown` IDs for excerpts supplied earlier in the request and a hint to list a page when space runs out. Explicit list pages retain their own bounds and the requested order. Children, scheduled dispatches, auxiliary requests, untrusted project conversations and unattended wakes have no native recall.

The app-owned `pith_memory_search` definition is a direct, read-only model tool. For a specific lookup, the model supplies `query`. Without `query`, it lists a page of excerpts with the pinned memory first and the rest ordered by most recently updated. The zero-based `offset` defaults to 0 and `limit` defaults to 3. A listing can request up to 10 entries, with shorter excerpts on larger pages. Every page includes the library `total` and `nextOffset`, which is null at the end. Pages invalidated by a library change carry a hint to fetch the page again. The tool description tells the model to state the total and the number shown for a partial list. The full library is available in Settings → Memory. GUI actions own all changes.

Within one admitted turn, the initial automatic notes stay beside the user message and a lookup keeps its original result as later calls append. A timeout leaves earlier evidence in place. A projection cut that removes the source of a duplicate rebuilds the affected lookups. The snapshot expires on a new user message, settlement, a branch reset or a library revision change. Forgetting and edits take precedence over prefix reuse. No cross-turn recall is added for unrelated requests.

The tool commits an opaque receipt and entry versions, then the stream overlay fills the live tool result in the request copy. The overlay preserves the call/result pair and puts automatic notes beside the real user prompt as reference data. SDK history and compaction inputs use the original transcript. The existing request budget and trajectory wrappers receive the transformed input. Cache warming skips requests that included memory.

When the selected branch has acquired memories, the context pane shows **From memory** beneath **System prompt**, collapsed by default. On expansion it shows the count and character total above the latest excerpt for each distinct memory, most recently acquired first. The text comes from captured requests (including before compaction), not the current library, and is not copied into the transcript or stored a second time in the trajectory database.

Settings → Tools lists `pith_memory_search` according to the global switch and library availability. The model's access is checked at the session and request boundaries described above.

## Organizing the library

Settings → Memory can organize the full library in the background. Pith first creates a SQLite snapshot in `backup/` beside `memory.sqlite`. A private SDK agent uses the normal chat default model and its default thinking settings. Its tools read the backup in pages, stage rewrites and duplicate merges, and accept the model's Markdown log. The agent context stays in memory, and a usage-only record accounts for its requests.

After the agent settles, the worker compares every saved entry version with the original snapshot. It commits the library, search index and last completion time together. A review that needs no edits still writes a log and updates the completion time. The matching file in `logs/` uses the same UTC timestamp stem as the backup. A conflict or incomplete run preserves the backup and the last successful time. Settings shows the error in the memory page and can open both folders.

## Forgetting and verification

Forgetting removes the row and search index and invalidates cached selection and old receipt references. The next prepared request skips the forgotten content, including in the original chat. Already prepared requests, text independently quoted in the conversation, and existing execution records follow their own lifetimes.

```sh
npm run typecheck && npm run build
npm test -- --no-prepare --strict-skips --suite memory,memory-organization,memory-ui,settings-tabs,context-detail-ui,context-budget,plan-mode,sdk-tool-boundary,rewind-sdk,session-replay,scheduled-tasks,subagents-integration
```

The SDK fixture checks committed sources, global recall, search ranking, the Plan ceiling, simultaneous edits, an in-flight forget and reopen. The desktop fixture exercises the built app with a loopback provider, including saving from the transcript, alias input and search, opening the database folder, global tool status and source navigation.
