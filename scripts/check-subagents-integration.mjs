/** Subagent boundaries through real SessionManager/AgentSession, PiManager,
 * renderer store and Review. Temporary data, deterministic streams, no API calls. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { Type } from 'typebox'
import { SessionManager, ModelRuntime, SettingsManager, createExtensionRuntime, createAgentSessionFromServices, sessionEntryToContextMessages } from '@earendil-works/pi-coding-agent'

const temporary = await mkdtemp(join(tmpdir(), 'pith-subagent-integration-'))
const agentDirBefore = process.env.PI_CODING_AGENT_DIR
process.env.PI_CODING_AGENT_DIR = temporary
const sessionsDir = join(temporary, 'sessions', 'fixture')
const sessions = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const materialize = async manager => {
  await mkdir(manager.getSessionDir(), { recursive: true })
  await writeFile(manager.getSessionFile(), `${JSON.stringify(manager.getHeader())}\n`)
  manager.setSessionFile(manager.getSessionFile())
}
const text = value => [{ type: 'text', text: value }]
const call = (id, name, args) => ({ type: 'toolCall', id, name, arguments: args })
let timestamp = Date.now()
const assistant = content => ({ role: 'assistant', content, timestamp: ++timestamp, provider: 'fixture', model: 'fixture', api: 'openai-completions',
  stopReason: content.some(part => part.type === 'toolCall') ? 'toolUse' : 'stop',
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } })
const stream = final => ({ async *[Symbol.asyncIterator]() { yield { type: 'start', partial: { ...final, content: [] } }; yield { type: 'done', message: final } }, result: async () => final })
try {
  await mkdir(sessionsDir, { recursive: true })
  const bundle = join(temporary, 'modules.mjs')
  await build({ stdin: { contents: `export { PiManager } from './src/main/pi/manager';
export { SessionListIndex } from './src/main/pi/session-list';
export { CheckoutCoordinator } from './src/main/rewind/coordinator';
export { loadSettings, saveSettings } from './src/main/settings';
export { SubagentRuntime, SubagentParentState, readOwnedSubagentResult } from './src/main/pi/subagents/runtime';
export * from './src/main/pi/subagents/protocol';
export { installSubagentResultHook } from './src/main/pi/subagents/tools';
export { createManagedBashTools } from './src/main/pi/bash-tools';
export { BashTaskManager } from './src/main/bash/manager';
export { TaskNotifications } from './src/main/pi/task-notifications';
export { ChangeScopes } from './src/main/pi/change-scopes';
export { PiStore } from './src/renderer/src/state/pi-store';
export { buildTurns, collectChangeScopes } from './src/renderer/src/lib/chat-turns';
export { extractTurnWrittenFiles, extractReviewTurns } from './src/renderer/src/lib/turn-written-files';`, resolveDir: resolve('.') },
    bundle: true, platform: 'node', format: 'esm', outfile: bundle,
    plugins: [{ name: 'isolated', setup(builder) {
      builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, () => ({ path: fileURLToPath(import.meta.resolve('@earendil-works/pi-coding-agent')), external: true }))
      // PiManager carries the browser service in its module graph, but this
      // fixture never connects a browser. Keep Playwright (and its optional
      // chromium-bidi graph) behind the same absolute external boundary used
      // by the other isolated main-process checks.
      builder.onResolve({ filter: /^playwright-core(\/|$)|^chromium-bidi(\/|$)/ }, (args) => ({
        path: fileURLToPath(import.meta.resolve(args.path)), external: true
      }))
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'fixture' }))
      builder.onResolve({ filter: /^proper-lockfile$|^@resvg\/resvg-js$|^ssh2$|^@xterm\/headless$/ }, args => ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const app={getPath(){return ${JSON.stringify(temporary)}}}; export const shell={};` }))
    } }] })
  const { PiManager, SessionListIndex, CheckoutCoordinator, loadSettings, saveSettings, SubagentRuntime, SubagentParentState, readOwnedSubagentResult, PiStore, buildTurns, collectChangeScopes, BashTaskManager, TaskNotifications, createManagedBashTools,
    ChangeScopes, extractTurnWrittenFiles, extractReviewTurns, installSubagentResultHook, currentDiskRun, readDiskSubagentRuns, SUBAGENT_RUN_TYPE, SUBAGENT_RESULT_TYPE, SUBAGENT_DISPATCH_TYPE,
    SUBAGENT_MESSAGE_TYPE } = await import(pathToFileURL(bundle))

  // Both independent clocks, both IPC arrival orders, and unrelated sessions.
  {
    const store = new PiStore()
    const run = { sessionId: 'child', runId: 'run', seq: 1, status: 'running', createdAt: new Date().toISOString() }
    const snapshot = (path, subagents = [], eventSequence = 10) => ({ sessionId: path, sessionPath: path, cwd: temporary, projectless: false,
      messages: [], model: null, thinkingLevel: 'off', isStreaming: false, eventSequence, subagents })
    store.applySnapshot(snapshot('a', [run]))
    store.applySnapshot(snapshot('b'))
    assert.deepEqual(store.getState().subagents, [], 'a roster must never leak into b')
    store.dispatch({ type: 'subagents_update', sessionPath: 'a', subagents: [{ ...run, status: 'completed', seq: 2 }] })
    store.applySnapshot(snapshot('a', [run]))
    assert.equal(store.getState().subagents[0].status, 'completed', 'parked sequence-free event survives snapshot replay')
    store.applySnapshot(snapshot('a', [run]))
    assert.equal(store.getState().subagents[0].status, 'completed', 'late snapshot cannot regress terminal state')
    store.applySnapshot(snapshot('a', [{ ...run, status: 'failed', seq: 3 }], 9))
    assert.equal(store.getState().subagents[0].status, 'failed', 'older transcript snapshot can still contain a newer roster')
    const original = new SubagentParentState('a')
    const seq = original.nextSeq()
    assert(new SubagentParentState('a').nextSeq() > seq, 'parent reconstruction must not reset roster ordering')
  }
  console.log('PASS: roster session isolation, parked events, snapshot races and parent reconstruction.')

  // One derivation for transcript + Review, including work on either side of a steer.
  {
    const run = { sessionId: 'child', runId: 'r1', writtenFilesScope: 'run', writtenFiles: [{ filePath: join(temporary, 'one.ts'), displayPath: 'one.ts', added: 1, removed: 0, patch: '--- a/one.ts\n+++ b/one.ts\n@@ -0,0 +1 @@\n+one\n' }] }
    const completion = { role: 'custom', customType: 'subagent_completion', display: true, timestamp: 3, content: 'done', details: { subagent: run } }
    const rounds = [
      { ...assistant([call('agent-call', 'agent', {})]), timestamp: 2, changeScopeId: 'scope' },
      { ...assistant(text('after steer')), timestamp: 5, changeScopeId: 'scope' }
    ]
    const messages = [{ role: 'user', content: 'task', timestamp: 1 }, rounds[0], completion,
      { role: 'user', content: 'steer', timestamp: 4, queuedDelivery: 'steer' }, rounds[1]]
    const scope = [...collectChangeScopes(buildTurns(messages)).values()][0]
    assert.equal(scope.completions.length, 1)
    assert.equal(scope.ownerKey, buildTurns(messages).at(-1).key)
    assert.equal(extractReviewTurns(messages, temporary)[0].files.length, 1, 'Review consumes the same completion evidence')
    const failed = { role: 'toolResult', toolName: 'agent', toolCallId: 'agent-call', isError: true, timestamp: 3, content: [], details: { subagent: run } }
    assert.equal(extractTurnWrittenFiles(rounds, new Map([['agent-call', failed]]), temporary, [completion])[0].added, 1,
      'failed result preserves writes; duplicate tool/notice delivery counts once')
    const resumed = { ...completion, timestamp: 6, details: { subagent: { ...run, runId: 'r2' } } }
    assert.equal(extractTurnWrittenFiles(rounds, new Map(), temporary, [completion, resumed])[0].added, 2, 'distinct resumes contribute their own writes')
    const waitCall = { ...assistant([call('wait-runs', 'wait', {})]), timestamp: 6 }
    const waited = { role: 'toolResult', toolName: 'wait', toolCallId: 'wait-runs', isError: false, timestamp: 7, content: [],
      details: { kind: 'pi-app-wait', outcome: 'ready', mode: 'all', pending: [], delivered: [], results: [
        { kind: 'subagent', subagent: { ...run, status: 'failed' } },
        { kind: 'subagent', subagent: { ...run, runId: 'r2', status: 'aborted' } }
      ] } }
    const waitMessages = [messages[0], waitCall, waited, completion]
    assert.equal(extractReviewTurns(waitMessages, temporary)[0].files[0].added, 2,
      'Review keeps both runs’ committed writes and deduplicates repeated delivery after reopen')
    const legacy = { ...run, writtenFilesScope: undefined }
    assert.equal(extractTurnWrittenFiles(rounds, new Map(), temporary,
      [{ ...completion, details: { subagent: legacy } }, { ...resumed, details: { subagent: legacy } }])[0].added, 1, 'legacy cumulative results remain deduplicated')
  }
  console.log('PASS: completion notices, cumulative scope ownership, Review, failure evidence and run/legacy deduplication.')

  const parent = SessionManager.create(temporary, sessionsDir); await materialize(parent)
  const profile = { name: 'worker', displayName: 'Worker', description: 'test', systemPrompt: 'test', tools: ['write'], enabled: true, inheritContext: false, runInBackground: false }
  const parentSession = { sessionId: parent.getSessionId(), sessionManager: parent, getActiveToolNames: () => ['write'], getCallableToolNames: () => [], getAllTools: () => [], messages: [] }
  const request = { parentSession, parentSessionPath: parent.getSessionFile(), parentToolCallId: 'call', profile, description: 'test', task: 'test', runInBackground: false }
  const makeRuntime = (over = {}) => {
    const counters = { prompts: 0, halts: 0, releases: 0, listeners: 0, resources: [], steers: [] }
    const leases = new Set()
    let settled = over.settled ?? true
    const host = { isClosing: () => false, subagentsEnabled: () => true, subagentReuseEnabled: () => true,
      subagentCommsEnabled: () => false, planRestricted: () => false, frozenToolCeiling: () => null,
      subagentTurnLimitOverrideEnabled: () => false, subagentMaxTurns: () => null,
      maxConcurrentSubagents: () => over.limit ?? 4, commandTasks: () => null,
      acquireRunLease: (_cwd, path) => { const lease = { path }; leases.add(lease); return () => leases.delete(lease) },
      resolveModelSpec: async () => ({}), emitSubagents: () => {}, notifySubagentChildWrite: () => {},
      createChildSession: async options => {
        await over.creation?.promise
        counters.resources.push(options.resource)
        const manager = SessionManager.create(temporary, sessionsDir, { parentSession: parent.getSessionFile() }); await materialize(manager)
        const session = { sessionId: manager.getSessionId(), sessionManager: manager, messages: [], isIdle: true, getLastAssistantText: () => 'done',
          subscribe: () => { counters.listeners++; return () => { counters.listeners-- } },
          prompt: async (message, options) => {
            if (options.streamingBehavior === 'steer') {
              counters.steers.push(message)
              options.preflightResult('queued')
              return
            }
            counters.prompts++
            options.preflightResult?.('started')
            await over.promptGate?.promise
          },
          steer: message => { counters.steers.push(message) }, abort: async () => {} }
        if (over.writeFailure) manager.appendCustomEntry = () => { throw new Error('injected persistence failure') }
        return { session, sessionManager: manager, path: manager.getSessionFile(), cwd: temporary, resource: options.resource, runId: options.runId,
          parentSessionId: options.parentSessionId, isSettled: () => settled,
          halt: async () => { counters.halts++; over.haltEntered?.resolve(); await over.haltGate?.promise },
          release: async () => { counters.releases++; over.releaseEntered?.resolve(); await over.releaseGate?.promise } }
      } }
    return { runtime: new SubagentRuntime(host), host, state: new SubagentParentState(parent.getSessionId()), counters, leases, settle: () => { settled = true } }
  }
  {
    const settings = loadSettings()
    assert.equal(settings.subagentTurnLimitOverrideEnabled, false, 'missing settings revoke the model grant')
    assert.equal(settings.subagentMaxTurns, null, 'missing user limit means unlimited')
    const app = Object.create(PiManager.prototype)
    let reloads = 0
    app.reloadLiveSessions = async () => { reloads++ }
    await app.setSubagentTurnLimitOverrideEnabled(true)
    app.setSubagentMaxTurns(12)
    assert.equal(loadSettings().subagentTurnLimitOverrideEnabled, true)
    assert.equal(loadSettings().subagentMaxTurns, 12, 'the user limit persists across reloads')
    for (const invalid of [0, -1, 201, 1.5, NaN, undefined, '12']) {
      assert.throws(() => app.setSubagentMaxTurns(invalid), /Invalid subagent turn limit/)
    }
    assert.equal(loadSettings().subagentMaxTurns, 12, 'invalid values cannot replace the user setting')
    await app.setSubagentTurnLimitOverrideEnabled(false)
    app.setSubagentMaxTurns(null)
    assert.equal(loadSettings().subagentTurnLimitOverrideEnabled, false)
    assert.equal(loadSettings().subagentMaxTurns, null, 'clearing persists unlimited')
    assert.equal(reloads, 2, 'permission changes refresh the live model schemas')
    saveSettings({ ...settings, subagentTurnLimitOverrideEnabled: 'true', subagentMaxTurns: 0 })
    assert.equal(loadSettings().subagentTurnLimitOverrideEnabled, false)
    assert.equal(loadSettings().subagentMaxTurns, null, 'invalid persisted values fail back to user-owned unlimited')
    saveSettings(settings)
    app.cwd = temporary
    const rolesDir = join(temporary, '.pi', 'agents')
    await mkdir(rolesDir, { recursive: true })
    const rolePath = join(rolesDir, 'fixture-defaults-role.md')
    const original = '---\ndescription: Editable defaults\ntools: write\nmax_turns: 99\n---\n\nOriginal prompt.\n'
    await writeFile(rolePath, original)
    const defaults = { model: 'fixture/fixture', thinking: 'high', inheritContext: false, runInBackground: true }
    const list = await app.setSubagentProfileDefaults(rolePath, defaults)
    const role = list.profiles.find(p => p.filePath === rolePath)
    assert.equal(role.model, defaults.model)
    assert.equal(role.thinking, defaults.thinking)
    assert.equal(role.inheritContext, false)
    assert.equal(role.runInBackground, true)
    assert.equal(role.systemPrompt, 'Original prompt.')
    assert.equal(role.maxTurns, 99, 'legacy role limits are preserved as ignored file metadata')
    const outside = join(temporary, 'not-a-listed-role.md')
    await writeFile(outside, original)
    await assert.rejects(app.setSubagentProfileDefaults(outside, defaults), /Unknown subagent profile/)
    assert.equal(await readFile(outside, 'utf8'), original, 'the defaults IPC route cannot write an arbitrary file')
    await app.setSubagentProfileDefaults(rolePath, { model: null, thinking: null, inheritContext: true, runInBackground: false })
    assert.equal(app.subagentProfiles().profiles.find(p => p.filePath === rolePath).model, undefined)
    assert.equal(reloads, 4, 'saving role defaults refreshes the existing agent roster')
  }
  {
    const creation = deferred()
    const e = makeRuntime({ creation })
    let allowed = true
    e.host.subagentTurnLimitOverrideEnabled = () => allowed
    e.host.subagentMaxTurns = () => 7
    const launching = e.runtime.start(e.state, { ...request, maxTurns: 200 })
    await tick()
    allowed = false
    creation.resolve()
    const finished = await (await launching).completion
    assert.equal(e.runtime.readChildRuns(finished.sessionPath)[0].start.resource.maxTurns, 7,
      'revocation during asynchronous session creation reaches the actual dispatch')
    assert.equal(e.leases.size, 0)
  }
  {
    const e = makeRuntime({ limit: 0 })
    await assert.rejects(e.runtime.start(e.state, request), /concurrency/)
    assert.equal(e.state.starting.size + e.state.launching.size, 0, 'rejected admission owns no launch promises')
    await e.runtime.stopAll(e.state)
  }
  {
    const creation = deferred(), releaseEntered = deferred(), releaseGate = deferred()
    const e = makeRuntime({ creation, releaseEntered, releaseGate })
    const start = e.runtime.start(e.state, request)
    await tick()
    const stopping = e.runtime.stopAll(e.state)
    creation.resolve()
    const { completion } = await start
    // The frozen resource snapshot: the ceiling as filtered, and a ceiling
    // with no extension-attributed tool stays extension-free (the stub
    // parent registers no extension tools).
    assert.deepEqual(e.counters.resources[0].tools, ['write'])
    assert.equal(e.counters.resources[0].extensions, undefined, 'a pure built-in ceiling never loads extensions')
    await releaseEntered.promise
    assert.equal(e.counters.prompts, 0)
    assert.equal(e.leases.size, 1, 'cleanup still owns its run lease')
    releaseGate.resolve()
    await completion; await stopping
    assert.equal(e.state.runs.size + e.state.starting.size + e.state.launching.size + e.leases.size + e.counters.listeners, 0)
  }
  {
    const haltEntered = deferred(), haltGate = deferred()
    const e = makeRuntime({ writeFailure: true, haltEntered, haltGate })
    const rejected = assert.rejects(e.runtime.start(e.state, request), /persistence failure/)
    await haltEntered.promise
    assert.equal(e.leases.size, 1, 'persistence failure cannot unlock before halt')
    haltGate.resolve(); await rejected
    assert.equal(e.leases.size, 0); assert.equal(e.counters.releases, 1)
  }
  {
    const promptGate = deferred()
    const e = makeRuntime({ promptGate })
    const { run, completion } = await e.runtime.start(e.state, request)
    await tick()
    assert.throws(() => e.runtime.steer(e.state, run.sessionId, 'stale redirect', 'older-run'), /run changed/)
    assert.throws(() => e.runtime.abort(e.state, run.sessionId, 'older-run'), /run changed/)
    await e.runtime.steer(e.state, run.sessionId, 'human redirect', run.runId)
    assert.deepEqual(e.counters.steers, ['human redirect'], 'Steer reaches only the exact live child run')
    promptGate.resolve()
    await completion
    assert.throws(() => e.runtime.steer(e.state, run.sessionId, 'too late'), /not running/)
  }
  {
    const e = makeRuntime({ settled: false })
    const { completion } = await e.runtime.start(e.state, request)
    let done = false; void completion.then(() => { done = true })
    await delay(40)
    assert.equal(done, false, 'empty bash list is not completion while child notification is pending')
    assert.equal(e.leases.size, 1)
    e.settle(); await completion
  }
  {
    const releaseEntered = deferred(), releaseGate = deferred(), delivered = []
    const e = makeRuntime({ releaseEntered, releaseGate })
    e.state.notifications = { complete(run) { delivered.push(run); assert.equal(e.leases.size, 0) } }
    const { completion } = await e.runtime.start(e.state, { ...request, runInBackground: true })
    await releaseEntered.promise
    assert.equal(delivered.length, 0, 'a queued report cannot make wait return during child cleanup')
    releaseGate.resolve()
    const finished = await completion
    assert.deepEqual(delivered, [finished])
  }
  console.log('PASS: rejected admission, creation cancellation, human Steer ownership, async cleanup and child completion handoff.')

  // Actual PiManager and SDK with only provider I/O replaced by local streams.
  const modelRuntime = await ModelRuntime.create({ authPath: join(temporary, 'auth.json'), modelsPath: join(temporary, 'models.json'), modelsStorePath: join(temporary, 'models-store'), refreshOnCreate: false })
  modelRuntime.hasConfiguredAuth = () => true
  modelRuntime.checkAuth = async provider => provider === 'fixture' ? 'fixture-key' : undefined
  const model = { id: 'fixture', name: 'fixture', provider: 'fixture', api: 'openai-completions', baseUrl: 'http://127.0.0.1:1', reasoning: false,
    input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 200000, maxTokens: 4096 }
  const imageModel = { ...model, id: 'image-model', name: 'Image model', input: ['text', 'image'], contextWindow: 64_000 }
  const imageChoice = { providerId: imageModel.provider, id: imageModel.id }
  const image = { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==' }
  const attachment = join(temporary, 'instructions.txt')
  await writeFile(attachment, 'Read this fixture.')
  modelRuntime.getAvailableSnapshot = () => [model, imageModel]
  modelRuntime.getModel = (provider, id) => [model, imageModel].find(entry => entry.provider === provider && entry.id === id)
  const loader = { getExtensions: () => ({ extensions: [], errors: [], runtime: createExtensionRuntime() }),
    getSkills: () => ({ skills: [], diagnostics: [] }), getPrompts: () => ({ prompts: [], diagnostics: [] }), getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }), getSystemPrompt: () => undefined, getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [], getAppendSystemPromptSources: () => [], extendResources: () => {}, reload: async () => {} }
  const services = { cwd: temporary, agentDir: temporary, resourceLoader: loader, modelRuntime,
    settingsManager: SettingsManager.inMemory({ compaction: { enabled: false }, retry: { enabled: false } }) }
  // The fixture parent carries the delegation that created the child: the
  // legacy run below has no dispatch entry, so branch ownership of a resume
  // is proven by its `agent` tool call + result on the selected branch —
  // exactly what a real pre-dispatch-era session looks like.
  parent.resetLeaf() // dispatches from the runtime stubs are on an abandoned branch
  parent.appendMessage({ role: 'user', content: 'delegate the task', timestamp: ++timestamp })
  parent.appendMessage(assistant([call('call', 'agent', { subagent_type: 'worker' })]))
  parent.appendMessage({ role: 'toolResult', toolCallId: 'call', toolName: 'agent', isError: false, content: text('ok'), timestamp: ++timestamp })
  const child = SessionManager.create(temporary, sessionsDir, { parentSession: parent.getSessionFile() }); await materialize(child)
  const resource = { tools: ['write'], inheritContext: false }
  const parentPath = parent.getSessionFile(), childPath = child.getSessionFile()
  const createdAt = '2026-10-01T10:00:00.000Z'
  const initial = { version: 1, runId: 'initial', parentSessionId: parent.getSessionId(), parentSessionPath: parentPath,
    parentToolCallId: 'call', profile: 'worker', description: 'child', task: 'initial task', createdAt, runInBackground: false, resource }
  const result = (runId, status) => ({ version: 1, runId, status, completedAt: new Date().toISOString(), result: 'not sidebar data' })
  child.appendCustomEntry(SUBAGENT_RUN_TYPE, initial)
  child.appendCustomEntry(SUBAGENT_RESULT_TYPE, result('initial', 'completed'))
  {
    const cold = SessionManager.create(temporary, join(temporary, 'wait-recovery'), { parentSession: parentPath })
    await materialize(cold)
    for (const runId of ['lost-run', 'later-resume']) {
      cold.appendCustomEntry(SUBAGENT_RUN_TYPE, { ...initial, runId })
      cold.appendMessage(assistant([call(runId, 'write', { path: runId + '.txt', content: 'saved' })]))
      cold.appendMessage({ role: 'toolResult', toolCallId: runId, toolName: 'write', isError: false, content: text('saved'), timestamp: ++timestamp })
    }
    const ref = { sessionId: cold.getSessionId(), sessionPath: cold.getSessionFile(), parentToolCallId: 'call' }
    const recovered = readOwnedSubagentResult(ref, parentPath, 'lost-run')
    assert.equal(recovered.status, 'interrupted')
    assert.deepEqual(recovered.writtenFiles.map(file => file.displayPath), ['lost-run.txt'])
    assert.equal(recovered.writtenFilesScope, 'run')
    assert.throws(() => readOwnedSubagentResult(ref, '/different-parent', 'lost-run'), /Unknown subagent/)
  }
  const addDiskChild = async (name, overrides = {}, dispatchPath) => {
    const manager = SessionManager.create(temporary, sessionsDir, { parentSession: parentPath }); await materialize(manager)
    manager.appendCustomEntry(SUBAGENT_RUN_TYPE, { ...initial, parentDispatch: true, runId: name, description: name, ...overrides })
    manager.appendMessage({ role: 'user', content: 'test the index', timestamp: ++timestamp })
    const path = manager.getSessionFile()
    parent.appendCustomEntry(SUBAGENT_DISPATCH_TYPE, { version: 1, runId: name, sessionPath: dispatchPath ?? path })
    return manager
  }
  const interrupted = await addDiskChild('interrupted')
  interrupted.appendCustomEntry(SUBAGENT_RESULT_TYPE, result('some-other-run', 'completed'))
  interrupted.appendCustomEntry(SUBAGENT_RESULT_TYPE, result('interrupted', 'running'))
  await addDiskChild('wrong parent id', { parentSessionId: 'another-parent' })
  await addDiskChild('wrong start parent path', { parentSessionPath: childPath })
  const wrongDispatch = await addDiskChild('wrong dispatch path', {}, childPath)
  const scheduled = await addDiskChild('scheduled')
  scheduled.appendCustomEntry('pith_scheduled_task', { version: 1, taskId: 'task', runId: 'scheduled', taskName: 'scheduled' })
  const forkPath = SessionManager.open(parentPath).createBranchedSession(parent.getLeafId())
  const app = Object.create(PiManager.prototype)
  app.bundledSkills = {}
  app.jevPreferences = { mode: 'workflow', choice: true, score: true, noul: true }
  app.trajectory = { write: async () => {}, settle: async () => {}, dispose: async () => {} }
  app.jevService = { enabledQuestionTypes: () => [], cancel() {}, dispose() {} }
  const refusals = [], rosterEvents = []
  Object.assign(app, { checkoutCoordinator: new CheckoutCoordinator(), sessions: new Map(), planSequences: new Map(), sessionBuilds: new Map(), visionRevisions: new Map(),
    emit: (name, value) => { if (name === 'pi:event' && value.type === 'subagents_update') rosterEvents.push(value) },
    sessionIndex: new SessionListIndex(), sessionListRevision: 0, sessionSearch: { warm() {} }, folders: [], cwd: temporary,
    disabledExtensions: new Set(), navigationEpoch: 0, closing: false, bashMaxWaitMs: 80, subagentMaxConcurrentSetting: 4, subagentsEnabledFlag: true,
    commandTasksInstance: { list: () => [], stopSession: async () => {} }, servicesFor: async () => services, runtime: async () => modelRuntime,
    activateSession: managed => { app.activeSession = managed }, routeEvent: () => {}, contextUsageOf: () => null,
    notifyError: message => { refusals.push(message) } })
  const listChildren = async () => (await app.listSessions()).find(row => row.path === parentPath)?.subagents ?? []
  const childSummary = (path, description, status) => ({ path, description, status, createdAt })
  const expectedInterrupted = childSummary(interrupted.getSessionFile(), 'interrupted', 'interrupted')
  const initialRows = await app.listSessions()
  assert.deepEqual(new Set(initialRows.map(row => row.path)), new Set([parentPath, forkPath]), 'only the parent and ordinary fork get standalone rows')
  assert.equal(initialRows.find(row => row.path === forkPath).subagents, undefined, 'a fork copying dispatches does not inherit their children')
  assert.deepEqual(initialRows.find(row => row.path === parentPath).subagents, [childSummary(childPath, 'child', 'completed'), expectedInterrupted]
    .sort((a, b) => a.path.localeCompare(b.path)), 'disk returns only direct branch-owned children with correlated terminal statuses')

  const sendChild = (expectedRunId, message, path = childPath, attachments = {}) =>
    app.subagentAction({ childPath: path, expectedRunId, message, action: 'send', ...attachments })
  assert.deepEqual((await app.peekSession(childPath)).subagentRun, { runId: 'initial', status: 'completed', seq: 0 })
  const managed = await app.buildSession(child, false); await managed.lifecyclePromise; sessions.push(managed.session)
  assert(managed.subagentChild)
  assert.equal(managed.jevWorkflow, undefined, 'mandatory Jev never wraps a subagent recursively')
  let calls = 0
  managed.session.agent.streamFunction = () => { calls++; return stream(assistant(text('should not run'))) }
  await app.checkoutCoordinator.withExclusive(temporary, 'restore', async () => {
    app.prompt({ text: 'forbidden', files: [], images: [] }); await tick(); assert.equal(calls, 0)
    assert.match(refusals.at(-1), /read-only/, 'the refusal is reported, not silently dropped')
  })
  await assert.rejects(app.resendMessage({}), /read-only/)
  await assert.rejects(app.setModel('fixture', 'fixture'), /read-only/)
  await assert.rejects(app.setThinkingLevel('off'), /read-only/)
  await assert.rejects(app.forkFromMessage(0), /read-only/)
  managed.notifications.pause()
  const state = new SubagentParentState(parent.getSessionId())
  state.apply({ ...currentDiskRun(child.getEntries(), child.getSessionId(), childPath), seq: state.nextSeq() })
  const liveParent = { session: parentSession, subagents: state, cwd: temporary,
    plan: { checkWorkAdmission() {}, snapshot: { blockers: { switch: [] } } } }
  app.sessions.set(parentPath, liveParent)
  const beforeResume = parent.getLeafId()
  let file = join(temporary, 'first.txt'), round = 0
  const releaseReply = deferred(), secondRound = deferred()
  managed.session.agent.streamFunction = () => {
    round++
    const reply = stream(assistant(round === 1 || round === 4 ? [call(`write-${round}`, 'write', { path: file, content: file })] : text('done')))
    if (round !== 2) return reply
    return { ...reply, async *[Symbol.asyncIterator]() { secondRound.resolve(); await releaseReply.promise; yield* reply } }
  }
  await assert.rejects(sendChild('older-run', 'stale resume'), /run changed/)
  await assert.rejects(sendChild('initial', '   '), /message is required/)
  await assert.rejects(sendChild('wrong dispatch path', 'send to wrong child', wrongDispatch.getSessionFile()), /current conversation branch/)
  await assert.rejects(sendChild('scheduled', 'send to scheduled child', scheduled.getSessionFile()), /unavailable/)

  // Hold an already-read index refresh open across the new dispatch so the
  // same in-flight list promise must re-read rather than return the old run.
  const refresh = app.sessionIndex.refresh.bind(app.sessionIndex)
  const indexRead = deferred(), releaseRefresh = deferred()
  app.sessionIndex.refresh = async derive => {
    await refresh(derive)
    indexRead.resolve()
    await releaseRefresh.promise
  }
  const listing = listChildren()
  await indexRead.promise
  const first = app.subagentRuntime.resume(state, parentSession, child.getSessionId(), 'resume one', { expectedRunId: 'initial', description: 'first resume' })
  let started
  try {
    await assert.rejects(app.subagentRuntime.resume(state, parentSession, child.getSessionId(), 'racing resume'), /already running/)
    started = await first
    await Promise.race([secondRound.promise, started.completion.then(() => assert.fail('resume did not reach its second round'))])
    assert.equal(rosterEvents[0].subagentListChanged, true, 'start invalidates the sidebar')
    const progressEvents = rosterEvents.slice(1)
    assert.ok(progressEvents.length > 0 && progressEvents.every(event => event.subagentListChanged === undefined), 'progress does not invalidate')
    assert.ok(rosterEvents.every(event => event.eventSequence === undefined), 'roster events stay sequence-free')
    app.sessionIndex.refresh = refresh
    releaseRefresh.resolve()
    assert.deepEqual((await listing).find(row => row.path === childPath), childSummary(childPath, 'first resume', 'running'),
      'in-flight listing retries and overlays only the matching running run')
    assert.equal((await app.peekSession(childPath)).subagentRun.runId, started.run.runId)
    await assert.rejects(sendChild(started.run.runId, 'switch model', childPath, { model: imageChoice }), /running subagent keeps/)
    const blockedImage = await sendChild(started.run.runId, '', childPath, { images: [image] })
    assert.equal(blockedImage.accepted, false)
    assert.equal(blockedImage.visionError.code, 'unavailable', 'a text-only child retains its frozen Vision tool ceiling')
    await sendChild(started.run.runId, 'human steer', childPath, { files: [attachment] })
    assert.deepEqual(managed.session.getSteeringMessages(), ['human steer\n\n<file path="instructions.txt">\nRead this fixture.\n</file>'])
  } finally {
    releaseRefresh.resolve()
    releaseReply.resolve()
  }
  const firstResult = await started.completion
  assert.deepEqual((await listChildren()).find(row => row.path === childPath), childSummary(childPath, 'first resume', 'completed'))
  assert.deepEqual(rosterEvents.filter(event => event.subagentListChanged).map(event => event.subagents[0].status), ['running', 'completed'])
  assert.equal(managed.notifications.canStart, true, 'reuse reopens the child bash owner')
  assert.equal(firstResult.writtenFilesScope, 'run')
  assert.deepEqual(firstResult.writtenFiles.map(file => file.displayPath), ['first.txt'])
  const afterFirst = parent.getLeafId()
  await assert.rejects(app.subagentRuntime.resume(state, parentSession, child.getSessionId(), 'old dialog resume', { expectedRunId: 'initial' }), /run changed/)
  file = join(temporary, 'second.txt')
  const secondResult = await (await app.subagentRuntime.resume(state, parentSession, child.getSessionId(), 'resume two', {
    expectedRunId: firstResult.runId, description: 'second resume'
  })).completion
  assert.deepEqual(secondResult.writtenFiles.map(file => file.displayPath), ['second.txt'], 'resume evidence excludes previous runs')
  assert.equal(await readFile(file, 'utf8'), file)
  const disk = SessionManager.open(child.getSessionFile())
  const users = disk.getBranch().filter(entry => entry.type === 'message' && entry.message.role === 'user').map(entry => entry.message.content)
  assert.deepEqual(users.map(content => typeof content === 'string' ? content : content.map(part => part.text).join('')),
    ['resume one', 'human steer\n\n<file path="instructions.txt">\nRead this fixture.\n</file>', 'resume two'],
    'resume and file steering messages persist in the same child')
  assert.deepEqual(await app.subagentRuntime.collectSubagentWritePaths(parent, temporary, afterFirst, sessionsDir), [file])
  assert.equal((await app.subagentRuntime.collectSubagentWritePaths(parent, temporary, beforeResume, sessionsDir)).length, 2)
  const afterSecond = parent.getLeafId()
  parent.branch(afterFirst)
  await assert.rejects(sendChild(secondResult.runId, 'continue on an abandoned branch'), /current conversation branch/)
  assert.deepEqual(await listChildren(), [expectedInterrupted], 'the live leaf hides the abandoned resume, even before writing a selection')
  assert.deepEqual(await app.subagentRuntime.collectSubagentWritePaths(parent, temporary, afterFirst, sessionsDir), [], 'abandoned dispatches do not contribute writes')
  app.sessions.delete(parentPath)
  assert.deepEqual((await listChildren()).find(row => row.path === childPath), childSummary(childPath, 'second resume', 'completed'),
    'once closed, even at the same file stamp, a row follows the last persisted leaf')
  parent.appendCustomEntry('pith_rewind_selection', { operationId: 'test-rewind', target: afterFirst, empty: false })
  assert.deepEqual(await listChildren(), [expectedInterrupted], 'a persisted selection hides the abandoned resume on a disk-only listing too')
  parent.branch(afterSecond)
  parent.appendCustomEntry('pith_rewind_selection', { operationId: 'test-redo', target: afterSecond, empty: false })
  assert.deepEqual((await listChildren()).find(row => row.path === childPath), childSummary(childPath, 'second resume', 'completed'),
    'persisting a redo restores the latest run without access to the live parent roster')
  assert.equal(app.sessions.get(child.getSessionFile()), managed, 'resume retains the one managed instance')
  const nativeStarted = deferred(), releaseNative = deferred()
  let nativeRequests = 0
  managed.session.agent.streamFunction = (selected) => {
    assert.equal(selected.id, imageModel.id)
    const reply = stream(assistant(text('native image reply')))
    if (++nativeRequests !== 1) return reply
    return { ...reply, async *[Symbol.asyncIterator]() { nativeStarted.resolve(); await releaseNative.promise; yield* reply } }
  }
  await sendChild(secondResult.runId, 'resume with a cold parent', childPath, { model: imageChoice, images: [image] })
  const coldParent = app.sessions.get(parentPath)
  sessions.push(coldParent.session)
  assert.equal(app.activeSession, managed, 'loading the owner to send never navigates away from the child')
  const resumed = app.subagentRuntime.liveRunOf(coldParent.subagents, child.getSessionId())
  try {
    await Promise.race([nativeStarted.promise, resumed.completion.then(() => assert.fail('the configured next model must start'))])
    assert.equal((await sendChild(resumed.run.runId, '', childPath, { images: [image] })).accepted, true)
  } finally {
    releaseNative.resolve()
  }
  const coldResult = await resumed.completion
  assert.equal(coldResult.status, 'completed')
  assert.equal(coldResult.model, 'fixture/image-model')
  assert.equal(coldParent.session.model.id, model.id, 'switching the child leaves the parent model alone')
  assert.equal(readDiskSubagentRuns(child.getEntries()).at(-1).start.runId, coldResult.runId)
  assert.ok(child.getBranch().some(entry => entry.type === 'message' && entry.message.role === 'user' &&
    entry.message.content.some(part => part.type === 'text' && part.text === 'resume with a cold parent')))
  assert.equal(child.getBranch().filter(entry => entry.type === 'message' && entry.message.role === 'user' &&
    Array.isArray(entry.message.content) && entry.message.content.some(part => part.type === 'image' && part.data === image.data)).length,
  2, 'native images persist in both resume and steer, including an image-only message')
  await assert.rejects(sendChild(secondResult.runId, 'old send after continuation'), /run changed/)

  // A rail stays open while each finished child is disposed. A resumed
  // instance must reach the same store with a newer transcript sequence.
  const railStore = new PiStore()
  railStore.applySnapshot(await app.peekSession(childPath))
  const originalEmit = app.emit, originalRoute = app.routeEvent, originalCreate = app.createSubagentChildSession
  app.activeSession = coldParent
  app.routeEvent = PiManager.prototype.routeEvent
  app.emit = (channel, event) => {
    originalEmit(channel, event)
    if (channel === 'pi:event' && event.sessionPath === childPath) railStore.dispatch(event)
  }
  app.createSubagentChildSession = async options => {
    const handle = await originalCreate.call(app, options)
    handle.session.agent.streamFunction = selected => {
      assert.equal(selected.id, imageModel.id, 'the next child opening reuses the new model')
      return stream(assistant(text('sent from the rail')))
    }
    return handle
  }
  try {
    let expectedRunId = coldResult.runId
    for (const message of ['first rail message', 'second rail message']) {
      await sendChild(expectedRunId, message)
      const result = await app.subagentRuntime.liveRunOf(coldParent.subagents, child.getSessionId()).completion
      assert.equal(result.status, 'completed')
      assert.equal(app.sessions.has(childPath), false, 'the rail does not keep a managed child running between sends')
      const coldSnapshot = await app.peekSession(childPath)
      assert.equal(coldSnapshot.contextUsage.contextWindow, 64_000, 'cold statistics use the child model window')
      assert.ok(coldSnapshot.contextUsage.tokens > 0, 'the cold ring can estimate the selected branch from disk')
      assert.ok(railStore.getState().messages.some(row => row.role === 'user' &&
        Array.isArray(row.content) && row.content.some(part => part.type === 'text' && part.text === message)),
      'the same open rail receives both sends across managed child lifetimes')
      expectedRunId = result.runId
    }

    const originalRuntime = app.runtime
    const modelLookup = deferred()
    app.runtime = () => modelLookup.promise
    const pendingPeek = app.peekSession(childPath)
    app.runtime = originalRuntime
    const reopenedChild = await app.ensureManagedSessionHeadless(childPath).finally(() => modelLookup.resolve(modelRuntime))
    try {
      const snapshot = await pendingPeek
      assert.ok(snapshot.plan, 'a child opened during model lookup returns the live snapshot')
      assert.equal(app.activeSession, coldParent, 'peeking at a child leaves its parent active')
    } finally {
      await app.disposeManaged(reopenedChild)
    }
  } finally {
    app.emit = originalEmit
    app.routeEvent = originalRoute
    app.createSubagentChildSession = originalCreate
  }
  await app.disposeManaged(coldParent)
  console.log('PASS: sidebar lists only branch-owned latest runs and follows active status, persisted rewind and redo.')
  console.log('PASS: pinned child input steers with files and native images, persists its next model and restores cold context usage.')

  // Exercise the real parent wake route, including the change scope announced
  // before the first reply and the user steer consumed during a later wake.
  {
    const manager = SessionManager.create(temporary, sessionsDir); await materialize(manager)
    const sender = SessionManager.create(temporary, sessionsDir, { parentSession: manager.getSessionFile() })
    app.jevPreferences.mode = 'off'
    app.rewindClient = { call: async () => undefined }
    const parent = await app.buildSession(manager, false)
    const { session } = parent
    sessions.push(session)
    await parent.lifecyclePromise
    const starts = []
    app.routeEvent = (owner, event) => {
      if (owner === parent && event.type === 'agent_start') starts.push(event.changeScopeId)
    }
    const send = message => app.deliverSubagentMessage(parent.path, sender, message)
    const readTurns = () => buildTurns(app.transcriptOf(parent))
    const wakeStarted = deferred(), releaseWake = deferred()
    let requests = 0
    session.agent.streamFunction = () => {
      const reply = stream(assistant(text(`Parent reply ${++requests}`)))
      if (requests !== 3) return reply
      return { ...reply, async *[Symbol.asyncIterator]() {
        wakeStarted.resolve()
        await releaseWake.promise
        yield* reply
      } }
    }
    await session.prompt('delegate the work')
    const scope = starts[0]
    assert.ok(scope)
    assert.deepEqual(await send('first progress report'), { delivered: true })
    assert.deepEqual(starts, [scope, scope], 'an idle child message reopens the preceding scope before it streams')
    const firstWake = readTurns()
    assert.deepEqual(firstWake.map(turn => turn.role), ['user', 'assistant'])
    assert.equal(firstWake[1].assistants.length, 2)
    assert.deepEqual(firstWake[1].insertions.map(({ beforeRound, message }) => [beforeRound, message.details.message]),
      [[1, 'first progress report']], 'the wake notice is inside the group before its reply')

    const nextWake = send('second progress report')
    try {
      await Promise.race([wakeStarted.promise, nextWake.then(() => assert.fail('the second wake never streamed'))])
      await session.steer('manual steer')
    } finally { releaseWake.resolve() }
    assert.deepEqual(await nextWake, { delivered: true })
    const steered = readTurns()
    assert.deepEqual(steered.map(turn => turn.role), ['user', 'assistant'])
    assert.deepEqual(steered[1].insertions.map(({ message }) => message.role === 'user' ? message.queuedDelivery : message.details.message),
      ['first progress report', 'second progress report', 'steer'])
    assert.equal(steered[1].assistants.length, 4, 'the steer and the wake share the original display group')
    assert.ok(steered[1].assistants.every(round => round.changeScopeId === scope), 'steer preserves cumulative file ownership')
    await session.prompt('a new request')
    assert.notEqual(starts.at(-1), scope, 'an independent prompt opens its own scope')
    parent.unsubscribe()
  }
  console.log('PASS: idle child progress wakes and a subsequent user steer share the original fold.')

  // A saved split scope can also be reopened by a completion. All of its
  // rounds still belong to the original exchange when the branch is restored.
  {
    const legacy = SessionManager.inMemory(temporary)
    const scope = (id, phase) => legacy.appendCustomEntry('pith_change_scope', { id, phase })
    const user = content => legacy.appendMessage({ role: 'user', content, timestamp: ++timestamp })
    scope('original')
    user('initial request')
    legacy.appendMessage(assistant(text('initial reply')))
    scope('original', 'end')
    scope('split-wake')
    legacy.appendMessage({ role: 'system', content: '', timestamp: ++timestamp })
    legacy.appendCustomMessageEntry(SUBAGENT_MESSAGE_TYPE, 'progress report', true)
    legacy.appendMessage(assistant(text('first continuation')))
    scope('split-wake', 'end')
    scope('split-wake')
    legacy.appendCustomMessageEntry('bash_task_completion', 'command finished', true)
    legacy.appendMessage(assistant(text('completion reply')))
    user('manual steer')
    legacy.appendMessage(assistant(text('steered reply')))
    scope('split-wake', 'end')
    scope('new')
    user('new request')
    legacy.appendCustomMessageEntry(SUBAGENT_MESSAGE_TYPE, 'progress during a user run', true)
    legacy.appendMessage(assistant(text('new reply')))
    scope('new', 'end')

    const restored = new ChangeScopes(legacy)
    const turns = buildTurns(legacy.getBranch().flatMap(sessionEntryToContextMessages)
      .filter(message => message.role !== 'system').map(message => restored.stamp(message)))
    assert.deepEqual(turns.map(turn => turn.role), ['user', 'assistant', 'user', 'assistant', 'user', 'assistant'])
    assert.deepEqual(turns[1].assistants.map(message => message.changeScopeId), ['original', 'original', 'original'])
    assert.deepEqual(turns[1].insertions.map(({ beforeRound }) => beforeRound), [1, 2])
    assert.equal(turns[3].assistants[0].changeScopeId, 'original')
    assert.equal(turns[5].assistants[0].changeScopeId, 'new')
  }
  console.log('PASS: reopening a legacy split restores its notices and rounds without merging user message groups.')

  // A live run's lease fences restores: rewindRestore can only enter its
  // exclusive window (where stopAll runs) once nothing is running — the
  // existing product contract ("active tasks block restore") stays intact and
  // the stop path is never used to smuggle a restore under a live writer.
  {
    const coordinator = new CheckoutCoordinator()
    const release = coordinator.acquire(temporary, 'run', join(temporary, 'x.jsonl'))
    assert.equal(coordinator.busy(temporary), true, 'a live run marks the workspace busy')
    await assert.rejects(coordinator.withExclusive(temporary, 'restore', async () => {}), error => {
      const code = error?.dto?.code ?? error?.message
      return code === 'busy' || /busy/.test(String(error?.message ?? ''))
    }, 'restore cannot enter while the run lease is held')
    release()
    assert.equal(coordinator.busy(temporary), false)
    assert.equal(await coordinator.withExclusive(temporary, 'restore', async () => 'entered'), 'entered')
  }
  console.log('PASS: run leases fence restores; stopAll never bypasses the busy contract.')

  // Real BashTaskManager + real SDK child: a background command's completion
  // steers the child awake, the run only finishes after the woken round
  // settles, and Stop silences the wake path instead of restarting the child.
  {
    const tasks = new BashTaskManager(join(temporary, 'bash-tasks'), () => {}, task => notifications?.complete(task), new CheckoutCoordinator())
    const drainParent = SessionManager.create(temporary, sessionsDir); await materialize(drainParent)
    const drainChild = SessionManager.create(temporary, sessionsDir, { parentSession: drainParent.getSessionFile() }); await materialize(drainChild)
    let notifications
    const bashServices = { ...services, cwd: temporary }
    const { session: drainSession } = await createAgentSessionFromServices({ services: bashServices, sessionManager: drainChild,
      tools: ['bash'], customTools: [...createManagedBashTools({ tasks, services: bashServices,
        sessionId: drainChild.getSessionId(), sessionPath: drainChild.getSessionFile(),
        maxWaitMs: () => 0, sandboxMode: () => 'danger-full-access', isWaitDeclared: () => drainSession.isToolDeclared('wait'),
        canStart: () => notifications?.canStart ?? false })] })
    sessions.push(drainSession)
    notifications = new TaskNotifications(drainSession, tasks)
    notifications.onWake = () => {}
    const unsubscribeDrain = drainSession.subscribe(event => notifications.observe(event))
    const host = { isClosing: () => false, subagentsEnabled: () => true, subagentReuseEnabled: () => true,
      subagentCommsEnabled: () => false, planRestricted: () => false, frozenToolCeiling: () => null, maxConcurrentSubagents: () => 4,
      subagentTurnLimitOverrideEnabled: () => false, subagentMaxTurns: () => null,
      commandTasks: () => tasks,
      acquireRunLease: () => () => {}, resolveModelSpec: async () => ({}), emitSubagents: () => {}, notifySubagentChildWrite: () => {},
      createChildSession: async () => ({ session: drainSession, sessionManager: drainChild, path: drainChild.getSessionFile(), cwd: temporary,
        runId: crypto.randomUUID(), parentSessionId: drainParent.getSessionId(), resource: { tools: ['bash'], inheritContext: false },
        halt: async () => { drainSession.clearQueue(); await tasks.stopSession(drainChild.getSessionFile()); notifications.pause(); await drainSession.abort() },
        release: () => {}, isSettled: () => !notifications.continuesAtSettled && drainSession.isIdle }) }
    const drainRuntime = new SubagentRuntime(host)
    const drainState = new SubagentParentState(drainParent.getSessionId())
    drainState.notifications = { complete: () => {}, drop: () => {}, canStart: true }
    const bashProfile = { ...profile, name: 'bashworker', tools: ['bash'] }
    const drainRequest = { parentSession: { sessionId: drainParent.getSessionId(), sessionManager: drainParent, getActiveToolNames: () => ['bash'], getCallableToolNames: () => [], getAllTools: () => [], messages: [] },
      parentSessionPath: drainParent.getSessionFile(), parentToolCallId: 'drain-call', profile: bashProfile, description: 'drain', task: 'run bg', runInBackground: false }
    let rounds = 0
    drainSession.agent.streamFunction = () => stream(assistant(++rounds === 1
      ? [call(`bash-${rounds}`, 'bash', { command: 'sleep 0.3; echo finished', mode: 'background' })]
      : text('done')))
    const idleWhileDraining = deferred()
    const offIdle = drainSession.subscribe(event => {
      if (event.type === 'agent_settled') idleWhileDraining.resolve()
    })
    const drained = await drainRuntime.start(drainState, drainRequest)
    await idleWhileDraining.promise
    offIdle()
    assert.equal(drainState.roster.get(drained.run.sessionId).status, 'running')
    await drainRuntime.steer(drainState, drained.run.sessionId, 'check the background work', drained.run.runId)
    const completion = await drained.completion
    const receipt = JSON.parse(drainSession.messages.find(m => m.role === 'toolResult' && m.toolCallId === 'bash-1').content[0].text)
    assert.equal(receipt.waitTarget, undefined, 'a bash-only child receives the automatic completion path')
    assert.match(receipt.guidance, /automatically/)
    assert.equal(rounds, 4, 'a human message reaches the child during drain before the background completion wakes it')
    assert.ok(drainChild.getBranch().some(entry => entry.type === 'message' && entry.message.role === 'user' &&
      entry.message.content.some(part => part.type === 'text' && part.text === 'check the background work')))
    assert.equal(readDiskSubagentRuns(drainChild.getEntries()).length, 1, 'the human message belongs to the live delegation')
    assert.equal(completion.status, 'completed')
    assert.equal(tasks.list(drainChild.getSessionFile())[0].status, 'succeeded', 'the run waited for the real process to exit')
    unsubscribeDrain()
    notifications.dispose()
    await tasks.dispose()

    // Stopped wake path: the command may finish, but a paused child never
    // restarts, and the run settles without the woken round.
    const tasks2 = new BashTaskManager(join(temporary, 'bash-tasks-2'), () => {}, task => notifications2?.complete(task), new CheckoutCoordinator())
    const stopChild = SessionManager.create(temporary, sessionsDir, { parentSession: drainParent.getSessionFile() }); await materialize(stopChild)
    let notifications2
    const { session: stopSession } = await createAgentSessionFromServices({ services: bashServices, sessionManager: stopChild,
      tools: ['bash'], customTools: [...createManagedBashTools({ tasks: tasks2, services: bashServices,
        sessionId: stopChild.getSessionId(), sessionPath: stopChild.getSessionFile(),
        maxWaitMs: () => 0, sandboxMode: () => 'danger-full-access', isWaitDeclared: () => stopSession.isToolDeclared('wait'),
        canStart: () => notifications2?.canStart ?? false })] })
    sessions.push(stopSession)
    notifications2 = new TaskNotifications(stopSession, tasks2)
    notifications2.onWake = () => {}
    const unsubscribeStop = stopSession.subscribe(event => notifications2.observe(event))
    let stopRounds = 0
    // Round 1 = the background tool call, round 2 = the same run's post-tool
    // continuation (normal SDK flow). A WAKE by the finished command would be
    // round 3 — that is what Stop must prevent.
    stopSession.agent.streamFunction = () => stream(assistant(++stopRounds === 1
      ? [call(`bash-stop-${stopRounds}`, 'bash', { command: 'sleep 0.3; echo stopped-run', mode: 'background' })]
      : text('continuation')))
    const host2 = { ...host, commandTasks: () => tasks2,
      createChildSession: async () => ({ session: stopSession, sessionManager: stopChild, path: stopChild.getSessionFile(), cwd: temporary,
        runId: crypto.randomUUID(), parentSessionId: drainParent.getSessionId(), resource: { tools: ['bash'], inheritContext: false },
        halt: async () => { stopSession.clearQueue(); await tasks2.stopSession(stopChild.getSessionFile()); notifications2.pause(); await stopSession.abort() },
        release: () => {}, isSettled: () => !notifications2.continuesAtSettled && stopSession.isIdle }) }
    const stopRuntime = new SubagentRuntime(host2)
    const stopState = new SubagentParentState(drainParent.getSessionId())
    const stopped = await stopRuntime.start(stopState, { ...drainRequest, parentSession: { ...drainRequest.parentSession, messages: [] } })
    // Stop against an observed live command, not a host-timing guess: CI process
    // startup can make a fixed delay land before launch or after completion.
    let runningStopTask
    for (let attempt = 0; attempt < 100 && !runningStopTask; attempt++) {
      runningStopTask = tasks2.list(stopChild.getSessionFile()).find(task => task.status === 'running')
      if (!runningStopTask) await delay(10)
    }
    assert(runningStopTask, 'the stopped-run command entered the managed running state')
    assert.equal(stopState.runs.size, 1, 'the child is still owned by the live run before Stop')
    await stopRuntime.stopAll(stopState)
    const stoppedResult = await stopped.completion
    assert.equal(stoppedResult.status, 'aborted')
    assert.equal(stopRounds, 2, 'a stopped child is never re-woken by its command')
    assert.ok(['cancelled', 'interrupted'].includes(tasks2.list(stopChild.getSessionFile())[0].status))
    unsubscribeStop()
    notifications2.dispose()
    await tasks2.dispose()
  }
  console.log('PASS: steering reaches a child while it drains background work, and Stop silences the wake path.')

  // SDK error flags are set without throwing away a failed child's details.
  {
    // `tools: []` is an EMPTY allowlist — it hides customTools too (the
    // same SDK rule the manager works around), routing the call to the
    // immediate-error path that never reaches afterToolCall.
    const { session } = await createAgentSessionFromServices({ services, sessionManager: SessionManager.create(temporary, sessionsDir), tools: ['agent'], customTools: [{
      // A plain JSON object fails prepareToolCall's TypeBox validation and
      // takes the "immediate" error path, which never reaches afterToolCall.
      name: 'agent', label: 'agent', description: 'fixture', parameters: Type.Object({}),
      execute: async () => ({ content: text('failed after writing'), details: { kind: 'pi-app-subagent', subagent: { status: 'failed', writtenFiles: [{ filePath: file }] } } })
    }] })
    sessions.push(session)
    let sawFailure = false
    const previous = session.agent.afterToolCall
    session.agent.afterToolCall = async (context, signal) => { sawFailure = context.isError; return previous?.(context, signal) }
    installSubagentResultHook(session)
    let round = 0
    session.agent.streamFunction = () => stream(assistant(++round === 1 ? [call('failed-child', 'agent', {})] : text('handled')))
    await session.prompt('run')
    const result = session.messages.find(message => message.role === 'toolResult')
    assert(sawFailure); assert(result.isError); assert.equal(result.details.subagent.writtenFiles[0].filePath, file)
  }
  console.log('PASS: real SDK failed delegation retains committed file details and extension error hooks.')
} finally {
  if (agentDirBefore === undefined) delete process.env.PI_CODING_AGENT_DIR
  else process.env.PI_CODING_AGENT_DIR = agentDirBefore
  for (const session of sessions) session.dispose()
  await rm(temporary, { recursive: true, force: true })
}
