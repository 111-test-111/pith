import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { ChevronLeft, ChevronRight, Diff, WrapText } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { refreshViewportVisibility, useViewportVisibility } from '@/lib/hooks/use-viewport-visibility'
import type { DiffLayout } from '@/lib/diff-layout'
import { cn } from '@/lib/utils'
import {
  extractReviewTurns,
  sumWrittenFileStats,
  type WrittenFile
} from '@/lib/turn-written-files'
import type { PiStore } from '@/state/pi-store'
import { useI18n } from '@/i18n'
import { estimateDiffHeight, ReviewCollapseButton, ReviewFileHeader, ReviewDiffBody, useDiffBodyHeight } from './ReviewDiff'
import { DiffLayoutButton } from './DiffControls'
import { codeLineHeight, useCodeFontSize } from '@/lib/typography'

interface ReviewPaneProps {
  store: PiStore
  /** Selection also receives the transcript's Review action. */
  focusTurnId: number | null
  onSelectTurn?: (id: number | null) => void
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
export const ReviewPane = memo(function ReviewPane({ store, focusTurnId, onSelectTurn, wrapLines, onWrapLinesChange, savedCollapsed, onCollapsedChange }: ReviewPaneProps) {
  const { t } = useI18n()
  // Select the message log itself, not the whole state: its identity only
  // changes at message boundaries, so an answer streaming in the background
  // never re-renders (or re-derives) the review.
  const messages = useSyncExternalStore(store.subscribe, () => store.getState().messages)
  const cwd = useSyncExternalStore(store.subscribe, () => store.getState().cwd)
  /** The plan-approval opening prompt the transcript hides: its turn keeps its
   *  files here, but the switcher labels it by number instead of quoting the
   *  protocol message. */
  const approvalOpeningEntryId = useSyncExternalStore(store.subscribe, () => {
    const plan = store.getState().plan
    return plan?.approval?.status === 'started' ? plan.approval.executionEntryId ?? null : null
  })
  const turns = useMemo(
    () => extractReviewTurns(messages, cwd, approvalOpeningEntryId),
    [messages, cwd, approvalOpeningEntryId]
  )

  const [localSelectedId, setLocalSelectedId] = useState(focusTurnId)
  const selectedId = onSelectTurn ? focusTurnId : localSelectedId
  const setSelectedId = onSelectTurn ?? setLocalSelectedId
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => savedCollapsed ?? {})
  const [layout, setLayout] = useState<DiffLayout>('stacked')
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

  if (!turn) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <Diff aria-hidden="true" className="size-5 text-muted-foreground/70" />
        <p className="text-sm font-medium text-foreground">{t('review.emptyTitle')}</p>
        <p className="text-xs leading-ui text-muted-foreground">{t('review.emptyBody')}</p>
      </div>
    )
  }

  const stats = sumWrittenFileStats(turn.files)
  const collapseKey = (file: WrittenFile) => `${turn.id}:${file.filePath}`
  const allCollapsed = turn.files.every((file) => collapsed[collapseKey(file)])

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Turn switcher, totals and controls shared by all file bodies. */}
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-1.5">
        <Tooltip content={t('review.prevTurn')}>
          <Button
            variant="ghost"
            size="icon"
            disabled={index <= 0}
            aria-label={t('review.prevTurn')}
            onClick={() => setSelectedId(turns[index - 1].id)}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        <span className="min-w-0 flex-1 truncate px-0.5 text-xs text-foreground">
          <span className="text-muted-foreground">
            {t('review.turnCounter', { n: index + 1, total: turns.length })}
          </span>
          {turn.prompt ? <span className="text-muted-foreground/50"> · </span> : null}
          {turn.prompt ?? t('review.noPrompt', { n: index + 1 })}
        </span>
        {stats ? (
          <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
            {stats.added ? (
              <span className="text-emerald-600 dark:text-emerald-400">+{stats.added}</span>
            ) : null}
            {stats.removed ? (
              <span className="text-rose-600 dark:text-rose-400">−{stats.removed}</span>
            ) : null}
          </span>
        ) : null}
        <Tooltip content={t('review.nextTurn')}>
          <Button
            variant="ghost"
            size="icon"
            disabled={index >= turns.length - 1}
            aria-label={t('review.nextTurn')}
            onClick={() => setSelectedId(turns[index + 1].id)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        {turn.files.some(file => file.patch) ? <DiffLayoutButton layout={layout} onChange={setLayout} /> : null}
        <Tooltip content={t('files.wrap')}>
          <Button variant="ghost" size="icon" aria-label={t('files.wrap')} aria-pressed={wrapLines}
            className={cn('shrink-0', wrapLines && 'bg-muted text-primary')} onClick={() => onWrapLinesChange(!wrapLines)}>
            <WrapText aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        <ReviewCollapseButton allCollapsed={allCollapsed} onClick={() => {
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
  return (
    <section ref={ref}>
      <ReviewFileHeader displayPath={file.displayPath} fullPath={file.filePath} collapsed={collapsed} onToggle={onToggle} added={file.added} removed={file.removed} />

      {collapsed ? null : file.patch ? (
        showBody ? (
          <div ref={body.ref}>
            <ReviewDiffBody patch={file.patch} displayPath={file.displayPath} scrollRootRef={scrollRootRef} scrollContentRef={scrollContentRef} layoutKey={layoutKey} wrap={wrap} layout={layout} />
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
