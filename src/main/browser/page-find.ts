import { ipcMain, session, webContents, type WebContents } from 'electron'
import { BROWSER_FIND_QUERY_LIMIT, BROWSER_PARTITION, type BrowserFindRequest, type BrowserFindResult } from '../../shared/browser'
import { browserFindSource } from './find-in-document'

interface Frame {
  session: string
  context: string
  frameId: string
  top: boolean
  ready: boolean
  count: number
  preferred: number
  serial: number
}
interface Match { frame: Frame; index: number }

const binding = 'pithFindReport'
const worldName = 'Pith Page Find'
const maxFrames = 64
const searches = new WeakMap<WebContents, PageFind>()

/** Search only the sender's own browser guest. Web pages never receive IPC or
 * arbitrary evaluation; the fixed find script lives in isolated frame worlds. */
export function registerBrowserFindIpc(): void {
  ipcMain.on('browser:find', (event, request: BrowserFindRequest) => {
    if (!request || !Number.isSafeInteger(request.guestId) || !Number.isSafeInteger(request.revision) ||
      typeof request.query !== 'string' || request.query.length > BROWSER_FIND_QUERY_LIMIT ||
      (request.step !== undefined && !Number.isSafeInteger(request.step))) return
    const host = event.sender
    if (event.senderFrame !== host.mainFrame) return
    const guest = webContents.fromId(request.guestId)
    if (!guest || guest.getType() !== 'webview' || guest.hostWebContents !== host ||
        guest.session !== session.fromPartition(BROWSER_PARTITION)) return
    apply(guest, host, request)
  })
}

function apply(guest: WebContents, host: WebContents, request: BrowserFindRequest): void {
  const running = searches.get(guest)
  if (running?.closing) {
    void running.closing.then(() => { if (!guest.isDestroyed() && !host.isDestroyed()) apply(guest, host, request) })
    return
  }
  if (!request.query) {
    if (running) void running.close().then(() => searches.delete(guest))
    return
  }
  const search = running ?? new PageFind(guest, result => {
    if (!host.isDestroyed()) host.send('browser:find-result', result)
  })
  searches.set(guest, search)
  search.update(request)
}

/** Independent of automation's Playwright session and marker registration.
 * Scan per query/document, then move a selection in the cached frame counts. */
class PageFind {
  private get debugger() { return this.guest.debugger }
  private readonly frames = new Map<string, Frame>()
  private readonly parents = new Map<string, { session: string; frameId: string }>()
  private query = ''
  private revision = -1
  private topReady = false
  private selected?: Match
  private queuedStep = 0
  private serial = 0
  private painting = 0
  private deadline?: ReturnType<typeof setTimeout>
  private attached = false
  private native = false
  private nativeRequest = -1
  private nativeInFlight = false
  private nativeMatches = 0
  private previousResult?: BrowserFindResult
  closing?: Promise<void>

  constructor(private readonly guest: WebContents, private readonly onResult: (result: BrowserFindResult) => void) {
    try {
      this.debugger.attach()
      this.attached = true
      this.debugger.on('message', this.message)
      this.debugger.on('detach', this.detached)
      void this.attachTarget('').catch(() => this.useNative())
    } catch { this.useNative() }
  }

  update({ query, revision, step = 0 }: BrowserFindRequest): void {
    if (revision < this.revision) return
    if (query === this.query && revision === this.revision) {
      if (!step) return
      this.queuedStep += step
      if (this.native) this.stepNative()
      else this.reconcile()
      return
    }
    this.query = query
    this.revision = revision
    this.selected = undefined
    this.queuedStep = step
    this.painting = 0
    if (this.native) { this.searchNative(); return }
    this.topReady = false
    for (const frame of this.frames.values()) this.search(frame)
    clearTimeout(this.deadline)
    this.deadline = setTimeout(() => this.useNative(), 3000)
  }

  private async attachTarget(target: string): Promise<void> {
    await Promise.all([
      this.debugger.sendCommand('Runtime.enable', {}, target || undefined),
      this.debugger.sendCommand('Runtime.addBinding', { name: binding, executionContextName: worldName }, target || undefined),
      this.debugger.sendCommand('Target.setAutoAttach', {
        autoAttach: true, waitForDebuggerOnStart: false, flatten: true,
        filter: [{ type: 'iframe' }, { exclude: true }]
      }, target || undefined)
    ])
    if (!this.attached || this.closing) return
    await this.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', {
      source: browserFindSource, worldName, runImmediately: true
    }, target || undefined)
  }

  private eval(frame: Frame, expression: string): Promise<void> {
    return this.debugger.sendCommand('Runtime.evaluate', {
      expression, uniqueContextId: frame.context
    }, frame.session || undefined).then(() => {}, () => { /* navigated/detached */ })
  }

  private search(frame: Frame): void {
    frame.count = 0
    frame.serial = 0
    if (frame.ready && this.query) {
      void this.eval(frame, `globalThis.pithPageFind?.search(${JSON.stringify(this.query)}, ${this.revision})`)
    }
  }

  private message = (_event: Electron.Event, method: string, params: any, target = '') => {
    if (this.closing || this.native) return
    switch (method) {
      case 'Target.attachedToTarget': {
        const id = params.sessionId
        if (this.parents.size >= maxFrames - 1) break
        this.parents.set(id, { session: target, frameId: params.targetInfo.targetId })
        void this.attachTarget(id).catch(() => {})
        break
      }
      case 'Target.detachedFromTarget':
        this.parents.delete(params.sessionId)
        this.removeFrames(frame => frame.session === params.sessionId)
        break
      case 'Runtime.executionContextCreated': {
        const context = params.context
        if (context.name !== worldName || !context.auxData?.frameId || this.frames.size >= maxFrames) break
        this.frames.set(`${target}:${context.id}`, { session: target, context: context.uniqueId, frameId: context.auxData.frameId,
          top: false, ready: false, count: 0, preferred: 0, serial: 0 })
        break
      }
      case 'Runtime.executionContextDestroyed': {
        const frame = this.frames.get(`${target}:${params.executionContextId}`)
        if (frame) this.removeFrames(candidate => candidate === frame)
        break
      }
      case 'Runtime.executionContextsCleared':
        this.removeFrames(frame => frame.session === target)
        break
      case 'Runtime.bindingCalled': {
        if (params.name !== binding) break
        const frame = this.frames.get(`${target}:${params.executionContextId}`)
        if (!frame) break
        let data: any
        try { data = JSON.parse(params.payload) } catch { break }
        if (data.ready) {
          if (data.top && !data.supported) { this.useNative(); break }
          frame.ready = data.supported === true
          frame.top = data.top === true
          this.search(frame)
          break
        }
        if (!frame.ready || data.revision !== this.revision || !Number.isInteger(data.matches) ||
            data.matches < 0 || data.matches > 16_384) break
        if (frame.top) { this.topReady = true; clearTimeout(this.deadline) }
        frame.count = data.matches
        frame.preferred = Math.max(0, Math.min(data.preferred, frame.count - 1))
        if (this.selected?.frame === frame) {
          if (!frame.count) this.selected = undefined
          else if (data.serial === frame.serial && data.current >= 0 && data.current < frame.count) this.selected.index = data.current
          else this.selected.index = Math.min(this.selected.index, frame.count - 1)
        }
        this.reconcile()
        break
      }
    }
  }

  private removeFrames(remove: (frame: Frame) => boolean): void {
    let changed = false
    for (const [key, frame] of this.frames) {
      if (!remove(frame)) continue
      this.frames.delete(key)
      if (frame.top) this.topReady = false
      if (this.selected?.frame === frame) { this.selected = undefined; this.painting = 0 }
      changed = true
    }
    if (!changed) return
    if (this.topReady) this.reconcile()
    else this.publish(0, 0)
  }

  private ordered(): Frame[] {
    const frames = [...this.frames.values()].filter(frame => frame.count > 0)
    return frames.sort((a, b) => Number(b.top) - Number(a.top))
  }

  private reconcile(): void {
    if (!this.topReady) return
    const frames = this.ordered()
    const total = frames.reduce((sum, frame) => sum + frame.count, 0)
    if (!total) { this.publish(0, 0); return }
    const base = this.selected ?? { frame: frames[0], index: frames[0].preferred }
    if (this.selected && !this.queuedStep) { if (!this.painting) this.publishSelection(); return }
    let index = base.index
    for (const frame of frames) { if (frame === base.frame) break; index += frame.count }
    index = ((index + this.queuedStep) % total + total) % total
    this.queuedStep = 0
    for (const frame of frames) {
      if (index < frame.count) { this.select({ frame, index }); return }
      index -= frame.count
    }
  }

  private select(match: Match): void {
    const serial = ++this.serial
    const previous = this.selected
    this.selected = match
    this.painting = serial
    match.frame.serial = serial
    const paint = [this.eval(match.frame, `globalThis.pithPageFind?.select(${match.index}, true, ${serial})`)]
    if (previous && previous.frame !== match.frame) {
      previous.frame.serial = serial
      paint.push(this.eval(previous.frame, `globalThis.pithPageFind?.select(-1, false, ${serial})`))
    }
    void Promise.all(paint).then(async () => {
      if (this.painting !== serial || this.closing) return
      if (!match.frame.top) await this.revealFrame(match.frame, serial)
      if (this.painting !== serial || this.closing) return
      this.painting = 0
      this.publishSelection()
    })
  }

  private async revealFrame(frame: Frame, serial: number): Promise<void> {
    const target = this.parents.get(frame.session)
    const ownerSession = (target?.frameId === frame.frameId ? target.session : frame.session) || undefined
    try {
      const owner = await this.debugger.sendCommand('DOM.getFrameOwner', { frameId: frame.frameId }, ownerSession)
      if (this.painting === serial && !this.closing && owner.backendNodeId) {
        await this.debugger.sendCommand('DOM.scrollIntoViewIfNeeded', { backendNodeId: owner.backendNodeId }, ownerSession)
      }
    } catch { /* a subframe can disappear between selection and reveal */ }
  }

  private publishSelection(): void {
    if (!this.selected) return
    let ordinal = this.selected.index + 1, total = 0
    for (const frame of this.ordered()) {
      if (frame === this.selected.frame) ordinal += total
      total += frame.count
    }
    this.publish(ordinal, total)
  }

  private publish(ordinal: number, matches: number): void {
    if (this.closing || !this.query || this.guest.isDestroyed()) return
    const previous = this.previousResult
    if (previous?.revision === this.revision && previous.ordinal === ordinal && previous.matches === matches) return
    const result = { guestId: this.guest.id, revision: this.revision, ordinal, matches }
    this.previousResult = result
    this.onResult(result)
  }

  // Keep native find as a fallback for Chromium's non-text viewers (e.g. PDF)
  // and for guests where another debugger prevents isolated-world injection.
  private useNative(): void {
    if (this.native || this.closing || this.guest.isDestroyed()) return
    this.native = true
    clearTimeout(this.deadline)
    this.detachDebugger()
    this.guest.on('found-in-page', this.onNativeResult)
    this.guest.on('dom-ready', this.searchNative)
    if (this.query) this.searchNative()
  }

  private searchNative = () => {
    this.nativeMatches = 0
    this.nativeRequest = -1
    this.clearNativeSelection()
    this.findNative(true, true)
  }

  private findNative(findNext: boolean, forward: boolean): void {
    try {
      this.nativeRequest = this.guest.findInPage(this.query, { forward, findNext })
      this.nativeInFlight = true
    } catch {
      this.nativeInFlight = false
      this.publish(0, 0)
    }
  }

  private stepNative(): void {
    if (this.nativeInFlight || !this.nativeMatches) return
    this.queuedStep %= this.nativeMatches
    if (!this.queuedStep) return
    const direction = Math.sign(this.queuedStep)
    this.queuedStep -= direction
    this.findNative(false, direction > 0)
  }

  private onNativeResult = (_event: Electron.Event, result: Electron.Result) => {
    if (result.requestId !== this.nativeRequest) return
    if (result.matches >= 0) this.nativeMatches = result.matches
    if (result.finalUpdate) {
      // Chromium can emit an empty final update before the real count for the
      // same ID. Accept both until a newer request supersedes this one.
      this.nativeInFlight = false
      this.publish(Math.max(0, result.activeMatchOrdinal), this.nativeMatches)
      if (result.activeMatchOrdinal > 0) this.stepNative()
    }
  }

  private detached = () => {
    this.attached = false
    this.debugger.removeListener('message', this.message)
    this.debugger.removeListener('detach', this.detached)
    this.useNative()
  }

  private clearNativeSelection(): void {
    try { this.guest.stopFindInPage('clearSelection') } catch { /* guest gone */ }
  }

  private detachDebugger(): void {
    if (!this.attached) return
    this.attached = false
    this.debugger.removeListener('message', this.message)
    this.debugger.removeListener('detach', this.detached)
    try { this.debugger.detach() } catch { /* guest gone */ }
  }

  close(): Promise<void> {
    clearTimeout(this.deadline)
    if (this.native && !this.guest.isDestroyed()) {
      this.guest.removeListener('found-in-page', this.onNativeResult)
      this.guest.removeListener('dom-ready', this.searchNative)
      this.clearNativeSelection()
    }
    this.closing = new Promise<void>(resolve => {
      // Clear highlights before disconnecting. A hung guest cannot block the
      // following open indefinitely, and obsolete paint/counts are suppressed.
      const deadline = setTimeout(resolve, 500)
      void Promise.all([...this.frames.values()].filter(frame => frame.ready).map(frame =>
        this.eval(frame, 'globalThis.pithPageFind?.dispose()'))).then(() => { clearTimeout(deadline); resolve() })
    }).then(() => { this.detachDebugger() })
    return this.closing
  }
}
