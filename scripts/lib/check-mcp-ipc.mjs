/** Exercise production MCP routes through the packaged preload and an isolated Pi profile. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { _electron } from 'playwright-core'
import electron from 'electron'
import { createMcpOAuthFixture } from './mcp-oauth-fixture.mjs'

async function openMcpSettings(page) {
  await page.getByRole('button', { name: /^(Settings|设置|設定)$/ }).first().click()
  await page.getByRole('tab', { name: 'MCP', exact: true }).click()
}

function waitForConnected(page) {
  return page.locator('[data-mcp-server="workiq"] [data-mcp-status]')
    .and(page.locator('[aria-label="Connected"], [aria-label="已连接"], [aria-label="已連線"]'))
    .waitFor({ state: 'visible' })
}

function waitForAuthorizationUrl(client, index) {
  return client.evaluate(async (_, index) => {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      const url = globalThis.openedMcpAuthorization[index]
      if (url) return url
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    throw new Error('The browser was not opened for MCP authorization')
  }, index)
}

export async function checkMcpIpc(workIqEntry) {
  const repo = fileURLToPath(new URL('../..', import.meta.url))
  const temporary = await mkdtemp(join(tmpdir(), 'pith-mcp-ipc-'))
  const agentDir = join(temporary, 'agent')
  const appData = join(temporary, 'app-data')
  const configPath = join(agentDir, 'mcp.json')
  const authPath = join(agentDir, 'mcp-auth.json')
  const launcher = join(temporary, 'main.mjs')
  const callbackUrl = new URL(workIqEntry.oauth.callbackUrl)
  callbackUrl.port = '' // Use an available port to keep the fixture independent of other running clients.
  const oauth = await createMcpOAuthFixture({ oauth: { ...workIqEntry.oauth, callbackUrl: callbackUrl.href }, toolNames: ['fetch', 'do_action'] })
  let client, diagnostics = ''
  try {
    await mkdir(agentDir)
    await mkdir(appData)
    await writeFile(configPath, '{"mcpServers":{}}\n')
    await writeFile(launcher, `import { app, shell } from 'electron';
app.setAppPath(${JSON.stringify(repo)});
app.setPath('appData', ${JSON.stringify(appData)});
globalThis.openedMcpAuthorization = [];
shell.openExternal = async url => {
  globalThis.openedMcpAuthorization.push(url);
};
await import(${JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href)});`)
    const launch = () => _electron.launch({
      executablePath: electron,
      args: [launcher],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '', ELECTRON_RENDERER_URL: '', PI_CODING_AGENT_DIR: agentDir }
    })
    client = await launch()
    client.process().stderr?.on('data', data => { diagnostics += data.toString() })
    const page = await client.firstWindow({ timeout: 20000 }).catch(error => { throw new Error(String(error) + '\n' + diagnostics) })
    const initial = await page.evaluate(() => window.pi.mcpState())
    assert.equal(initial.global.path, configPath, 'the route writes only the isolated agent profile')
    const payload = { targetPath: configPath, name: 'fixture', originalName: null, entry: { url: 'https://mcp.example.test', enabled: false } }
    const added = await page.evaluate(payload => window.pi.mcpUpsertServer(payload), payload)
    assert.deepEqual(added.servers.find(server => server.name === 'fixture')?.entry, payload.entry)
    const bytes = await readFile(configPath, 'utf8')
    await assert.rejects(page.evaluate(payload => window.pi.mcpUpsertServer(payload), payload), /already exists/)
    await assert.rejects(page.evaluate(base => window.pi.mcpWriteConfig('global', '{}', base), { path: configPath, content: initial.global.content }), /changed while editing/)
    assert.equal(await readFile(configPath, 'utf8'), bytes)
    const renamed = await page.evaluate(payload => window.pi.mcpUpsertServer(payload), { ...payload, originalName: 'fixture', name: 'renamed' })
    assert.ok(!renamed.servers.some(server => server.name === 'fixture'))
    assert.deepEqual(renamed.servers.find(server => server.name === 'renamed')?.entry, payload.entry)
    const removed = await page.evaluate(path => window.pi.mcpDeleteServer(path, 'renamed'), configPath)
    assert.deepEqual(removed.servers, [])
    assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')), { mcpServers: {} })
    console.log('PASS: production Electron IPC adds, edits, and removes servers; duplicates and stale JSON cannot overwrite the file')

    await page.evaluate(() => {
      window.mcpPushes = []
      window.pi.onMcpStatus(push => window.mcpPushes.push(push))
    })
    const sessionPath = await page.evaluate(async () =>
      (await window.pi.mcpState()).sessionPath ?? (await window.pi.newSession()).sessionPath)
    assert.ok(sessionPath, 'sign-in has a selected native session')
    const config = await readFile(configPath, 'utf8')
    const startSignIn = (requestId) => page.evaluate(request => window.pi.mcpSignIn(request), {
      name: 'workiq', requestId, sessionPath, preset: { sourcePath: configPath, entry: oauth.entry }
    })
    const assertNotInstalled = async () => {
      assert.equal(await readFile(configPath, 'utf8'), config)
      assert.equal(await page.evaluate(async () => (await window.pi.mcpState()).servers.some(row => row.name === 'workiq')), false)
      const credentials = await readFile(authPath, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error
        return '{}'
      })
      assert.equal(Object.keys(JSON.parse(credentials)).some(key => key.startsWith('workiq|')), false)
    }

    const denials = [
      { result: 'failed' },
      { result: 'workiq-not-enabled', description: "AADSTS650052: The app is trying to access a service 'fdcc1f02-fc51-4226-8753-f668596af7f7' (Work IQ) that your organization lacks a service principal for." }
    ]
    for (const [index, { result, description }] of denials.entries()) {
      const denied = startSignIn(`electron-denied-${index}`)
      const denyUrl = new URL(await waitForAuthorizationUrl(client, index))
      await assertNotInstalled()
      const denyCallback = new URL(denyUrl.searchParams.get('redirect_uri'))
      denyCallback.searchParams.set('state', denyUrl.searchParams.get('state'))
      denyCallback.searchParams.set('error', 'access_denied')
      if (description) denyCallback.searchParams.set('error_description', description)
      const denial = await fetch(denyCallback)
      await denial.text()
      assert.equal(denial.status, 200)
      assert.equal(await denied, result)
      await assertNotInstalled()
    }

    const cancelled = startSignIn('electron-cancelled')
    await waitForAuthorizationUrl(client, denials.length)
    assert.equal(await page.evaluate(() => window.pi.mcpCancelSignIn('electron-cancelled')), true)
    assert.equal(await cancelled, 'cancelled')
    await assertNotInstalled()
    assert.equal(oauth.exchanges, 0)
    console.log('PASS: pending, denied and cancelled OAuth presets stay out of MCP configuration and credentials')

    const accepted = startSignIn('electron-auth')
    const authorizationUrl = new URL(await waitForAuthorizationUrl(client, denials.length + 1))
    assert.equal(authorizationUrl.pathname, '/authorize')
    const callback = new URL(authorizationUrl.searchParams.get('redirect_uri'))
    assert.ok(callback.port, 'Pi chooses an available loopback port')
    callback.port = ''
    assert.equal(callback.href, callbackUrl.href)
    await oauth.authorize(authorizationUrl)
    assert.equal(await accepted, 'added', diagnostics)
    assert.equal(oauth.exchanges, 1)
    assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')), { mcpServers: { workiq: oauth.entry } })
    await openMcpSettings(page)
    await page.waitForFunction(() => window.mcpPushes.some(push => push.servers.some(row => row.name === 'workiq' && row.status === 'connected' && row.toolCount === 2)))
    await waitForConnected(page)
    const detail = await page.evaluate(() => window.pi.mcpServerDetail('workiq'))
    assert.deepEqual(detail.tools.map(tool => tool.name), ['mcp__workiq__do_action', 'mcp__workiq__fetch'])
    assert.ok((await readFile(authPath, 'utf8')).includes('fixture-access-'))
    assert.equal(await page.evaluate(() => window.pi.mcpCancelSignIn('electron-auth')), false, 'settled attempts release their cancellation ID')
    console.log('PASS: Work IQ OAuth uses a registered public client and discovers mail tools after the loopback callback')

    const firstPid = client.process().pid
    await client.close()
    client = null
    client = await launch()
    assert.notEqual(client.process().pid, firstPid, 'recovery runs in a fresh Electron process')
    const reopened = await client.firstWindow({ timeout: 20000 })
    await openMcpSettings(reopened)
    await waitForConnected(reopened)
    assert.equal(await client.evaluate(() => globalThis.openedMcpAuthorization.length), 0, 'starting Pith reuses Pi credentials without reopening the browser')
    assert.equal(oauth.exchanges, 1, 'the restarted transport reused the saved credentials')
    console.log('PASS: a fresh Electron process restores the MCP connection from Pi credentials')
  } finally {
    try { await client?.close() } finally {
      await oauth.close()
      await rm(temporary, { recursive: true, force: true })
    }
  }
}
