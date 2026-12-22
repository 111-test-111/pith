import { statSync } from 'node:fs'
import { estimateTokens, SessionManager, type AgentSession } from '@earendil-works/pi-coding-agent'
import type { CacheWarmingReason, ChatMessage, ContextDetailDTO, ContextUsageDTO, ContextWarmingDTO, ThinkingLevel } from '../../shared/types'
import { buildContextDetail, cacheHitRate, costsReported, statsFromEntries, type ContextDetailInput, type ContextStatsLike } from './context-detail'
import { compactedContextTokens } from './context-estimate'
import { isDefaultWorkspace, sessionWorkspace } from './default-workspace'
import type { TrajectoryClient } from './trajectory/client'
import type { TrajectoryRecorder } from './trajectory/recorder'

interface LiveContextSource {
  session: Pick<AgentSession, 'getSessionStats' | 'sessionManager'>
  streaming: ChatMessage | null
  trajectory?: Pick<TrajectoryRecorder, 'contextRevision'>
}

interface LiveContextDetailSource extends LiveContextSource {
  session: AgentSession
  path: string
  cwd: string
  trajectory?: Pick<TrajectoryRecorder, 'contextRevision' | 'contextStats'>
}

const branchReadouts = new WeakMap<SessionManager, { leafId: string | null; revision: number }>()
let branchRevisionSequence = 0

function branchRevisionOf(manager: SessionManager, leafId: string | null): number {
  const previous = branchReadouts.get(manager)
  if (previous?.leafId === leafId) return previous.revision

  // Appending messages or compacting preserves captures on the full branch.
  // Following parent IDs keeps the usual append check proportional to new entries.
  let ancestor = leafId
  while (previous?.leafId != null && ancestor !== null && ancestor !== previous.leafId) {
    ancestor = manager.getEntry(ancestor)?.parentId ?? null
  }
  const revision = previous && (previous.leafId === null || ancestor === previous.leafId)
    ? previous.revision : ++branchRevisionSequence
  branchReadouts.set(manager, { leafId, revision })
  return revision
}

function usageBilling(stats: ContextStatsLike): Pick<ContextUsageDTO, 'sessionCost' | 'totalFromProvider' | 'cacheHitRate'> {
  return {
    sessionCost: stats.cost,
    totalFromProvider: stats.totalFromProvider,
    cacheHitRate: cacheHitRate(stats.tokens)
  }
}

// Pi counts the bill but does not expose its provenance. Session entries are
// append-only. Polling the ring between appends needs no second history copy.
const costSources = new WeakMap<SessionManager, { id: string; count: number; reported: boolean }>()

function liveStats(session: LiveContextSource['session'], entries?: ReturnType<SessionManager['getEntries']>) {
  const stats = session.getSessionStats()
  const manager = session.sessionManager
  const count = manager.getEntryCount()
  let cached = costSources.get(manager)
  if (!cached || cached.id !== stats.sessionId || cached.count !== count) {
    cached = { id: stats.sessionId, count, reported: costsReported(entries ?? manager.getEntries()) }
    costSources.set(manager, cached)
  }
  return { ...stats, totalFromProvider: cached.reported }
}

/** SDK usage and billing, with an estimate for output still streaming. */
export function liveContextUsage(
  { session, streaming, trajectory }: LiveContextSource,
  stats = liveStats(session),
  messages?: ReturnType<SessionManager['buildSessionProjection']>['messages']
): ContextUsageDTO {
  const manager = session.sessionManager
  const leafId = manager.getLeafId()
  const revision = `${leafId ?? ''}:${trajectory?.contextRevision ?? 0}`
  const contextWindow = stats.contextUsage?.contextWindow ?? 0
  let tokens: number | null = null
  if (contextWindow) {
    const reported = stats.contextUsage?.tokens ??
      compactedContextTokens(messages ?? manager.buildSessionProjection().messages)
    if (reported !== null) {
      const liveTokens = streaming ? estimateTokens(streaming as Parameters<typeof estimateTokens>[0]) : 0
      tokens = reported + liveTokens
    }
  }
  // Keep billing and the request revision available even before a window is known.
  return {
    tokens,
    contextWindow,
    percent: tokens === null ? null : tokens / contextWindow * 100,
    ...usageBilling(stats),
    revision,
    branchRevision: branchRevisionOf(manager, leafId)
  }
}

function activityTimes(session: SessionManager, file?: string): Pick<ContextDetailInput['meta'], 'createdAt' | 'lastActivity'> {
  const timestamp = session.getHeader()?.timestamp
  const createdAt = timestamp ? Date.parse(timestamp) : NaN
  let lastActivity: number | null = null
  try {
    if (file) lastActivity = statSync(file).mtimeMs
  } catch {
    // The session may have been moved or deleted since it was indexed.
  }
  return { createdAt: Number.isFinite(createdAt) ? createdAt : null, lastActivity }
}

// Only known status codes and numbers cross IPC. SDK prose and extension
// diagnostics never become renderer text or evidence of a bill.
const warmingReasons = new Map<string, CacheWarmingReason>([
  ['cache warming disabled', 'disabled'], ['waiting for first request', 'waiting'],
  ['conversation context changed', 'changed'], ['cache economics unavailable', 'unavailable'],
  ['request cannot be replayed safely', 'unsafe'], ['request disabled prompt caching', 'noCache'],
  ['cache lifetime unavailable', 'noLifetime'], ['agent run settled', 'settled'],
  ['30-minute idle safety limit reached', 'expired'], ['one-hour safety limit reached', 'expired'],
  ['stopped by extension', 'extension'], ['expected savings below threshold', 'uneconomic'],
  ['cache refresh deadline missed', 'missed']
])

function warmingStatus(session: AgentSession): ContextWarmingDTO['live'] {
  const status = session.cacheWarmingStatus
  if (!status) return null
  const { state, reason, decision, nextWarmAt } = status
  const live: NonNullable<ContextWarmingDTO['live']> = { mode: session.settingsManager.getCacheWarmingMode(), state }
  if (state === 'inactive' && reason) live.reason = warmingReasons.get(reason)
  if (state === 'scheduled' && Number.isFinite(nextWarmAt)) live.nextWarmAt = nextWarmAt
  if (decision?.economicsAvailable) {
    if (Number.isFinite(decision.warmCost)) live.estimatedCost = decision.warmCost
    if (Number.isFinite(decision.expectedSavings)) live.expectedSavings = decision.expectedSavings
  }
  return live
}

/** Read one SDK statistics sample for both billing and the composer ring. */
export async function liveContextDetail(
  source: LiveContextDetailSource,
  readRequest: TrajectoryClient['context']
): Promise<ContextDetailDTO> {
  const { session, path, cwd, trajectory } = source
  const manager = session.sessionManager
  const model = session.routedModel?.model ?? session.model
  const entries = manager.getEntries()
  const stats = liveStats(session, entries)
  const leafId = manager.getLeafId()
  const { messages } = manager.buildSessionProjection()
  const policy = session.settingsManager.getCompactionSettings(session.model)
  const input: ContextDetailInput = {
    warming: warmingStatus(session),
    compaction: model && model.contextWindow > 0 ? {
      enabled: policy.enabled,
      threshold: Math.max(0, model.contextWindow - policy.reserveTokens),
      keepRecentTokens: policy.keepRecentTokens
    } : undefined,
    messages,
    entries,
    stats,
    usage: liveContextUsage(source, stats, messages),
    meta: {
      sessionId: session.sessionId,
      sessionPath: path,
      title: manager.getSessionName() ?? null,
      cwd,
      projectless: isDefaultWorkspace(cwd),
      provider: model?.provider ?? null,
      model: model?.name ?? model?.id ?? null,
      thinkingLevel: session.thinkingLevel as ThinkingLevel,
      ...activityTimes(manager, session.sessionFile)
    }
  }
  const request = trajectory?.contextStats() ??
    await readRequest({ sessionPath: path, sessionId: session.sessionId, leafId }).catch(() => null)
  return buildContextDetail({ ...input, request })
}

/** Read the same statistics from disk without opening an AgentSession. */
export async function diskContextDetail(path: string, readRequest: TrajectoryClient['context']): Promise<ContextDetailDTO> {
  const manager = SessionManager.open(path)
  const entries = manager.getEntries()
  const projection = manager.buildSessionProjection()
  const branch = manager.getBranch()
  // Billing includes all entries. Model and thinking come from the selected branch.
  const assistant = branch.findLast(entry => entry.type === 'message' && entry.message.role === 'assistant')
  const last = assistant?.type === 'message' && assistant.message.role === 'assistant' ? assistant.message : null
  const stats = statsFromEntries(entries)
  const cwd = sessionWorkspace(manager)
  const input: ContextDetailInput = {
    messages: projection.messages,
    entries,
    stats,
    usage: { tokens: null, contextWindow: 0, percent: null, ...usageBilling(stats) },
    meta: {
      sessionId: manager.getSessionId(),
      sessionPath: path,
      title: manager.getSessionName() ?? null,
      cwd,
      projectless: isDefaultWorkspace(cwd),
      provider: projection.model?.provider ?? last?.provider ?? null,
      model: projection.model?.modelId ?? last?.model ?? null,
      thinkingLevel: branch.some(entry => entry.type === 'thinking_level_change')
        ? projection.thinkingLevel as ThinkingLevel : null,
      ...activityTimes(manager, path)
    }
  }
  const request = await readRequest({ sessionPath: path, sessionId: input.meta.sessionId, leafId: manager.getLeafId() }).catch(() => null)
  return buildContextDetail({ ...input, request })
}
