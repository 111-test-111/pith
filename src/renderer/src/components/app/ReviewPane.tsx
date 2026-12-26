import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from 'react'
import { ChevronLeft, ChevronRight, Diff, MessageIncoming } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/motion/select'
import { PANE_PICKER_ROW } from '@/lib/input-style'
import { Tooltip } from '@/components/motion/tooltip'
import { refreshViewportVisibility, useViewportVisibility } from '@/lib/hooks/use-viewport-visibility'
import type { DiffLayout } from '@/lib/diff-layout'
import { useDiffLayout } from '@/lib/diff-style'
import {
  extractReviewTurns,
  sumWrittenFileStats,
  type WrittenFile
} from '@/lib/turn-written-files'
import type { PiStore } from '@/state/pi-store'
import { useI18n } from '@/i18n'
import { estimateDiffHeight, ReviewCollapseButton, ReviewFileHeader, ReviewDiffBody, useDiffBodyHeight } from './ReviewDiff'
import { DiffChangeButtons, DiffLayoutButton, DiffWrapButton, useDiffControls } from './DiffControls'
import { FadeScroll } from './FadeScroll'
import { codeLineHeight, useCodeFontSize } from '@/lib/typography'

interface ReviewPaneProps {
  store: PiStore
  /** Selection also receives the transcript's Review action. */
  focusTurnId: number | null
  onSelectTurn?: (id: number | null) => void
  onRevealPrompt?: (id: string) => void
  wrapLines: boolean
  onWrapLinesChange: (wrap: boolean) => void
  savedCollapsed?: Record<string, boolean>
  onCollapsedChange?: (collapsed: Record<string, boolean>) => void
}

/**
 * Review tab: every turn that changed files, one turn at a time, with each
 * file's diff under a sticky header.
 *
 * Data comes from the same derivation the transcript's changed-files card uses
 * (`extractReviewTurns`), so a turn that lists 3 files there lists exactly 3
 * here — and the turn identity is its first assistant message, which is what
 * that card's Review action hands over.
 *
 * Deliberately only review: no source/git toggle, no editing. Diffs mount as
 * they scroll near the viewport, so a long session's worth of changes opens
 * instantly and only pays for what is being looked at.
 */
export const ReviewPane = memo(function ReviewPane({ store, focusTurnId, onSelectTurn, onRevealPrompt, wrapLines, onWrapLinesChange, savedCollapsed, onCollapsedChange }: ReviewPaneProps) {
  const { t } = useI18n()
  // Select the message log itself, not the whole state: its identity only
  // changes at message boundaries, so an answer streaming in the background
  // never re-renders (or re-derives) the review.
  const messages = useSyncExternalStore(store.subscribe, () => store.getState().messages)
  const cwd = useSyncExternalStore(store.subscribe, () => store.getState().cwd)
  const executionOpenings = useSyncExternalStore(store.subscribe, () => store.getState().plan?.executionOpenings)
  const unsettledScopeId = useSyncExternalStore(store.subscribe, () => {
    const { isStreaming, streaming, activeChangeScopeId } = store.getState()
    return isStreaming || streaming ? activeChangeScopeId : null
  })
  const turns = useMemo(
    () => extractReviewTurns(messages, cwd, { executionOpenings, unsettledScopeId }),
    [messages, cwd, executionOpenings, unsettledScopeId]
  )

  // Reserve the widest pair of monospace totals so switching turns cannot
  // move the picker or its chevron. The two counts have a gap only as a pair.
  const totals = useMemo(() => turns.map(turn => sumWrittenFileStats(turn.files)), [turns])
  const countWidth = useMemo(() => totals.reduce((width, stats) => {
    const added = stats?.added ? `+${stats.added}` : ''
    const removed = stats?.removed ? `−${stats.removed}` : ''
    return Math.max(width, added.length + removed.length + (added && removed ? 1 : 0))
  }, 0), [totals])

  const [localSelectedId, setLocalSelectedId] = useState(focusTurnId)
  const selectedId = onSelectTurn ? focusTurnId : localSelectedId
  const setSelectedId = onSelectTurn ?? setLocalSelectedId
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => savedCollapsed ?? {})
  const [layout, setLayout] = useDiffLayout()
  const [pickerOpened, setPickerOpened] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const turnOptions = useRef<HTMLUListElement>(null)
  const updateCollapsed = (next: Record<string, boolean>) => {
    setCollapsed(next)
    onCollapsedChange?.(next)
  }
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const rowHeight = codeLineHeight(useCodeFontSize())

  useEffect(() => {
    if (!onSelectTurn) setLocalSelectedId(focusTurnId)
  }, [focusTurnId, onSelectTurn])

  // A selection that no longer exists (session switch, rewind) falls back to the
  // newest turn rather than showing nothing.
  const index = useMemo(() => {
    const found = turns.findIndex((turn) => turn.id === selectedId)
    return found >= 0 ? found : turns.length - 1
  }, [turns, selectedId])
  const turn = index >= 0 ? turns[index] : null
  const turnId = turn?.id ?? null

  // Switching turns starts at the top of the new review.
  useLayoutEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 })
  }, [turnId])
  useLayoutEffect(() => refreshViewportVisibility(bodyRef), [collapsed, turn, layout, rowHeight])
  useLayoutEffect(() => {
    if (!pickerOpen) return
    const frame = requestAnimationFrame(() => focusTurnOption(turnOptions.current?.querySelector('[aria-selected="true"]')))
    return () => cancelAnimationFrame(frame)
  }, [pickerOpen])

  if (!turn) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <Diff aria-hidden="true" className="size-5 text-muted-foreground/70" />
        <p className="text-sm font-medium text-foreground">{t('review.emptyTitle')}</p>
        <p className="text-xs leading-ui text-muted-foreground">{t('review.emptyBody')}</p>
      </div>
    )
  }

  const stats = totals[index]
  const collapseKey = (file: WrittenFile) => `${turn.id}:${file.filePath}`
  const allCollapsed = turn.files.every((file) => collapsed[collapseKey(file)])

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Turn switcher, totals and controls shared by all file bodies. */}
      <div className="flex min-h-11 shrink-0 items-center gap-1 border-b border-border px-1.5 py-1">
        <Tooltip content={t('review.prevTurn')}>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            disabled={index <= 0}
            aria-label={t('review.prevTurn')}
            onClick={() => setSelectedId(turns[index - 1].id)}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        <Select value={String(turn.id)} onValueChange={value => setSelectedId(Number(value))} open={pickerOpen}
          onOpenChange={open => { setPickerOpen(open); if (open) setPickerOpened(true) }} textClassName="text-xs" className="min-w-0 flex-1">
          <SelectTrigger aria-label={t('review.selectTurn')} className="app-picker-hover-frame gap-1 px-1.5">
            <span className="shrink-0 tabular-nums text-muted-foreground">{t('review.turnCounter', { n: index + 1, total: turns.length })}</span>
            <span className="min-w-0 flex-1 truncate text-left" title={turn.prompt ?? undefined}>{turn.prompt}</span>
          </SelectTrigger>
          {pickerOpened ? <SelectContent portal className="[&>div]:p-1.5">
            <FadeScroll className="max-h-[min(50vh,22rem)]" contentClassName="pr-0">
              <ul ref={turnOptions} onKeyDown={navigateTurnOptions}>
                {turns.map((option, number) => {
                  const label = t('review.noPrompt', { n: number + 1 }) + (option.prompt ? ' · ' + option.prompt : '')
                  return <SelectItem key={option.id} value={String(option.id)} className={PANE_PICKER_ROW}>
                    <span className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap" title={label}>
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      <ReviewLineCounts stats={totals[number]} />
                    </span>
                  </SelectItem>
                })}
              </ul>
            </FadeScroll>
          </SelectContent> : null}
        </Select>
        <div className="hidden shrink-0 justify-end font-mono text-xs @min-[340px]/sidebar-pane:flex" style={{ width: `${countWidth}ch` }}>
          <ReviewLineCounts stats={stats} />
        </div>
        <Tooltip content={t('review.nextTurn')}>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            disabled={index >= turns.length - 1}
            aria-label={t('review.nextTurn')}
            onClick={() => setSelectedId(turns[index + 1].id)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        {onRevealPrompt && turn.promptKey ? <Tooltip content={t('review.revealPrompt')}>
          <Button variant="ghost" size="icon" className="size-7" aria-label={t('review.revealPrompt')}
            onClick={() => { if (turn.promptKey) onRevealPrompt(turn.promptKey) }}>
            <MessageIncoming aria-hidden className="size-4" />
          </Button>
        </Tooltip> : null}
        {turn.files.some(file => file.patch) ? <DiffLayoutButton layout={layout} onChange={setLayout} /> : null}
        <DiffWrapButton wrap={wrapLines} onChange={onWrapLinesChange} />
        <ReviewCollapseButton allCollapsed={allCollapsed} className="size-7" onClick={() => {
          const next = { ...collapsed }
          for (const file of turn.files) next[collapseKey(file)] = !allCollapsed
          updateCollapsed(next)
        }} />
      </div>

      {/* One scroll container for the whole review, vertical only: the file
          headers stick to its top so the current path stays visible until the
          next file pushes it off. Horizontal scrolling belongs to each diff
          body (a wide row scrolls inside its own frame) — never here, or the
          sticky headers would slide sideways with it. */}
      <div
        ref={bodyRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <div ref={contentRef}>
          {turn.files.map((file) => (
            <ReviewFile
              key={collapseKey(file)}
              file={file}
              scrollRootRef={bodyRef}
              scrollContentRef={contentRef}
              layoutKey={collapsed}
              wrap={wrapLines}
              layout={layout}
              rowHeight={rowHeight}
              collapsed={Boolean(collapsed[collapseKey(file)])}
              onToggle={() =>
                updateCollapsed({ ...collapsed, [collapseKey(file)]: !collapsed[collapseKey(file)] })
              }
            />
          ))}
        </div>
      </div>
    </div>
  )
})

function focusTurnOption(option?: HTMLElement | null) {
  option?.focus({ preventScroll: true })
  option?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}

function navigateTurnOptions(event: KeyboardEvent<HTMLUListElement>) {
  const { key } = event
  if (event.nativeEvent.isComposing || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
  const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')]
  const index = options.findIndex(option => option === document.activeElement)
  const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1 : index + (key === 'ArrowUp' ? -1 : 1)
  event.preventDefault()
  focusTurnOption(options[Math.max(0, Math.min(options.length - 1, next))])
}

function ReviewLineCounts({ stats }: { stats: ReturnType<typeof sumWrittenFileStats> }) {
  if (!stats || (!stats.added && !stats.removed)) return null
  return <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
    {stats.added ? <span className="text-success-text">+{stats.added}</span> : null}
    {stats.removed ? <span className="text-error-text">−{stats.removed}</span> : null}
  </span>
}

/** Keep the sticky header and replace distant diff bodies with their heights. */
function ReviewFile({
  file,
  collapsed,
  onToggle,
  scrollRootRef,
  scrollContentRef,
  layoutKey,
  wrap,
  layout,
  rowHeight
}: {
  file: WrittenFile
  collapsed: boolean
  onToggle: () => void
  scrollRootRef: RefObject<HTMLElement | null>
  scrollContentRef: RefObject<HTMLElement | null>
  layoutKey: unknown
  wrap: boolean
  layout: DiffLayout
  rowHeight: number
}) {
  const { t } = useI18n()
  const { ref, showBody } = useViewportVisibility<HTMLElement>(scrollRootRef, !collapsed)
  const body = useDiffBodyHeight(showBody && !!file.patch, estimateDiffHeight(file.added, file.removed, rowHeight, layout))
  // Every file entry opens on its changes: unchanged context starts folded, and
  // the header's fold control unfolds it per file.
  const controls = useDiffControls(file.patch)
  return (
    <section ref={ref}>
      <ReviewFileHeader displayPath={file.displayPath} fullPath={file.filePath} collapsed={collapsed} onToggle={onToggle} added={file.added} removed={file.removed}
        action={!collapsed && file.patch ? <DiffChangeButtons controls={controls} /> : null} />

      {collapsed ? null : file.patch ? (
        showBody ? (
          <div ref={body.ref}>
            <ReviewDiffBody patch={file.patch} displayPath={file.displayPath} scrollRootRef={scrollRootRef} scrollContentRef={scrollContentRef} layoutKey={layoutKey} wrap={wrap} layout={layout} {...controls.body} />
          </div>
        ) : (
          <div aria-hidden="true" style={{ height: body.height }} />
        )
      ) : (
        <p className="px-3 py-2 text-xs text-muted-foreground">{t('tool.noDiff')}</p>
      )}
    </section>
  )
}
