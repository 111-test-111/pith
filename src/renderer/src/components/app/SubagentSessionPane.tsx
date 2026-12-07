import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { cn } from '@/lib/utils'
import { RunningLoader } from './RunningLoader'
import { PiStore } from '@/state/pi-store'
import type { ChildComposerDraft } from '@/state/composer-draft'
import { useI18n } from '@/i18n'
import { ChatView, type ReviewPromptLocation } from './ChatView'
import { ReviewPane } from './ReviewPane'
import { SubagentAvatar } from './SubagentAvatar'
import { SubagentComposer } from './SubagentComposer'
import type { ModelDTO, SubagentRunDTO } from '../../../../shared/types'

const EMPTY_MODELS: readonly ModelDTO[] = []

/**
 * The rail uses the child's transcript and parent-owned composer without
 * activating the child (`peekSession`).
 *
 * Live enough on purpose: `main` withholds streaming DELTAS from a session the
 * user is not viewing, so this pane grows a row per committed message/tool
 * result and shows the waiting row while the child works. Progress numbers
 * (tokens, tool calls, status) come from the roster the workspace passes in.
 */
export const SubagentSessionPane = memo(function SubagentSessionPane({
  sessionPath,
  run,
  models = EMPTY_MODELS,
  draft,
  reviewWrapLines,
  onReviewWrapLinesChange,
  onOpenInChat
}: {
  sessionPath: string
  /** The roster row for this child, or null once its run left the roster. */
  run: SubagentRunDTO | null
  models?: readonly ModelDTO[]
  draft?: ChildComposerDraft
  reviewWrapLines: boolean
  onReviewWrapLinesChange: (wrap: boolean) => void
  /** Open the same child in the main chat. */
  onOpenInChat: (path: string) => void
}) {
  const { t } = useI18n()
  // The pane owns its store: the visible chat keeps its own, and neither view
  // can disturb the other's scroll or streaming state.
  const store = useMemo(() => new PiStore(), [])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [scrollResetKey, setScrollResetKey] = useState(0)
  const [reviewTurnId, setReviewTurnId] = useState<number | null>(null)
  const [reviewPrompt, setReviewPrompt] = useState<ReviewPromptLocation | null>(null)
  const reviewing = reviewTurnId !== null
  const returnToChat = useRef<HTMLButtonElement>(null)
  const openedReviewFrom = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    if (reviewing) returnToChat.current?.focus({ preventScroll: true })
    else {
      openedReviewFrom.current?.focus({ preventScroll: true })
      openedReviewFrom.current = null
    }
  }, [reviewing])

  useEffect(() => {
    let cancelled = false
    setLoaded(false)
    setError(null)
    void window.pi.peekSession(sessionPath).then(
      (snapshot) => {
        if (cancelled) return
        store.applySnapshot(snapshot, draft?.input)
        setLoaded(true)
      },
      (cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause))
      }
    )
    // Committed events arrive for every managed session (only streaming deltas
    // are skipped for invisible ones), so the rows land as the child finishes
    // each message/tool call.
    const off = window.pi.onEvent((event) => {
      if (event.sessionPath === sessionPath) store.dispatch(event)
    })
    return () => {
      cancelled = true
      off()
    }
  }, [sessionPath, store, draft])

  const meta = run
    ? [
        run.profile,
        run.model,
        t(`subagent.${run.status}`),
        ...(run.limitReached ? [t('subagent.turnLimit')] : []),
        ...(run.tokens !== undefined ? [t('subagent.tokens', { count: Math.round(run.tokens) })] : []),
        ...(run.toolUses !== undefined ? [t('subagent.toolUses', { count: run.toolUses })] : [])
      ].filter(Boolean).join(' · ')
    : ''

  return (
    <div className="flex h-full min-h-0 flex-col" data-subagent-pane={sessionPath}>
      <header className="flex shrink-0 items-start gap-2 border-b border-border px-3 py-2">
        {reviewing ? (
          <Tooltip content={t('subagent.backToTranscript')}>
            <Button ref={returnToChat} variant="ghost" size="icon" aria-label={t('subagent.backToTranscript')} onClick={() => setReviewTurnId(null)}>
              <ArrowLeft aria-hidden="true" className="size-4" />
            </Button>
          </Tooltip>
        ) : null}
        <SubagentAvatar path={sessionPath} className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-foreground" title={run?.description}>
            {run?.description ?? t('subagent.sessionTab')}
          </p>
          {meta ? <p className="truncate text-caption text-muted-foreground" title={meta}>{meta}</p> : null}
        </div>
        <Button variant="ghost" size="sm" onClick={() => onOpenInChat(sessionPath)}>
          {t('subagent.openInChat')}
        </Button>
      </header>

      {/* Keep the transcript laid out under Review to retain its scroll position. */}
      <div className="relative min-h-0 flex-1">
        <div className={cn('chat-layout flex h-full min-h-0 flex-col', reviewing && 'invisible')} inert={reviewing}>
          {error ? (
            <p className="px-3 py-4 text-xs text-destructive [overflow-wrap:anywhere]">
              {t('subagent.paneError')}
              {` · ${error}`}
            </p>
          ) : loaded ? (
            <>
              <ChatView store={store} scrollResetKey={scrollResetKey}
                reviewPrompt={reviewPrompt} onReviewPromptHandled={() => setReviewPrompt(null)} onReview={(turnId) => {
                const trigger = document.activeElement
                openedReviewFrom.current = trigger instanceof HTMLElement ? trigger : null
                setReviewTurnId(turnId)
              }} />
              <SubagentComposer store={store} models={models} draft={draft} onSent={() => setScrollResetKey((value) => value + 1)} />
            </>
          ) : (
            <div className="flex h-full items-center justify-center">
              <RunningLoader variant="spinner" size={16} label={t('subagent.paneLoading')} className="text-primary" />
            </div>
          )}
        </div>
        {reviewing ? (
          <div className="absolute inset-0">
            <ReviewPane store={store} focusTurnId={reviewTurnId} onSelectTurn={setReviewTurnId}
              onRevealPrompt={id => {
                const { sessionPath, sessionId } = store.getShell()
                openedReviewFrom.current = null
                setReviewPrompt({ sessionPath, sessionId, id })
                setReviewTurnId(null)
              }}
              wrapLines={reviewWrapLines} onWrapLinesChange={onReviewWrapLinesChange} />
          </div>
        ) : null}
      </div>
    </div>
  )
})
