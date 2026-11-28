/** Version-checked, idempotent upstream compatibility patches. Never silently
 * apply a text patch to a different SDK release. Remove after upstream fixes. */
import { readFile, writeFile } from 'node:fs/promises'
import { findPackageJSON } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const mcpSignInDeclaration = (pinTarget) => `import type { McpOAuthCredentialStore, McpSignInPrompt } from "./oauth.ts";
export type McpSignInHandler = (name: string, prompt: McpSignInPrompt, signal: AbortSignal${pinTarget ? ', expectedTarget?: { sourcePath: string; url: string }' : ''}) =>
    Promise<"connected" | "cancelled" | "unavailable" | "failed" | "reconnect-failed">;`

const mcpSessionStart = (pinTarget) => `            servers = [...loaded.servers.map((entry) => ({ entry })), ...registered.servers];
            // local patch (pi-app): use the selected runtime's own challenge, auth store and transport.
            options.onSignInHandler?.((name, prompt, cancel${pinTarget ? ', expectedTarget' : ''}) => track((async () => {
                const signInSignal = AbortSignal.any([signal, cancel]);
                const server = findServer(name);
                if (signInSignal.aborted)
                    return "cancelled";
                if (!server || server.entry.scope === "extension" || !isEnabled(server))
                    return "unavailable";
${pinTarget ? `                if (expectedTarget && (server.entry.source !== expectedTarget.sourcePath ||
                    server.entry.config.url !== expectedTarget.url))
                    return "unavailable";
` : ''}                await waitForServers([server], signInSignal);
                if (signInSignal.aborted)
                    return "cancelled";
                if (!usesOAuth(server))
                    return "unavailable";
                let authorized = false;
                const failure = await signIn(server, prompt, signInSignal, () => { authorized = true; });
                if (signInSignal.aborted)
                    return "cancelled";
                if (!failure)
                    ensureDiscoveryActive(ctx);
                emitChange();
                return !failure ? "connected" : authorized ? "reconnect-failed" : "failed";
            })()));
            emitChange();`

const restoreQueuedInput = `    // local patch (pi-app): queue surgery restores inputs already accepted by
    // extension input hooks. Both queue insertions must finish before the loop can drain.
    restoreQueuedInput(behavior, text, images) {
        return behavior === "steer" ? this._queueSteer(text, images) : this._queueFollowUp(text, images);
    }`

const patches = [
  ['dist/index.js',
    'export { DefaultResourceLoader, loadProjectContextFiles } from "./core/resource-loader.js";',
    `export { DefaultResourceLoader, loadProjectContextFiles } from "./core/resource-loader.js";
// local patch (pi-app): render built-in prompt sections without a session or loader.
export { buildSystemPromptSections } from "./core/system-prompt.js";`],
  ['dist/index.d.ts',
    'export { DefaultResourceLoader, loadProjectContextFiles } from "./core/resource-loader.ts";',
    `export { DefaultResourceLoader, loadProjectContextFiles } from "./core/resource-loader.ts";
export { buildSystemPromptSections } from "./core/system-prompt.ts";`],
  ['dist/core/extensions/runner.js',
    ` * prefix. A changed one gets the replayed prompt sections and tool declarations as one
 * leading system message, so pruning, windowing, or slicing from a compaction summary
 * cannot drop them.
 */
function restoreSystemMessages(current, visible, returned) {
    if (sameMessages(returned, visible))
        return current;
    const head = getCurrentSystemMessage(current);`,
    ` * prefix. A structural change gets the replayed prompt sections and tool declarations as
 * one leading system message, so pruning, windowing, or slicing cannot drop them.
 */
function restoreSystemMessages(current, visible, returned) {
    if (sameMessages(returned, visible))
        return current;
    // local patch (pi-app): an append leaves every system anchor in its original position.
    if (returned.length > visible.length && visible.every((message, index) => returned[index] === message))
        return [...current, ...returned.slice(visible.length)];
    const head = getCurrentSystemMessage(current);`],
  ['dist/core/agent-session.js',
    '    async compact(customInstructions) {\n        await this.abort();\n        this._compactionAbortController = new AbortController();',
    `    async compact(customInstructions) {
        await this.abort();
        return this.compactAtBoundary(customInstructions);
    }
    /** local patch (pi-app): the host awaits this only at a completed tool/result
     * boundary or while idle. Preserve manual hooks/events without aborting the run. */
    async compactAtBoundary(customInstructions) {
        this._compactionAbortController = new AbortController();`],
  ['dist/core/agent-session.js', '        onStarted?.();',
    `        try { onStarted?.(); }
        catch (error) {
            // local patch (pi-app): a host admission veto after preflight owns no active run.
            this._isAgentRunActive = false;
            this._resolveIdleWaitIfIdle();
            throw error;
        }`],
  ['dist/core/agent-session.d.ts',
    '    compact(customInstructions?: string): Promise<CompactionResult>;',
    `    compact(customInstructions?: string): Promise<CompactionResult>;
    /** local patch (pi-app): compact without abort; caller must own an idle or awaited completed-turn boundary. */
    compactAtBoundary(customInstructions?: string): Promise<CompactionResult>;`],
  ['dist/core/agent-session.js',
    '    async _queueSteer(text, images) {',
    `${restoreQueuedInput}\n    _queueSteer(text, images, pithComposerPredictionProse) {`,
    `${restoreQueuedInput}\n    _queueSteer(text, images) {`],
  ['dist/core/agent-session.js', '    async _queueFollowUp(text, images) {',
    '    _queueFollowUp(text, images, pithComposerPredictionProse) {', '    _queueFollowUp(text, images) {'],
  ['dist/core/agent-session.d.ts', '    private _queueSteer;',
    '    restoreQueuedInput(behavior: "steer" | "followUp", text: string, images?: ImageContent[]): void;\n    private _queueSteer;'],
  ['dist/core/agent-session.d.ts', 'export interface PromptOptions {',
    `export interface PromptOptions {
    /** local patch (pi-app): mark composer input whose text survives input hooks and template expansion unchanged. */
    trackComposerPredictionProse?: boolean;`],
  ['dist/core/agent-session.js',
    `        let expandedText = currentText;
        if (expandPromptTemplates) {
            expandedText = this._expandSkillCommand(expandedText);
            expandedText = expandPromptTemplate(expandedText, [...this.promptTemplates]);
        }`,
    `        const skillExpandedText = expandPromptTemplates ? this._expandSkillCommand(currentText) : currentText;
        const expandedText = expandPromptTemplates ? expandPromptTemplate(skillExpandedText, [...this.promptTemplates]) : skillExpandedText;
        // local patch (pi-app): only a known skill wrapper may change the composer text.
        const pithComposerPredictionProse = options?.trackComposerPredictionProse === true &&
            currentText === text && expandedText === skillExpandedText;`],
  ['dist/core/agent-session.js',
    `                await this._queueFollowUp(expandedText, currentImages);
            }
            else {
                await this._queueSteer(expandedText, currentImages);`,
    `                await this._queueFollowUp(expandedText, currentImages, pithComposerPredictionProse);
            }
            else {
                await this._queueSteer(expandedText, currentImages, pithComposerPredictionProse);`],
  ['dist/core/agent-session.js',
    '        return { messageType: "user", prompt: expandedText, images: currentImages };',
    `        const trigger = { messageType: "user", prompt: expandedText, images: currentImages };
        // The internal marker is not part of the before_agent_start event's trigger spread.
        if (pithComposerPredictionProse)
            Object.defineProperty(trigger, "pithComposerPredictionProse", { value: true });
        return trigger;`],
  ['dist/core/agent-session.js', 'import { readFileSync } from "node:fs";',
    `import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";`],
  ['dist/core/agent-session.js', 'const runtimeStreamFunctions = new WeakMap();',
    `const runtimeStreamFunctions = new WeakMap();
// local patch (pi-app): keep only a digest until the actual SDK user message is persisted.
const composerProseDigests = new WeakMap();
function composerProseDigest(message) {
    if (message.role !== "user" || !Array.isArray(message.content))
        return undefined;
    const [first, ...rest] = message.content;
    if (first?.type !== "text" || typeof first.text !== "string" || rest.some((block) => block?.type !== "image"))
        return undefined;
    return createHash("sha256").update(first.text, "utf16le").digest("hex");
}`],
  ['dist/core/agent-session.js',
    `            messages.push({
                role: "user",
                content: [{ type: "text", text }, ...normalized.images],
                timestamp: Date.now(),
            });`,
    `            const message = {
                role: "user",
                content: [{ type: "text", text }, ...normalized.images],
                timestamp: Date.now(),
            };
            if (trigger.pithComposerPredictionProse)
                composerProseDigests.set(message, composerProseDigest(message));
            messages.push(message);`],
  ...['steer', 'followUp'].map((behavior) => ['dist/core/agent-session.js',
    `        const message = { role: "user", content, timestamp: Date.now() };
        if (images?.length)
            this._queuedMessagesWithImages.add(message);
        this.agent.${behavior}(message);`,
    `        const message = { role: "user", content, timestamp: Date.now() };
        if (pithComposerPredictionProse)
            composerProseDigests.set(message, composerProseDigest(message));
        if (images?.length)
            this._queuedMessagesWithImages.add(message);
        this.agent.${behavior}(message);`]),
  ['dist/core/agent-session.js',
    '                await this._normalizeQueuedMessageImages(event.message);',
    `                const digest = composerProseDigests.get(event.message);
                const canRefreshDigest = digest !== undefined && digest === composerProseDigest(event.message);
                composerProseDigests.delete(event.message);
                await this._normalizeQueuedMessageImages(event.message);
                // SDK image normalization may add its own hints, before extension callbacks see the message.
                if (canRefreshDigest)
                    composerProseDigests.set(event.message, composerProseDigest(event.message));`],
  ['dist/core/agent-session.js',
    '                entryId = this.sessionManager.appendMessage(event.message);',
    `                // Only publish the marker after message_start/end callbacks have finished editing the message.
                if (event.message.role === "user") {
                    const digest = composerProseDigests.get(event.message);
                    composerProseDigests.delete(event.message);
                    if (digest !== undefined && digest === composerProseDigest(event.message) && Object.isExtensible(event.message))
                        event.message.pithComposerPredictionProse = true;
                }
                entryId = this.sessionManager.appendMessage(event.message);`],
  ['dist/core/agent-session.js', '    getActiveToolNames() {\n        return this.agent.state.tools.map((t) => t.name);\n    }',
    `    getActiveToolNames() {
        return this.agent.state.tools.map((t) => t.name);
    }
    // local patch (pi-app): receipts must match the active, model-visible declarations.
    isToolDeclared(name) {
        return !this._hiddenDeclarations.has(name) && this.agent.state.tools.some((tool) => tool.name === name);
    }`],
  ['dist/core/agent-session.d.ts', '    getActiveToolNames(): string[];',
    '    getActiveToolNames(): string[];\n    /** local patch (pi-app): whether the current loadout declares this tool to the model. */\n    isToolDeclared(name: string): boolean;'],
  ['dist/extensions/mcp/index.js',
    '        const emitChange = () => {\n            for (const listener of listeners)',
    `        const emitChange = () => {
            // local patch (pi-app): observe native state without another MCP client or config secrets.
            options.onStatusChange?.(servers.map(server => ({
                name: server.entry.name,
                state: !isEnabled(server) ? "disabled" : (server.connection?.state ?? "connecting")
            })));
            for (const listener of listeners)`],
  ['dist/extensions/mcp/index.d.ts',
    'export interface McpExtensionOptions {',
    `export interface McpExtensionOptions {
    /** local patch (pi-app): complete native runtime roster on startup, changes and shutdown. */
    onStatusChange?: (servers: readonly {
        name: string;
        state: "connecting" | "connected" | "disconnected" | "needs-auth" | "failed" | "closed" | "disabled";
    }[]) => void;`],
  ['dist/extensions/mcp/index.d.ts',
    'import type { McpOAuthCredentialStore } from "./oauth.ts";',
    mcpSignInDeclaration(true), mcpSignInDeclaration(false)],
  ['dist/extensions/mcp/index.d.ts',
    '    /** Defaults to reading `mcp.json` from the agent directory and the trusted project. */',
    `    /** local patch (pi-app): the bound native MCP runtime accepts desktop sign-in. */
    onSignInHandler?: (handler: McpSignInHandler | undefined) => void;
    /** Defaults to reading \`mcp.json\` from the agent directory and the trusted project. */`],
  ['dist/index.d.ts',
    'export { createMcpExtension, type McpExtensionOptions, type McpTransportFactory } from "./extensions/mcp/index.ts";',
    'export { createMcpExtension, type McpExtensionOptions, type McpSignInHandler, type McpTransportFactory } from "./extensions/mcp/index.ts";'],
  ['dist/index.js', 'export { createMcpExtension } from "./extensions/mcp/index.js";',
    `export { createMcpExtension } from "./extensions/mcp/index.js";
// local patch (pi-app): authorize a proposed MCP entry with native OAuth before installing it.
export { InMemoryAuthStorageBackend } from "./core/auth-storage.js";
export { validateMcpServerConfig } from "./core/mcp-servers.js";
export { loadMcpRuntime } from "./extensions/mcp/runtime.lazy.js";`],
  ['dist/index.d.ts', 'export { createMcpExtension, type McpExtensionOptions, type McpSignInHandler, type McpTransportFactory } from "./extensions/mcp/index.ts";',
    `export { createMcpExtension, type McpExtensionOptions, type McpSignInHandler, type McpTransportFactory } from "./extensions/mcp/index.ts";
export { InMemoryAuthStorageBackend } from "./core/auth-storage.ts";
export { validateMcpServerConfig } from "./core/mcp-servers.ts";
export { loadMcpRuntime } from "./extensions/mcp/runtime.lazy.ts";`],
  ['dist/extensions/mcp/index.js',
    '        const signIn = async (server, prompt, cancel) => {',
    '        const signIn = async (server, prompt, cancel, onAuthorized) => {'],
  ['dist/extensions/mcp/index.js',
    '            // The challenge that asked for this sign-in (for example for more scope) is answered.\n            connection.challenge = undefined;',
    `            // The challenge that asked for this sign-in (for example for more scope) is answered.
            connection.challenge = undefined;
            onAuthorized?.(); // local patch (pi-app): distinguish authorization from reconnection.`],
  ['dist/extensions/mcp/index.js',
    '            servers = [...loaded.servers.map((entry) => ({ entry })), ...registered.servers];\n            emitChange();',
    mcpSessionStart(true), mcpSessionStart(false)],
  ['dist/extensions/mcp/index.js',
    '        pi.on("session_shutdown", async () => {\n            session.abort();',
    `        pi.on("session_shutdown", async () => {
            session.abort();
            options.onSignInHandler?.(undefined);`],
  ['dist/extensions/mcp/index.js',
    'createMcpResourceToolDefinitions({ exposure: next, servers: resourceServers })',
    `createMcpResourceToolDefinitions({ exposure: next, servers: resourceServers,
                // local patch (pi-app): diagnose capability, not resource count.
                unavailableReason: (name) => {
                    const server = findServer(name);
                    if (!server || exposureOf(server.entry) === "hidden") return "Unknown or hidden MCP server";
                    if (!isEnabled(server)) return "MCP server is disabled";
                    if (!server.connection || server.connection.state !== "connected") return "MCP server is not connected (" + (server.connection?.state ?? "unavailable") + ")";
                    if (!server.connection.hasResources) return "MCP server does not advertise the resources capability";
                    return "MCP resources are unavailable";
                }
            })`],
  ['dist/extensions/mcp/resources.js',
    'throw new Error(`MCP server "${name}" has no resources${available ? `. Servers with resources: ${available}` : ""}`);',
    '// local patch (pi-app): an empty listing is a successful result, not a capability error.\n        throw new Error(`${options.unavailableReason?.(name) ?? "MCP server is unavailable to this resource tool"}: "${name}"${available ? `. Servers exposing the resources capability: ${available}` : ""}`);'],
  ['dist/extensions/mcp/resources.d.ts',
    '    servers: () => readonly McpResourceServer[];',
    '    servers: () => readonly McpResourceServer[];\n    /** local patch (pi-app): diagnostic for an inaccessible resource server. */\n    unavailableReason?: (name: string) => string;'],
  ['dist/core/usage-totals.js', '    totals.cost += usage.cost.total;',
    '    totals.cost += usage.cost.total;\n    totals.totalFromProvider = totals.totalFromProvider !== false && usage.cost.totalFromProvider === true; // local patch (pi-app): fold provenance with the billed entries.'],
  ['dist/core/agent-session.js', '            cost: usageTotals.cost,',
    '            cost: usageTotals.cost,\n            totalFromProvider: usageTotals.totalFromProvider === true,'],
  ['dist/core/agent-session.d.ts', 'export interface SessionStats {',
    'export interface SessionStats {\n    totalFromProvider: boolean;'],
  ['dist/core/sdk.js',
    'getBranchSelection(sessionManager.getBranch(), (provider, modelId) => modelRuntime.getModel(provider, modelId));',
    'getBranchSelection(sessionManager.getBranch(), (provider, modelId) => modelRuntime.getModel(provider === "azure-openai-responses" ? "azure" : provider, modelId));'],
  ['dist/core/sdk.js',
    'const restoredModel = modelRuntime.getModel(sessionModel.provider, sessionModel.modelId);',
    'const restoredModel = modelRuntime.getModel(sessionModel.provider === "azure-openai-responses" ? "azure" : sessionModel.provider, sessionModel.modelId); // local patch (pi-app): resolve pre-rename selections without changing the branch.'],
  ['dist/core/tools/read.js',
    '                            // Check if offset is out of bounds.',
    '                            ops.onTextSelection?.(totalFileLines, truncation); // local patch (pi-app): bounded selection before formatting notices.\n                            // Check if offset is out of bounds.'],
  ['dist/core/tools/read.d.ts', 'export interface ReadOperations {',
    'export interface ReadOperations {\n    onTextSelection?(totalFileLines: number, truncation: TruncationResult): void;'],
  ['dist/core/remote-catalog-provider.js', 'import { VERSION } from "../config.js";',
    'import { createHash } from "node:crypto"; // local patch (pi-app): scope the personalized cache.\nimport { VERSION } from "../config.js";'],
  ['dist/core/remote-catalog-provider.js',
    '            const restored = (context.stored?.models ?? []).filter((model) => model.provider === provider.id);',
    `            const secret = context.credential?.type === "oauth" ? context.credential.access : context.credential?.key;
            const scope = secret ? createHash("sha256").update(JSON.stringify([context.baseUrl ?? "", secret])).digest("hex") : undefined;
            const restored = scope && scope === context.stored?.accountScope ? context.stored.models.filter((model) => model.provider === provider.id) : [];`],
  ['dist/core/remote-catalog-provider.js', 'persist: { models: personalized, checkedAt: Date.now() }',
    'persist: { models: personalized, checkedAt: Date.now(), accountScope: scope }']
]

// The raw exception must be captured before each provider reduces it to errorMessage.
const providerErrorAdapters = [
  'anthropic-messages', 'openai-completions', 'openai-responses', 'openai-codex-responses',
  'azure-openai-responses', 'google-generative-ai', 'google-vertex', 'mistral-conversations',
  'bedrock-converse-stream', 'system-one-shared'
]

export async function preparePiSdk(root = dirname(dirname(fileURLToPath(import.meta.resolve('@earendil-works/pi-coding-agent'))))) {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (manifest.version !== '1.6.0') throw new Error(`Review pi-app SDK patches before using Pi ${manifest.version}; expected 1.6.0`)
  const changes = new Map()
  for (const [relative, before, after, previousPatch] of patches) {
    const path = join(root, relative), source = changes.get(path) ?? await readFile(path, 'utf8')
    if (source.includes(after)) continue
    // A local patch can evolve while the upstream package stays pinned.
    const anchor = previousPatch && source.includes(previousPatch) ? previousPatch : before
    if (source.split(anchor).length !== 2) throw new Error(`Pi SDK patch drift: ${relative}; refusing to modify the package`)
    changes.set(path, source.replace(anchor, after))
  }
  const aiRoot = dirname(findPackageJSON('@earendil-works/pi-ai', pathToFileURL(join(root, 'package.json')).href))
  const aiManifest = JSON.parse(await readFile(join(aiRoot, 'package.json'), 'utf8'))
  if (aiManifest.version !== '1.6.0') throw new Error(`Review pi-app provider error patches before using pi-ai ${aiManifest.version}; expected 1.6.0`)
  for (const adapter of providerErrorAdapters) {
    const relative = `dist/api/${adapter}.js`, path = join(aiRoot, relative)
    const original = await readFile(path, 'utf8')
    const before = `output.stopReason = ${adapter === 'bedrock-converse-stream' ? 'options.signal' : 'options?.signal'}?.aborted ? "aborted" : "error";`
    const indent = adapter === 'system-one-shared' ? '        ' : '            '
    const after = `${before}\n${indent}appendProviderErrorDiagnostic(output, error); // local patch (pi-app): retain raw cause before stringification.`
    let source = original
    if (!source.includes(after)) {
      if (source.split(before).length !== 2) throw new Error(`Pi SDK patch drift: pi-ai/${relative}; refusing to modify the package`)
      source = source.replace(before, after)
    }
    const importLine = 'import { appendProviderErrorDiagnostic } from "../utils/pi-app-provider-errors.js";\n'
    if (!source.startsWith(importLine)) source = importLine + source
    if (source !== original) changes.set(path, source)
  }
  const helperPath = join(aiRoot, 'dist/utils/pi-app-provider-errors.js')
  const helper = await readFile(new URL('../src/main/pi/provider-errors.mjs', import.meta.url), 'utf8')
  let installedHelper
  try { installedHelper = await readFile(helperPath, 'utf8') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  if (helper !== installedHelper) changes.set(helperPath, helper)
  for (const [path, source] of changes) await writeFile(path, source)
  return changes.size
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await preparePiSdk()
  if (count) console.log(`Applied Pi 1.6.0 compatibility patches (${count} files)`)
}
