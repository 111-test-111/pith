import { addReportedOutput, type OutputUsage } from '../../shared/output-usage'
import { contextComposition } from './context-composition'
import type {
  ContextBreakdownDTO,
  ContextDetailDTO,
  ContextRequestDTO,
  ContextUsageDTO,
  ContextWarmingDTO,
  ThinkingLevel
} from '../../shared/types'

/**
 * The right rail's context tab. Almost all of it is reported by the SDK's
 * `getSessionStats()` (message counts, cumulative input/output/cache tokens,
 * cost) or by the composer ring's own readout; two things it cannot answer are
 * derived here:
 *
 * - **output splits** — reasoning and generated image tokens are subsets of
 *   `output` that the SDK's totals drop, so they are summed from the session
 *   entries (the summary entries' usage counts too: those are real LLM calls
 *   that the stats fold in as well);
 * - **composition** — folded system state and SDK estimates, independently of
 *   reported usage. Prefer the last captured, transformed request on the
 *   selected branch; older logs fall back to their canonical projection.
 *
 * Everything is a pure function of what the caller read off the session, so the
 * whole surface is checkable without booting Electron
 * (scripts/check-context-detail.mjs).
 */

/** Structural view of the SDK pieces this module reads — no SDK import needed. */
export interface ContextStatsLike {
  userMessages: number
  assistantMessages: number
  toolCalls: number
  toolResults: number
  totalMessages: number
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number }
  cost: number
  totalFromProvider?: boolean
}

export interface ContextDetailInput {
  /** Canonical selected-branch projection; request transforms may further
   * change it. Only statistics leave this module. */
  messages: readonly any[]
  /** `sessionManager.getEntries()`: every entry of the file (all branches), for
   * the output splits the stats drop. */
  entries: readonly any[]
  stats: ContextStatsLike
  /** The composer ring's readout, independent of category estimates. */
  usage: ContextUsageDTO
  request?: ContextRequestDTO | null
  warming?: ContextWarmingDTO['live']
  compaction?: ContextDetailDTO['compaction']
  meta: {
    sessionId: string
    sessionPath: string | null
    title: string | null
    cwd: string
    projectless: boolean
    provider: string | null
    model: string | null
    thinkingLevel: ThinkingLevel | null
    createdAt: number | null
    lastActivity: number | null
  }
}

// Match getSessionStats() on all branches. Nested calls are already billed
// by their outer tool receipt and must never add another charge.
function billedUsage(entry: any) {
  if (entry?.type === 'message') {
    const m = entry.message
    return m?.role === 'assistant' || m?.role === 'toolResult' ? m.usage : undefined
  }
  if (entry?.type === 'usage' || entry?.type === 'branch_summary' || entry?.type === 'compaction') return entry.usage
}

export function costsReported(entries: readonly any[]): boolean {
  let billed = false
  for (const entry of entries) {
    const usage = billedUsage(entry)
    if (!usage) continue
    if (usage.cost?.totalFromProvider !== true) return false
    billed = true
  }
  return billed
}

/**
 * `SessionStats` for a session file nobody holds open (the visible session was
 * just switched away from, so its `AgentSession` is gone). Mirrors
 * `AgentSession.getSessionStats()` exactly — same sources, same semantics: every
 * entry of the file counts, standalone usage and compaction/branch-summary usage included, because
 * those were real billed requests. Added usage is taken from `entry.message` for
 * message entries and from the entry itself for summaries.
 */
export function statsFromEntries(entries: readonly any[]): ContextStatsLike {
  let userMessages = 0
  let assistantMessages = 0
  let toolResults = 0
  let toolCalls = 0
  let totalMessages = 0
  let input = 0
  let output = 0
  let cacheRead = 0
  let cacheWrite = 0
  let cost = 0
  for (const entry of entries) {
    const usage = billedUsage(entry)
    if (usage) {
      input += usage.input ?? 0
      output += usage.output ?? 0
      cacheRead += usage.cacheRead ?? 0
      cacheWrite += usage.cacheWrite ?? 0
      cost += usage.cost?.total ?? 0
    }
    if (entry?.type !== 'message') continue
    totalMessages++
    const message = entry.message
    if (message?.role === 'user') userMessages++
    else if (message?.role === 'toolResult') toolResults++
    else if (message?.role === 'assistant') {
      assistantMessages++
      if (Array.isArray(message.content)) {
        toolCalls += message.content.filter((part: any) => part.type === 'toolCall').length
      }
    }
  }
  return {
    userMessages,
    assistantMessages,
    toolCalls,
    toolResults,
    totalMessages,
    tokens: { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite },
    cost, totalFromProvider: costsReported(entries)
  }
}

/** Category estimates have their own total. Provider usage is a different
 * measurement and its difference must never become fictitious system tokens. */
export function buildBreakdown(messages: readonly any[]): ContextBreakdownDTO {
  return contextComposition(messages).breakdown
}

/** Both fresh input and cache writes are cache misses. Output is excluded. */
export function cacheHitRate(tokens: ContextStatsLike['tokens']): number | null {
  const input = tokens.input + tokens.cacheRead + tokens.cacheWrite
  return input > 0 ? Math.min(tokens.cacheRead / input, 1) : null
}

// SessionStats drops optional splits. Sum only the same billed entries and
// never descend into nested calls already included by the parent receipt.
export function reportedOutput(entries: readonly any[]): OutputUsage {
  const output: OutputUsage = {}
  for (const entry of entries) addReportedOutput(output, billedUsage(entry))
  return output
}

function warmingCharges(entries: readonly any[], live: ContextWarmingDTO['live'] = null): ContextWarmingDTO {
  let calls = 0
  let cost: number | null = 0
  let reported = true
  for (const entry of entries) {
    if (entry?.type !== 'usage' || entry.kind !== 'cache_warm') continue
    calls++
    const charge = entry.usage?.cost
    if (charge?.totalFromProvider !== true) reported = false
    if (!Number.isFinite(charge?.total) || charge.total < 0) cost = null
    else if (cost !== null) cost += charge.total
  }
  return { live, calls, cost, totalFromProvider: calls > 0 && reported && cost !== null }
}

export function buildContextDetail(input: ContextDetailInput): ContextDetailDTO {
  const { stats, usage, meta } = input
  const projection = contextComposition(input.messages)
  const output = reportedOutput(input.entries)
  return {
    warming: warmingCharges(input.entries, input.warming),
    compaction: input.compaction,
    sessionId: meta.sessionId,
    sessionPath: meta.sessionPath,
    title: meta.title,
    cwd: meta.cwd,
    projectless: meta.projectless,
    provider: meta.provider,
    model: meta.model,
    thinkingLevel: meta.thinkingLevel,
    createdAt: meta.createdAt,
    lastActivity: meta.lastActivity,
    userMessages: stats.userMessages,
    assistantMessages: stats.assistantMessages,
    toolCalls: stats.toolCalls,
    toolResults: stats.toolResults,
    totalMessages: stats.totalMessages,
    tokens: {
      input: stats.tokens.input,
      output: stats.tokens.output,
      reasoning: output.reasoning ?? null,
      imageOutput: output.imageOutput ?? null,
      cacheRead: stats.tokens.cacheRead,
      cacheWrite: stats.tokens.cacheWrite,
      total: stats.tokens.total
    },
    cost: stats.cost,
    totalFromProvider: stats.totalFromProvider === true,
    usage,
    breakdown: input.request?.breakdown ?? projection.breakdown,
    projectionEstimate: projection.breakdown.total,
    request: input.request ?? null,
    categories: input.request?.categories ?? projection.categories
  }
}
