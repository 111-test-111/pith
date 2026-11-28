/** Native MCP status lifecycle exercised by the real-SDK integration suite. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createPlanFixture } from './plan-fixture.mjs'
import { createMcpOAuthFixture } from './mcp-oauth-fixture.mjs'

const waitFor = async (predicate, message) => {
  for (let attempt = 0; attempt < 500; attempt++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail(message)
}

async function withinDeadline(promise, message) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), 5000)
    })])
  } finally {
    clearTimeout(timer)
  }
}

async function withHeldTurn(session, exercise) {
  const agent = session.agent
  const originalStream = agent.streamFunction
  const { promise: held, resolve: release } = Promise.withResolvers()
  let entered = false, running
  const heldStream = async (...args) => {
    const stream = await originalStream(...args)
    return {
      async *[Symbol.asyncIterator]() {
        entered = true
        await held
        yield* stream
      },
      result: () => stream.result()
    }
  }
  const releaseTurn = () => {
    if (agent.streamFunction === heldStream) agent.streamFunction = originalStream
    release()
    return running
  }
  agent.streamFunction = heldStream
  try {
    running = session.prompt('Hold this local model turn while saving an MCP server.')
    void running.catch(() => {})
    await waitFor(() => entered, 'the model stream is held inside an active turn')
    assert.equal(session.isStreaming, true)
    await exercise(releaseTurn)
  } finally {
    await releaseTurn()?.catch(() => {})
  }
}

async function checkDeferredMcpSignIn(fixture, configPath, pushes, oauth, replacementEntry) {
  const { app, managed: { path: sessionPath }, session } = fixture
  // A pre-existing exposure-only override must not change the preset endpoint's source.
  session.settingsManager.setProjectTrusted(true)
  const projectConfigPath = join(fixture.project, '.pi', 'mcp.json')
  await mkdir(dirname(projectConfigPath), { recursive: true })
  await writeFile(projectConfigPath, JSON.stringify({ mcpServers: { 'deferred-oauth-connect': { exposure: 'deferred' } } }))
  // Keep watching the negative attempts through subsequent reloads and a real browser callback.
  const browserCalls = []
  for (const scenario of ['cancel', 'change', 'connect']) {
    const name = `deferred-oauth-${scenario}`
    const requestId = `${name}-attempt`
    const entry = oauth.entry
    const startPush = pushes.length
    const discovered = () => pushes.slice(startPush).some(push => push.sessionPath === sessionPath &&
      push.servers.some(row => row.name === name && row.status === 'needs-auth'))
    const savedEntry = async () => JSON.parse(await readFile(configPath, 'utf8')).mcpServers[name]
    await withHeldTurn(session, async releaseTurn => {
      await withinDeadline(app.mcpUpsertServer({ scope: 'global', originalName: null, name, entry }),
        `${name}: saving must finish without releasing the model turn`)
      assert.deepEqual(await savedEntry(), entry, 'the new server is on disk during the turn')
      assert.equal(session.isStreaming, true)
      assert.equal(discovered(), false, 'the selected runtime has not discovered the new server yet')

      let settled = false
      const attempt = app.mcpSignIn({ name, sessionPath, requestId, expectedTarget: { sourcePath: configPath, url: entry.url } }, async url => {
        browserCalls.push({ name, streaming: session.isStreaming, discovered: discovered() })
        assert.equal(scenario, 'connect', 'a cancelled or stale attempt must not open a browser')
        assert.equal(new URL(url).origin, new URL(entry.url).origin, 'only the loopback fixture may be opened')
        assert.equal(new URL(url).pathname, '/authorize')
        await oauth.authorize(url)
      }).finally(() => { settled = true })
      void attempt.catch(() => {})
      try {
        await new Promise(resolve => setImmediate(resolve))
        assert.equal(settled, false, 'sign-in waits for the selected session to reload')
        assert.equal(browserCalls.length, 0, 'no browser opens during the held turn')
        if (scenario === 'cancel') {
          assert.equal(app.cancelMcpSignIn(requestId), true, 'the queued attempt is cancellable')
          assert.equal(await withinDeadline(attempt, 'deferred cancellation must settle during the turn'), 'cancelled')
        } else if (scenario === 'change') {
          await withinDeadline(app.mcpUpsertServer({ targetPath: configPath, originalName: name, name, entry: replacementEntry }),
            'changing the saved target must finish without releasing the model turn')
          assert.deepEqual(await savedEntry(), replacementEntry)
        }

        await releaseTurn()
        const result = await withinDeadline(attempt, `${name}: deferred sign-in must settle after the turn`)
        assert.equal(result, { cancel: 'cancelled', change: 'unavailable', connect: 'connected' }[scenario])
        await waitFor(() => !fixture.managed.lifecyclePromise && discovered(), `${name}: the selected runtime reloads and discovers the saved server`)
        assert.deepEqual(await savedEntry(), scenario === 'change' ? replacementEntry : entry, 'sign-in leaves the saved config intact')
        if (scenario !== 'connect') assert.equal(browserCalls.length, 0, 'no late browser open after reload')
      } finally {
        app.cancelMcpSignIn(requestId)
      }
    })
  }
  assert.deepEqual(browserCalls, [{ name: 'deferred-oauth-connect', streaming: false, discovered: true }],
    'only the valid attempt opens the browser, exactly once and after native discovery')
  assert.equal(oauth.exchanges, 1, 'only the deferred success exchanges an OAuth token')
  const row = (await app.mcpState()).servers.find(server => server.name === 'deferred-oauth-connect')
  assert.equal(row?.status, 'connected', 'deferred sign-in reconnects the selected native runtime')
  assert.equal(row.sourcePath, projectConfigPath, 'the roster still edits the trusted override')
  assert.deepEqual(row.entry, { exposure: 'deferred' })

  // A plain row sign-in also cannot call the previous runtime after an external edit.
  const saved = await readFile(configPath, 'utf8')
  const onDisk = JSON.parse(saved)
  onDisk.mcpServers[row.name] = replacementEntry
  await writeFile(configPath, JSON.stringify(onDisk))
  const cancel = new AbortController()
  let opened = false
  try {
    const result = await withinDeadline(app.mcpSignIn({ name: row.name, sessionPath, requestId: 'stale-loaded-endpoint' }, async () => {
      opened = true
      cancel.abort()
    }, cancel.signal), 'the native handler must reject the stale endpoint')
    assert.equal(result, 'unavailable')
    assert.equal(opened, false)
  } finally {
    cancel.abort()
    await writeFile(configPath, saved)
  }
}

export async function checkMcpStatus() {
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR
  let fixture, script, gate, pidDir, extensionApi, configPath, deferredOAuth
  const pushes = []
  const oauth = await createMcpOAuthFixture()
  try {
    fixture = await createPlanFixture({
      loadDiscoveredExtensions: true,
      extensionFactories: [pi => {
        extensionApi = pi
        pi.registerMcpServer('extension-empty', { command: process.execPath, args: [script, 'empty', gate, pidDir] })
      }],
      prepareAgentDir: async agentDir => {
        process.env.PI_CODING_AGENT_DIR = agentDir
        script = join(agentDir, 'status-server.mjs')
        gate = join(agentDir, 'connect-ready')
        pidDir = join(agentDir, 'pids')
        await mkdir(pidDir)
        await writeFile(script, String.raw`
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
const [mode, gate, pidDir] = process.argv.slice(2);
writeFileSync(join(pidDir, String(process.pid)), JSON.stringify({ pid: process.pid, mode }));
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const request = JSON.parse(line);
  if (request.id === undefined) continue;
  let result;
  switch (request.method) {
    case 'initialize':
      if (mode === 'failed') { process.stderr.write('fixture connection failure\n'); process.exit(2); }
      if (mode === 'tools') while (!existsSync(gate)) await new Promise(resolve => setTimeout(resolve, 10));
      result = { protocolVersion: request.params.protocolVersion, capabilities: mode === 'empty' ? { resources: {} } : { tools: {} }, serverInfo: { name: mode, version: '1' } };
      break;
    case 'tools/list': result = { tools: [{ name: 'echo', description: 'Status fixture echo', inputSchema: { type: 'object', properties: {} } }] }; break;
    case 'tools/call': result = { content: [{ type: 'text', text: 'echo' }] }; break;
    case 'resources/list': result = { resources: [] }; break;
    case 'resources/templates/list': result = { resourceTemplates: [] }; break;
    case 'ping': result = {}; break;
    default: process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: -32601, message: 'Method not found' } }) + '\n'); continue;
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n');
}
`)
        const server = mode => ({ command: process.execPath, args: [script, mode, gate, pidDir] })
        configPath = join(agentDir, 'mcp.json')
        await writeFile(configPath, JSON.stringify({ mcpServers: {
          'tools-server': server('tools'), empty: server('empty'), failed: server('failed'),
          disabled: { ...server('disabled'), enabled: false },
          'auth-required': oauth.entry
        } }))
      }
    })
    const emit = fixture.app.emit
    fixture.app.emit = (channel, value) => {
      if (channel === 'pi:mcp-status') pushes.push(JSON.parse(JSON.stringify(value)))
      emit(channel, value)
    }
    await fixture.managed.lifecyclePromise
    const state = () => fixture.app.mcpState()
    const server = async name => (await state()).servers.find(row => row.name === name)
    assert.equal((await server('tools-server')).status, 'connecting', 'startup is observed before any tool registers')
    assert.equal((await server('tools-server')).toolCount, 0)
    const sequence = fixture.managed.eventSequence
    fixture.app.publishMcpStatusIfChanged()
    assert.equal(fixture.managed.eventSequence, sequence, 'status pushes do not consume transcript sequence')

    await writeFile(gate, 'ready')
    for (const [name, status] of [['tools-server', 'connected'], ['empty', 'connected'],
      ['extension-empty', 'connected'], ['failed', 'failed'], ['auth-required', 'needs-auth'], ['disabled', 'disabled']]) {
      await waitFor(async () => (await server(name))?.status === status, `${name} reports ${status}`)
    }
    assert.equal((await server('empty')).toolCount, 0, 'a resource-only server is connected without tools')
    assert.equal((await server('extension-empty')).scope, 'external', 'native registrations keep their original name even without tools')
    assert.equal((await server('extension-empty')).toolCount, 0)
    assert.equal((await server('failed')).toolCount, 0, 'connection failure is visible before registration')
    assert.equal(pushes.at(-1).sessionPath, fixture.managed.path)
    assert(pushes.every(push => !('eventSequence' in push)), 'native status snapshots are sequence-free')

    const request = requestId => ({ requestId, name: 'auth-required', sessionPath: fixture.managed.path })
    let browserUrl
    const openBrowser = async url => { browserUrl = url }
    const cancelAttempt = fixture.app.mcpSignIn(request('cancel-auth'), openBrowser)
    await waitFor(() => browserUrl, 'Pi prepares a local browser authorization URL')
    assert.equal(new URL(browserUrl).pathname, '/authorize')
    assert.equal(await fixture.app.mcpSignIn(request('parallel-auth'), openBrowser), 'busy')
    assert.equal(fixture.app.cancelMcpSignIn('parallel-auth'), false, 'a different attempt cannot cancel sign-in')
    assert.equal(fixture.app.cancelMcpSignIn('cancel-auth'), true)
    assert.equal(await cancelAttempt, 'cancelled')
    assert.equal(oauth.exchanges, 0, 'cancel does not exchange a token')
    assert.equal(await fixture.app.mcpSignIn(request('browser-failure'), async () => { throw new Error('browser fixture failed') }), 'browser-failed')

    const processes = async () => Promise.all((await readdir(pidDir)).map(async name => JSON.parse(await readFile(join(pidDir, name), 'utf8'))))
    assert.equal((await processes()).some(entry => entry.mode === 'disabled'), false, 'disabled servers never launch')
    const firstPid = (await processes()).find(entry => entry.mode === 'tools').pid
    process.kill(firstPid, 'SIGTERM')
    await waitFor(async () => (await server('tools-server')).status === 'disconnected', 'transport exit is observed')
    assert.equal((await server('tools-server')).toolCount, 1, 'retained tool registrations do not falsely report connected')
    assert.equal((await fixture.app.mcpServerDetail('tools-server')).tools.length, 1)

    await fixture.session.prompt('/mcp reconnect tools-server')
    await waitFor(async () => (await server('tools-server')).status === 'connected', 'native reconnect updates status')
    assert(pushes.some(push => push.servers.find(row => row.name === 'tools-server')?.status === 'connecting'))
    const reconnectedPid = (await processes()).find(entry => entry.mode === 'tools' && entry.pid !== firstPid).pid

    const disabled = await fixture.app.setMcpServerDisabled('tools-server', true)
    assert.equal(disabled.servers.find(row => row.name === 'tools-server').status, 'disabled')
    assert.equal((await server('tools-server')).toolCount, 0, 'disabled reload clears the previous tool roster')
    await fixture.app.setMcpServerDisabled('tools-server', false)
    await waitFor(async () => (await server('tools-server')).status === 'connected', 'enabling observes the new native connection')
    const firstSessionPid = (await processes()).find(entry => entry.mode === 'tools' && ![firstPid, reconnectedPid].includes(entry.pid)).pid

    extensionApi.unregisterMcpServer('extension-empty')
    await waitFor(async () => !(await server('extension-empty')), 'unregistering removes a tool-free external server')

    // Two independent sessions in one cwd must never merge their runtime facts.
    await rm(gate)
    browserUrl = undefined
    const beforeSwitch = fixture.app.mcpSignIn(request('switch-auth'), openBrowser)
    await waitFor(() => browserUrl, 'the original session starts a sign-in')
    await fixture.app.newSession(fixture.project)
    assert.equal(await beforeSwitch, 'cancelled', 'switching sessions cancels the original authorization')
    const second = fixture.app.activeSession
    await second.lifecyclePromise
    assert.equal((await server('tools-server')).status, 'connecting', 'another session cannot borrow the first connection')
    assert.equal((await server('tools-server')).toolCount, 0, 'another session cannot borrow the first tool definitions')
    assert.equal((await fixture.app.mcpServerDetail('tools-server')).tools.length, 0)
    assert.equal(pushes.at(-1).sessionPath, second.path)
    process.kill(firstSessionPid, 'SIGTERM')
    await waitFor(() => fixture.app.mcpRuntimeStatuses.get(fixture.managed.resourceLoader)?.get('tools_server')?.status === 'disconnected',
      'the inactive session observes its own transport exit')
    assert.equal((await server('tools-server')).status, 'connecting', 'an inactive transport exit cannot replace selected-session facts')
    await writeFile(gate, 'ready')
    await waitFor(async () => (await server('tools-server')).status === 'connected', 'the selected session connects independently')
    await fixture.app.openSession(fixture.managed.path, fixture.project)
    await waitFor(async () => (await server('tools-server')).status === 'disconnected', 'switching back shows that session\'s disconnected state')
    assert.equal(pushes.at(-1).sessionPath, fixture.managed.path)

    // Shutdown/reload clears old observations before the next native host starts.
    await rm(gate)
    await fixture.app.reloadSession(fixture.managed.path)
    assert.equal((await server('tools-server')).status, 'connecting', 'reload does not retain connected or disconnected state from the old host')
    assert.equal((await server('tools-server')).toolCount, 0)
    await writeFile(gate, 'ready')
    await waitFor(async () => (await server('tools-server')).status === 'connected', 'the new host reports connected after reload')
    const configBeforeSignIn = await readFile(configPath, 'utf8')
    await waitFor(async () => (await server('auth-required')).status === 'needs-auth', 'the reloaded runtime rediscovers the challenge')
    assert.equal(await fixture.app.mcpSignIn(request('complete-auth'), url => oauth.authorize(url)), 'connected')
    assert.equal(oauth.exchanges, 1, 'Pi exchanges the browser callback once with its PKCE verifier')
    assert.equal((await server('auth-required')).status, 'connected', 'login reconnects the same native runtime')
    assert.equal((await fixture.app.mcpServerDetail('auth-required')).tools[0].name, 'mcp__auth_required__authorized_echo')
    assert(pushes.some(push => push.servers.some(row => row.name === 'auth-required' && row.status === 'connected')))
    assert.equal(await readFile(configPath, 'utf8'), configBeforeSignIn, 'sign-in leaves native configuration intact')
    const credentials = await readFile(join(dirname(configPath), 'mcp-auth.json'), 'utf8')
    assert.ok(credentials.includes('fixture-access-'), 'Pi persists the credential in its native OAuth store')
    deferredOAuth = await createMcpOAuthFixture()
    await checkDeferredMcpSignIn(fixture, configPath, pushes, deferredOAuth, oauth.entry)
    assert.equal(oauth.exchanges, 1, 'the changed target never exchanges a token')
    const pushCount = pushes.length
    await fixture.close()
    fixture = null
    assert.equal(pushes.length, pushCount, 'late shutdown callbacks cannot publish state after disposal')
    console.log('PASS: native MCP startup, tool-free servers, authentication, failure, disconnect/reconnect, toggles, same-cwd ownership, reload and shutdown statuses')
    console.log('PASS: native MCP OAuth browser callback, cancellation, browser errors, session ownership and immediate reconnect')
    console.log('PASS: deferred MCP OAuth waits for turn settlement and native discovery; cancelled and changed targets never open a browser')
  } finally {
    try { await fixture?.close() } finally {
      try { await Promise.all([oauth.close(), deferredOAuth?.close()]) } finally {
        if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR
        else process.env.PI_CODING_AGENT_DIR = previousAgentDir
      }
    }
  }
}
