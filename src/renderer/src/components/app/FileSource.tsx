import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import type { AgentCodeLineProps, AgentCodeToken } from '@/components/agents/agent-code'
import { Button } from '@/components/motion/button'
import { useFileTokens } from '@/lib/hooks/use-file-tokens'
import { useDiffWindow } from '@/lib/hooks/use-diff-window'
import { fileLanguage } from '@/lib/file-language'
import { displayRow, lineAtRow, wrapCodeLines, type WrappedCode } from '@/lib/code-wrap'
import { sliceCodeTokens } from '@/lib/code-tokens'
import { cn } from '@/lib/utils'
import { codeLineHeight, useCodeFontSize } from '@/lib/typography'
import { useI18n } from '@/i18n'
import { EMPTY_FILE_SEARCH, type FileSearchResult } from '@/lib/file-search'
import { useFileSearchHighlights } from '@/lib/hooks/use-file-search-highlights'
import { useFilePreviewActive } from '@/lib/file-preview-activity'
import type { FileBrowserStore, FileTab } from '@/state/file-browser-store'
import type { DebugBreakpointDTO } from '../../../../shared/types'

/** 3.5rem gutter + 1rem row padding: the horizontal inset around code text. */
const CODE_INSET = 72
/** Re-segment once the resize settles, keeping source DOM stable mid-drag. */
const WRAP_SETTLE_MS = 120
// Leave enough painted rows for a fast trackpad step before React commits.
const SOURCE_BUFFER = { overscan: 24, step: 6 }

/** BeUI token rows composed into a full-height, windowed source viewport.
 * Soft wrap re-segments lines into display rows at the configured code height, so the fixed-row
 * virtualizer, line anchors and search Highlights stay exact with no DOM
 * measurement. Even one huge logical line mounts only its visible segments. */
export function FileSource({ text, tab, store, search, wrap, debugBreakpoints, onToggleBreakpoint }: { text: string; tab: FileTab; store: FileBrowserStore; search?: { result: FileSearchResult; current: number }; wrap: boolean; debugBreakpoints?: DebugBreakpointDTO[]; onToggleBreakpoint?: (line: number) => void }) {
  const { t } = useI18n()
  const previewActive = useFilePreviewActive()
  const rowHeight = codeLineHeight(useCodeFontSize())
  const ref = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)
  const [columns, setColumns] = useState(0)
  const scrollTop = useRef(0)
  const previousLayout = useRef<{ wrapped: WrappedCode | null; lines: string[]; path: string; rowHeight: number } | null>(null)
  const positioned = useRef<{ store: FileBrowserStore; path: string; visit: number; line?: number } | null>(null)
  const lines = useMemo(() => text.split('\n'), [text])
  const gutterColumns = Math.max(3, String(lines.length).length)
  const lineStarts = useMemo(() => { let offset = 0; return lines.map(line => { const start = offset; offset += line.length + 1; return start }) }, [lines])
  const active = search?.result.matches[search.current]
  const wrapped = useMemo(() => wrap && columns >= 8 ? wrapCodeLines(lines, columns) : null, [wrap, columns, lines])
  const rowTop = (line: number, offset = 0) => displayRow(wrapped, line - 1, offset) * rowHeight
  const { start, end, onScroll: measureWindow } = useDiffWindow(ref, wrapped ? wrapped.rows : lines.length, true, 800, rowHeight, false, SOURCE_BUFFER)
  const onScroll = useCallback(() => {
    if (ref.current) scrollTop.current = ref.current.scrollTop
    measureWindow()
  }, [measureWindow])
  const firstLine = wrapped ? lineAtRow(wrapped.prefix, start) : start
  const lastLine = wrapped ? lineAtRow(wrapped.prefix, Math.max(0, end - 1)) : end - 1
  const width = useMemo(() => {
    if (wrap) return 0
    let longest = 0
    for (const line of lines) {
      let columns = 0
      for (const char of line) {
        columns += char === '\t' ? 8 - columns % 8 : char.codePointAt(0)! > 127 ? 2 : 1
      }
      longest = Math.max(longest, columns)
    }
    return Math.min(1000000, longest)
  }, [lines, wrap])
  useLayoutEffect(() => {
    const viewport = ref.current, probe = ruler.current
    if (!wrap || !viewport || !probe) return
    const measure = () => {
      const chWidth = probe.getBoundingClientRect().width / 100
      const inset = Math.max(CODE_INSET, gutterColumns * chWidth + 40)
      if (chWidth > 0 && viewport.clientWidth > 0) setColumns(Math.max(8, Math.floor((viewport.clientWidth - inset - 1) / chWidth)))
    }
    measure()
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(measure, WRAP_SETTLE_MS)
    })
    observer.observe(viewport)
    observer.observe(probe)
    return () => { observer.disconnect(); clearTimeout(timer) }
  }, [wrap, rowHeight, gutterColumns])
  // Preserve the reading position across wrap/width changes, using the old
  // character anchor rather than a pixel offset in a different row layout.
  useLayoutEffect(() => {
    const previous = previousLayout.current
    if (previous && previous.lines === lines && previous.path === tab.path && (previous.wrapped !== wrapped || previous.rowHeight !== rowHeight)) {
      const top = Math.max(0, scrollTop.current - 8), row = Math.floor(top / previous.rowHeight)
      const line = previous.wrapped ? lineAtRow(previous.wrapped.prefix, row) : Math.min(row, lines.length - 1)
      const offset = previous.wrapped ? previous.wrapped.boundaries[Math.min(row, previous.wrapped.rows - 1) * 2] : 0
      ref.current!.scrollTop = displayRow(wrapped, line, offset) * rowHeight + (top % previous.rowHeight) / previous.rowHeight * rowHeight + (scrollTop.current > 0 ? 8 : 0)
      if (wrapped) ref.current!.scrollLeft = 0
    }
    previousLayout.current = { wrapped, lines, path: tab.path, rowHeight }
    onScroll()
  }, [wrapped, lines, tab.path, rowHeight, onScroll])
  useLayoutEffect(() => {
    // A cold wrapped mount first measures its columns. Consume the navigation
    // only when its actual display rows exist, then leave later reflows alone.
    if (wrap && !wrapped) return
    const previous = positioned.current
    if (previous?.store === store && previous.path === tab.path && previous.visit === tab.visit && previous.line === tab.line) return
    positioned.current = { store, path: tab.path, visit: tab.visit, line: tab.line }
    const viewport = ref.current!
    const saved = store.getScroll(tab.path, 'source')
    const line = store.takeNavigationLine(tab)
    viewport.scrollTop = line ? Math.max(0, rowTop(Math.min(line, lines.length)) - viewport.clientHeight / 3) : saved?.top ?? 0
    viewport.scrollLeft = saved?.left ?? 0
    onScroll()
    store.saveScroll(tab.path, 'source', viewport.scrollTop, viewport.scrollLeft)
  }, [store, tab.path, tab.visit, tab.line, wrap, wrapped, rowHeight, onScroll])
  useLayoutEffect(() => {
    if (!active) return
    ref.current!.scrollTop = Math.max(0, rowTop(active.line, active.start - lineStarts[active.line - 1]) - ref.current!.clientHeight / 3)
    onScroll()
  }, [active, wrapped, lineStarts, rowHeight, onScroll])
  const tokensForLine = useFileTokens(text, fileLanguage(tab.path), lines.length, {
    start: firstLine, end: wrap && !wrapped ? 0 : lastLine + 1, active: previewActive
  })
  const highlightVersion = useMemo(() => ({ tokensForLine, wrapped, rowHeight }), [tokensForLine, wrapped, rowHeight])
  useFileSearchHighlights(ref, lineStarts, search?.result.matches ?? EMPTY_FILE_SEARCH.matches, search?.current ?? 0, highlightVersion, start, end)
  return <div ref={ref} data-file-source role="region" aria-label={t('files.source')} tabIndex={0} className="min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
    style={{ overflowAnchor: 'none', '--source-gutter': `max(3.5rem, calc(${gutterColumns}ch + 1.5rem))` } as CSSProperties}
    onScroll={event => {
      const { scrollTop: top, scrollLeft: left, clientHeight } = event.currentTarget
      // A fling or page jump can outrun the mounted rows. In that case fill
      // the new viewport before paint, leaving ordinary wheel updates batched.
      if (top < start * rowHeight || (end < (wrapped?.rows ?? lines.length) && top + clientHeight > end * rowHeight)) {
        flushSync(onScroll)
      } else onScroll()
      store.saveScroll(tab.path, 'source', top, left)
    }}>
    <span ref={ruler} aria-hidden className="pointer-events-none invisible fixed m-0 font-mono text-code-inline" style={{ width: '100ch' }} />
    <pre className="m-0 min-w-full py-2 font-mono text-code text-text-primary" style={wrapped ? undefined : { width: `calc(var(--source-gutter) + 1rem + ${width}ch)` }}>
      <code className="block" style={{ paddingTop: start * rowHeight, paddingBottom: ((wrapped?.rows ?? lines.length) - end) * rowHeight }}>
        {lines.slice(firstLine, lastLine + 1).map((line, index) => {
          const row = firstLine + index
          return <SourceRow key={row} number={row + 1} line={line} tokens={tokensForLine(row)}
            highlighted={!search && tab.line === row + 1}
            breakpoint={debugBreakpoints?.find(item => item.line === row + 1)}
            onToggleBreakpoint={onToggleBreakpoint}
            lineStart={lineStarts[row]} wrapped={wrapped}
            firstSegment={wrapped ? Math.max(start, wrapped.prefix[row]) : 0}
            lastSegment={wrapped ? Math.min(end, wrapped.prefix[row + 1]) : 0} />
        })}
      </code>
    </pre>
  </div>
}

// Overlapping rows keep their token arrays and segment bounds across scrolls.
// Only newly mounted lines and the clipped edges of a wrap need new spans.
const SourceRow = memo(function SourceRow({ number, line, tokens, highlighted, breakpoint, onToggleBreakpoint, lineStart, wrapped, firstSegment, lastSegment }: {
  number: number
  line: string
  tokens?: AgentCodeToken[]
  highlighted: boolean
  breakpoint?: DebugBreakpointDTO
  onToggleBreakpoint?: (line: number) => void
  lineStart: number
  wrapped: WrappedCode | null
  firstSegment: number
  lastSegment: number
}) {
  const { t } = useI18n()
  const showNumber = !wrapped || firstSegment === wrapped.prefix[number - 1]
  return (
    <span data-source-line={number} data-source-offset={wrapped?.boundaries[firstSegment * 2]}
      className={cn('grid grid-cols-[var(--source-gutter)_minmax(0,1fr)]', !wrapped && 'h-[var(--app-line-code)]', highlighted && 'bg-code-highlight')}>
      <span className="relative select-none pr-4 text-right tabular-nums text-text-secondary">
        {breakpoint ? (
          <span aria-hidden className={cn(
            'absolute left-1.5 top-1/2 size-2 -translate-y-1/2 rounded-full',
            breakpoint.verified ? 'bg-destructive' : 'border border-muted-foreground/60'
          )} />
        ) : null}
        {onToggleBreakpoint && showNumber ? (
          <Button variant="ghost"
            type="button"
            aria-pressed={!!breakpoint}
            aria-label={t('debug.toggleBreakpoint', { line: number })}
            onClick={() => onToggleBreakpoint(number)}
            className={cn('h-[var(--app-line-code)] min-w-0 rounded-control px-1 py-0 align-top font-mono text-code hover:text-foreground focus-visible:ring-inset', breakpoint && 'text-foreground/80')}
          >
            {number}
          </Button>
        ) : showNumber ? number : null}
      </span>
      {wrapped ? (
        <span className="min-w-0 pr-4">
          {Array.from({ length: lastSegment - firstSegment }, (_, segment) => {
            const from = wrapped.boundaries[(firstSegment + segment) * 2], to = wrapped.boundaries[(firstSegment + segment) * 2 + 1]
            return <SourceText key={from} code={line.slice(from, to)} tokens={tokens} offset={lineStart + from} className="block h-[var(--app-line-code)] whitespace-pre" />
          })}
        </span>
      ) : <SourceText code={line} tokens={tokens} className="whitespace-pre pr-4" />}
    </span>
  )
})

// A source viewport replaces hundreds of short syntax spans per frame. Clone
// the small set of styled shells and commit a line in one DOM operation.
// Source text is always literal, including markup in HTML and Markdown files.
const tokenShells = new Map<string, HTMLSpanElement>()
function tokenNode(token: AgentCodeToken) {
  const light = token.light ?? 'currentColor'
  const dark = token.dark ?? light
  const key = light + '\0' + dark
  let shell = tokenShells.get(key)
  if (!shell) {
    shell = document.createElement('span')
    shell.dataset.agentCodeToken = ''
    shell.className = 'text-[var(--agent-code-light)] dark:text-[var(--agent-code-dark)]'
    shell.style.setProperty('--agent-code-light', light)
    shell.style.setProperty('--agent-code-dark', dark)
    if (tokenShells.size >= 256) tokenShells.clear()
    tokenShells.set(key, shell)
  }
  const node = shell.cloneNode(false)
  node.textContent = token.content
  return node
}

function SourceText({ code, tokens: line, className, offset }: AgentCodeLineProps & { offset?: number }) {
  const tokens = useMemo(() => offset === undefined ? line : sliceCodeTokens(line, offset, offset + code.length), [line, offset, code.length])
  const ref = useRef<HTMLSpanElement>(null)
  const painted = useRef<AgentCodeToken[] | string | undefined>(undefined)
  useLayoutEffect(() => {
    // Effect replays must preserve the text nodes used by search ranges.
    if (painted.current === (tokens ?? code)) return
    painted.current = tokens ?? code
    const element = ref.current!
    if (!tokens) {
      element.textContent = code
      return
    }
    const fragment = document.createDocumentFragment()
    for (const token of tokens) fragment.appendChild(tokenNode(token))
    element.replaceChildren(fragment)
  }, [code, tokens])
  return <span ref={ref} className={className} />
}
