# Native MCP and codemode

Normal sessions load Pi SDK 1.10.0's native MCP, codemode and tool_search extensions. The desktop loader excludes the historical `pi-mcp-adapter`; global Pi CLI package removal is a separate user configuration change.

## Configuration and discovery

Use `mcpServers` in `<agentDir>/mcp.json` or trusted `<cwd>/.pi/mcp.json`, with stdio `command/args` or streamable HTTP `url/headers`. Native disablement is `enabled:false`. A trusted project can override only `enabled`, `exposure` and `toolExposure` on a same-name global server. The editor writes only the project fields. HTTP OAuth accepts Pi’s `auto`, `dcr` and `cimd` client registration modes. Settings reports compatibility issues without silently dropping unknown fields. Exposure is `codemode` by default, plus `deferred`, `direct` and `hidden`, with per-tool `toolExposure` overrides. The historical `codemode-deferred` alias remains accepted and displays as `codemode`; raw JSON and toggles preserve its original spelling. Both codemode and deferred configs register deferred SDK tool definitions; they differ in which discovery tool the MCP extension activates.

The server form offers `auto` and `2026-07-28` for both stdio and HTTP. Leaving the default untouched preserves an omitted `protocol` as well as an explicit `auto`. The JSON editor also accepts a root `$schema` string. Form edits and server toggles preserve that field.

Server `description`, HTTP `auth:{provider}` and OAuth `clientName` / `authServerMetadataUrl` are supported in both JSON and the visual editor. Provider authentication is global-only and requires HTTPS or loopback HTTP. OAuth metadata URLs have the same transport restriction. Main and renderer share the schema/validation in `shared/mcp.ts`; rejected writes leave the complete file unchanged.

Settings → MCP puts the merged server roster above a searchable integration catalog. The catalog includes the entries covered by OMP GUI Native's MCP directory and Microsoft Work IQ, with example tools and links to official setup guides. Presets install one native entry in the global agent configuration. The manual editor supports full native server definitions, JSON snippets and trusted project scope. The JSON configuration disclosure edits the complete global file with its original path and contents as the save baseline. A stale draft stays available for copying while the newer file is preserved. New entries and renames cannot overwrite an existing entry in the selected file.

The preset form maps callback fields to Pi's `oauth.callbackUrl` and keeps PostgreSQL credentials in DBHub's `DSN` environment variable. Secret inputs accept literal values or a complete `${ENV_VAR}` reference. Pi resolves environment references when it opens the connection. The roster displays only the executable for stdio entries, so command arguments stay in the editor. The Configure dialog shows tool examples and links to the official setup guide. Figma's dialog provides its setup guide for supported clients. Artwork is bundled from the upstream vendors, Simple Icons and LobeHub, with notices in `src/renderer/public/licenses/`.

Default servers connect in the background; the first model request waits only for servers with direct tools, with the SDK's bounded startup wait. Global discovery returns immediately with pending namespaces. Use `await api(name)` for a named namespace or tool while its server connects. Named tool calls wait for their server. Scripts referring to a shared resource helper by name wait for registration before taking the tool snapshot. SDK namespaces normalize `-` to `_`, but Settings keeps original editable names and maps live tools to them. Different config names sharing a normalized namespace are rejected, including across trusted global/project files; colliding raw tool names get distinct SDK hash suffixes.

Settings observes the selected session's native MCP runtime through a version-checked SDK status callback. Connecting, connected, disconnected, failed, sign-in-required and disabled states are independent of registered tools, which may outlive transport disconnect. Servers with no tools still report their connection state. Runtime snapshots are sequence-free, include session identity, and cannot be overwritten by an older loader generation or an in-flight settings read. Other sessions in the same workspace do not contribute connection facts or tools.

Settings offers **Sign in** for HTTP servers using native MCP OAuth. A server with `auth.provider` points to **Settings → Providers** for credential setup instead, including when a trusted project overrides just its exposure. An explicit `Authorization` header also excludes a server from MCP OAuth. Setup in Providers does not itself reconnect an MCP server or reload its session.

For OAuth presets, choose **Configure**, then **Sign in**. The proposed entry and OAuth state stay private to the attempt. Electron opens the system browser, and Pi handles OAuth discovery, PKCE and the loopback callback. After a successful grant, main checks the global target again, saves the credentials and installs the entry. A rejected grant or cancelled attempt leaves the catalog entry available for retry. The standard reload and status push take over after installation, with busy sessions deferring reload to settlement.

Only one Settings sign-in may wait or authorize at a time, with a five-minute deadline for both phases combined. Cancelling, switching sessions or closing Settings ends the attempt. For a configured server, the attempt waits for its current runtime and authorizes the pinned config path and endpoint. A reload during active authorization cancels the attempt. The matching Pi CLI supports `pi mcp login <server>` for terminal workflows.

Inside scripts, `ALL_TOOLS` lists callable nested definitions at script startup. Await `searchTools(query,{limit})`, `describeTool(name)` and `describeNamespace(name)` before inspecting unfamiliar contracts and server instructions. Model-facing `tool_search` instead declares discoverable codemode/deferred tools absent from the current model schema, so its set intentionally differs. A loaded deferred tool survives reload/late registration and a Plan round trip; Plan still excludes it while restricted. Use `"name" in tools` / `"name" in models` for presence checks: accessing a missing member throws with nearby matches.

The app's codemode wrapper uses the SDK's `inlineBudget:0`: resident guidance keeps helpers and the model API reference, while nested tool declarations are queried on demand. Direct tools retain their original descriptions and full JSON parameter schemas, without the SDK-generated duplicate TypeScript input/output declaration. Full output schemas remain in the callable registry; `describeTool(name)` resolves to their complete declaration as a string. Query a few candidates, inspect unfamiliar contracts before calling or reading result fields, and avoid printing the whole catalog. The SDK's `codemode.mode` and MCP exposure settings still apply.

Every new `codemode` call requires `description` and `code`. The model writes a short, nonblank `description` in the conversation language to explain what the script will do or why. The transcript shows `codemode · <description>` and uses `codemode` for older calls without a description. The structured tool input carries raw JavaScript in `code`, including the optional `// @options:` first line.

For large logs or multi-file comparisons, filter inside QuickJS before calling `text()`. Keep matches with their source and line numbers, counts, cursors and failures. Save intermediate results with `store` and `load` when needed. Check `isError` and page through the typed cursors before treating a partial result as complete.

For plain scripts the app supplies Pi's native `max_output_tokens` option with a budget of 1,500 on the execution copy. Pi estimates four characters per token, preserves the start, end and image blocks, and reports the path to the full temporary text or a write failure. A first-line `// @options:` directive passes through unchanged, including Pi's defaults for omitted fields. Use an explicit larger value when the entire text is required. Stored code and tool arguments remain exact. This setting does not enable Codemode or change discovery mode.

Plan excludes codemode and skips its loadout changes. Admitted tools keep their direct declarations and prompt guidance even with `codemode.mode` set to `only`. Reopening a Plan branch restores the last recorded Normal selection of codemode, with the configured default as fallback when the branch started in Plan. Returning to Normal reapplies that selection.

The wrapper clarifies which argument holds the source and keeps Pi's compact runtime guidance and reference-document paths. It adds app discovery and result guidance. Deferred contracts and opaque server instructions enter context only through discovery. `models.generateImages()` uses the registry-owned image model and request-time credentials; forwarded `image(block)` output persists unchanged in the delivered result, and its SDK usage contributes to billing once. Nested model rows carry model identity/status/cost, without image pixels or prompts. Use the [image tool](image-generation.md) for a saved file. Do not repeat the same generation via codemode.

Subagent roles grant individual MCP/resource permissions under the frozen parent ceiling and `codemode` for script access. Plain read-only children avoid loading extension hosts. Historical explicit MCP names containing hyphens must be reselected using current catalog names for new dispatches. Frozen child/scheduled ceilings are never widened by automatic name migration.

### Microsoft Work IQ

Register an organization-owned Microsoft Entra client under **Mobile and desktop applications** with the redirect URI `http://localhost/work-iq/callback`. Have your administrator approve the `WorkIQAgent.Ask` and `WorkIQ.Act` delegated permissions. [Desktop app registration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration) · [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)

In **Settings → MCP**, select **Configure** on the **Work IQ** card. Enter the directory (tenant) ID and application (client) ID from that registration, then choose **Sign in**. Pith opens the system browser for your Microsoft 365 work or school account and uses a loopback callback with PKCE. [Entra loopback redirects](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url#localhost-exceptions)

If Microsoft Entra returns `AADSTS650052` for the Work IQ resource, the organization's Global Administrator must provision the Work IQ service principal and approve access before users can retry. [Enable your tenant for Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq)

After sign-in, the MCP server discovers tools in the context of the signed-in user. `fetch` on `/me/messages` reads Outlook messages, and `do_action` on `/me/sendMail` sends mail. Administrators must enable supported write operations in the Work IQ tenant policy. [Work IQ MCP tool reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) · [Tenant policy](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/policy-governance-mcp)

## Execution boundary

SDK `ctx.executeTool()` passes app Plan admission, child ceilings and Rewind leases via `tool-call-boundary.ts`. Successful nested writes retain exact coverage paths even if the outer script fails. Nested bash receipt waits for the outer committed result. The model can then collect its task ID using a top-level [wait](background-wait.md).

Receipt-dependent app tools (`present`, Todo, ask-user, plan submission, scheduling, Jev and subagent orchestration) are `model-only`. Scripts execute in a fresh sandbox without Node/filesystem/network/timers. Failed scripts do not commit store writes; completed tool effects are not rolled back. Image validation repairs invalid blocks before persistence and historical request copies separately.

## Script results and completeness

Default app read/bash/bash_task/browser/debug definitions advertise outputSchema. Script projection is `{ok,isError,data,content,error?}`; transcript content/details remain the existing presentation. The first-party text reader streams bounded chunks, preserves the SDK’s line selection and returns byte cursors for oversized lines. Installed Normal-mode read overrides retain their own contract; Plan substitutes a trusted definition.

Handle both promise rejection and resolved business failures. `Promise.allSettled` fulfillment alone is not success. Native MCP CallToolResult uses `isError/content/structuredContent`; resource helpers return direct resource payloads, without requiring `ok`. Never parse Error.message as JSON.

| Boundary | Result |
| --- | --- |
| Schema, visibility, Plan/child admission | Reject before handler execution |
| Default read | File/stale-version/paging failures resolve app error envelope; invalid schema can reject |
| Foreground bash | Nonzero exit resolves failure with task/output/exit code; launch/admission may reject |
| bash_task inspection | Successful inspection is ok even when the command failed; bad ownership/ID/paging may reject |
| browser handler | Precheck/service failures resolve envelope; unmet wait is an ok observation with `data.unmet` |
| debug | Known target/stop/local-entry/wait-cursor errors resolve envelope; permission/capability/DAP may reject |
| Native MCP tool | Tool error resolves CallToolResult; protocol/transport can reject |
| MCP resource helpers | Direct payload; empty list is success, lookup/capability/transport failures reject |
| Codemode classifier/image model | Success has `stopReason:'stop'`; provider failures can resolve with `errorMessage`, while malformed arguments and unknown models reject |

A tool helper may await a result, throw on `isError` or `ok:false`, and otherwise return it. Model calls instead check `stopReason`. Catch only failures with an actual recovery path. Forward generated images from `result.output` with `image(block)`; `text(result)` dumps base64 instead of displaying it.

Completion is explicit:

- read: `data.text` excludes notices; continue via 1-based `nextOffset` or UTF-8 `nextByteOffset`, passing `version`, until `eof`. Oversized lines use byte pages. Output remains capped at 50 KiB / line-mode 2000 lines.
- bash: running/stopping is pending even if the launch tool succeeded. Initial wait follows user configuration; later inspection follows task identity.
- bash_task output: recent tail uses UTF-16 cursors, truncated flags gaps, hasMore covers currently available output only.
- bash_task log: persistent 8-MiB prefix uses UTF-8 offsets; eof requires settled command plus retained end, and cannot erase truncation. Complete means whole settled untruncated output. Exit during read rechecks final flushed size.
- browser: use latest active-page snapshot refs; invalid syntax, absent refs and invalidated snapshots have distinct errors. Snapshot window/offset describes one capture, not a frozen page across actions.
- debug: result paths and passive wait semantics are in [debug contracts](debug-implementation.md#action-registry-and-compatibility).

`scripts/prepare-pi-sdk.mjs` applies pinned 1.10.0 patches for native status observation and resource capability diagnostics. The host uses the SDK’s `reachesTools` hook to wait for resource helpers during background registration. Multiple changes to one SDK file are composed before writing. Preparation is idempotent, rejects version/anchor drift, and leaves the SDK as sole MCP owner. Review/remove the patches when upgrading to equivalent upstream behavior.

## Verification

```sh
node scripts/check-native-mcp-codemode.mjs
node scripts/check-codemode-contracts.mjs
node scripts/check-mcp-resource-contracts.mjs
node scripts/check-sdk-tool-boundary.mjs
node scripts/check-mcp-main.mjs
npm test -- --no-prepare --suite mcp-settings --strict-skips
```

The contract suites use real SDK/QuickJS and isolated stdio MCP fixtures. The codemode suite checks direct Plan declarations and read execution across a mode switch, reload and reopen with `codemode.mode` set to `only`. Also run image/Continue, tool-duration, Plan, Rewind and subagent checks when execution boundaries change.
