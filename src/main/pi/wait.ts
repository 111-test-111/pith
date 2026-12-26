import { isDeepStrictEqual } from 'node:util'
import type { AgentSession, AgentSessionEvent, ToolDefinition } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import type { BashTaskDTO, SubagentRunDTO, ToolResultMsg } from '../../shared/types'
import { ASK_USER_ANSWER_TYPE } from '../../shared/ask-user'
import { WAIT_TOOL, resultTarget, waitKey, waitReceipt, type WaitMode, type WaitReceipt, type WaitResult, type WaitTarget } from '../../shared/wait.ts'
import { taskIsLive, type BashTaskManager } from '../bash/manager'
import { BASH_COMPLETION_TYPE, type TaskNotifications } from './task-notifications'
import { nestedBashReceipts } from './tool-call-boundary.ts'
import type { AskUserAnswerNotice } from './ask-user-notifications'
import { SUBAGENT_COMPLETION_TYPE, SUBAGENT_DISPATCH_TYPE, SUBAGENT_MESSAGE_TYPE, SUBAGENT_TOOL_NAME } from './subagents/protocol.ts'
import { readOwnedSubagentResult, type SubagentParentState } from './subagents/runtime'
import { canPreviewCompletion, receiptTail, logHint } from './bash-output'
import { waitTargetSchema } from './wait-target.ts'

const parameters = Type.Object({
  targets: Type.Array(waitTargetSchema, { minItems: 1, maxItems: 32, description: 'Copy each background receipt’s waitTarget.' }),
  mode: Type.Optional(Type.Union([Type.Literal('any'), Type.Literal('all')], { description: 'Return on first result (default) or all.' }))
}, { additionalProperties: false })

function modelWaitResult(result: WaitResult, limit: number) {
  if (result.kind === 'bash') {
    // Delivery confirmation replays this projection on reopen. The version
    // belongs to the receipt, independent of today's tool declarations.
    const page = result.preview === 'tail-v1' ? receiptTail(result.output, 4096) : result.output
    const { task, output, cursor, truncated } = page
    return { kind: 'bash', taskId: task.id, status: task.status, exitCode: task.exitCode, error: task.error,
      output, cursor, truncated, sandbox: result.sandbox,
      ...(page !== result.output ? { startCursor: page.startCursor, earlierOutput: logHint } : {}) }
  }
  const run = result.subagent
  return { kind: 'subagent', runId: run.runId, status: run.status, description: run.description,
    result: run.result?.slice(0, limit), ...(run.result && run.result.length > limit ? { truncated: true } : {}),
    error: run.error, ...(run.limitReached ? { turnLimitReached: true } : {}),
    writtenFiles: run.writtenFiles?.map(file => file.displayPath) }
}

const reportLimit = (receipt: WaitReceipt) => Math.floor(32_768 / Math.max(1, receipt.results.length))

/** Extensions can replace tool content without modifying details. Only an intact
 * model-facing result in the committed message owns delivery, not its metadata. */
function confirmedWaitResults(message: Pick<ToolResultMsg, 'isError' | 'details' | 'content'>, targets?: ReadonlyMap<string, WaitTarget>): Set<string> {
  const confirmed = new Set<string>()
  const receipt = !message.isError ? waitReceipt(message.details) : undefined
  if (!receipt?.results.length || !Array.isArray(message.content)) return confirmed
  const limit = reportLimit(receipt)
  const expected = new Map<string, unknown>()
  for (const result of receipt.results) {
    const key = waitKey(resultTarget(result))
    if (!targets || targets.has(key)) {
      const item = modelWaitResult(result, limit)
      expected.set(key, Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)))
    }
  }
  if (!expected.size) return confirmed
  const texts = message.content.flatMap(block => block?.type === 'text' && typeof block.text === 'string' ? [block.text] : [])
  if (texts.length > 1) texts.push(texts.join('\n'))
  for (const text of texts) {
    let payload: { results?: unknown } | null
    try { payload = JSON.parse(text) } catch { continue }
    if (!Array.isArray(payload?.results)) continue
    for (const item of payload.results) {
      const id = item?.kind === 'bash' ? item.taskId : item?.kind === 'subagent' ? item.runId : undefined
      if (typeof id !== 'string') continue
      const key = `${item.kind}:${id}`
      if (isDeepStrictEqual(expected.get(key), item)) confirmed.add(key)
    }
    if (confirmed.size === expected.size) break
  }
  return confirmed
}

export function createWaitTool(owner: () => SessionWait, admitted: () => boolean): ToolDefinition<typeof parameters> {
  return {
    name: WAIT_TOOL, label: WAIT_TOOL, parameters, exposure: 'model-only', executionMode: 'sequential',
    description: 'Wait for background commands or agents in this run. Steering or child messages interrupt without stopping jobs.',
    promptSnippet: 'Collect background results needed for the current request.',
    promptGuidelines: ['Continue independent work while background jobs run. Before your final answer, call wait for every pending result the request depends on. Use mode="all" when you need several results together. Use the results to answer the whole request.'],
    async execute(callId, args, signal) {
      if (!admitted() || signal?.aborted) throw new Error('Wait is unavailable in this session')
      const receipt = await owner().wait(callId, args.targets, args.mode ?? 'any', signal)
      const limit = reportLimit(receipt)
      const results = receipt.results.map(result => modelWaitResult(result, limit))
      return { content: [{ type: 'text', text: JSON.stringify({ outcome: receipt.outcome, results,
        ...(receipt.pending.length ? { pending: receipt.pending } : {}), ...(receipt.delivered.length ? { delivered: receipt.delivered } : {}) }) }], details: receipt }
    }
  }
}

type ChildRef = Pick<SubagentRunDTO, 'sessionId' | 'sessionPath' | 'parentToolCallId'>
type Completion = void | SubagentRunDTO
interface Source {
  target: WaitTarget
  done?: Promise<Completion>
  read?: (value: Completion) => WaitResult
  via?: 'notification' | 'history'
  result?: WaitResult
}

function selectedWork(session: AgentSession, targets: ReadonlyMap<string, WaitTarget>) {
  const bashOrigins = new Map<string, string>()
  const legacyCalls = new Map<string, { entryId: string; root: string }>()
  const agentCalls = new Set<string>()
  const children = new Map<string, ChildRef>()
  const delivered = new Set<string>()
  for (const entry of session.sessionManager.getBranch()) {
    if (entry.type === 'custom' && entry.customType === SUBAGENT_DISPATCH_TYPE) {
      const data = entry.data as (ChildRef & { runId: string }) | undefined
      if (data?.sessionId && data.sessionPath) children.set(data.runId, data)
    }
    if (entry.type === 'custom_message') {
      const details = entry.details as { taskId?: string; runId?: string } | undefined
      if (entry.customType === BASH_COMPLETION_TYPE && details?.taskId) delivered.add('bash:' + details.taskId)
      if (entry.customType === SUBAGENT_COMPLETION_TYPE && details?.runId) delivered.add('subagent:' + details.runId)
    }
    if (entry.type !== 'message' || entry.message.role !== 'toolResult') continue
    const message = entry.message
    const details = message.details as { bashTask?: BashTaskDTO; subagent?: SubagentRunDTO } | undefined
    if (message.toolName === 'bash') {
      const task = details?.bashTask
      if (task) {
        bashOrigins.set(task.id, message.toolCallId)
        if (!taskIsLive(task)) delivered.add('bash:' + task.id)
      }
    }
    for (const { taskId, callId } of nestedBashReceipts(message.toolCallId, message.details)) {
      if (taskId) bashOrigins.set(taskId, callId)
      else legacyCalls.set(callId, { entryId: entry.id, root: message.toolCallId })
    }
    if (message.toolName === SUBAGENT_TOOL_NAME) {
      agentCalls.add(message.toolCallId)
      if (details?.subagent) {
        const run = details.subagent
        children.set(run.runId, run)
        if (run.status !== 'running') delivered.add('subagent:' + run.runId)
      }
    }
    if (message.toolName === WAIT_TOOL) {
      for (const key of confirmedWaitResults(message, targets)) delivered.add(key)
    }
  }
  return { bashOrigins, legacyCalls, agentCalls, children, delivered }
}

interface ActiveWait {
  settle(key: string, value: Completion): void
  fail(error: unknown, key?: string): void
  interrupt(): void
}

/** The session owns result routing. Processes and child runs retain their original lifetimes. */
export class SessionWait {
  private active?: ActiveWait
  private claims = new Map<string, { callId: string; target: WaitTarget }>()
  private watched = new WeakSet<Promise<Completion>>()
  private steering = new Set<object>()

  constructor(private session: AgentSession, private path: string, private tasks: BashTaskManager,
    private bash: TaskNotifications, private children: SubagentParentState | null,
    private sandboxNotice: (task: BashTaskDTO) => string | undefined) {
    bash.heldByWait = id => this.claims.has('bash:' + id)
    bash.onPause = () => this.cancel()
    if (children?.notifications) children.notifications.heldByWait = id => this.claims.has('subagent:' + id)
  }

  /** Observe actual queue insertions, including child custom messages (the SDK's text queue omits them).
   * Follow-ups stay queued until the run would ordinarily finish. */
  bindSteering(): () => void {
    const agent = this.session.agent
    const { steer, clearSteeringQueue, clearAllQueues } = agent
    agent.steer = message => {
      steer.call(agent, message)
      if (message.role === 'custom') {
        const answered = message.customType === ASK_USER_ANSWER_TYPE && (message.details as AskUserAnswerNotice | undefined)?.askUser?.status === 'answered'
        if (!answered && message.customType !== SUBAGENT_MESSAGE_TYPE) return
      } else if (message.role !== 'user') return
      this.steering.add(message)
      this.active?.interrupt()
    }
    agent.clearSteeringQueue = () => { clearSteeringQueue.call(agent); this.steering.clear() }
    agent.clearAllQueues = () => { clearAllQueues.call(agent); this.steering.clear() }
    return () => {
      this.cancel()
      agent.steer = steer
      agent.clearSteeringQueue = clearSteeringQueue
      agent.clearAllQueues = clearAllQueues
    }
  }

  observe(event: AgentSessionEvent): void {
    if (event.type === 'message_start') this.steering.delete(event.message)
    if (event.type === 'agent_settled') this.cancel()
    if (event.type !== 'message_end' || event.message.role !== 'toolResult' || event.message.toolName !== WAIT_TOOL) return
    // PiManager routes this event after the SDK appended this exact toolResult.
    this.release(event.message.toolCallId, confirmedWaitResults(event.message))
  }

  private release(callId: string, received = new Set<string>(), keep = new Set<string>()): void {
    let changed = false
    for (const [key, claim] of this.claims) {
      if (claim.callId !== callId || keep.has(key)) continue
      this.claims.delete(key)
      const target = claim.target
      if (target.kind === 'bash') {
        if (received.has(key)) this.bash.acknowledgeWait(target.taskId)
        this.tasks.release(target.taskId)
      } else if (received.has(key)) this.children?.notifications?.acknowledgeWait(target.runId)
      changed = true
    }
    // Stop pauses all wake owners synchronously before any released delivery can run.
    if (changed) queueMicrotask(() => { this.bash.flush(); this.children?.notifications?.flush() })
  }

  private cancel(): void {
    this.active?.fail(new Error('Wait cancelled'))
    for (const claim of this.claims.values()) this.release(claim.callId)
  }

  private source(target: WaitTarget, branch: ReturnType<typeof selectedWork>, limit: number): Source {
    const key = waitKey(target)
    // A committed result on this branch remains a receipt even after the task
    // manager prunes its log or the user removes the finished child session.
    if (branch.delivered.has(key)) return { target, via: 'history' }
    if (this.claims.has(key)) throw new Error('A wait already owns this result')
    if (target.kind === 'bash') {
      const task = this.tasks.get(this.path, target.taskId)
      if (branch.bashOrigins.get(task.id) !== task.toolCallId) {
        // Older nested receipts stored the provider's call ID alone. It is
        // usable only if no other branch or managed task reused that ID.
        const legacy = branch.legacyCalls.get(task.toolCallId)
        if (!legacy || this.tasks.list(this.path).some(t => t.toolCallId === task.toolCallId && t.id !== task.id) ||
            this.session.sessionManager.getEntries().some(e => e.id !== legacy.entryId && e.type === 'message' &&
              e.message.role === 'toolResult' && e.message.toolCallId === legacy.root)) throw new Error('Unknown bash task on this branch')
      }
      if (this.bash.isEnqueued(task.id)) return { target, via: 'notification' }
      return { target, done: taskIsLive(task) ? this.tasks.wait(this.path, task.id) : undefined,
        read: () => {
          const output = this.tasks.output(this.path, task.id, undefined, limit)
          const preview = canPreviewCompletion(output) && this.session.isToolDeclared('bash_task') ? 'tail-v1' : undefined
          return { kind: 'bash', output, sandbox: this.sandboxNotice(output.task), preview }
        } }
    }
    const child = branch.children.get(target.runId)
    if (!child || !branch.agentCalls.has(child.parentToolCallId) || !this.children) throw new Error('Unknown subagent run on this branch')
    const owner = this.children.notifications
    if (owner?.isEnqueued(target.runId)) return { target, via: 'notification' }
    const live = this.children.runs.get(target.runId)
    if (live) return { target, done: live.completion, read: run => {
      if (!run || run.runId !== target.runId) throw new Error('Subagent completion lost its run identity')
      return { kind: 'subagent', subagent: run }
    } }
    const run = owner?.pendingRun(target.runId) ?? readOwnedSubagentResult(child, this.path, target.runId)
    return { target, result: { kind: 'subagent', subagent: run } }
  }

  /** A long-lived job gets one promise reaction even across many interrupted/any waits. */
  private watch(key: string, done: Promise<Completion>): void {
    if (this.watched.has(done)) return
    this.watched.add(done)
    void done.then(value => this.active?.settle(key, value), error => this.active?.fail(error, key))
  }

  async wait(callId: string, targets: WaitTarget[], mode: WaitMode, signal?: AbortSignal): Promise<WaitReceipt> {
    if (this.active || !this.bash.canStart || signal?.aborted) throw new Error('Wait unavailable')
    const unique = new Map(targets.map(target => [waitKey(target), target]))
    const branch = selectedWork(this.session, unique)
    const limit = Math.min(16_384, Math.floor(32_768 / unique.size))
    // Validate every target before taking the first claim.
    const sources = new Map([...unique].map(([key, target]) => [key, this.source(target, branch, limit)]))
    const entries = [...sources.values()]
    const candidates = entries.filter(item => !item.via)
    let resume!: (outcome: 'ready' | 'interrupted') => void
    let reject!: (error: unknown) => void
    const wake = new Promise<'ready' | 'interrupted'>((resolve, fail) => { resume = resolve; reject = fail })
    const check = () => {
      if (!candidates.length || (mode === 'all' ? candidates.every(s => s.result) : candidates.some(s => s.result))) resume('ready')
    }
    const abort = () => reject(new Error('Wait cancelled'))
    const active: ActiveWait = {
      settle: (key, value) => {
        const source = sources.get(key)
        if (!source?.read || source.result) return
        try { source.result = source.read(value); check() } catch (error) { reject(error) }
      },
      interrupt: () => resume('interrupted'),
      fail: (error, key) => { if (!key || sources.has(key)) reject(error) }
    }
    this.active = active
    signal?.addEventListener('abort', abort, { once: true })
    try {
      for (const item of candidates) {
        const key = waitKey(item.target)
        this.claims.set(key, { callId, target: item.target })
        if (item.target.kind === 'bash') this.tasks.retain(item.target.taskId)
        if (item.done) this.watch(key, item.done)
        else if (item.read) item.result = item.read()
      }
      if (this.steering.size) active.interrupt()
      // A result already queued for the next model request should release any immediately.
      if (mode === 'any' && entries.some(s => s.via === 'notification')) resume('ready')
      check()
      const outcome = await wake
      if (signal?.aborted || !this.bash.canStart) throw new Error('Wait cancelled')
      const results = outcome === 'ready' ? candidates.flatMap(s => s.result ? [s.result] : []) : []
      const keep = new Set(results.map(r => waitKey(resultTarget(r))))
      this.release(callId, undefined, keep)
      return { kind: 'pi-app-wait', mode, outcome, results,
        pending: candidates.filter(s => !keep.has(waitKey(s.target))).map(s => s.target),
        delivered: entries.flatMap(s => s.via ? [{ target: s.target, via: s.via }] : []) }
    } catch (error) {
      this.release(callId)
      throw error
    } finally {
      this.active = undefined
      signal?.removeEventListener('abort', abort)
    }
  }
}
