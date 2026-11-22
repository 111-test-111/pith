import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getCachedAgentCodeTokens, type AgentCodeLanguage } from '@/components/agents/agent-code'
import { useCodeThemes } from '@/lib/code-theme-settings'
import { codeTokenCacheKey } from '@/lib/code-themes'
import type { FileHighlightRequest, FileHighlightResponse, FileHighlightWindow } from '@/lib/file-highlight'

const CACHE_BYTES = 8 * 1024 * 1024
// Fetch adjacent rows together so ordinary scrolling can reuse the same window.
const WINDOW_LINES = 64
const cache = new Map<string, { window: FileHighlightWindow; bytes: number }>()
let cacheBytes = 0

function cacheWindow(key: string, window: FileHighlightWindow) {
  const bytes = key.length * 2 + window.lines.reduce((sum, line) => sum + line.reduce((size, token) => size + token.content.length * 2 + 64, 24), 0)
  if (bytes > CACHE_BYTES) return
  cacheBytes -= cache.get(key)?.bytes ?? 0
  cache.delete(key)
  cache.set(key, { window, bytes })
  cacheBytes += bytes
  while (cache.size > 24 || cacheBytes > CACHE_BYTES) {
    const [oldest, entry] = cache.entries().next().value!
    cacheBytes -= entry.bytes
    cache.delete(oldest)
  }
}

/** Source panes request their mounted rows. Bounded read-tool excerpts request
 * all their rows and release the worker as soon as those tokens arrive. */
export function useFileTokens(code: string, language: AgentCodeLanguage, lineCount: number, viewport?: { start: number; end: number; active: boolean }) {
  const [themes] = useCodeThemes()
  const enabled = language !== 'text' && (viewport?.active ?? true)
  const key = useMemo(() => codeTokenCacheKey(code, language, themes), [code, language, themes])
  const full = useMemo(() => language === 'text' ? undefined : getCachedAgentCodeTokens(code, language, themes), [code, language, themes])
  const start = viewport ? Math.floor(viewport.start / WINDOW_LINES) * WINDOW_LINES : 0
  const end = viewport ? Math.min(lineCount, Math.ceil(viewport.end / WINDOW_LINES) * WINDOW_LINES) : lineCount
  const [result, setResult] = useState<{ key: string; window: FileHighlightWindow } | null>(null)
  const snapshot = result?.key === key ? result.window : cache.get(key)?.window
  const ready = !!full || (!!snapshot && snapshot.start <= start && snapshot.start + snapshot.lines.length >= end)
  const worker = useRef<Worker | null>(null)
  const sequence = useRef(0)

  // Retained previews keep their last tokens for a warm revisit. Only the
  // active view keeps a worker, and only for this text, grammar and palette.
  useEffect(() => () => {
    worker.current?.terminate()
    worker.current = null
  }, [key, enabled])

  useEffect(() => {
    if (!enabled || ready || start >= end) return
    const existing = worker.current
    const instance = existing ?? new Worker(new URL('../file-highlight-worker.ts', import.meta.url), { type: 'module' })
    worker.current = instance
    const id = ++sequence.current
    let waiting = true
    const stop = () => {
      waiting = false
      instance.terminate()
      if (worker.current === instance) worker.current = null
    }
    instance.onerror = stop
    instance.onmessage = (event: MessageEvent<FileHighlightResponse>) => {
      if (worker.current !== instance || !waiting) return
      if (!event.data) {
        stop()
        return
      }
      if (event.data.id !== id) return
      waiting = false
      const value = { start: event.data.start, lines: event.data.lines }
      cacheWindow(key, value)
      setResult({ key, window: value })
      if (start === 0 && end === lineCount) stop()
    }
    const request: FileHighlightRequest = { id, start, end }
    if (!existing) request.source = { code, language, themes, lineCount }
    instance.postMessage(request)
    return () => {
      if (waiting && worker.current === instance) {
        waiting = false
        instance.postMessage(null)
      }
      instance.onmessage = null
    }
  }, [code, language, themes, lineCount, key, enabled, start, end, ready])

  return useCallback((line: number) => full?.[line] ?? snapshot?.lines[line - snapshot.start], [full, snapshot])
}
