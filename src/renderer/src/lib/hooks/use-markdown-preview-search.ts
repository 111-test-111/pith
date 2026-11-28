import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { FileSearchOptions, FileSearchResult } from '../file-search'
import { useFilePreviewActive } from '../file-preview-activity'
import { indexMarkdownPreview, markdownMatchRange, revealMarkdownMatch } from '../markdown-preview-search'
import { useFileSearch } from './use-file-search'

export interface FileMarkdownFind {
  query: string
  options: FileSearchOptions
  current: number
  onResult: (value: { result: FileSearchResult; searching: boolean }) => void
}

const allName = 'file-markdown-search-matches', currentName = 'file-markdown-search-active'
const defaultOptions: FileSearchOptions = { matchCase: false, wholeWord: false, regex: false }

export function useMarkdownPreviewSearch(root: RefObject<HTMLDivElement | null>, source: string, find?: FileMarkdownFind) {
  const active = useFilePreviewActive()
  const enabled = active && !!find
  const query = find?.query ?? ''
  const onResult = find?.onResult
  const [snapshot, setSnapshot] = useState<{ source: string; index: ReturnType<typeof indexMarkdownPreview> }>()
  const index = enabled && snapshot?.source === source ? snapshot.index : undefined
  const { result, searching } = useFileSearch(index?.text ?? '', query, find?.options ?? defaultOptions, enabled && !!index, { wildcards: true })
  const pending = searching || (enabled && !!query && !index)
  const ranges = useRef<Range[]>([])

  useLayoutEffect(() => {
    const element = root.current
    if (!enabled || !element) { setSnapshot(undefined); return }
    const scan = () => setSnapshot({ source, index: indexMarkdownPreview(element) })
    // Shiki tokens, lazy math and image fallbacks can alter the text nodes
    // without altering the Markdown source. Never retain superseded endpoints.
    const observer = new MutationObserver(scan)
    observer.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-hidden'] })
    scan()
    return () => observer.disconnect()
  }, [root, enabled, source])

  useLayoutEffect(() => {
    const found: Range[] = [], matches: FileSearchResult['matches'] = []
    if (index) for (const match of result.matches) {
      const range = markdownMatchRange(index, match)
      if (range) { found.push(range); matches.push(match) }
    }
    ranges.current = found
    onResult?.({ result: matches.length === result.matches.length ? result : { ...result, matches }, searching: pending })
    if (!found.length || typeof Highlight === 'undefined' || !CSS.highlights) return
    const all = new Highlight()
    for (const range of found) all.add(range)
    CSS.highlights.set(allName, all)
    return () => { if (CSS.highlights.get(allName) === all) CSS.highlights.delete(allName) }
  }, [index, onResult, pending, result])

  const current = find?.current ?? 0
  useLayoutEffect(() => {
    const element = root.current, matches = ranges.current
    if (!element || !matches.length) return
    const range = matches[((current % matches.length) + matches.length) % matches.length]
    const highlight = typeof Highlight !== 'undefined' && CSS.highlights ? new Highlight(range) : undefined
    if (highlight) {
      highlight.priority = 1
      CSS.highlights.set(currentName, highlight)
    }
    // Let the pane's scroll restoration and pending DOM commits settle first.
    const frame = requestAnimationFrame(() => revealMarkdownMatch(range, element))
    return () => {
      cancelAnimationFrame(frame)
      if (highlight && CSS.highlights.get(currentName) === highlight) CSS.highlights.delete(currentName)
    }
  }, [root, current, index, onResult, pending, result])
}
