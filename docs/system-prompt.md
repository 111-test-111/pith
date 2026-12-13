# Runtime system prompt

Pi owns prompt assembly. The app supplies short `promptSnippet` / `promptGuidelines` on its tools; SDK sections retain the base assistant prompt, active tools, Pi documentation, working directory, user append files, project context and available skills. Tool declarations/schemas are additional model input and are not counted by the system-prompt viewer.

`src/main/pi/prompt-format.ts` uses the public `before_agent_start.systemPromptOptions` hook to compact default resource presentation. Documentation keeps the README/docs/examples roots, topic scope, full-file reading and cross-reference rules. Skills use one JSON row per `[name, description, absolute SKILL.md path]`, preserving all metadata and matching conditions. JSON encoding keeps multiline descriptions and special characters reversible; XML delimiter characters are escaped so metadata cannot close SDK sections. Disabled skills remain absent, and automatic skill guidance still requires an active `read` or `bash` tool.

The formatter runs before the app's Plan instructions. Existing `docs` / `skills` section overrides remain authoritative; custom `SYSTEM.md` and forced full prompts bypass formatting. Discovery, Settings catalogs, skill bodies and explicit skill invocation are unchanged.

Each declared tool supplies its own guidance on authorization, status checks, child isolation, failures or reference safety. The final-answer rule for background work belongs to `wait`. Pending commands and delegated runs supply their concrete targets in tool results. See [waiting for background work](background-wait.md).

The app declares one-shot escalation fields on `edit`, `write`, `bash` and `debug` only when the session can request approval. Permission changes refresh the live SDK registry, including codemode discovery. In Full Access, argument preparation discards stale escalation fields before validating ordinary tool arguments, and execution uses the host directly.

Debug recipes and adapter caveats live in `src/main/debug/usage.ts`. `debug` with `request:{action:"help",topic:"wait"}` returns one action's schemas and guidelines; omitting `topic` lists every action. These details enter context only when requested. Runtime permission checks remain in the action registry, independently of prompt wording.

`src/main/pi/codemode-guidance.ts` keeps the complete JSON parameter schemas and original descriptions of direct tools. Codemode declares required `description` and `code` strings and keeps nested contracts out of the resident description (`inlineBudget:0`). The `searchTools` and `describeTool` helpers discover complete callable input and output contracts on demand. See [native MCP and codemode](native-mcp-codemode.md).

First-party descriptions and parameter hints use concise wording without changing field types, required fields, bounds, enums or execution. Browser guidance retains untrusted-page boundaries, target uniqueness, current refs, snapshot windows, timeout semantics and upload limits. Codemode's introduction identifies `code` as the JavaScript argument. It retains the SDK runtime text and reference paths alongside app guidance on result failures, image forwarding and awaited work.

## Stable tool selection

Settings → General → Session → Tools for new chats sets the default for the next ordinary chat. General keeps all enabled tools. Coding hides the built-in SSH, scheduling, image generation and browser tools. Remote adds SSH to Coding. Browser adds enabled browser tools to Coding. The choice only removes app tool declarations and their nested availability. Third-party extensions and Pi's own model helpers keep their separate policies. Use Plan and sandbox permissions for access control.

Pi records a non-default choice as a private creation entry before the first prompt. Existing files without it keep General. Reopening a draft, reloading resources, switching branches and compacting reuse the chat's choice. A new child inherits its parent's effective ceiling. Independent scheduled sessions retain their own policy. Live service settings and Plan can still narrow or restore the available subset. Neither intent classification nor individual calls change the preset.

Changes to declarations, model, service settings or instructions can start a new provider cache prefix. Ordinary follow-ups with the same loadout append to that prefix. See [request statistics](context-statistics-implementation.md) and [the measured checks](testing.md).

User `SYSTEM.md` / `APPEND_SYSTEM.md`, project instructions, skill descriptions and third-party extensions remain user-owned inputs. This optimization does not truncate them or change their loading settings. Large external inputs can still make a configured prompt much larger than the app baseline.

Settings → Prompt shows the SDK opening, general rules and Pith's default Pi documentation guidance in a read-only preview above the global append editor. The pinned SDK patch exports its section builder so this preview can render without loading a session. The preview uses the same documentation text as the ordinary request formatter.

The right rail's Context pane has a collapsed system prompt section above the statistics. Expanding it reads the latest ordinary provider request's system text, including per-turn extension and Plan overrides. This in-memory snapshot follows the selected branch and is cleared on resource reload and disposal. The viewer uses the SDK base until the next ordinary request. The open viewer follows context revisions and fits docked and fullscreen widths using the same scrollport.

`system-prompt` exercises actual SDK provider requests with an isolated profile: default runtime below 6,500 characters, optional debug/Jev/subagent features below 8,500, preserved append content across reload and on-demand debug help. Separate resource fixtures verify exact metadata round-trips, real skill-file reads, disabled skills, reload, Plan, custom prompts, section overrides and settled viewer parity. Size bounds exclude external skills, extensions and project instructions; fixtures do not claim live-model instruction adherence. Run:

```sh
npm test -- --no-prepare --suite system-prompt,plan-mode,extension-startup,tool-catalog,context-budget,session-replay,settings-tabs,context-detail-ui,window-chrome --strict-skips
```
