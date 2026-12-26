# Request context budgets and image safety

`src/main/pi/context-budget.ts` applies a soft budget to the provider request copy. SDK history, tool output and JSONL remain complete. Normal, child and scheduled sessions use the same wrappers through `PiManager`.

## Limit new input before it enters history

Settings → General → Session → **Reference large text attachments** defaults on. New and edited project messages with the first-party reader send a path, byte size and version for text over 32 KiB, including plain-text `.log` attachments. The version is a short hash of file identity, size and timestamps. Passing it to `read` detects a stale file before the read and the reader checks the path again after reading. This is a reference to a local file, without a stored content snapshot. Reattach a changed file to select the new version. A retry keeps the original block. The model may need extra requests to retrieve text. Disable references for work that depends on the original inline text.

Small text, the disabled setting, projectless chats, child sessions, side questions, saved Goal inputs and unavailable or replaced readers retain the inline path with its 512 KiB text cap. Images keep their existing pipeline. Project instructions, append prompts and other user prose stay intact.

The first-party `read` default is 240 lines or 12 KiB. Prefer a targeted search and explicit `offset` and `limit`. Explicit line limits retain Pi's 2,000-line and 50 KiB ceilings. Large first lines use UTF-8 byte pages. Scripts must follow typed cursors and `eof` as described in [codemode](native-mcp-codemode.md).

New model-facing [command receipts](../src/main/pi/bash-output.ts) keep task identity, status, exit and sandbox information. A successful foreground `bash` receipt shows up to 4,096 UTF-16 units of recent output when the model can call `bash_task` and the retained log is intact. Other cases, including failures and pending launches, keep the ordinary diagnostic tail. Failures and background completion messages identify the command with a preview. `bash_task list` previews commands up to 96 units. `status` returns the command and working directory with up to 768 recent units by default for successful or live commands. Use an explicit `maxChars` or request `output` for a larger tail. Use `log` with a UTF-8 byte offset starting at zero for the retained prefix. A UTF-16 tail cursor cannot serve as a log byte offset.

This projection happens at issuance, even in an uncompressed conversation. Earlier receipts stay unchanged. Typed tool data, task details, log retention and explicit page contents remain available. [Background delivery](background-wait.md) also accounts for the declared tools and log availability.

These choices affect new input only. [Plan revisions](plan-mode-implementation.md) reuse committed results. [Room history](rooms.md) separates the private dialogue limit from the model window.

## Repeated inspection in an uncompressed request

[Inspection pages](../src/main/pi/inspection-pages.ts) format the primary model's copy after the ordinary budget and evidence checks. They apply only within a known budget. Live first-party receipts must still match their original text and have a paired call. Reloaded history, filtered content, errors, images, byte pages and third-party results retain their ordinary form. The tool still executes and checks permissions on every call. No file contents are reused across requests from a disk cache.

- For line pages of at least 512 UTF-16 units, an unchanged range can refer to earlier lines in this same request. Path, file version, line number and text must agree. New lines and continuation instructions remain. Pass `repeat: true` to read the entire page again. Removing an earlier page restores the missing text on the next request.
- Built-in grep groups rows by file. A large search without explicit context keeps the first match in each file and the location of every hit, marking later long match texts after the preview allowance. A second identical search expands that preview. Further repetitions of a fully visible result can point to it. Supply `context: 0` for the original SDK page, subject to its normal match and byte limits. Positive context retains all returned rows.
- The renderer, SDK history, scripts and codemode keep the unmodified tool result. Prompt guidance encourages small searches, batching independent lookups and consulting both the failing assertion and implementation.

## Policy

Input space is the declared model window minus the reply reserve and a 4096-token safety margin. An explicit request `maxTokens` determines the reserve; otherwise it is the smaller of the model reply limit and the SDK's model-specific compaction reserve. Recent context uses the SDK's `keepRecentTokens`. Unknown windows produce diagnostics without shortening.

Token estimates use SDK `estimateTokens`, character/schema estimates and approximate framing. They are heuristic, separate from provider usage and the composer's SDK context approximation. [Context statistics](context-statistics-implementation.md) measures the budgeted request separately from the complete session projection. SDK compaction and overflow recovery remain responsible for requests that cannot fit.

Under pressure, shorten older tool-result text only, in creation order:

- Protect the recent suffix and the current user turn's latest complete tool-call/result batch.
- Preserve users, assistant text/thinking, tool calls, images, ordering, IDs and unmatched results.
- Preserve state-bearing `todo_write`, `submit_plan`, `present`, `scheduled_task` and `wait` results.
- Results over 2048 UTF-16 units retain a bounded head/tail plus an explicit omission marker. Multiple text blocks share the allowance; surrogate pairs are not split.

The inspector's `contextBudget` reports before/after estimates, omitted UTF-16 units and residual overflow. `protected-over-budget` means protected input still exceeds the estimate; no instructions or pairs are silently dropped. Diagnostics are app metadata, never billed usage or a provider payload field.

## Image safety and wrapper order

`src/main/pi/image-safety.ts` validates tool images before new persistence. An undecodable image becomes a bounded text note, preserving other blocks. Historical malformed images are repaired only in the request copy. Text-only models receive text notes instead of image blocks; valid images for image-capable models remain byte-for-byte intact.

Calls flow **Plan → vision bridge → text-only image guard → presentation metadata guard → budget → trajectory → provider**. The [vision bridge](vision-bridge.md) supplies image evidence only for text-only sessions; native image requests pass through unchanged. Install wrappers in the corresponding reverse nesting order and dispose in reverse installation order. Plan instructions and vision evidence count toward overhead before budgeting; trajectory records the actual transformed request. The original tool output remains available independently.

## Composer predictions

The opt-in next-message suggestion is a separate, no-tools completion. It reads the selected SDK projection, keeps compaction and branch summaries, and sizes text for the actual routed model. It does not reuse the primary request or its tool results.

The predictor requests one follow-up, a verbatim answer from earlier user text, or silence. A review can lead to a minimal reproduction, an analysis to a controlled comparison, and a design to an acceptance check. Decisions, missing observations and completed one-off tasks should remain with the user. The app checks literal quotes against the exact projected text sent to the model. It rejects extra candidates, hidden formatting controls, multiline text and new numeric literals in follow-ups. These checks cannot verify every claim. Tab or Right Arrow inserts an editable draft without sending it.

Requests for the same live reply share one completion. Dropping the last caller cancels it. A late result can still contribute usage to its original session. Reopening the same reply and context restores saved text without calling a provider, even if startup selects a different model. The snapshot supplies the preview while a draft hides it, so clearing the draft does not wait on prediction IPC. Missing or stale entries never trigger generation from history.

The profile file `<userData>/composer-predictions.json` keeps up to 128 saved suggestions in plain text and the latest 128 attempt records outside the transcript. An attempt contains a session path digest, reply ID, time, duration and status. It omits conversation text, raw model replies, credentials and provider error details. A `ready` result means validation passed. It does not indicate that the user saw or accepted it. Opting out clears both collections. Deleting a chat removes its records.

For a missing suggestion, check `attempts` by reply ID. The model can decline with `skip`. A mismatched source produces `unverified-quote`, a repeated last message produces `echo`, and malformed output produces `invalid-json` or `invalid-output`. Check provider credentials for `no-auth`, virtual model selection for `routing-error`, and the service for `provider-error` or `timeout`. Navigation or a competing edit can cause `cancelled`. Filter debug messages by `composer-prediction` for temporary session, composer or visibility restrictions that can prevent a request. If the profile cannot be written, the main process warns and the preview remains in memory.

Every chat has a separate unsent draft file, whether text was typed or inserted from a suggestion. It stores text, image bytes (including clipboard images) and file-chip references, not copies of attached documents. Partial changes are coalesced and flushed on quit; clearing or sending removes the consumed draft. Read-only scheduled conversations do not have a writable draft. Disabling suggestions does not remove drafts.

The New Chat landing page reopens the unsubmitted draft for the chosen project, or the separate independent-task draft when there is no project. Switching projects parks the current draft instead of carrying it over. After the first message is committed, the chat is no longer that project's pending landing page.

User text is eligible only when the SDK records that composer prose survived input and template processing with its attachment boundaries intact. The predictor discards the inline file suffix and expanded skill body. It omits unverified legacy or rewritten user text because an expansion can copy a file argument without its surrounding tags. The marker contains no copy of the input and does not alter the primary prompt.

## Verification

```sh
node scripts/check-context-budget.mjs
node scripts/check-image-safety.mjs
node scripts/check-continue.mjs
node scripts/check-plan-mode.mjs
node scripts/check-todos.mjs
node scripts/check-present-trajectory.mjs
node scripts/check-session-replay.mjs
npm test -- --suite composer-prediction,composer-prediction-ui
```

Checks include protected parallel batches, old batches, Todo reminders, Unicode/images, unknown windows, wrapper restoration and real SDK persistence without changing historical output.
