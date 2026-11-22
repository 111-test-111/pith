/// <reference lib="dom" />

/** Injected as source into a dedicated Chromium world in each guest frame.
 * Keep this function self-contained: it has no imports or Electron bindings. */
export function installFindInDocument() {
  type FindWorld = typeof globalThis & {
    pithFindReport?: (payload: string) => void
    pithPageFind?: { search(text: string, revision: number): void; select(index: number, reveal: boolean, serial: number): void; dispose(): void }
  }
  const world = globalThis as FindWorld
  if (world.pithPageFind) return
  const report = (payload: object) => world.pithFindReport?.(JSON.stringify(payload))
  const supported = typeof Highlight === 'function' && /^(text\/|application\/xhtml)/.test(document.contentType)
  const ready = () => report({ ready: true, top: window === window.top, supported })
  if (!supported) { ready(); return }

  const matchName = 'pith-find-match', currentName = 'pith-find-current'
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    ::highlight(${matchName}) { background-color: #ffdb59 !important; color: #271709 !important; }
    ::highlight(${currentName}) { background-color: #ff9e61 !important; color: #271709 !important; }
    @media (prefers-color-scheme: dark) {
      ::highlight(${matchName}) { background-color: #d9a329 !important; }
      ::highlight(${currentName}) { background-color: #ffa46e !important; }
    }
  `)
  const active = new Highlight()
  active.priority = 1
  const styled = new Set<Document | ShadowRoot>()
  let text = '', version = 0, current = -1, serial = 0, matches: Range[][] = []
  let scanTimer: number | undefined
  const observer = new MutationObserver(queueScan)
  const observed = new Set<Document | ShadowRoot>()
  const observe = (root: Document | ShadowRoot) => {
    if (observed.has(root)) return
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'open', 'slot'] })
    observed.add(root)
  }
  const styleRoot = (root: Document | ShadowRoot) => {
    if (styled.has(root)) return
    root.adoptedStyleSheets.push(sheet)
    styled.add(root)
  }

  const parent = (node: Node): Element | null => {
    const root = node.getRootNode()
    return (node as Element | Text).assignedSlot ?? node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
  }
  function* textGroups() {
    const root = document.body ?? document.documentElement
    if (!root) return
    const stack: Node[] = [root]
    const styles = new WeakMap<Element, CSSStyleDeclaration>()
    const blocks = new WeakMap<Element, Element>()
    const css = (element: Element) => {
      let value = styles.get(element)
      if (!value) { value = getComputedStyle(element); styles.set(element, value) }
      return value
    }
    function owner(element: Element): Element {
      const chain: Element[] = []
      let at = element
      for (let next: Element | null; !blocks.has(at) && /^(inline|contents)$/.test(css(at).display) && (next = parent(at)); at = next) chain.push(at)
      const block = blocks.get(at) ?? at
      for (const item of chain) blocks.set(item, block)
      return block
    }
    let block: Element | null = null, total = 0, nodes = 0
    let group = { text: '', runs: [] as { node: Text; start: number; end: number }[] }
    const textLimit = 4 * 1024 * 1024
    // Keep adjacent inline runs (including links/emphasis) searchable together,
    // without joining text across block, frame or line-break boundaries.
    while (stack.length && nodes++ < 120_000 && total < textLimit) {
      const node = stack.pop()!
      if (node instanceof Text) {
        const element = parent(node)
        if (!node.length || !element || css(element).visibility !== 'visible') continue
        const next = owner(element)
        if (block !== next && group.runs.length) { yield group; group = { text: '', runs: [] } }
        block = next
        const value = node.data.slice(0, textLimit - total)
        group.runs.push({ node, start: group.text.length, end: group.text.length + value.length })
        group.text += value
        total += value.length
        continue
      }
      if (!(node instanceof Element) || node.matches('script,style,noscript,template,textarea,select')) continue
      const style = css(node)
      if (style.display === 'none' || style.opacity === '0' || style.contentVisibility === 'hidden') continue
      if (node.matches('br,hr,img,input,iframe,embed,object')) { block = null; continue }
      if (node instanceof HTMLDetailsElement && !node.open) {
        const summary = Array.from(node.children).find(child => child.localName === 'summary')
        if (summary) stack.push(summary)
        continue
      }
      const shadow = node.shadowRoot
      if (shadow) observe(shadow)
      const assigned = node instanceof HTMLSlotElement ? node.assignedNodes({ flatten: true }) : []
      const children = assigned.length ? assigned : (shadow ?? node).childNodes
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i])
    }
    if (group.runs.length) yield group
  }

  function select(index: number, reveal: boolean) {
    const ranges = matches[index]
    current = ranges ? index : -1
    active.clear()
    if (!ranges) return
    for (const range of ranges) active.add(range)
    if (reveal) revealRange(ranges[0])
  }

  function revealRange(range: Range) {
    const element = parent(range.startContainer)
    if (!element) return
    // Content-visibility:auto may not have given offscreen text a box yet.
    if (!range.getClientRects().length) element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const distance = (start: number, end: number, low: number, high: number) =>
      start < low || end > high ? (start + end - low - high) / 2 : 0
    // Use the range rather than its element: one paragraph can contain hits on
    // hundreds of lines. Reveal from inner scrollers out; never honor a site's
    // smooth-scroll rule, which would let rapid navigation chase old targets.
    for (let node: Element | null = element; node && node !== document.scrollingElement; node = parent(node)) {
      const scrollX = node.scrollWidth > node.clientWidth
      const scrollY = node.scrollHeight > node.clientHeight
      if (!scrollX && !scrollY) continue
      const css = getComputedStyle(node)
      const x = scrollX && /^(auto|scroll|hidden)$/.test(css.overflowX)
      const y = scrollY && /^(auto|scroll|hidden)$/.test(css.overflowY)
      if (!x && !y) continue
      const box = node.getBoundingClientRect()
      const sx = node instanceof HTMLElement && node.offsetWidth ? box.width / node.offsetWidth || 1 : 1
      const sy = node instanceof HTMLElement && node.offsetHeight ? box.height / node.offsetHeight || 1 : 1
      const left = box.left + node.clientLeft * sx, top = box.top + node.clientTop * sy
      const hit = range.getClientRects()[0] ?? range.getBoundingClientRect()
      const dx = x ? distance(hit.left, hit.right, left, left + node.clientWidth * sx) / sx : 0
      const dy = y ? distance(hit.top, hit.bottom, top, top + node.clientHeight * sy) / sy : 0
      if (dx || dy) node.scrollBy({ left: dx, top: dy, behavior: 'instant' })
    }
    const hit = range.getClientRects()[0] ?? range.getBoundingClientRect()
    const dx = distance(hit.left, hit.right, 0, innerWidth)
    const dy = distance(hit.top, hit.bottom, 0, innerHeight)
    if (dx || dy) scrollBy({ left: dx, top: dy, behavior: 'instant' })
  }

  function scan() {
    scanTimer = undefined
    if (!text) return
    const previous = matches[current]?.[0]
    const next: Range[][] = []
    const all = new Highlight()
    const roots = new Set<Document | ShadowRoot>()
    const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
    let selected = -1, preferred = -1
    const hiddenFrame = window.frameElement?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) === false
    for (const group of hiddenFrame ? [] : textGroups()) {
      let first = 0
      for (const occurrence of group.text.matchAll(pattern)) {
        const offset = occurrence.index, end = offset + occurrence[0].length
        while (group.runs[first].end <= offset) first++
        const ranges = []
        for (let i = first; i < group.runs.length && group.runs[i].start < end; i++) {
          const run = group.runs[i], range = document.createRange()
          range.setStart(run.node, Math.max(0, offset - run.start))
          range.setEnd(run.node, Math.min(run.end, end) - run.start)
          ranges.push(range)
          all.add(range)
          roots.add(run.node.getRootNode() as Document | ShadowRoot)
        }
        const start = ranges[0]
        if (previous?.startContainer === start.startContainer && previous.startOffset === start.startOffset) selected = next.length
        if (preferred < 0 && start.getBoundingClientRect().bottom > 0) preferred = next.length
        next.push(ranges)
        if (next.length >= 16_384) break
      }
      if (next.length >= 16_384) break
    }
    matches = next
    for (const root of roots) styleRoot(root)
    for (const root of styled) if (!roots.has(root)) unstyle(root)
    CSS.highlights.set(matchName, all)
    CSS.highlights.set(currentName, active)
    select(selected >= 0 ? selected : current >= 0 ? Math.min(current, matches.length - 1) : -1, false)
    report({ revision: version, matches: matches.length, current, serial, preferred: Math.max(0, preferred) })
  }

  function queueScan() {
    if (text && scanTimer === undefined) scanTimer = window.setTimeout(scan, 80)
  }
  function unstyle(root: Document | ShadowRoot) {
    const index = root.adoptedStyleSheets.indexOf(sheet)
    if (index !== -1) root.adoptedStyleSheets.splice(index, 1)
    styled.delete(root)
  }
  function clear() {
    text = ''
    matches = []
    current = -1
    observer.disconnect()
    observed.clear()
    clearTimeout(scanTimer)
    scanTimer = undefined
    removeEventListener('resize', queueScan)
    active.clear()
    CSS.highlights.delete(matchName)
    CSS.highlights.delete(currentName)
    for (const root of styled) unstyle(root)
  }
  const restore = (event: PageTransitionEvent) => { if (event.persisted) ready() }
  world.pithPageFind = {
    search(query, revision) {
      if (!query) { clear(); return }
      text = query
      version = revision
      current = -1
      clearTimeout(scanTimer)
      observe(document)
      addEventListener('resize', queueScan)
      scan()
    },
    select(index, reveal, selectionSerial) {
      serial = selectionSerial
      select(index, reveal)
    },
    dispose() {
      clear()
      removeEventListener('pagehide', clear)
      removeEventListener('pageshow', restore)
      delete world.pithPageFind
    }
  }
  addEventListener('pagehide', clear)
  addEventListener('pageshow', restore)
  ready()
}

export const browserFindSource = `(${installFindInDocument.toString()})()`
