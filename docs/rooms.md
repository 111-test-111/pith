# Chat rooms

Rooms have one public, sequential transcript. Each Bot execution belongs to a room and a member. Settings → Bots stores role instructions, public capability descriptions, default models and thinking levels. The shared role template starts empty. Room-local model and thinking overrides inherit Bot defaults independently when cleared. An override requires an idle member and the current room revision.

Pith seeds one Coordinator per profile. Add it to a room and `@coordinator` when you want it to turn a request into assignments. It consults the room roster, dispatches ready steps, and asks assigned Bots to mention it when reporting. It uses the same handoff budget, permissions and stop controls as other members. Settings → Bots also includes a built-in market for one-click installation of editable roles. An already-installed role is preserved, including the user's edits. A role with a conflicting handle receives an unused handle.

## Market models and capability descriptions

Market roles use an automatic model when the Bot inherits its model. Selection checks available authenticated physical chat models, excludes hidden automatic candidates and prefers published model families by role. The first choices are Codex Astra for Coordinator, Claude Opus for Reviewer, Codex Sol for QA and Code Guide, Claude Sonnet for Documentation, and Claude Opus or DeepSeek Pro for Contrarian. The table in `model-policy.ts` lists secondary choices. If none matches, Pith uses its configured default when available, then another available compatible model. A room override and an explicit Bot model take precedence. Model choice happens before dispatch and a provider error does not repeat a tool-bearing task on another model.

Preset Bot names follow the UI language in the market, settings and rooms until the user renames the installed Bot. Saving other fields keeps the default name. Older presets use the bundled translations to identify names that still follow the language. Transcript authors preserve the name or preset identity used when they spoke.

The market and installed Bot settings use the current UI language for capability descriptions. The corresponding model-visible cards use bundled English descriptions, including for roles installed by earlier versions. Bundled role instructions remain English and user edits stay attached to the Bot.

## Messages and execution

- A human message is visible immediately. Explicit `@handle` and `@all` mentions create a fixed set of destinations. Quoted, code, link and escaped Markdown text does not dispatch. A reply reference supplies context. A Bot can dispatch via structured `room_reply` and stable member IDs. Ordinary reply text and `@` strings inside it are displayed as text.
- Completed public text before a tool call appears as a separate progress bubble while the Bot works. The room prompt asks for concise, meaningful updates with sentence-ending periods. A direct `@handle` in progress can notify a peer once per source run, within the room's handoff budget. Progress does not broadcast. Published bubbles remain readable and quotable after Stop.
- On desktop, the room list can be resized and folded without reloading the conversation. Pith remembers its preferred width. The room composer shares the ordinary session editor and send control, with room mentions, reply references and Stop all.
- The transcript filter starts with all Bots selected and can show any nonempty subset. Human messages and context dividers stay visible. Each room remembers its selection while the app is open.
- The room database commits a message and its queued runs together. Repeated client requests with the same ID return the committed message. One Bot can run per room membership, up to two at once in a room and four across the app. Automatic handoffs share a six-run budget and a depth limit of three. Switching rooms only changes the visible view.
- Individually stopping a Bot cancels its queued runs and aborts its current run and process trees. An explicit human mention or retry re-arms that member. Stop all pauses dispatch and cancels all owned runs and processes in the room. The composer and member panel use the same operation. The stopping state stays visible until cleanup drains. While paused, human messages can still be posted. Resume applies to future requests. On restart, incomplete runs are marked interrupted for explicit retry.

## Context and tools

The room toolbar has three confirmed actions. **Clear context** adds a divider to the public transcript and starts fresh Pi sessions for every Bot on their next activation. Earlier messages stay visible. **Clear chat history** hides existing transcript entries, including older pages, and leaves current work and model context intact. **Reset room** clears both and restores normal dispatch while keeping the room roster, project and Bot configuration. Clearing context or resetting cancels queued runs and stops active work in that room.

The database stores independent message sequence boundaries for the visible transcript and Bot context. A context boundary also fences quotations, evidence and retries from earlier turns. SQLite retains earlier rows for request deduplication, and private traces follow the existing retention limits.

`src/main/pi/rooms/` owns the database and independent Pi sessions. The room database stores the public log and evidence. Each member's temporary request projection has a fixed message watermark per run and attaches the current trigger, quoted message and bounded new history. Initial activation carries the public member cards. Peers' private prompts, tool arguments, output and thinking stay out of that projection. Bot sessions use the ordinary Pi profile, workspace trust, context-file setting, skills, enabled extensions, native MCP and SDK coding tools. Room protocol and role instructions extend the session prompt. Rooms use physical chat models with an app-configured transport. Desktop features that require a normal session's UI, such as Plan approval and interactive Ask User, require their own room integration.

The private history cap covers 72 dialogue messages or about 24,000 characters. Pi estimates visible message blocks, including tool arguments, tool text and an allowance for images. Each activation counts its projected JSON once. System patches, raw image bytes and private result metadata do not consume this allowance. A separate window check includes the current system prompt and tool schemas, projected dialogue, next activation, framing, reply reserve and safety margin. Reaching either limit rebuilds from the bounded public log on the next activation. A fresh session still needs enough room for its required instructions.

The Bot's Pi session reuses a stable prompt and its accepted history until the input budget, model or configuration calls for a new bounded projection. The ordinary `read` tool supports private, paginated file inspection directly and through Codemode. To publish a short excerpt, use `room_read_file` for a project-relative UTF-8 evidence receipt and pass its ID to `room_reply` in the current run. Room commands, read, edit and write use Pith's Full access mode. The attached project supplies their working directory. Each unbound room gets a persistent directory shared by its members. Codemode uses the pinned SDK and the callable room tools.

Room turns can make successive model requests, run verification commands and read files without a fixed call quota. Room commands use the configured shell and command prefix, inherit the application environment and accept an optional runtime timeout. Bots can edit files while their background commands run. The Bash task manager bounds concurrent processes and command history, owns background jobs by run ID and holds task records during result collection. Normal settlement drains detached tasks before publishing. Stopping work preserves edits that have already completed. Room sessions apply the app's provider transport, retries and request timeout.

## Activity updates

The resizable side panel combines member configuration, run status and stop controls. The status badge sits beside the Bot name. A fixed single line holds the last visible activity while the model thinks or waits between tool calls. Command progress, edit targets and Codemode descriptions remain available on hover or focus. Main sends activity changes keyed by room and run, coalescing brief transitions before emitting. Terminal states bypass coalescing. The renderer applies these events to the active run and loads a new snapshot on room changes or reopen. Private thinking, command output and raw tool events stay in the run. Public chat uses the global Markdown renderer.

## Further work

1. Add stable summary checkpoints and searchable public evidence for long rooms. Preserve quotation targets and evaluate prompt-prefix stability against the final provider payload. Measure input tokens, cache reads and completed handoffs together.
2. Add room search, room archive restoration and multi-user sync with server-authenticated members when required. The public message log is the sync boundary. Keep local Pi traces, tool grants and credentials local.

## Verification

Build first, then run `npm test -- --no-prepare --strict-skips --suite rooms,room-runner,room-model-policy,rooms-ui,bot-settings,bash-tasks,codemode-contracts`. The opt-in `rooms-live` suite uses a configured direct DeepSeek key, an isolated profile and synthetic data. It exercises production IPC, evidence handoffs, edits, nested Codemode work and both room Stop controls. It incurs provider usage.
