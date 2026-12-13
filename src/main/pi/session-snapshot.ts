import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models'
import { SessionManager, sessionEntryToContextMessages, type AgentSession, type SessionEntry } from '@earendil-works/pi-coding-agent'
import type {
  ChatMessage, ContextUsageDTO, ModelRefDTO, PlanSubmissionRef, SessionSnapshotDTO,
  SubagentRunDTO, SubagentRunRefDTO, ThinkingLevel, ToolRunDTO
} from '../../shared/types'
import { canonicalPiModelSpec } from '../../shared/pi-provider'
import { sandboxStatus } from '../sandbox/broker'
import { listPendingEscalations } from '../sandbox/pending'
import type { SandboxMode } from '../sandbox/types'
import { listPendingAskUser } from './ask-user'
import { ChangeScopes } from './change-scopes'
import { compactionProcesses } from './compaction-process'
import { readTurnStop } from './continuation'
import { cacheHitRate, statsFromEntries } from './context-detail'
import { estimateContextTokens } from './context-estimate'
import { isDefaultWorkspace } from './default-workspace'
import { imagePresentationDetails } from './image-replay'
import { serialize } from './ipc-serialization'
import { reconstructPlan } from './plan-protocol'
import { projectVisualization } from './visualization'
import { scheduledTaskRoleFromEntries } from './scheduled-tasks/marker'
import { currentDiskRun, diskRunToDTO, readDiskSubagentRuns } from './subagents/protocol'

/** Full selected-branch transcript, including the history summarized by compaction. */
export function transcriptMessages(
  manager: SessionManager,
  changeScopes = new ChangeScopes(manager),
  branch = manager.getBranch()
): ChatMessage[] {
  const presentations = imagePresentationDetails(manager)
  const processes = compactionProcesses(manager)
  const omitted = new Set<string>()
  for (const entry of branch) {
    if (entry.type !== 'context_edit') continue
    if (entry.replacement === null) omitted.add(entry.targetId)
    else omitted.delete(entry.targetId)
  }
  return branch.flatMap(entry => sessionEntryToContextMessages(entry).filter(message => message.role !== 'system').map(message => {
    if (message.role === 'compactionSummary') return { ...message, sessionEntryId: entry.id, process: processes.get(entry.id) }
    if (message.role === 'user' || message.role === 'assistant') {
      const stamped = projectVisualization(changeScopes.stamp(message, entry.id))
      return message.role === 'assistant' && message.stopReason === 'error' && omitted.has(entry.id)
        ? { ...stamped, omittedFromContext: true }
        : stamped
    }
    const details = presentations.get(entry.id)
    if (details && message.role === 'toolResult' && message.toolName === 'present') return { ...message, details }
    return projectVisualization(message as ChatMessage, entry.id)
  }))
}

function isPlanSubmission(message: ChatMessage): boolean {
  return message.role === 'toolResult' && message.toolName === 'submit_plan'
}

function planSubmissionRefs(branch: SessionEntry[]): Map<object, PlanSubmissionRef> {
  const refs = new Map<object, PlanSubmissionRef>()
  reconstructPlan(branch, (entry, document) => refs.set((entry as { message: object }).message, document.ref))
  return refs
}

function withPlanSubmissionRef(message: ChatMessage, ref: PlanSubmissionRef | undefined): ChatMessage {
  return ref && message.role === 'toolResult' ? { ...message, planSubmission: ref } : message
}

/** Stamp a committed submission by SDK message identity. */
export function stampPlanSubmission(manager: SessionManager, message: ChatMessage): ChatMessage {
  if (!isPlanSubmission(message)) return message
  return withPlanSubmissionRef(message, planSubmissionRefs(manager.getBranch()).get(message))
}

/** Use entry write times for elapsed turn time. The SDK timestamps mark message creation. */
function stampCompletedAt(branch: SessionEntry[], messages: ChatMessage[]): void {
  const times = new Map<string, number>()
  for (const entry of branch) {
    if (entry.type !== 'message') continue
    const at = Date.parse(entry.timestamp)
    if (!Number.isFinite(at)) continue
    const message = entry.message as { role?: string; timestamp?: number; toolCallId?: string }
    if (message.role === 'user') times.set(entry.id, at)
    if (message.toolCallId) times.set(`t${message.toolCallId}`, at)
    if (message.role && typeof message.timestamp === 'number') {
      times.set(`${message.role}:${message.timestamp}`, at)
    }
  }
  for (const message of messages) {
    const toolCallId = (message as { toolCallId?: string }).toolCallId
    const key = message.role === 'user' && message.sessionEntryId
      ? message.sessionEntryId
      : toolCallId ? `t${toolCallId}` : `${message.role}:${message.timestamp}`
    const at = times.get(key)
    if (at !== undefined) (message as { completedAt?: number }).completedAt = at
  }
}

/** Managed transcripts carry Plan submission refs in addition to the persisted display history. */
export function sessionTranscript(manager: SessionManager, changeScopes?: ChangeScopes): ChatMessage[] {
  const branch = manager.getBranch()
  const messages = transcriptMessages(manager, changeScopes, branch)
  const refs = changeScopes && messages.some(isPlanSubmission) ? planSubmissionRefs(branch) : null
  const serialized = serialize(refs ? messages.map(message => withPlanSubmissionRef(message, refs.get(message))) : messages) as ChatMessage[]
  stampCompletedAt(branch, serialized)
  return serialized
}

export function modelRef(model: AgentSession['model']): ModelRefDTO | null {
  if (!model) return null
  return {
    providerId: model.provider,
    id: model.id,
    name: model.name ?? model.id,
    reasoning: Boolean(model.reasoning)
  }
}

type ResolveSubagentRun = (
  parentPath: string, childId: string, diskRun: () => SubagentRunDTO | null
) => SubagentRunRefDTO | undefined

interface LiveSnapshotSource {
  session: AgentSession
  path: string
  cwd: string
  initializing: boolean
  changeScopes: ChangeScopes
  streaming: ChatMessage | null
  toolRuns: Record<string, ToolRunDTO>
  todos: { snapshot: SessionSnapshotDTO['todos'] }
  askRecords: { snapshot: SessionSnapshotDTO['askUserRecords'] }
  manualCompaction?: { queueState: SessionSnapshotDTO['compactionQueue'] }
  compactionProcess?: { snapshot: SessionSnapshotDTO['compactionProcess'] }
  subagents: { snapshot(): SubagentRunDTO[] } | null
  subagentChild?: { parentPath: string }
  scheduledTask?: { taskId: string; runId: string }
  plan: { snapshot: SessionSnapshotDTO['plan'] }
  jevWorkflow?: { snapshot: SessionSnapshotDTO['jevWorkflow']; revision: number }
  goals?: { snapshot: SessionSnapshotDTO['goal']; seq: number }
  eventSequence: number
}

interface LiveSnapshotOptions {
  composerPredictionTurn?: string
  composerPredictionText?: string
  composerDraft?: SessionSnapshotDTO['composerDraft']
  sandboxMode: SandboxMode
  queue: NonNullable<SessionSnapshotDTO['queue']>
  isStreaming: boolean
  contextUsage: ContextUsageDTO | null
  vision: NonNullable<SessionSnapshotDTO['vision']>
  subagentRunRef: ResolveSubagentRun
}

export function liveSessionSnapshot(source: LiveSnapshotSource, options: LiveSnapshotOptions): SessionSnapshotDTO {
  const { session, path, cwd, streaming, subagentChild } = source
  const { sandboxMode, subagentRunRef } = options
  const manager = session.sessionManager
  const messages = sessionTranscript(manager, source.changeScopes)
  if (streaming?.role === 'assistant') {
    const index = messages.findLastIndex(message => message.role === 'assistant' && message.timestamp === streaming.timestamp)
    if (index >= 0) messages.splice(index, 1)
  }
  return {
    sessionId: session.sessionId,
    sessionPath: path,
    ...(options.composerPredictionTurn ? { composerPredictionTurn: options.composerPredictionTurn } : {}),
    ...(options.composerPredictionText ? { composerPredictionText: options.composerPredictionText } : {}),
    ...(options.composerDraft ? { composerDraft: options.composerDraft } : {}),
    cwd,
    projectless: isDefaultWorkspace(cwd),
    initializing: source.initializing,
    sandboxMode,
    sandbox: sandboxStatus(sandboxMode),
    // Read pending requests at snapshot time so their metadata events can race safely.
    escalations: listPendingEscalations(path),
    pendingAskUser: listPendingAskUser(path),
    messages,
    turnStop: readTurnStop(manager),
    todos: source.todos.snapshot,
    askUserRecords: source.askRecords.snapshot,
    activeChangeScopeId: source.changeScopes.current,
    streaming: serialize(streaming) as SessionSnapshotDTO['streaming'],
    toolRuns: serialize(source.toolRuns) as SessionSnapshotDTO['toolRuns'],
    queue: options.queue,
    compactionQueue: source.manualCompaction?.queueState,
    compactionProcess: source.compactionProcess?.snapshot,
    vision: options.vision,
    model: modelRef(session.model),
    thinkingLevel: (session.thinkingLevel ?? 'medium') as ThinkingLevel,
    availableThinkingLevels: session.getAvailableThinkingLevels() as ThinkingLevel[],
    isStreaming: options.isStreaming,
    contextUsage: options.contextUsage,
    subagents: source.subagents?.snapshot() ?? [],
    subagentChild: Boolean(subagentChild),
    scheduledTaskSession: Boolean(source.scheduledTask),
    ...(subagentChild ? {
      subagentParentPath: subagentChild.parentPath,
      subagentRun: subagentRunRef(subagentChild.parentPath, session.sessionId,
        () => currentDiskRun(manager.getEntries(), session.sessionId, path))
    } : {}),
    plan: source.plan.snapshot,
    jevWorkflow: source.jevWorkflow?.snapshot ?? null,
    jevWorkflowSeq: source.jevWorkflow?.revision ?? 0,
    goal: source.goals?.snapshot ?? null,
    goalSeq: source.goals?.seq ?? 0,
    eventSequence: source.eventSequence
  }
}

/** Read a snapshot source without starting an SDK runtime or loading extensions. */
export function readDiskSnapshotSource(path: string) {
  const manager = SessionManager.open(path)
  const entries = manager.getEntries()
  const current = readDiskSubagentRuns(entries).at(-1)
  const projection = current ? manager.buildSessionProjection() : null
  const persistedModel = projection?.model
  const spec = current?.start.resource.model ?? (persistedModel && `${persistedModel.provider}/${persistedModel.modelId}`)
  return { path, manager, entries, current, projection, modelSpec: spec ? canonicalPiModelSpec(spec) : null }
}

export function diskSessionSnapshot(
  { path, manager, entries, current, projection }: ReturnType<typeof readDiskSnapshotSource>,
  model: AgentSession['model'],
  childEventSequence: number,
  subagentRunRef: ResolveSubagentRun
): SessionSnapshotDTO {
  const cwd = manager.getCwd()
  const sessionId = manager.getSessionId()
  const contextWindow = model?.contextWindow ?? 0
  let contextUsage: ContextUsageDTO | null = null
  if (contextWindow > 0 && projection) {
    const tokens = estimateContextTokens(projection.messages)
    const stats = statsFromEntries(entries)
    contextUsage = {
      tokens, contextWindow, percent: tokens / contextWindow * 100,
      sessionCost: stats.cost, totalFromProvider: stats.totalFromProvider, cacheHitRate: cacheHitRate(stats.tokens),
      revision: manager.getLeafId() ?? undefined
    }
  }
  return {
    sessionId,
    sessionPath: path,
    cwd,
    projectless: isDefaultWorkspace(cwd),
    initializing: false,
    messages: sessionTranscript(manager),
    turnStop: readTurnStop(manager),
    todos: null,
    streaming: null,
    toolRuns: {},
    queue: { steering: [], followUp: [] },
    model: modelRef(model),
    thinkingLevel: (projection?.thinkingLevel ?? 'off') as ThinkingLevel,
    availableThinkingLevels: model ? getSupportedThinkingLevels(model) : [],
    isStreaming: false,
    contextUsage,
    subagents: [],
    subagentChild: current !== undefined,
    scheduledTaskSession: scheduledTaskRoleFromEntries(entries) !== undefined,
    ...(current ? {
      subagentParentPath: current.start.parentSessionPath,
      subagentRun: subagentRunRef(current.start.parentSessionPath, sessionId, () => diskRunToDTO(current, sessionId, path))
    } : {}),
    eventSequence: current ? childEventSequence : 0
  }
}
