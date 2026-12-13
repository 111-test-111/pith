import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import electron from 'electron'
import { _electron } from 'playwright-core'

const repo = fileURLToPath(new URL('../..', import.meta.url))

export async function eventually(read, message, timeout = 15_000) {
  const stop = Date.now() + timeout
  for (;;) {
    const result = await read()
    if (result) return result
    if (Date.now() >= stop) assert.fail(message)
    await delay(60)
  }
}

export async function setupVisualizationApp(root, { settings, providerOrigin, startupFaults = false, packagedExecutable } = {}) {
  const appData = packagedExecutable && process.platform === 'darwin' ? join(root, 'Library', 'Application Support') : root
  if (packagedExecutable && !['darwin', 'linux'].includes(process.platform)) throw new Error('Packaged visualization fixtures require macOS or Linux.')
  const agent = join(root, 'agent'), profile = join(appData, 'pi-app'), project = join(root, 'project')
  const entry = join(root, 'launch.mjs')
  const rendererUrl = packagedExecutable ? undefined : process.env.PITH_TEST_VISUALIZATION_RENDERER_URL
  const fixtureOrigins = [providerOrigin, rendererUrl && new URL(rendererUrl).origin].filter(Boolean).map(origin => `${origin}/`)
  await Promise.all([agent, profile, project].map(path => mkdir(path, { recursive: true })))
  await writeFile(join(profile, 'app-settings.json'), JSON.stringify({ cwd: project, folders: [project], startup: 'resume',
    contextFiles: false, autoNameSessions: false, checkpointsEnabled: true, composerPredictions: false, memoryEnabled: false }))
  await writeFile(join(agent, 'settings.json'), JSON.stringify({ ...settings,
    packages: [], extensions: [], skills: [], prompts: [], themes: [], sessionDir: undefined,
    cacheWarming: 'off', retry: { enabled: false }, compaction: { enabled: false } }), { mode: 0o600 })
  if (!packagedExecutable) await writeFile(entry, `import { app, ipcMain, session } from 'electron'
app.setAppPath(${JSON.stringify(repo)})
app.setPath('appData', ${JSON.stringify(root)})
globalThis.visualizationLogs = []
globalThis.visualizationFaults = {mount: 0, shell: 0, report: 0}
${startupFaults ? `const registerIpc = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) => registerIpc(channel, (event, ...args) => {
  if (channel === 'visualization:open' && globalThis.visualizationFaults.mount < 2) {
    if (globalThis.visualizationFaults.mount++ === 0) throw new Error('Fixture visualization startup failure')
    setTimeout(() => {
      if (!event.sender.isDestroyed()) event.sender.send('visualization:available')
    }, 80)
    return {ok: false, retry: 'capacity'}
  }
  return listener(event, ...args)
})
app.whenReady().then(() => {
  const protocol = session.fromPartition('pith-visualization').protocol
  const register = protocol.handle.bind(protocol)
  const dataRequested = Promise.withResolvers()
  let startupMount
  protocol.handle = (scheme, listener) => register(scheme, async request => {
    const { hostname, pathname: path } = new URL(request.url)
    const faults = globalThis.visualizationFaults
    if (path === '/shell.html' && faults.shell === 0) {
      faults.shell++
      return new Response(null, {status: 503})
    }
    if (path === '/event' && faults.report < 3) {
      faults.report++
      return new Response(null, {status: 503})
    }
    if (path === '/data' || path === '/visualization.html') startupMount ??= hostname
    if (hostname === startupMount && path === '/data') dataRequested.resolve(true)
    if (hostname === startupMount && path === '/visualization.html') {
      // The iframe cannot signal readiness until this response is released.
      const timeout = setTimeout(() => dataRequested.resolve(false), 1000)
      globalThis.visualizationStartupOverlap = await dataRequested.promise
      clearTimeout(timeout)
    }
    return listener(request)
  })
})` : ''}
app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', event => {
    if (contents.getURL().startsWith('pith-visualization:')) {
      globalThis.visualizationLogs.push(event.message)
      if (globalThis.visualizationLogs.length > 40) globalThis.visualizationLogs.shift()
    }
  })
})
${providerOrigin ? `const originalFetch = globalThis.fetch
const fixtureOrigins = ${JSON.stringify(fixtureOrigins)}
globalThis.fetch = (input, options) => fixtureOrigins.some(origin => String(input.url ?? input).startsWith(origin))
  ? originalFetch(input, options) : Promise.reject(Error('Offline visualization fixture'))` : ''}
await import(${JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href)})
`)
  const launch = async () => {
    const env = { ...process.env, PI_CODING_AGENT_DIR: agent, PITH_CDP_PORT: '0' }
    delete env.ELECTRON_RUN_AS_NODE
    if (rendererUrl) env.ELECTRON_RENDERER_URL = rendererUrl
    else delete env.ELECTRON_RENDERER_URL
    // The real packaged binary runs its own main entry, without the fixture's app.setPath().
    if (packagedExecutable) Object.assign(env, { HOME: root, CFFIXED_USER_HOME: root, XDG_CONFIG_HOME: appData })
    const app = await _electron.launch({ executablePath: packagedExecutable ?? electron, args: packagedExecutable ? [] : [entry], env })
    return { app, page: await app.firstWindow() }
  }
  return { agent, profile, project, launch }
}

export async function sendVisualizationPrompt(page, text) {
  const editor = page.locator('[data-main-composer][data-prompt-editor]')
  await editor.fill(text)
  await editor.press('Enter')
}

export async function inVisualization(app, source, guestUrl) {
  return app.evaluate(async ({ webContents }, { expression, url }) => {
    const guest = webContents.getAllWebContents().find(contents => url ? contents.getURL() === url : contents.getURL().startsWith('pith-visualization:'))
    const frame = guest?.mainFrame.frames.find(candidate => candidate.url.includes('/visualization.html'))
    if (!frame) return null
    return frame.executeJavaScript(expression).catch(() => null)
  }, { expression: source, url: guestUrl })
}

// Electron's webview has its own input target, including when the transcript
// clips the guest's top edge. Send pointer input to that native target.
export async function visualizationPointer(app, guestUrl, events) {
  await app.evaluate(async ({ webContents }, { url, events }) => {
    const guest = webContents.getAllWebContents().find(contents => contents.getURL() === url)
    if (!guest) throw new Error('Visualization guest is unavailable')
    const debuggerSession = guest.debugger
    debuggerSession.attach('1.3')
    try {
      for (const event of events) await debuggerSession.sendCommand('Input.dispatchMouseEvent', event)
    } finally {
      debuggerSession.detach()
    }
  }, { url: guestUrl, events })
}

export async function quitVisualizationApp(app) {
  const child = app.process()
  await Promise.all([
    app.waitForEvent('close', { timeout: 15_000 }),
    app.evaluate(({ app }) => { setImmediate(() => app.quit()) })
  ])
  assert.equal(child.exitCode, 0, 'isolated Electron instance quit cleanly')
}

export async function currentVisualizations(page, project) {
  return page.evaluate(async cwd => {
    const snapshot = await window.pi.init(cwd)
    return { path: snapshot.sessionPath, sessionId: snapshot.sessionId, isStreaming: snapshot.isStreaming,
      receipts: snapshot.messages.filter(message => message.role === 'toolResult' && message.toolName === 'visualize') }
  }, project)
}

export async function savedVisualizationState(profile) {
  try { return Object.values(JSON.parse(await readFile(join(profile, 'visualization-state.json'), 'utf8')).states) }
  catch { return [] }
}

// Chromium's element screenshots can omit native guest layers. Capture
// the Electron window compositor so the visualization is present.
export async function captureVisualizationWindow(app, path, bounds) {
  const png = await app.evaluate(async ({ BrowserWindow }, rect) => {
    const window = BrowserWindow.getAllWindows()[0]
    const image = await window.webContents.capturePage()
    if (!rect) return image.toPNG().toString('base64')
    const png = image.toPNG()
    const [width, height] = window.getContentSize()
    // The viewport rect uses CSS pixels, while NativeImage crops bitmap pixels.
    const scaleX = png.readUInt32BE(16) / width, scaleY = png.readUInt32BE(20) / height
    const x = Math.round(rect.x * scaleX), y = Math.round(rect.y * scaleY)
    return image.crop({ x, y,
      width: Math.round((rect.x + rect.width) * scaleX) - x,
      height: Math.round((rect.y + rect.height) * scaleY) - y
    }).toPNG().toString('base64')
  }, bounds)
  await writeFile(path, Buffer.from(png, 'base64'))
}

