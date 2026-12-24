import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { getCachedAgentCodeTokens, type AgentCodeLanguage } from '@/components/agents/agent-code'
import { useCodeThemes } from '@/lib/code-theme-settings'
import { codeTokenCacheKey } from '@/lib/code-themes'
import { HIGHLIGHT_PAGE_LINES as PAGE, type FileHighlightRequest, type FileHighlightResponse, type FileHighlightSource, type FileHighlightWindow } from '@/lib/file-highlight'

const CACHE_BYTES = 8 * 1024 * 1024
const MAX_PAGES = 12
const LOOKAHEAD = 3
type Page = FileHighlightWindow & { bytes: number }
type Snapshot = { pages: Map<number, Page>; bytes: number; deferPrefetch?: boolean }
const cache = new Map<string, Snapshot>()
let cacheBytes = 0

// Reopening a file only needs its last mounted window. Speculative pages
// stay local to the live pane so they cannot evict other files' reading positions.
function cacheWindow(key: string, current: Snapshot, first: number, end: number) {
  const pages = new Map<number, Page>()
  let bytes = key.length * 2
  for (const [start, page] of current.pages) {
    if (start < first || start >= end) continue
    pages.set(start, page)
    bytes += page.bytes
  }
  if (!pages.size || bytes > CACHE_BYTES) return
  cacheBytes -= cache.get(key)?.bytes ?? 0
  cache.delete(key)
  cache.set(key, { pages, bytes })
  cacheBytes += bytes
  while (cache.size > 24 || cacheBytes > CACHE_BYTES) {
    const [oldest, entry] = cache.entries().next().value!
    cacheBytes -= entry.bytes
    cache.delete(oldest)
  }
}

// Reuse the line arrays of every retained page, including when reversing
// direction. Keep the mounted range even for unusually dense source lines.
function addPage(snapshot: Snapshot, value: FileHighlightWindow, first: number, end: number): Snapshot {
  const pages = new Map(snapshot.pages)
  const size = value.lines.reduce((sum, line) => sum + line.reduce((n, token) => n + token.content.length * 2 + 64, 24), 0)
  let bytes = snapshot.bytes + size - (pages.get(value.start)?.bytes ?? 0)
  pages.set(value.start, { ...value, bytes: size })
  const center = (first + end - PAGE) / 2
  const farthest = [...pages.keys()].sort((a, b) => Math.abs(b - center) - Math.abs(a - center))
  let deferPrefetch = false
  for (const start of farthest) {
    if (pages.size <= MAX_PAGES && bytes <= CACHE_BYTES) break
    if (start >= first && start < end) continue
    // Do not immediately request an adjacent page evicted under pressure.
    if (start >= first - LOOKAHEAD * PAGE && start < end + LOOKAHEAD * PAGE) deferPrefetch = true
    bytes -= pages.get(start)!.bytes
    pages.delete(start)
  }
  return { pages, bytes, deferPrefetch }
}

// Only one job in flight. Continue straight from a worker reply, without a
// React commit between pages. A distant jump supersedes pending background work.
function createHighlighterSession(key: string, source: FileHighlightSource, pageSize: number) {
  const { lineCount } = source
  let snapshot: Snapshot = cache.get(key) ?? { pages: new Map(), bytes: key.length * 2 }
  let worker: Worker | undefined
  let first = 0, end = 0, backwards = false
  let pending: number | undefined
  let sequence = 0
  const listeners = new Set<() => void>()

  function nextPage() {
    if (first >= end) return
    for (let start = first; start < end; start += pageSize) {
      if (!snapshot.pages.has(start)) return start
    }
    if (snapshot.deferPrefetch || snapshot.bytes >= CACHE_BYTES) return
    for (let distance = 0; distance < LOOKAHEAD; distance++) {
      const before = first - (distance + 1) * pageSize
      const after = end + distance * pageSize
      for (const start of backwards ? [before, after] : [after, before]) {
        if (start >= 0 && start < lineCount && !snapshot.pages.has(start)) return start
      }
    }
  }

  function stop() {
    worker?.terminate()
    worker = undefined
    pending = undefined
  }

  function pump() {
    const start = nextPage()
    if (start === pending) return
    if (start === undefined) {
      worker?.postMessage(null)
      pending = undefined
      return
    }
    // Finish nearby work on direction changes. Abandon a cold grammar scan
    // immediately when jumping away from its target.
    if (pending !== undefined && pending >= first - pageSize && pending < end + pageSize) return
    const request: FileHighlightRequest = { id: ++sequence, start, end: Math.min(start + pageSize, lineCount) }
    if (!worker) {
      const instance = new Worker(new URL('../file-highlight-worker.ts', import.meta.url), { type: 'module' })
      worker = instance
      request.source = source
      instance.onerror = () => { if (instance === worker) stop() }
      instance.onmessage = ({ data }: MessageEvent<FileHighlightResponse>) => {
        if (instance !== worker || pending === undefined) return
        if (!data) return stop()
        if (data.id !== sequence) return
        pending = undefined
        snapshot = addPage(snapshot, data, first, end)
        if (data.start >= first && data.start < end) cacheWindow(key, snapshot, first, end)
        if (snapshot.pages.size * pageSize >= lineCount) stop()
        else pump()
        for (const notify of listeners) notify()
      }
    }
    pending = start
    worker.postMessage(request)
  }

  return {
    stop,
    move(start: number, until: number) {
      backwards = start + until < first + end
      first = start
      end = until
      cacheWindow(key, snapshot, first, end)
      pump()
    },
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    },
    // Offscreen completions populate the cache without invalidating rows or
    // search ranges. Scrolling into a new page reads its latest tokens directly.
    select(start: number, until: number) {
      let selected = snapshot.pages
      return () => {
        for (let line = start; line < until && selected !== snapshot.pages; line += pageSize) {
          if (selected.get(line) !== snapshot.pages.get(line)) selected = snapshot.pages
        }
        return selected
      }
    }
  }
}

/** Source panes request their mounted rows. Bounded read-tool excerpts request
 * all their rows and release the worker as soon as those tokens arrive. */
export function useFileTokens(code: string, language: AgentCodeLanguage, lineCount: number, viewport?: { start: number; end: number; active: boolean }) {
  const [themes] = useCodeThemes()
  const enabled = language !== 'text' && (viewport?.active ?? true)
  const pageSize = viewport ? PAGE : lineCount
  const key = useMemo(() => pageSize + '\0' + codeTokenCacheKey(code, language, themes), [code, language, themes, pageSize])
  const full = useMemo(() => language === 'text' ? undefined : getCachedAgentCodeTokens(code, language, themes), [code, language, themes])
  const first = viewport ? Math.floor(viewport.start / PAGE) * PAGE : 0
  const end = viewport ? Math.min(lineCount, Math.ceil(viewport.end / PAGE) * PAGE) : lineCount
  const session = useMemo(() => createHighlighterSession(key, { code, language, themes, lineCount }, pageSize),
    [key, code, language, themes, lineCount, pageSize])
  const select = useMemo(() => session.select(first, end), [session, first, end])
  const pages = useSyncExternalStore(session.subscribe, select)

  useEffect(() => session.stop, [session, enabled])
  useEffect(() => {
    if (enabled && !full) session.move(first, end)
  }, [session, enabled, full, first, end])

  return useCallback((line: number) => {
    const start = Math.floor(line / pageSize) * pageSize
    return full?.[line] ?? pages.get(start)?.lines[line - start]
  }, [full, pages, pageSize])
}
