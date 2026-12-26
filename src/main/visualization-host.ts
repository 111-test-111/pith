import { app, ipcMain, session, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { randomBytes } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import type { PiManager } from './pi/manager'
import { visualizationState } from './pi/visualization-document'
import {
  isVisualizationMountId, VISUALIZATION_MAX_PENDING_MOUNTS, VISUALIZATION_PALETTE,
  VISUALIZATION_PARTITION, VISUALIZATION_SCHEME, VISUALIZATION_TYPOGRAPHY, visualizationUrl,
  type VisualizationFrameData, type VisualizationOpenResult, type VisualizationRequest, type VisualizationState,
  type VisualizationTheme, type VisualizationAnchor, type VisualizationSelect,
  type VisualizationSelectEvent, type VisualizationSelectReply, type VisualizationScrollEvent, type VisualizationWheel
} from '../shared/visualization'
import { visualizationShell, visualizationShellScript } from './visualization-shell'

export const visualizationScheme = {
  scheme: VISUALIZATION_SCHEME,
  privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true }
}

const BASE_CSP = "default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; worker-src 'none'; media-src 'none'"
const SHELL_CSP = `${BASE_CSP}; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'`
const VIEW_CSP = `${BASE_CSP}; script-src ${VISUALIZATION_SCHEME}:; style-src ${VISUALIZATION_SCHEME}: 'unsafe-inline'; font-src ${VISUALIZATION_SCHEME}:; connect-src 'none'; frame-src 'none'; sandbox allow-scripts`
const ASSET = /^\/assets\/[\w.-]+\.(?:js|css|woff2?)$/
// A full state update also carries initial fields used by calculations. Leave
// room for the envelope and numeric formatting above the 24 KiB tool limit.
const MAX_STATE_BYTES = 32 * 1024
const MAX_STATES = 128
const ATTACH_EXPIRY_MS = 20_000

interface Mount {
  owner: WebContents
  guest?: WebContents
  attaching: boolean
  openedAt: number
  active(): boolean
  sessionPath: string
  stateKey: string
  data: VisualizationFrameData & { title: string }
  height?: number
  select?: { requestId: number; node: VisualizationSelect }
  latestSelectId?: number
}

function requestLocation(value: unknown): value is VisualizationRequest {
  const request = value as VisualizationRequest | null
  return Boolean(request && typeof request.sessionPath === 'string' && request.sessionPath.length <= 4096 &&
    typeof request.sessionId === 'string' && request.sessionId.length <= 160 &&
    typeof request.entryId === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(request.entryId) &&
    typeof request.id === 'string' && /^[a-f0-9-]{36}$/.test(request.id))
}

function themeValue(input: unknown): VisualizationTheme | undefined {
  const theme = input as VisualizationTheme | null
  const empty = theme?.labels?.empty, missing = theme?.labels?.missing
  if (!theme || typeof theme.dark !== 'boolean' || typeof theme.reduceMotion !== 'boolean' ||
      !['en', 'zh-CN', 'zh-TW'].includes(theme.locale) ||
      typeof empty !== 'string' || empty.length > 160 || typeof missing !== 'string' || missing.length > 160) return
  const palette: Record<string, string> = {}
  for (const key of VISUALIZATION_PALETTE) {
    const color = theme.palette?.[key]
    if (typeof color === 'string' && color.length <= 160 && /^[a-z0-9#(),.%\s/+\-]+$/i.test(color)) palette[key] = color
  }
  const typography = Object.fromEntries(Object.entries(VISUALIZATION_TYPOGRAPHY).flatMap(([key, kind]) => {
    const value = theme.typography?.[key as keyof typeof VISUALIZATION_TYPOGRAPHY]
    if (typeof value !== 'string' || value.length > 512) return []
    const allowed = kind === 'font' ? /^[\p{L}\p{M}\p{N}\s"',._-]+$/u
      : kind === 'smoothing' ? /^(auto|antialiased|subpixel-antialiased|none)$/ : /^\d{1,2}px$/
    return allowed.test(value) ? [[key, value]] : []
  }))
  const labels: VisualizationTheme['labels'] = { empty, missing }
  for (const key of ['gridArea', 'chartTotal', 'chartSize', 'mapPointMagnitude', 'chartUnavailable', 'previousStep', 'nextStep'] as const) {
    const value = theme.labels[key]
    if (typeof value === 'string' && value.length <= 200) labels[key] = value
  }
  const advancedChart = theme.labels.advancedChart
  if (advancedChart && typeof advancedChart === 'object') {
    labels.advancedChart = {}
    for (const key of ['chartMinimum', 'chartLowerQuartile', 'chartMedian', 'chartUpperQuartile', 'chartMaximum',
      'chartLowerWhisker', 'chartUpperWhisker', 'chartOutlier', 'chartShowMore', 'chartShowLess'] as const) {
      const value = advancedChart[key]
      if (typeof value === 'string' && value.length <= 160) labels.advancedChart[key] = value
    }
  }
  const cornerStyle = theme.cornerStyle === 'round' ? 'round' : 'squircle'
  return { dark: theme.dark, reduceMotion: theme.reduceMotion, cornerStyle, locale: theme.locale, palette, typography, labels }
}

function location(url: string): URL | undefined {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === `${VISUALIZATION_SCHEME}:` && isVisualizationMountId(parsed.hostname) &&
        !parsed.username && !parsed.password && !parsed.port) return parsed
  } catch { /* malformed subresource */ }
}

function response(body: BodyInit | null, type: string, options?: { csp?: string; asset?: boolean }): Response {
  const headers: Record<string, string> = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  if (options?.csp) headers['Content-Security-Policy'] = options.csp
  if (options?.asset) headers['Access-Control-Allow-Origin'] = '*'
  return new Response(body, { headers })
}

async function eventBody(request: Request): Promise<{ height?: unknown; state?: unknown; select?: unknown; wheels?: unknown }> {
  const reader = request.body?.getReader()
  if (!reader) throw new Error('Empty message')
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      length += chunk.value.byteLength
      if (length > MAX_STATE_BYTES) throw new Error('Message is too large')
      chunks.push(chunk.value)
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid message')
    return value
  } finally { await reader.cancel().catch(() => {}) }
}

function scrollGestures(input: unknown): VisualizationWheel[] {
  if (!Array.isArray(input) || input.length > 32) return []
  return input.flatMap(item => {
    const { deltaY, deltaMode } = (item ?? {}) as VisualizationWheel
    return Number.isFinite(deltaY) && deltaY !== 0 && Math.abs(deltaY) < 32768 &&
      [0, 1, 2].includes(deltaMode) ? [{ deltaY, deltaMode }] : []
  })
}

function selectAnchor(input: unknown, height: number): VisualizationAnchor | undefined {
  if (!input || typeof input !== 'object') return
  const { left, top, width, height: boxHeight } = input as VisualizationAnchor
  if (![left, top, width, boxHeight].every(Number.isFinite) ||
      left < 0 || top < 0 || width <= 0 || width > 32768 || left > 32768 ||
      boxHeight <= 0 || top + boxHeight > height + 1) return
  return { left, top, width, height: boxHeight }
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel !== '' && !rel.startsWith('..') && resolve(root, rel) === path
}

/** Vite imports are proxied only in development. The sandbox never joins the
 * dev server's origin, and its policy still disallows connect-src and popups. */
function devAsset(path: string): boolean {
  const decoded = decodeURIComponent(path)
  if (decoded === '/visualization.html' || decoded === '/@vite/client' || decoded === '/@react-refresh') return true
  if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').some(part => part === '..' || part.startsWith('.env'))) return false
  if (/^\/(?:src|node_modules|@id)\//.test(decoded)) return true
  if (!decoded.startsWith('/@fs/')) return false
  const root = app.getAppPath()
  const vitePath = decoded.slice('/@fs/'.length)
  const pathOnDisk = resolve(process.platform === 'win32' ? vitePath : `/${vitePath}`)
  return ['src/renderer', 'src/shared', 'node_modules'].some(dir => isInside(join(root, dir), pathOnDisk))
}

async function viewAsset(url: URL): Promise<Response> {
  const devServer = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServer) {
    if (!devAsset(url.pathname)) return new Response(null, { status: 404 })
    const target = new URL(devServer)
    target.pathname = url.pathname
    target.search = url.search
    const upstream = await fetch(target, { redirect: 'error' })
    if (!upstream.ok) return new Response(null, { status: 404 })
    return response(upstream.body, upstream.headers.get('content-type') ?? 'application/octet-stream', {
      asset: true, csp: url.pathname === '/visualization.html' ? VIEW_CSP.replace('script-src ', "script-src 'unsafe-inline' ") : undefined
    })
  }
  if (url.pathname === '/visualization.html') {
    const html = await readFile(join(__dirname, '../renderer/visualization.html'), 'utf8')
    return response(html, 'text/html; charset=utf-8', { csp: VIEW_CSP })
  }
  if (!ASSET.test(url.pathname)) return new Response(null, { status: 404 })
  const body = await readFile(join(__dirname, '../renderer', url.pathname))
  const type = url.pathname.endsWith('.js') ? 'text/javascript' : url.pathname.endsWith('.css') ? 'text/css' : 'font/woff2'
  return response(new Uint8Array(body), type, { asset: true })
}

class VisualizationHost {
  private mounts = new Map<string, Mount>()
  private states = new Map<string, VisualizationState>()
  private loadedStates = false
  private saveTimer?: ReturnType<typeof setTimeout>

  private get storagePath(): string { return join(app.getPath('userData'), 'visualization-state.json') }

  private loadStates(): void {
    if (this.loadedStates) return
    this.loadedStates = true
    try {
      const info = lstatSync(this.storagePath)
      if (!info.isFile() || info.size > MAX_STATE_BYTES * MAX_STATES) return
      const saved = JSON.parse(readFileSync(this.storagePath, 'utf8'))
      if (saved?.version === 1) this.states = new Map(Object.entries(saved.states ?? {}).slice(-MAX_STATES) as [string, VisualizationState][])
    } catch { /* Missing or unreadable state starts with the document defaults. */ }
  }

  flush(): void {
    if (!this.saveTimer) return
    clearTimeout(this.saveTimer)
    this.saveTimer = undefined
    const temp = `${this.storagePath}.${randomBytes(8).toString('hex')}.tmp`
    try {
      writeFileSync(temp, JSON.stringify({ version: 1, states: Object.fromEntries(this.states) }), { flag: 'wx', mode: 0o600 })
      renameSync(temp, this.storagePath)
    } catch { try { unlinkSync(temp) } catch { /* No temporary file was written. */ } }
  }

  open(event: IpcMainInvokeEvent, pi: PiManager, request: unknown, payload: unknown): VisualizationOpenResult {
    const sender = event.sender
    if (!event.senderFrame || event.senderFrame !== sender.mainFrame || !requestLocation(request)) return { ok: false }
    const input = payload as { theme?: unknown; title?: unknown } | null
    const theme = themeValue(input?.theme)
    const title = input?.title
    if (!theme || typeof title !== 'string' || title.length > 220) return { ok: false }
    const opened = pi.openVisualization(request)
    if (!opened) return { ok: false }
    const stateKey = `${request.sessionId}:${request.entryId}:${request.id}`
    for (const [id, mount] of this.mounts) {
      if (mount.owner.isDestroyed() || (!mount.guest && Date.now() - mount.openedAt > ATTACH_EXPIRY_MS) ||
          (mount.owner === sender && (mount.sessionPath !== request.sessionPath || mount.stateKey === stateKey))) this.release(id)
    }
    // Bound concurrent startups. The renderer retains each lease for the card's lifetime.
    if ([...this.mounts.values()].filter(mount => mount.owner === sender && mount.height === undefined).length >= VISUALIZATION_MAX_PENDING_MOUNTS) {
      return { ok: false, retry: 'capacity' }
    }
    this.loadStates()
    const { document } = opened
    let state = document.state
    try { state = visualizationState(document, this.states.get(stateKey) ?? {}) } catch { /* Invalid saved state is ignored. */ }
    const mountId = randomBytes(16).toString('hex')
    this.mounts.set(mountId, { owner: sender, attaching: false, openedAt: Date.now(), active: opened.isCurrent, sessionPath: request.sessionPath, stateKey,
      data: { document, state, theme, title } })
    return { ok: true, mountId, url: visualizationUrl(mountId, 'shell.html') }
  }

  private release(id: string): void {
    const mount = this.mounts.get(id)
    if (!mount) return
    this.mounts.delete(id)
    if (!mount.owner.isDestroyed() && !mount.owner.mainFrame?.detached) mount.owner.send('visualization:available')
  }

  close(event: IpcMainInvokeEvent, id: unknown): void {
    if (event.senderFrame === event.sender.mainFrame && isVisualizationMountId(id) && this.mounts.get(id)?.owner === event.sender) {
      this.release(id)
    }
  }

  updateTheme(event: IpcMainInvokeEvent, id: unknown, input: unknown): void {
    if (event.senderFrame !== event.sender.mainFrame || !isVisualizationMountId(id)) return
    const mount = this.mounts.get(id), theme = themeValue(input)
    if (!theme || !mount || mount.owner !== event.sender || !mount.active()) return
    mount.data.theme = theme
    // Only the app-owned shell receives this fixed invocation. Its argument
    // is a validated theme DTO, never model markup or a script from the view.
    const guest = mount.guest
    if (guest && !guest.isDestroyed() && guest.getURL() === visualizationUrl(id, 'shell.html')) {
      void guest.executeJavaScript(`window.pithVisualizationTheme?.(${JSON.stringify(theme)})`).catch(() => {})
    }
  }

  private reportSelect(mountId: string, mount: Mount, input: unknown): void {
    if (!input || typeof input !== 'object' || mount.owner.isDestroyed()) return
    const { requestId, menu } = input as { requestId: number; menu?: { bind?: unknown; anchor?: unknown; value?: unknown } | null }
    if (!Number.isSafeInteger(requestId) || requestId <= 0) return
    const emit = (menu: VisualizationSelectEvent['menu']) =>
      mount.owner.send('visualization:select', { mountId, requestId, menu } satisfies VisualizationSelectEvent)
    if (menu === null) {
      // A close can overtake the open while the shell batches reports.
      mount.latestSelectId = Math.max(requestId, mount.latestSelectId ?? 0)
      if (mount.select?.requestId === requestId) {
        mount.select = undefined
        emit(null)
      }
      return
    }
    if (requestId <= (mount.latestSelectId ?? 0)) return
    mount.latestSelectId = requestId
    const anchor = selectAnchor(menu?.anchor, mount.height ?? 0)
    if (!anchor || typeof menu?.bind !== 'string' || typeof menu.value !== 'string') return
    const pending = [...mount.data.document.nodes]
    while (pending.length) {
      const node = pending.pop()!
      if ('children' in node) pending.push(...node.children)
      if (node.type === 'tabs' || node.type === 'steps') for (const panel of node.panels) pending.push(...panel.children)
      if (node.type !== 'select' || node.bind !== menu.bind || !node.options.some(option => option.value === menu.value)) continue
      mount.select = { requestId, node }
      emit({ anchor, label: node.label, options: node.options, value: menu.value })
      return
    }
  }

  replyToSelect(event: IpcMainInvokeEvent, id: unknown, input: unknown): void {
    if (event.senderFrame !== event.sender.mainFrame || !isVisualizationMountId(id) || !input || typeof input !== 'object') return
    const mount = this.mounts.get(id), guest = mount?.guest, select = mount?.select
    const { requestId, value, restoreFocus } = input as VisualizationSelectReply
    if (!mount || mount.owner !== event.sender || !mount.active() || !select || requestId !== select.requestId ||
        !guest || guest.isDestroyed() || guest.getURL() !== visualizationUrl(id, 'shell.html') ||
        typeof restoreFocus !== 'boolean' || (value !== undefined && !select.node.options.some(option => option.value === value))) return
    mount.select = undefined
    void guest.executeJavaScript(`window.pithVisualizationSelect?.(${JSON.stringify({ requestId, value, restoreFocus })})`).catch(() => {})
  }

  async handle(request: Request): Promise<Response> {
    const url = location(request.url)
    const mount = url && this.mounts.get(url.hostname)
    if (!url || !mount || !mount.attaching || !mount.active()) return new Response(null, { status: 404 })
    if (request.method === 'POST' && url.pathname === '/event') {
      try {
        const event = await eventBody(request)
        if (this.mounts.get(url.hostname) !== mount || !mount.active()) return new Response(null, { status: 404 })
        if (typeof event.height === 'number') {
          const height = Math.ceil(event.height)
          if (Number.isSafeInteger(height) && height > 0 && height !== mount.height && !mount.owner.isDestroyed()) {
            const started = mount.height === undefined
            mount.height = height
            mount.owner.send('visualization:frame', { mountId: url.hostname, height })
            if (started) mount.owner.send('visualization:available')
          }
        }
        if (event.state !== undefined) {
          const state = visualizationState(mount.data.document, event.state)
          if (JSON.stringify(state) !== JSON.stringify(mount.data.state)) {
            mount.data.state = state
            this.states.delete(mount.stateKey)
            this.states.set(mount.stateKey, state)
            if (this.states.size > MAX_STATES) this.states.delete(this.states.keys().next().value!)
            this.saveTimer ??= setTimeout(() => this.flush(), 200)
          }
        }
        if (event.select !== undefined) this.reportSelect(url.hostname, mount, event.select)
        if (event.wheels !== undefined && !mount.owner.isDestroyed()) {
          const wheels = scrollGestures(event.wheels)
          if (wheels.length) mount.owner.send('visualization:scroll', {
            mountId: url.hostname, wheels
          } satisfies VisualizationScrollEvent)
        }
        return new Response(null, { status: 204 })
      } catch { return new Response(null, { status: 400 }) }
    }
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    if (url.pathname === '/shell.html') return response(visualizationShell, 'text/html; charset=utf-8', { csp: SHELL_CSP })
    if (url.pathname === '/shell.js') return response(visualizationShellScript, 'text/javascript; charset=utf-8')
    if (url.pathname === '/data') return response(JSON.stringify(mount.data), 'application/json; charset=utf-8')
    try { return await viewAsset(url) } catch { return new Response(null, { status: 404 }) }
  }

  wire(window: BrowserWindow): void {
    const owner = window.webContents
    const guestSession = session.fromPartition(VISUALIZATION_PARTITION)
    owner.on('will-attach-webview', (event, preferences, params) => {
      const url = location(params.src)
      if (params.partition !== VISUALIZATION_PARTITION) {
        if (url) event.preventDefault()
        return
      }
      const mount = url && this.mounts.get(url.hostname)
      if (!url || params.src !== visualizationUrl(url.hostname, 'shell.html') || !mount || mount.owner !== owner ||
          mount.attaching || !mount.active()) { event.preventDefault(); return }
      mount.attaching = true
      delete preferences.preload
      Object.assign(preferences, { nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
        contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false, allowRunningInsecureContent: false })
    })
    owner.on('did-attach-webview', (_event, guest) => {
      if (guest.session !== guestSession) return
      guest.setWindowOpenHandler(() => ({ action: 'deny' }))
      guest.on('will-redirect', event => event.preventDefault())
      let attachedId: string | undefined
      const bindShell = (target: string) => {
        const url = location(target)
        const mount = url && this.mounts.get(url.hostname)
        if (!url || target !== visualizationUrl(url.hostname, 'shell.html') || !mount || !mount.attaching || mount.owner !== owner ||
            (mount.guest && mount.guest !== guest) || !mount.active()) return undefined
        mount.guest = guest
        attachedId = url.hostname
        return attachedId
      }
      guest.on('did-start-navigation', event => { if (event.isMainFrame) bindShell(event.url) })
      guest.on('did-navigate', (_event, url) => bindShell(url))
      guest.on('will-frame-navigate', event => {
        // An attach can miss the start event, and the child can navigate
        // before dom-ready. A shell commit or its own initiating frame ties
        // this first child navigation to the authorized guest.
        const url = location(event.url)
        const initiator = event.initiator
        const host = attachedId ?? bindShell(initiator?.frameTreeNodeId === guest.mainFrame.frameTreeNodeId
          ? initiator.url : guest.getURL())
        if (event.isMainFrame || !url || url.hostname !== host || url.pathname !== '/visualization.html') event.preventDefault()
      })
      guest.on('dom-ready', () => bindShell(guest.getURL()))
      guest.on('destroyed', () => { if (attachedId) this.release(attachedId) })
      bindShell(guest.getURL())
      guest.setAudioMuted(true)
    })
    const clearWindow = () => {
      for (const [id, mount] of this.mounts) if (mount.owner === owner) this.mounts.delete(id)
    }
    owner.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) clearWindow() })
    owner.on('render-process-gone', clearWindow)
    owner.once('destroyed', clearWindow)
  }

  install(pi: PiManager): void {
    const guestSession = session.fromPartition(VISUALIZATION_PARTITION)
    guestSession.setPermissionCheckHandler(() => false)
    guestSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    guestSession.setDisplayMediaRequestHandler((_request, callback) => callback({}))
    guestSession.on('will-download', event => event.preventDefault())
    guestSession.webRequest.onBeforeRequest((details, callback) => {
      const url = location(details.url)
      callback({ cancel: !url || !this.mounts.has(url.hostname) })
    })
    guestSession.protocol.handle(VISUALIZATION_SCHEME, request => this.handle(request))
    ipcMain.handle('visualization:open', (event, request, payload) => this.open(event, pi, request, payload))
    ipcMain.handle('visualization:close', (event, id) => this.close(event, id))
    ipcMain.handle('visualization:theme', (event, id, theme) => this.updateTheme(event, id, theme))
    ipcMain.handle('visualization:select-reply', (event, id, reply) => this.replyToSelect(event, id, reply))
    app.on('before-quit', () => this.flush())
  }
}

export const visualizationHost = new VisualizationHost()
