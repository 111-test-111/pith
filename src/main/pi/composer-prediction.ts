import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { parseSkillBlock, type AgentSession, type ModelRuntime, type SessionEntry, type SessionProjection } from '@earendil-works/pi-coding-agent'
import { normalizeContext, type AssistantMessage, type UserMessage } from '@earendil-works/pi-ai'
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models'
import { estimateTextTokens } from '@earendil-works/pi-ai/utils/estimate'
import { evaluatePrediction, lineProblem, predictionInstruction, type PredictionResult } from './composer-suggestion.ts'
import type { ComposerPredictionRequest } from '../../shared/composer-prediction'

const DEADLINE_MS = 8_000
const MAX_SAVED = 128
const MAX_CACHE_BYTES = 1024 * 1024
const MAX_TRANSCRIPT_TOKENS = 32_000
const MAX_SUGGESTION_TOKENS = 320
const REQUEST_FRAMING_TOKENS = 128
const CONTEXT_HEADROOM_TOKENS = 4096
const OMITTED_TEXT = '\n[Text omitted]\n'

type ChatEntry = Extract<SessionEntry, { type: 'message' }> & { message: UserMessage | AssistantMessage }

function isConversationEntry(entry: SessionEntry): entry is ChatEntry {
  return entry.type === 'message' && (entry.message.role === 'user' || entry.message.role === 'assistant')
}

function prose(message: UserMessage | AssistantMessage): string {
  const { content } = message
  if (typeof content === 'string') return content
  return Array.isArray(content) ? content.flatMap(part => part?.type === 'text' && typeof part.text === 'string' ? [part.text] : []).join('\n') : ''
}

/** Set by SDK preparation only when the attachment suffix has not been rewritten. */
export function hasComposerPredictionProse(message: object): boolean {
  return 'pithComposerPredictionProse' in message && message.pithComposerPredictionProse === true
}

export interface ComposerPredictionTurn {
  replyId: string
  contextId?: string
  model: NonNullable<AgentSession['model']>
  thinking: AgentSession['thinkingLevel']
}

export function changesPredictionContext(entry: SessionEntry): boolean {
  return entry.type === 'context_edit' || entry.type === 'compaction' || entry.type === 'branch_summary' ||
    (entry.type === 'custom' && entry.customType === 'pith_rewind_selection')
}

export function predictionTurn(session: AgentSession): ComposerPredictionTurn | undefined {
  const branch = session.sessionManager.getBranch()
  const last = branch.findLast(isConversationEntry)
  if (!session.model || last?.message.role !== 'assistant' || last.message.stopReason !== 'stop' ||
      last.message.errorMessage || last.message.content.some(part => part.type === 'toolCall') || !prose(last.message).trim()) return
  const user = branch.findLast(entry => entry.type === 'message' && entry.message.role === 'user')
  if (user?.type !== 'message' || !hasComposerPredictionProse(user.message)) return
  return { replyId: last.id, contextId: branch.findLast(changesPredictionContext)?.id, model: session.model, thinking: session.thinkingLevel }
}

export function isPredictionTurn(session: AgentSession, turn: ComposerPredictionTurn): boolean {
  if (session.model !== turn.model || session.thinkingLevel !== turn.thinking) return false
  const branch = session.sessionManager.getBranch()
  return branch.findLast(isConversationEntry)?.id === turn.replyId && branch.findLast(changesPredictionContext)?.id === turn.contextId
}

interface TranscriptPart { id: string; role: 'user' | 'assistant' | 'summary'; text: string }
interface EncodedPart { json: string; tokens: number }

function withoutFileSuffix(text: string): string {
  // Drop the entire inlined file suffix, including closing tags inside the file.
  return text.split(/(?:^|\n\n)<file path="/u, 1)[0].trim()
}

export function userProse(message: UserMessage): string {
  const text = prose(message).trim()
  if (!text.startsWith('<skill name="')) return withoutFileSuffix(text)
  // The SDK stores /skill: invocations as the skill file followed by the
  // user's arguments. Do not send the file body or its path to the predictor.
  const skill = parseSkillBlock(text)
  if (!skill) return ''
  const args = skill.userMessage ?? ''
  // A skill body can itself contain a closing delimiter. Keep only the name
  // when the arguments cannot be distinguished reliably from the body.
  const clean = /(?:^|\n)<\/skill>(?=\n\n|$)/u.test(args) ? '' : withoutFileSuffix(args)
  return clean ? `/skill:${skill.name} ${clean}` : `/skill:${skill.name}`
}

function transcriptParts(projection: SessionProjection): TranscriptPart[] {
  return projection.entries.flatMap(({ sourceEntry, messages }) => messages.flatMap((message): TranscriptPart[] => {
    const id = sourceEntry.id
    if (message.role === 'user') {
      // Older or rewritten inputs may contain positional template arguments
      // copied from a file with no wrapper left to recognize. Fail closed for
      // unproven prose, including replacements supplied by context edits.
      const safe = sourceEntry.type === 'message' && sourceEntry.message === message && hasComposerPredictionProse(message)
      return [{ id, role: 'user', text: safe ? userProse(message) : '' }]
    }
    if (message.role === 'assistant' && message.stopReason === 'stop' && !message.errorMessage && !message.content.some(part => part.type === 'toolCall')) {
      return [{ id, role: 'assistant', text: prose(message).trim() }]
    }
    if ((message.role === 'compactionSummary' || message.role === 'branchSummary') && typeof message.summary === 'string') {
      return [{ id, role: 'summary', text: message.summary.trim() }]
    }
    return []
  }))
}

function encodePart({ role, text }: TranscriptPart): EncodedPart {
  const json = JSON.stringify({ role, text })
  // Count multibyte text more conservatively than the SDK's UTF-16 estimate.
  const multibyteOverhead = Math.ceil((Buffer.byteLength(json) - json.length) / 3)
  return { json, tokens: estimateTextTokens(json) + multibyteOverhead + 1 }
}

/** Preserve both ends of an unusually large part, with an explicit gap. */
function fitPart(part: TranscriptPart, encoded: EncodedPart, budget: number): EncodedPart | undefined {
  if (encoded.tokens <= budget) return encoded
  let low = 1
  let high = Math.min(part.text.length - 1, budget * 4)
  let best: EncodedPart | undefined
  while (low <= high) {
    const length = Math.floor((low + high) / 2)
    const head = part.text.slice(0, Math.ceil(length / 2)).replace(/[\uD800-\uDBFF]$/u, '')
    const tail = part.text.slice(part.text.length - Math.floor(length / 2)).replace(/^[\uDC00-\uDFFF]/u, '')
    const candidate = encodePart({ ...part, text: head + OMITTED_TEXT + tail })
    if (candidate.tokens <= budget) {
      best = candidate
      low = length + 1
    } else high = length - 1
  }
  return best
}

function predictionContext(parts: TranscriptPart[], system: string, modelWindow: number, maxTokens: number): string | null {
  // Leave the existing headroom on large models without using a small model's
  // entire window as padding before any transcript has been included.
  const headroom = Math.min(CONTEXT_HEADROOM_TOKENS, Math.floor(modelWindow / 2))
  const budget = modelWindow > 0 && Number.isFinite(modelWindow)
    ? Math.min(MAX_TRANSCRIPT_TOKENS, Math.floor(modelWindow) - headroom - maxTokens -
      estimateTextTokens(system) - REQUEST_FRAMING_TOKENS)
    : MAX_TRANSCRIPT_TOKENS
  if (budget <= 0) return null

  const reply = parts.at(-1)!
  const userIndex = parts.findLastIndex(part => part.role === 'user')
  const user = parts[userIndex]
  const encodedUser = encodePart(user)
  const encodedReply = encodePart(reply)
  const openingIndex = parts.findIndex(part => part.text.length > 0)
  const opening = openingIndex < userIndex ? parts[openingIndex] : undefined
  const encodedOpening = opening && encodePart(opening)
  // Keep the current exchange whole when it fits. When it must be shortened,
  // reserve a little space for the opening intent or compaction summary.
  const openingReserve = encodedOpening && encodedUser.tokens + encodedReply.tokens > budget
    ? Math.min(encodedOpening.tokens, Math.floor(budget / 8)) : 0
  const recentBudget = budget - openingReserve
  const userBudget = Math.max(Math.floor(recentBudget / 2), recentBudget - encodedReply.tokens)
  const recentUser = fitPart(user, encodedUser, userBudget)
  if (!recentUser) return null
  const recentReply = fitPart(reply, encodedReply, recentBudget - recentUser.tokens)
  if (!recentReply) return null
  const retained = [recentReply.json, recentUser.json]
  let remaining = budget - recentUser.tokens - recentReply.tokens

  // Protect the opening context while filling the remaining allowance from
  // the most recent preceding conversation.
  const reserved = encodedOpening ? Math.min(encodedOpening.tokens, Math.max(openingReserve, Math.floor(remaining / 4))) : 0
  for (let index = userIndex - 1; index > openingIndex && remaining > reserved; index--) {
    const part = parts[index]
    if (!part.text) continue
    const encoded = encodePart(part)
    const fitted = fitPart(part, encoded, remaining - reserved)
    if (fitted) {
      retained.push(fitted.json)
      remaining -= fitted.tokens
    }
    if (fitted !== encoded) break
  }
  const initial = opening && encodedOpening && fitPart(opening, encodedOpening, remaining)
  if (initial) retained.push(initial.json)
  return `[${retained.reverse().join(',')}]`
}

function contextFor(transcript: string, systemPrompt: string) {
  const message: UserMessage = { role: 'user', content: transcript, timestamp: Date.now() }
  return { systemPrompt, messages: [message], tools: [] }
}

function positiveLimit(limit: number): number {
  return Number.isFinite(limit) && limit > 0 ? limit : Infinity
}

function untilAborted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const abort = () => resolve(null)
    signal.addEventListener('abort', abort, { once: true })
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
    if (signal.aborted) abort()
  })
}

interface SavedSuggestion { path: string; fingerprint: string; context?: string; text: string }

function fingerprint(session: AgentSession, turn: ComposerPredictionTurn): string {
  // Ignore trailing usage, titles and other metadata that don't affect the
  // selected prediction context, but never carry a suggestion to another turn.
  return createHash('sha256').update(JSON.stringify([
    session.sessionId, turn.replyId, turn.contextId, turn.model.provider, turn.model.id, turn.thinking
  ])).digest('hex')
}

function contextFingerprint(session: AgentSession, turn: ComposerPredictionTurn): string {
  return createHash('sha256').update(JSON.stringify([session.sessionId, turn.replyId, turn.contextId])).digest('hex')
}

function matchesSaved(saved: SavedSuggestion, session: AgentSession, turn: ComposerPredictionTurn): boolean {
  // A completed suggestion belongs to the conversation, not to whichever
  // default model or thinking level the SDK selects during the next launch.
  // Older cache entries only had the full model-bound fingerprint.
  return saved.context ? saved.context === contextFingerprint(session, turn) : saved.fingerprint === fingerprint(session, turn)
}

type Outcome = PredictionResult | {
  status: 'no-auth' | 'no-context' | 'routing-error' | 'context-error' | 'timeout' | 'cancelled' | 'stale'
}
type Status = Outcome['status']

interface Attempt {
  session: string
  replyId: string
  status: Status
  time: number
  elapsedMs: number
}

interface Pending {
  path: string
  turn: ComposerPredictionTurn
  started: number
  controller: AbortController
  waiters: Map<string, AbortController>
  result: Promise<string | null>
}

function sessionKey(path: string): string {
  return createHash('sha256').update(path).digest('hex')
}

/** One foreground completion shared by interested callers, with a bounded profile cache. */
export class ComposerPredictions {
  private readonly suggestions = new Map<string, SavedSuggestion>()
  private readonly attempted = new WeakMap<AgentSession, string>()
  private attempts: Attempt[] = []
  private job?: Pending

  constructor(private readonly file: string) {
    try {
      const stat = statSync(file)
      if (!stat.isFile() || stat.size > MAX_CACHE_BYTES) return
      const cache = JSON.parse(readFileSync(file, 'utf8'))
      if (cache?.version !== 1 || !Array.isArray(cache.entries)) return
      if (Array.isArray(cache.attempts)) {
        for (const row of cache.attempts.slice(-MAX_SAVED)) {
          if (typeof row?.session !== 'string' || !/^[a-f0-9]{64}$/.test(row.session) ||
              typeof row.replyId !== 'string' || !/^[\w-]{1,128}$/.test(row.replyId) ||
              typeof row.status !== 'string' || !/^[a-z-]{1,32}$/.test(row.status) ||
              !Number.isSafeInteger(row.time) || !Number.isSafeInteger(row.elapsedMs)) continue
          const { session, replyId, status, time, elapsedMs } = row
          this.attempts.push({ session, replyId, status, time, elapsedMs })
        }
      }
      for (const entry of cache.entries.slice(-MAX_SAVED)) {
        if (typeof entry?.path !== 'string' || typeof entry.fingerprint !== 'string' ||
            !/^[a-f0-9]{64}$/.test(entry.fingerprint) || typeof entry.text !== 'string' || lineProblem(entry.text)) continue
        if (entry.context !== undefined && (typeof entry.context !== 'string' || !/^[a-f0-9]{64}$/.test(entry.context))) continue
        const context = entry.context
        this.suggestions.set(entry.path, { path: entry.path, fingerprint: entry.fingerprint, context, text: entry.text })
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') console.warn('[Pith] Could not load composer suggestions', code ?? 'invalid-cache')
    }
  }

  private persist(): void {
    const tmp = `${this.file}.${randomUUID()}.tmp`
    try {
      writeFileSync(tmp, JSON.stringify({ version: 1, entries: [...this.suggestions.values()], attempts: this.attempts }),
        { flag: 'wx', mode: 0o600, flush: true })
      renameSync(tmp, this.file)
    } catch (error) {
      // Keep the current suggestion in memory if the profile isn't writable.
      try { rmSync(tmp, { force: true }) } catch { /* best effort */ }
      console.warn('[Pith] Could not save composer suggestions', (error as NodeJS.ErrnoException).code ?? '')
    }
  }

  restore(path: string, session: AgentSession): ComposerPredictionTurn | undefined {
    const saved = this.suggestions.get(path)
    if (!saved) return
    const turn = predictionTurn(session)
    if (!turn || !matchesSaved(saved, session, turn)) {
      this.invalidate(path)
      return
    }
    // A restored turn is cache-only, including if the saved text is evicted
    // before the renderer asks for it. Opening history never starts a request.
    this.attempted.set(session, contextFingerprint(session, turn))
    return turn
  }

  cachedText(path: string, session: AgentSession, turn?: ComposerPredictionTurn): string | undefined {
    const saved = this.suggestions.get(path)
    return turn && saved && matchesSaved(saved, session, turn) ? saved.text : undefined
  }

  private record(path: string, turn: ComposerPredictionTurn, started: number, status: Status): void {
    const time = Date.now()
    const session = sessionKey(path)
    this.attempts = this.attempts.filter(row => row.session !== session || row.replyId !== turn.replyId)
    this.attempts.push({ session, replyId: turn.replyId, status, time, elapsedMs: Math.max(0, time - started) })
    if (this.attempts.length > MAX_SAVED) this.attempts.shift()
    this.persist()
    if (status !== 'ready') console.debug('[Pith] composer-prediction', turn.replyId, status)
  }

  cancel(sessionPath?: string, requestId?: string): void {
    const job = this.job
    if (!job || (sessionPath !== undefined && job.path !== sessionPath)) return
    if (requestId !== undefined) {
      const waiter = job.waiters.get(requestId)
      if (!waiter) return
      waiter.abort()
      job.waiters.delete(requestId)
      if (job.waiters.size) return
    }
    this.job = undefined
    job.controller.abort()
    this.record(job.path, job.turn, job.started, 'cancelled')
  }

  invalidate(path: string): void {
    this.cancel(path)
    if (this.suggestions.delete(path)) this.persist()
  }

  forget(path: string): void {
    this.cancel(path)
    const session = sessionKey(path)
    const kept = this.attempts.filter(row => row.session !== session)
    if (this.suggestions.delete(path) || kept.length !== this.attempts.length) {
      this.attempts = kept
      this.persist()
    }
  }

  clear(): void {
    this.cancel()
    this.suggestions.clear()
    this.attempts = []
    this.persist()
  }

  async request(request: ComposerPredictionRequest, turn: ComposerPredictionTurn, session: AgentSession, runtime: ModelRuntime,
    current: () => boolean, recordUsage: (reply: AssistantMessage) => void): Promise<string | null> {
    if (!current()) {
      console.debug('[Pith] composer-prediction', turn.replyId, 'session-busy-or-stale')
      return null
    }
    const path = request.sessionPath
    const saved = this.suggestions.get(path)
    if (saved && matchesSaved(saved, session, turn)) {
      this.suggestions.delete(path)
      this.suggestions.set(path, saved)
      return saved.text
    }
    const context = contextFingerprint(session, turn)
    let job = this.job
    if (!job || job.path !== path || job.turn !== turn) {
      if (this.attempted.get(session) === context) return null
      const started = Date.now()
      if (!runtime.hasConfiguredAuth(turn.model.provider)) {
        this.record(path, turn, started, 'no-auth')
        return null
      }
      this.cancel()
      this.attempted.set(session, context)
      const controller = new AbortController()
      const deadline = AbortSignal.timeout(DEADLINE_MS)
      const signal = AbortSignal.any([controller.signal, deadline])
      const pending = this.generate(turn, session, runtime, signal, current, recordUsage)
      const result = untilAborted(pending, signal).then(outcome => {
        if (controller.signal.aborted) return null
        if (deadline.aborted) outcome = { status: 'timeout' }
        else if (!current()) outcome = { status: 'stale' }
        if (!outcome) return null
        if (outcome.status === 'ready') {
          this.suggestions.delete(path)
          this.suggestions.set(path, { path, fingerprint: fingerprint(session, turn), context, text: outcome.text })
          if (this.suggestions.size > MAX_SAVED) this.suggestions.delete(this.suggestions.keys().next().value!)
        }
        this.record(path, turn, started, outcome.status)
        return outcome.status === 'ready' ? outcome.text : null
      }).finally(() => {
        if (this.job?.controller === controller) this.job = undefined
      })
      job = { path, turn, controller, started, result, waiters: new Map() }
      this.job = job
    }
    const waiter = job.waiters.get(request.requestId) ?? new AbortController()
    job.waiters.set(request.requestId, waiter)
    const text = await untilAborted(job.result, waiter.signal)
    return text && current() ? text : null
  }

  private async generate(turn: ComposerPredictionTurn, session: AgentSession, runtime: ModelRuntime, signal: AbortSignal,
    current: () => boolean, recordUsage: (reply: AssistantMessage) => void): Promise<Outcome> {
    let failure: Status = 'context-error'
    try {
      const projection = session.sessionManager.buildSessionProjection()
      const parts = transcriptParts(projection)
      const last = parts.at(-1)
      const user = parts.findLast(part => part.role === 'user')
      const source = projection.entries.findLast(({ sourceEntry }) => sourceEntry.type === 'message' && sourceEntry.message.role === 'user')
      if (last?.role !== 'assistant' || last.id !== turn.replyId || !last.text || !user?.text || user.id !== source?.sourceEntry.id) {
        return { status: 'no-context' }
      }
      const system = predictionInstruction(user.text, last.text)
      let model = turn.model
      let maxTokens = Math.min(MAX_SUGGESTION_TOKENS, positiveLimit(model.maxTokens))
      let transcript = predictionContext(parts, system, model.contextWindow, maxTokens)
      if (!transcript) return { status: 'context-limit' }
      let [effort] = getSupportedThinkingLevels(model)
      if (model.api === 'pi-virtual') {
        failure = 'routing-error'
        const route = await runtime.resolveModel(model, normalizeContext(contextFor(transcript, system)).messages,
          { reason: 'direct', thinkingLevel: effort ?? 'off', signal })
        if (signal.aborted || !current()) return { status: 'stale' }
        const window = Math.min(positiveLimit(model.contextWindow), positiveLimit(route.model.contextWindow))
        model = route.model
        effort = route.thinkingLevel
        maxTokens = Math.min(maxTokens, positiveLimit(model.maxTokens))
        transcript = predictionContext(parts, system, window, maxTokens)
        if (!transcript) return { status: 'context-limit' }
      }
      failure = 'provider-error'
      const reply = await runtime.completeSimple(model, contextFor(transcript, system), {
        signal, timeoutMs: DEADLINE_MS, maxRetries: 0, maxTokens,
        reasoning: effort === 'off' ? undefined : effort, toolChoice: 'none', disableContinuation: true
      })
      // Late usage still belongs to the originating session, even after cancellation.
      recordUsage(reply)
      return evaluatePrediction(reply, JSON.parse(transcript))
    } catch (error) {
      return { status: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : failure }
    }
  }
}
