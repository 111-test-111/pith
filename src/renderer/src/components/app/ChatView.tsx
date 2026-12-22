import { isRetiredTool } from '../../../../shared/retired-tools'
import { PlanCard, PlanPresentationContext } from './PlanCard'
import { VisualizationSession } from './VisualizationCard'
import { submittedPlanRef, visibleSubmissionIds } from '@/lib/plan-submissions'
import { BashTasksProvider } from '@/lib/bash-tasks'
import { ImageReplaysProvider } from '@/lib/image-replays'
import { SessionTasks } from './SessionTasks'
import type { SessionPanelTarget } from './SessionPanel'
import { AskUserRecordsContext } from './AskUserRecordList'
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, useSyncExternalStore } from 'react'
import { RefreshCw, X } from '@/lib/icons'
import { MessageGroup } from '@/components/agents/message'
import { MessageScroller } from '@/components/agents/message-scroller'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/motion/context-menu'
import type { PreviewRailItem } from '@/components/motion/preview-rail'
import {
  type AssistantMsg,
  type PlanDocumentDTO,
  type ToolResultMsg,
  type TurnStopReason,
  type UserMsg
} from '../../../../shared/types'
import type { PiStore, PiState } from '@/state/pi-store'
import { useI18n } from '@/i18n'
import { buildTurns, collectChangeScopes, isTurnSteer, mergePlanTurns, type ChatTurn } from '@/lib/chat-turns'
import { extractReviewTurns } from '@/lib/turn-written-files'
import { extractUserDisplay } from '@/lib/user-message'
import { AssistantGroup, BashItem, CustomItem, SummaryItem, TurnInterruptionBlock, UserItem, type TurnInterruption } from './MessageItems'
import { MessageAction, MessageActions } from './MessageActions'
import { RowReveal } from './RowReveal'
import { MemoryEditor } from './MemoryEditor'
import { useToast } from './ToastProvider'
import type { MemorySourceLocation, MemorySourceTarget } from '../../../../shared/memory'
import { SummaryDisclosureContext, SummaryRow } from './SummaryRow'
import { TurnStatus, TurnStatusLabelContext } from './TurnStatus'
import { TRANSCRIPT_ROW_WIDTH } from '@/lib/transcript-rhythm'
import { useShowTurnNavigation } from '@/lib/show-turn-navigation'
import { stripVisualizationReferences } from '@/lib/remark-visualizations'
import { groupContent, textBlockRenders } from '@/lib/tool-runs'
import { continuationTarget } from '../../../../shared/continuation'

/** Final answer text of a turn: the last round that produced prose. */
function finalReplyText(assistants: AssistantMsg[]): string {
  for (let i = assistants.length - 1; i >= 0; i--) {
    const text = assistants[i].content
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n\n')
      .trim()
    if (text) return stripVisualizationReferences(text)
  }
  return ''
}

function completedReplyText(round: AssistantMsg): string {
  if (continuationTarget([round])) return ''
  const reply = groupContent(round.content).findLast(block => block.kind === 'text' && textBlockRenders(block))
  return reply?.kind === 'text' ? stripVisualizationReferences(reply.parts.map(part => part.text).join('\n\n')) : ''
}

/** Markdown syntax off a reply so the rail excerpt reads as prose. Code fence
 * bodies stay (they are often the answer); emphasis/link markers go. */
function plainMarkdown(text: string): string {
  return text
    .replace(/```[\w-]*\n?/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
}

/** Word-boundary ellipsis, mirroring beUI's preview truncation. */
function excerpt(text: string, limit: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= limit) return normalized
  const cut = normalized.slice(0, limit)
  const boundary = cut.lastIndexOf(' ')
  return `${cut.slice(0, boundary > limit * 0.65 ? boundary : limit).trim()}…`
}

/** Which transcript row a menu request belongs to. The app already renders
 * these markers (`UserItem`'s rail id, `AssistantGroup`'s turn timestamp), so
 * one handler on the transcript surface resolves the target from the DOM
 * without a trigger per row. */
type TranscriptMenuRow =
  | { kind: 'user'; key: string }
  | { kind: 'assistant'; stamp: string }

type TranscriptMenuTarget =
  | { kind: 'user'; message: UserMsg; text: string }
  | { kind: 'assistant'; copyText: string; retryFrom?: UserMsg; forkAt?: AssistantMsg }

/** Resolve which transcript row a menu request belongs to, from markers the
 * app already renders: user rows carry `data-rail-id` (the turn key),
 * assistant rows `data-assistant-group` (the turn's first timestamp). */
function transcriptMenuRow(element: HTMLElement): TranscriptMenuRow | null {
  const userRow = element.closest<HTMLElement>('[data-rail-id]')
  if (userRow) return { kind: 'user', key: userRow.getAttribute('data-rail-id') ?? '' }
  const assistantRow = element.closest<HTMLElement>('[data-assistant-group]')
  if (assistantRow) {
    return {
      kind: 'assistant',
      stamp: assistantRow.getAttribute('data-assistant-group') ?? ''
    }
  }
  return null
}

/** The user message that opened a turn: retry/fork targets. Scanning stops at a
 * summary, whose user message may have been compacted away. */
function openingPromptFor(displayTurns: ChatTurn[], turn: ChatTurn): UserMsg | undefined {
  for (let i = displayTurns.indexOf(turn) - 1; i >= 0; i--) {
    const candidate = displayTurns[i]
    if (candidate.role === 'user') return candidate.user
    if (candidate.role === 'info') break
  }
  return undefined
}

/** Resolve the marker target back to the turn it names. Assistant rows key on
 * the same timestamp `AssistantGroup` puts on its DOM node (`messages[0]`, or
 * the first notice for a turn that only carries notices). */
function resolveTranscriptMenu(
  row: TranscriptMenuRow | null,
  displayTurns: ChatTurn[]
): TranscriptMenuTarget | null {
  if (!row) return null
  if (row.kind === 'user') {
    for (const turn of displayTurns) {
      const message = turn.role === 'user' && turn.key === row.key ? turn.user
        : turn.role === 'assistant' ? turn.insertions?.find(item => isTurnSteer(item) && item.key === row.key)?.message
        : undefined
      if (message?.role === 'user') return { kind: 'user', message, text: extractUserDisplay(message.content).text }
    }
    return null
  }
  const turn = displayTurns.find(
    (candidate) =>
      candidate.role === 'assistant' &&
      String(
        candidate.assistants[0]?.timestamp ?? candidate.insertions?.[0]?.message.timestamp ?? 0
      ) === row.stamp
  )
  if (turn?.role !== 'assistant') return null
  const replyStart = Math.max(turn.planExecution?.firstRound ?? 0, turn.insertions?.findLast(isTurnSteer)?.beforeRound ?? 0)
  return {
    kind: 'assistant',
    copyText: finalReplyText(turn.assistants.slice(replyStart)),
    retryFrom: turn.planExecution?.opening ?? openingPromptFor(displayTurns, turn),
    forkAt: turn.assistants[turn.assistants.length - 1]
  }
}

const RAIL_TITLE_LIMIT = 56
const RAIL_DESCRIPTION_LIMIT = 88

type Translate = ReturnType<typeof useI18n>['t']

function describeStop(reason: TurnStopReason, t: Translate): TurnInterruption {
  if (reason === 'stopped' || reason === 'user') return { kind: 'note', reason: t('chat.turnStopped') }
  return { kind: reason === 'error' || reason === 'storage' ? 'error' : 'warning', reason: t(`goal.reason.${reason}`) }
}

// Keep private historical receipts out of the transcript without altering SDK history.
function visibleAssistant(message: AssistantMsg, results: Map<string, ToolResultMsg>): AssistantMsg {
  const content = message.content.filter(part => {
    if (part.type !== 'toolCall') return true
    return !isRetiredTool(part.name) && results.get(part.id)?.details?.kind !== 'pi-app-jev'
  })
  return content.length === message.content.length ? message : { ...message, content }
}

function describeInterruption(message: AssistantMsg, state: Pick<PiState, 'turnStop' | 'goal'>, t: Translate): TurnInterruption {
  const { stopReason, errorMessage, omittedFromContext } = message
  if (state.turnStop?.timestamp === message.timestamp) return describeStop(state.turnStop.reason, t)
  if (omittedFromContext || errorMessage === 'JEV_WORKFLOW_PAUSED') return { kind: 'warning', reason: t('chat.turnInterrupted') }
  if (errorMessage === 'GOAL_TOKEN_BUDGET') {
    const reason = state.goal?.reason
    if (reason === 'accounting' || reason === 'storage' || reason === 'error') return describeStop(reason, t)
    return { kind: 'warning', reason: t('goal.reason.tokens') }
  }
  if (stopReason === 'aborted' || errorMessage === 'GOAL_CANCELLED') {
    return { kind: 'warning', reason: t('chat.turnCancelled') }
  }
  if (stopReason === 'length') return { kind: 'warning', reason: errorMessage || t('chat.turnOutputLimit') }
  if (stopReason === 'toolUse' && !errorMessage) return { kind: 'warning', reason: t('chat.turnInterrupted') }
  return { kind: 'error', reason: errorMessage || t('chat.turnFailed') }
}

/**
 * Subscribes to the FULL store state itself — the transcript is the one place
 * that must see every streaming delta — so the rest of the Workspace tree can
 * subscribe to the cheaper shell slice instead.
 */
export interface ReviewPromptLocation {
  sessionPath: string | null
  sessionId: string | null
  id: string
}

export const ChatView = memo(function ChatView({
  store,
  sessionPanelTarget,
  scrollResetKey = 0,
  continuing = false,
  onDismissError,
  onResend,
  onContinue,
  onEditMessage,
  onRewindMessage,
  onUndoFiles,
  onFork,
  onReview,
  onOpenSession,
  onRefinePlan,
  reviewPrompt,
  onReviewPromptHandled,
  memoryLocation,
  onMemoryLocationHandled
}: {
  onRefinePlan?: () => void
  sessionPanelTarget?: SessionPanelTarget | null
  store: PiStore
  /** Changes when a resend/retry lands, forcing the transcript back to the
   * live edge so the retried user message is visible. */
  scrollResetKey?: number
  /** Continue was clicked and the request is still pending. */
  continuing?: boolean
  /** Session-level actions are OPTIONAL so a read-only view (an opened subagent
   * child, or the rail's peeked transcript) can omit them instead of passing
   * no-ops that look live but do nothing. */
  onDismissError?: () => void
  /** Retry a turn's response — rewinds the session to the user message that
   * opened it and re-prompts. The assistant turn's retry cell and the error
   * note funnel here. */
  onResend?: (message: UserMsg) => void
  onContinue?: (message: AssistantMsg) => void
  /** Open the edit-and-resend dialog for a user message (does not resend by
   * itself — the dialog's Resend press does). */
  onEditMessage?: (message: UserMsg) => void
  onRewindMessage?: (message: UserMsg) => void
  /** Open Rewind on the user message that opened a turn's change scope,
   * preselected files-only — the changed-files card's Undo action. */
  onUndoFiles?: (message: UserMsg) => void
  /** Fork the session at an assistant message; opens the fork. */
  onFork?: (message: AssistantMsg) => void
  /** Open the review tab on a turn — the changed-files card's Review action.
   * The id is the turn's first assistant message timestamp. */
  onReview?: (turnId: number) => void
  /** Open another session file (a subagent child) as the visible chat. */
  onOpenSession?: (path: string, cwd?: string) => void
  reviewPrompt?: ReviewPromptLocation | null
  onReviewPromptHandled?: () => void
  memoryLocation?: MemorySourceLocation | null
  onMemoryLocationHandled?: (source: MemorySourceLocation) => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const viewport = useRef<HTMLElement>(null)
  const [remember, setRemember] = useState<{ source: MemorySourceTarget; text: string; focus: HTMLElement | null } | null>(null)
  const [showTurnNavigation] = useShowTurnNavigation()
  // One menu for the whole transcript. The target row is resolved in a capture
  // handler (the vendored trigger opens on the bubble pass), so every message
  // row shares it and no row needs its own wrapper.
  const menuRow = useRef<TranscriptMenuRow | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const state: PiState = useSyncExternalStore(store.subscribe, store.getState)
  // The task views should not re-render with every streamed token.
  const endGoal = useCallback(() => {
    if (state.sessionPath) void store.endGoalMode(state.sessionPath)
  }, [store, state.sessionPath])
  const updateGoal = useCallback((sessionPath: string, goal: PiState['goal'], goalSeq: number) => {
    store.dispatch({ type: 'goal_update', sessionPath, goal, goalSeq })
  }, [store])
  useLayoutEffect(() => {
    if (!memoryLocation || state.sessionPath !== memoryLocation.sessionPath || state.sessionId !== memoryLocation.sessionId) return
    const frame = requestAnimationFrame(() => {
      const selector = memoryLocation.role === 'user' ? `[data-memory-user="${CSS.escape(memoryLocation.entryId)}"]` :
        `[data-memory-answer-entry="${CSS.escape(memoryLocation.entryId)}"]`
      const row = viewport.current?.querySelector<HTMLElement>(selector)
      row?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      row?.focus({ preventScroll: true })
      if (!row) toast.error({ title: t('memory.error.sourceUnavailable') })
      onMemoryLocationHandled?.(memoryLocation)
    })
    return () => cancelAnimationFrame(frame)
  }, [memoryLocation, state.sessionPath, state.sessionId, t, toast, onMemoryLocationHandled])
  const summaryDisclosures = useRef(new Map<string, boolean>())
  const toolResults = useMemo(() => {
    const map = new Map<string, ToolResultMsg>()
    for (const message of state.messages) {
      if (message.role === 'toolResult') map.set(message.toolCallId, message)
    }
    return map
  }, [state.messages])
  const askUserRecordsByCall = useMemo(
    () => new Map(state.askUserRecords.map(record => [record.toolCallId, record])),
    [state.askUserRecords]
  )

  const running = state.isStreaming || Boolean(state.streaming)
  /**
   * A prompt was echoed but its run has not been announced yet. The waiting
   * row (spinner + sentence) renders from this in the same commit as the
   * user's own bubble instead of trailing it by an IPC round trip; once
   * `agent_start` arrives, `isStreaming` owns the row exactly as before.
   */
  const awaitingRun = state.awaitingRun && !running
  // The echoed prompt already owns the waiting row. Hide message actions in
  // that same commit: removing their layout slot only at agent_start pulled
  // the spinner upward after it had appeared below the pending prompt.
  const busy = running || awaitingRun || continuing
  // An echoed prompt has no scope yet. The stored ID still belongs to the
  // preceding settled turn; only an active run or explicit Continue can
  // reopen that scope and hide its files.
  const unsettledChangeScopeId = running || continuing ? state.activeChangeScopeId : null
  // Automatic retries, compaction and queued continuations keep the run busy.
  // Only the settled frontier can still require intervention.
  const interruptedResponse = !running && !awaitingRun && !state.initializing ? continuationTarget(state.messages) : null
  // The committed Plan card can arrive before its independent blocker update.
  const planSealed = state.plan?.blockers.submit.includes('already-submitted') ||
    (interruptedResponse?.stopReason === 'toolUse' && interruptedResponse.content.some(
      part => part.type === 'toolCall' && submittedPlanRef(toolResults.get(part.id))
    ))
  const continueFrom = !busy && onContinue && !state.subagentChild && !state.scheduledTaskSession &&
    !planSealed ? interruptedResponse : null
  const interruption = !busy && interruptedResponse && !state.error && !(planSealed && interruptedResponse.stopReason === 'toolUse')
    ? describeInterruption(interruptedResponse, state, t) : undefined
  /** Seed for the waiting row's spinner verb: the session, not the turn, so the
   * sentence a user is mid-read never flips when the row moves from the
   * transcript's pending slot into the live turn. */
  const spinnerSeed = state.sessionPath ?? 'live'
  const visualizationSession = useMemo(() => state.sessionPath && state.sessionId && !state.subagentChild && !state.scheduledTaskSession
    ? { sessionPath: state.sessionPath, sessionId: state.sessionId, viewport } : null,
  [state.sessionPath, state.sessionId, state.subagentChild, state.scheduledTaskSession])
  const turns = useMemo(() => buildTurns(state.messages.map(message =>
    message.role === 'assistant' ? visibleAssistant(message, toolResults) : message
  )), [state.messages, toolResults])
  const changeScopes = useMemo(() => collectChangeScopes(turns), [turns])
  const approvals = useMemo(() => new Map(
    state.plan?.executionOpenings?.map(({ executionEntryId, ref }) => [executionEntryId, ref])
  ), [state.plan?.executionOpenings])
  const transcriptTurns = useMemo(() => mergePlanTurns(turns, approvals, toolResults), [turns, approvals, toolResults])
  const visiblePlans = useMemo(() => visibleSubmissionIds(state.messages), [state.messages])
  const missingPlan = state.plan?.latest && !visiblePlans.has(state.plan.latest.submissionEntryId) ? state.plan.latest : null
  const [recoveredPlan, setRecoveredPlan] = useState<{ sessionPath: string; document: PlanDocumentDTO } | null>(null)
  const onRecoverPlan = useCallback((document: PlanDocumentDTO, sessionPath: string) => {
    setRecoveredPlan({ document, sessionPath })
  }, [])
  /**
   * The Plan card's Review action opens the review pane on the turn that
   * executed the approved plan — the same pane and the same turn identity the
   * changed-files card uses. Offered only while the approval is started and that
   * turn actually listed files; otherwise the pane would fall back to an
   * unrelated turn and show changes the plan never caused.
   */
  const reviewExecutionId = useMemo(() => {
    const turnId = state.plan?.executionTurnId
    if (!onReview || state.plan?.approval?.status !== 'started' || typeof turnId !== 'number') return undefined
    return extractReviewTurns(state.messages, state.cwd, { unsettledScopeId: unsettledChangeScopeId }).some((turn) => turn.id === turnId) ? turnId : undefined
  }, [state.plan, state.messages, state.cwd, unsettledChangeScopeId, onReview])
  const reviewExecution = reviewExecutionId !== undefined && onReview
    ? () => onReview(reviewExecutionId)
    : undefined
  /** The original prompt anchors both phases in the rail. While execution is
   * live or ends without a completed reply, the submitted plan is the preview. */
  const railItems = useMemo<PreviewRailItem[]>(() => {
    if (!showTurnNavigation) return []
    const plans = new Map<string, string>()
    for (const result of toolResults.values()) {
      const ref = submittedPlanRef(result)
      if (ref && typeof result.details.plan === 'string') plans.set(ref.planningTurnEntryId, result.details.plan)
    }
    const recovered = recoveredPlan?.sessionPath === state.sessionPath ? recoveredPlan?.document : undefined
    if (missingPlan && recovered?.ref.submissionEntryId === missingPlan.submissionEntryId && recovered.ref.hash === missingPlan.hash) {
      plans.set(missingPlan.planningTurnEntryId, recovered.markdown)
    }
    const items: PreviewRailItem[] = []
    const byUserEntry = new Map<string, PreviewRailItem>()
    const lastPrompt = turns.findLast(turn => turn.role === 'user')
    for (let index = 0; index < turns.length; index++) {
      const turn = turns[index]
      if (turn.role !== 'user') continue
      const entry = turn.user.sessionEntryId
      const approval = entry ? approvals.get(entry) : undefined
      if (approval) {
        const item = byUserEntry.get(approval.planningTurnEntryId)
        const execution = turns[index + 1]
        if (!item || execution?.role !== 'assistant') continue
        const scope = execution.assistants[0]?.changeScopeId
        const executing = (running || continuing) && turn === lastPrompt &&
          (!state.activeChangeScopeId || !scope || state.activeChangeScopeId === scope)
        const afterSteer = execution.insertions?.findLast(isTurnSteer)?.beforeRound ?? 0
        const lastRound = execution.assistants.length > afterSteer ? execution.assistants.at(-1) : undefined
        if (!executing && lastRound) {
          const reply = excerpt(plainMarkdown(completedReplyText(lastRound)), RAIL_DESCRIPTION_LIMIT)
          if (reply) item.description = reply
        }
        continue
      }
      const assistants: AssistantMsg[] = []
      for (let next = index + 1; next < turns.length; next++) {
        const candidate = turns[next]
        if (candidate.role !== 'assistant') break
        assistants.push(...candidate.assistants.slice(candidate.insertions?.findLast(isTurnSteer)?.beforeRound))
      }
      const reply = (entry && plans.get(entry)) || finalReplyText(assistants)
      const item = {
        id: turn.key,
        label: excerpt(extractUserDisplay(turn.user.content).text, RAIL_TITLE_LIMIT),
        description: reply ? excerpt(plainMarkdown(reply), RAIL_DESCRIPTION_LIMIT) : undefined
      }
      items.push(item)
      if (entry) byUserEntry.set(entry, item)
    }
    return items.map((item, index) => ({ ...item, ariaLabel: t('chat.navGoTo', { index: index + 1, count: items.length }) }))
  }, [showTurnNavigation, turns, approvals, toolResults, running, continuing, recoveredPlan, missingPlan, state.sessionPath, state.activeChangeScopeId, t])
  const streaming = state.streaming && visibleAssistant(state.streaming, toolResults)
  const lastTurn = turns[turns.length - 1]
  /** Retry target when the run could not produce a response. */
  const lastUserTurn = (() => {
    for (let index = turns.length - 1; index >= 0; index--) {
      const turn = turns[index]
      if (turn.role === 'user') return turn.user
    }
    return undefined
  })()
  // Stop can settle before the provider has produced an assistant message.
  const stoppedPrompt = !busy && !state.initializing && !interruptedResponse && state.turnStop
    ? state.messages.findLast(message => message.role === 'user' || message.role === 'assistant') : undefined
  const errorDetail = typeof state.error === 'string' ? state.error
    : state.error ? ('kind' in state.error
      ? t(`vision.error.${state.error.code}`, { model: state.error.model ?? '', detail: state.error.detail ?? '' })
      : t(`rewind.error.${state.error.code}`)) : undefined
  const standaloneInterruption: TurnInterruption | undefined = errorDetail ? { kind: 'error', reason: errorDetail }
    : stoppedPrompt?.role === 'user' && state.turnStop?.timestamp === stoppedPrompt.timestamp
      ? describeStop(state.turnStop.reason, t) : undefined
  const retryInterruptedPrompt = standaloneInterruption && lastUserTurn && onResend && !busy && !state.subagentChild
    ? () => onResend(lastUserTurn) : undefined
  const dismissInterruption = state.error ? onDismissError : undefined
  // A fresh streaming round either joins the trailing assistant turn or
  // (first round of a new turn) opens one.
  const trailingTurn = transcriptTurns.at(-1)
  const joinsAssistantTurn = trailingTurn?.role === 'assistant'
  const lastScopeId = joinsAssistantTurn
    ? trailingTurn.assistants[trailingTurn.planExecution?.firstRound ?? 0]?.changeScopeId : undefined
  const continuesLastScope = !state.activeChangeScopeId || !lastScopeId || state.activeChangeScopeId === lastScopeId
  const streamingJoinsLastTurn = Boolean(streaming && joinsAssistantTurn && continuesLastScope)
  // Between rounds (tools running, no partial message yet) the spinner sits
  // inside the trailing turn instead of a separate row.
  const waitingInLastTurn = state.isStreaming && !streaming && joinsAssistantTurn && continuesLastScope
  // The first round of a turn streams before it exists as a message. Render it
  // as a synthetic turn keyed exactly the way `buildTurns` will key the
  // persisted message (`a<timestamp>-<index>`), and splice it into the same
  // list. `message_end` then swaps the data WITHOUT remounting the group: the
  // old separate `key="streaming"` row was torn down and re-created on every
  // turn start, which replayed its entrance animation and re-rendered the whole
  // turn (the visible jump at the start of a fast model's turn).
  const liveTurn: ChatTurn | null =
    streaming && !streamingJoinsLastTurn
      ? {
          key: `a${streaming.timestamp}-${turns.length}`,
          role: 'assistant',
          assistants: [streaming],
          live: true
        }
      : null
  const displayTurns = liveTurn ? [...transcriptTurns, liveTurn] : transcriptTurns
  const recoveredIndex = missingPlan ? displayTurns.findIndex(turn => {
    const time = turn.role === 'user' ? turn.user.timestamp : turn.role === 'assistant'
      ? (turn.assistants[0]?.timestamp ?? turn.insertions?.[0]?.message.timestamp ?? 0) : turn.message.timestamp
    return time > missingPlan.submittedAt
  }) : -1
  const recoveryCard = missingPlan && state.sessionPath && state.plan
    ? <PlanCard key={`plan:${missingPlan.submissionEntryId}`} sessionPath={state.sessionPath} reference={missingPlan} state={state.plan}
        onRefine={onRefinePlan} onDocumentLoad={onRecoverPlan} /> : null
  const lastDisplayTurn = displayTurns[displayTurns.length - 1]
  const compactionProcess = state.compactionProcess.process
  const compactionInterrupted = compactionProcess?.status === 'error' || compactionProcess?.status === 'cancelled'
  const autoCompactionInterrupted = compactionInterrupted && compactionProcess.reason !== 'manual'
  const compactionRow = !autoCompactionInterrupted && (
    state.notice?.key === 'compacting' || state.notice?.key === 'compactFailed' ||
    compactionProcess?.status === 'running' || compactionInterrupted
  ) ? (
    <RowReveal key={`${compactionProcess?.id ?? 'compaction'}:${state.notice?.key ?? compactionProcess?.status}`} animate rowKind="process" className={TRANSCRIPT_ROW_WIDTH}>
      <SummaryRow
        kind="compaction"
        status={compactionProcess?.status === 'cancelled' ? 'cancelled' : state.notice?.key === 'compactFailed' || compactionProcess?.status === 'error' ? 'error' : 'running'}
        detail={state.notice?.detail ?? compactionProcess?.errorMessage}
        process={compactionProcess ?? undefined}
      />
    </RowReveal>
  ) : null
  // A live group owns the last spinner. Keep compaction in that group's row
  // stack, so it shares tool geometry and appears before the waiting row.
  const compactionHosted = Boolean(compactionRow && (liveTurn || streamingJoinsLastTurn || waitingInLastTurn))

  /** Right-click: resolve the row, then let the surface trigger open. A row the
   * menu has no actions for (a summary, a bash/custom notice, status chrome)
   * must not open an empty panel, so its default is prevented and the vendored
   * trigger skips its own open. */
  const captureMenuRow = (event: ReactMouseEvent<HTMLElement>) => {
    const row = transcriptMenuRow(event.target as HTMLElement)
    menuRow.current = row
    if (!row) event.preventDefault()
  }
  /** Touch/pen long-press opens through the trigger without a `contextmenu`
   * event, so the press records the row too. A press on a row with no actions
   * is gated the same way — unless it landed on a control, whose tap must
   * still work. */
  const trackMenuRow = (event: ReactPointerEvent<HTMLElement>) => {
    const row = transcriptMenuRow(event.target as HTMLElement)
    menuRow.current = row
    if (
      !row &&
      (event.pointerType === 'touch' || event.pointerType === 'pen') &&
      !(event.target as HTMLElement).closest('button, a, input, textarea, [role="button"]')
    ) {
      event.preventDefault()
    }
  }
  const menuTarget = menuOpen ? resolveTranscriptMenu(menuRow.current, displayTurns) : null
  const menuRemember = !state.subagentChild && !state.scheduledTaskSession && state.sessionPath && state.sessionId && menuTarget
    ? menuTarget.kind === 'user' ? (menuTarget.message.sessionEntryId && menuTarget.text.trim() ? menuTarget.message : null)
      : menuTarget.forkAt?.stopReason === 'stop' && menuTarget.copyText.trim() ? menuTarget.forkAt : null
    : null
  const rememberMessage = () => {
    if (!menuRemember || !menuTarget || !state.sessionPath || !state.sessionId) return
    const entryId = menuRemember.sessionEntryId
    const selector = menuRemember.role === 'user' ? `[data-memory-user="${CSS.escape(entryId ?? '')}"]` :
      `[data-memory-answer="${CSS.escape(String(menuRemember.timestamp))}"]`
    const row = viewport.current?.querySelector<HTMLElement>(selector)
    const selection = window.getSelection()
    const selected = selection?.anchorNode && selection.focusNode && row?.contains(selection.anchorNode) && row.contains(selection.focusNode)
      ? selection.toString().trim() : ''
    const text = selected || (menuTarget.kind === 'user' ? menuTarget.text : menuTarget.copyText)
    setRemember({ source: { sessionId: state.sessionId, sessionPath: state.sessionPath, role: menuRemember.role, timestamp: menuRemember.timestamp, entryId },
      text, focus: row ?? viewport.current })
  }
  const copyMenuText = (text: string) => {
    if (text) void navigator.clipboard?.writeText(text).catch(() => {})
  }
  // A child can receive new messages through its parent. Transcript edits
  // and replay actions remain tied to ordinary sessions.
  const menuEdit = state.subagentChild ? undefined : onEditMessage
  const menuRewind = state.subagentChild ? undefined : onRewindMessage
  const undoFiles = state.subagentChild ? undefined : onUndoFiles
  const menuResend = state.subagentChild ? undefined : onResend
  const menuFork = state.subagentChild ? undefined : onFork

  /** Every message boundary participates in the same transcript stack. */
  const renderTurn = (turn: ChatTurn) => {
    if (turn.role === 'user') {
      if (turn.user.sessionEntryId && approvals.has(turn.user.sessionEntryId)) return null
      return (
        <UserItem
          key={turn.key}
          message={turn.user}
          railId={turn.key}
          showActions={!busy}
          // Only the transcript's newest row keeps its actions on screen; every
          // older one reveals them on hover.
          actionsAlwaysVisible={turn === lastTurn}
          onEdit={state.subagentChild ? undefined : onEditMessage}
          onRewind={state.subagentChild ? undefined : onRewindMessage}
        />
      )
    }
    if (turn.role === 'info')
      return (
        <RowReveal key={turn.key} animate={busy} rowKind="process" className={TRANSCRIPT_ROW_WIDTH}>
          <SummaryItem message={turn.message} />
        </RowReveal>
      )
    if (turn.role === 'bash')
      return (
        <RowReveal key={turn.key} animate={busy}>
          <BashItem message={turn.message} />
        </RowReveal>
      )
    if (turn.role === 'custom')
      return (
        <RowReveal key={turn.key} animate={busy}>
          <CustomItem message={turn.message} />
        </RowReveal>
      )

    const isLast = turn === lastDisplayTurn
    const live = Boolean(turn.live)
    const ownsInterruption = turn.assistants.at(-1) === interruptedResponse
    const messages = live
      ? turn.assistants
      : isLast && streamingJoinsLastTurn
        ? [...turn.assistants, streaming!]
        : turn.assistants
    const scopeTurn = turn.planExecution?.turn ?? turn
    const scopeId = scopeTurn.assistants[0]?.changeScopeId ?? scopeTurn.key
    const changes = changeScopes.get(scopeId)
    // The scope's opening prompt anchors the checkpoint that covers every file
    // in the cumulative list (a steer reuses the same scope); `prompt` is null
    // when a compaction removed it, and the Undo action is simply absent.
    const undoTarget = changes?.prompt ?? null
    // Retry rewinds to the user message that opened this turn's exchange;
    // scanning stops at a summary (its user message may be compacted away).
    // Fork keeps everything up to the turn's last round.
    const openedBy = openingPromptFor(displayTurns, turn)
    return (
      <AssistantGroup
        key={turn.key}
        messages={messages}
        insertions={turn.insertions}
        planExecution={turn.planExecution}
        planningPrompt={turn.planExecution ? openedBy : undefined}
        writtenMessages={changes?.assistants}
        writtenCompletions={changes?.completions}
        writtenReviewId={changes?.reviewId}
        showWrittenFiles={changes?.ownerKey === scopeTurn.key && scopeId !== unsettledChangeScopeId}
        streamingIndex={live ? 0 : isLast && streamingJoinsLastTurn ? turn.assistants.length : -1}
        pending={!live && ((isLast && waitingInLastTurn) || (continuing && ownsInterruption))}
        liveProcess={isLast && compactionHosted ? compactionRow : null}
        retryFrom={turn.planExecution?.opening ?? openedBy}
        continueFrom={ownsInterruption ? continueFrom ?? undefined : undefined}
        onContinue={onContinue}
        forkAt={turn.assistants[turn.assistants.length - 1]}
        interruption={ownsInterruption ? interruption : undefined}
        onResend={state.subagentChild ? undefined : onResend}
        onFork={state.subagentChild ? undefined : onFork}
        onEdit={menuEdit}
        onRewind={menuRewind}
        showActions={!busy}
        actionsAlwaysVisible={isLast && !live}
        cwd={state.cwd}
        toolResults={toolResults}
        toolRuns={state.toolRuns}
        spinnerSeed={spinnerSeed}
        onReview={onReview}
        onUndoFiles={undoFiles}
        undoTarget={undoTarget}
      />
    )
  }

  return (
    <BashTasksProvider sessionPath={state.sessionPath}>
      <ImageReplaysProvider sessionPath={state.sessionPath} disabled={busy || state.initializing || state.subagentChild || state.scheduledTaskSession || state.plan?.mode === 'plan' || state.sandboxMode === 'read-only'}>
      <SessionTasks key={state.sessionPath} todos={state.todos} subagents={state.subagents} askUserRecords={state.askUserRecords} busy={busy} sessionPath={state.sessionPath} onOpenSession={onOpenSession}
        panelTarget={sessionPanelTarget} cwd={state.projectless ? null : state.cwd}
        goal={state.goal} goalSeq={state.goalSeq} goalAvailable={!!state.sessionPath && !state.subagentChild && !state.scheduledTaskSession} goalRestricted={state.plan?.mode === 'plan'} goalInitializing={state.initializing}
        goalUI={state.goalUI}
        onGoalEnd={endGoal} onGoalState={updateGoal} />
      <ContextMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <ContextMenuTrigger>
      <MessageScroller
      // The echoed prompt's pending run already paints a waiting row: the
      // transcript reports itself busy from that same commit (`aria-busy`).
      busy={busy}
      onContextMenuCapture={captureMenuRow}
      onPointerDownCapture={trackMenuRow}
      navigation="scrubber"
      navigationLabel={t('chat.navLabel')}
      viewportRef={viewport}
      railItems={railItems}
      revealItem={reviewPrompt && reviewPrompt.sessionPath === state.sessionPath && reviewPrompt.sessionId === state.sessionId ? reviewPrompt : undefined}
      onRevealItemHandled={onReviewPromptHandled}
      // local patch (pi-app): bumping the reset key on resend/retry re-runs the
      // scroller's live-edge reset (following = true + scroll to bottom), which
      // a plain scroll can't do while the rewound transcript is too short to
      // produce a scroll event.
      initialScrollKey={state.sessionPath ? `${state.sessionPath}#${scrollResetKey}` : null}
      label={t('chat.transcriptAria')}
      className="min-h-0 flex-1"
      viewportClassName="chat-gutter py-5"
      // `clip` (not `hidden`): hidden forces overflow-y to `auto`, turning the
      // column into a nested scroll container whose scrollbar flashes on
      // session switches. clip never creates a scroll container.
      contentClassName="chat-column min-h-full overflow-x-clip"
    >
      <PlanPresentationContext.Provider value={state.plan && state.sessionPath ? { state: state.plan, sessionPath: state.sessionPath, onRefine: onRefinePlan, onReviewExecution: reviewExecution } : null}>
      <VisualizationSession.Provider value={visualizationSession}>
      <SummaryDisclosureContext.Provider value={summaryDisclosures.current}>
      <TurnStatusLabelContext.Provider value={state.vision.progress ? t('vision.analyzing', { count: state.vision.progress.imageCount, model: state.vision.progress.modelId }) : null}>
      <AskUserRecordsContext.Provider value={askUserRecordsByCall}>
      <MessageGroup data-transcript-rows>
        {displayTurns.flatMap((turn, index) => [index === recoveredIndex ? recoveryCard : null, renderTurn(turn)])}
        {recoveredIndex < 0 ? recoveryCard : null}

        {!compactionHosted ? compactionRow : null}

        {/* One waiting row, two owners: the announced run (`isStreaming`) or the
            echoed prompt whose run has not started yet. Keeping them in ONE
            slot means the handover reuses the mounted spinner instead of
            remounting it a frame later. */}
        {(state.isStreaming && !streaming && !waitingInLastTurn) || (awaitingRun && lastTurn?.role === 'user') ? (
          <TurnStatus seedKey={spinnerSeed} />
        ) : null}

        {standaloneInterruption && !continuing ? (
          <RowReveal className={TRANSCRIPT_ROW_WIDTH}>
            <TurnInterruptionBlock {...standaloneInterruption} />
            {retryInterruptedPrompt || dismissInterruption ? (
              <MessageActions alwaysVisible>
                {retryInterruptedPrompt ? (
                  <MessageAction label={t('chat.errorRetry')} onClick={retryInterruptedPrompt}>
                    <RefreshCw className="size-3.5" />
                  </MessageAction>
                ) : null}
                {dismissInterruption ? (
                  <MessageAction label={t('chat.dismissError')} onClick={dismissInterruption}>
                    <X className="size-3.5" />
                  </MessageAction>
                ) : null}
              </MessageActions>
            ) : null}
          </RowReveal>
        ) : null}
      </MessageGroup>
      </AskUserRecordsContext.Provider>
      </TurnStatusLabelContext.Provider>
      </SummaryDisclosureContext.Provider>
      </VisualizationSession.Provider>
      </PlanPresentationContext.Provider>
    </MessageScroller>
    </ContextMenuTrigger>
    {/* One menu for the whole transcript; the row comes from the DOM marker
        resolved on the way in, so message rows stay untouched. */}
    <ContextMenuContent ariaLabel={t('chat.messageMenu')}>
      {menuTarget?.kind === 'user' ? (
        <>
          <ContextMenuItem
            disabled={!menuTarget.text}
            onSelect={() => copyMenuText(menuTarget.text)}
          >
            {t('chat.messageCopy')}
          </ContextMenuItem>
          {menuRemember && <ContextMenuItem onSelect={rememberMessage}>{t('memory.remember')}</ContextMenuItem>}
          {menuEdit ? (
            <ContextMenuItem onSelect={() => menuEdit(menuTarget.message)}>
              {t('chat.messageResend')}
            </ContextMenuItem>
          ) : null}
          {menuRewind ? (
            <ContextMenuItem onSelect={() => menuRewind(menuTarget.message)}>
              {t('rewind.title')}
            </ContextMenuItem>
          ) : null}
        </>
      ) : menuTarget?.kind === 'assistant' ? (
        <>
          <ContextMenuItem
            disabled={!menuTarget.copyText}
            onSelect={() => copyMenuText(menuTarget.copyText)}
          >
            {t('chat.copyReply')}
          </ContextMenuItem>
          {menuRemember && <ContextMenuItem onSelect={rememberMessage}>{t('memory.remember')}</ContextMenuItem>}
          {(menuTarget.retryFrom && menuResend) || (menuTarget.forkAt && menuFork) ? (
            <ContextMenuSeparator />
          ) : null}
          {menuTarget.retryFrom && menuResend ? (
            <ContextMenuItem onSelect={() => menuResend(menuTarget.retryFrom!)}>
              {t('chat.messageRetry')}
            </ContextMenuItem>
          ) : null}
          {menuTarget.forkAt && menuFork ? (
            <ContextMenuItem onSelect={() => menuFork(menuTarget.forkAt!)}>
              {t('chat.messageFork')}
            </ContextMenuItem>
          ) : null}
        </>
      ) : null}
    </ContextMenuContent>
    </ContextMenu>
    {remember && <MemoryEditor from={remember} returnFocus={remember.focus} onClose={() => setRemember(null)}
      onSaved={() => toast.success({ title: t('memory.saved') })} />}
      </ImageReplaysProvider>
    </BashTasksProvider>
  )
})
