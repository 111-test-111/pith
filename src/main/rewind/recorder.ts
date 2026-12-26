import type { AgentSession, AgentSessionEvent } from '@earendil-works/pi-coding-agent'
import type { RewindCheckpointDTO, RewindErrorDTO } from '../../shared/types'
import type { RewindClient } from './client'
import { CheckoutCoordinator } from './coordinator'
import { failure } from './types'

interface SessionOptions {
  session: AgentSession
  sessionPath: string
  cwd: string
  coordinator: CheckoutCoordinator
}

/** Both roots and children fence actual execution. The child lifetime also
 * holds a separate restore lease through background drain and cleanup. */
export class RewindToolGuard {
  private disposed = false
  private releases = new Map<string, () => void>()
  constructor(private options: SessionOptions) { this.install() }

  /**
   * `ctx.executeTool()` uses the SDK's private nested pipeline rather than
   * agent.beforeToolCall. Its extension hook calls this before a nested tool
   * can run; the matching tool_execution_end (or disposal) releases the lease.
   */
  async beginToolCall(toolCallId: string, name: string, signal?: AbortSignal): Promise<void> {
    if (this.disposed) throw new Error('The session is closing')
    const { coordinator, cwd, sessionPath } = this.options
    const release = await coordinator.enter(cwd, 'tool', sessionPath, signal, { tool: name })
    if (this.disposed || signal?.aborted) {
      release()
      throw new Error(this.disposed ? 'The session is closing' : 'Operation aborted')
    }
    if (this.releases.has(toolCallId)) {
      release()
      throw new Error('Duplicate active tool call')
    }
    this.releases.set(toolCallId, release)
  }

  endToolCall(toolCallId: string): void {
    this.releases.get(toolCallId)?.()
    this.releases.delete(toolCallId)
  }

  /** Only the app's waiting implementation may relinquish its tool lease.
   * Reacquire before the SDK invokes extension result handlers, even if the
   * wait threw or was interrupted. Direct calls may have no SDK lease. */
  async coordinate<T>(id: string, name: string, operation: () => Promise<T>): Promise<T> {
    if (!this.releases.has(id)) return operation()
    this.endToolCall(id)
    try { return await operation() }
    finally { if (!this.disposed) await this.beginToolCall(id, name) }
  }

  private install(): void {
    const { session, coordinator, cwd, sessionPath } = this.options
    const agent = session.agent
    const before = agent.beforeToolCall, after = agent.afterToolCall
    agent.beforeToolCall = async (context, signal) => {
      const id = context.toolCall.id
      await this.beginToolCall(id, context.toolCall.name, signal)
      try {
        const result = await before?.(context, signal)
        if (result?.block) this.endToolCall(id)
        return result
      } catch (error) { this.endToolCall(id); throw error }
    }
    agent.afterToolCall = async (context, signal) => {
      try { return await after?.(context, signal) }
      finally { this.endToolCall(context.toolCall.id) }
    }
    const prompt = agent.prompt.bind(agent) as (...args: any[]) => Promise<void>, resume = agent.continue.bind(agent)
    agent.prompt = (...args: any[]) => this.run(() => prompt(...args))
    agent.continue = () => this.run(() => resume())
    // Keep ownership across extension input/before_agent_start hooks, retries,
    // compaction and queued continuations, beyond an individual agent loop.
    for (const name of ['prompt', 'sendCustomMessage', 'compact', 'reload'] as const) {
      const original = session[name].bind(session) as (...args: any[]) => Promise<any>
      ;(session as any)[name] = async (...args: any[]) => {
        const release = await coordinator.enter(cwd, 'run', sessionPath)
        try { return await original(...args) } finally { release() }
      }
    }
    // Extension-driven shell execution writes workspace files outside any
    // tool admission, so it carries the process lease that snapshots and
    // restores wait for — a plain run lease no longer fences snapshots.
    const executeBash = session.executeBash.bind(session) as (...args: any[]) => Promise<any>
    ;(session as any).executeBash = async (...args: any[]) => {
      const release = await coordinator.enter(cwd, 'process', sessionPath)
      try { return await executeBash(...args) } finally { release() }
    }
  }
  private async run(operation: () => Promise<void>): Promise<void> {
    const { coordinator, cwd, sessionPath } = this.options
    const release = await coordinator.enter(cwd, 'run', sessionPath)
    try {
      await operation()
    } finally {
      release()
      for (const release of this.releases.values()) release()
      this.releases.clear()
    }
  }
  observe(event: AgentSessionEvent): void {
    if (event.type === 'tool_execution_end') this.endToolCall(event.toolCallId)
  }
  dispose(): void { this.disposed = true; for (const release of this.releases.values()) release(); this.releases.clear() }
}

/** Capture is awaited at real SDK admission/next-turn boundaries. An observer
 * queued after a tool cannot bind an old entry to files written later. */
export class RewindRecorder {
  error?: RewindErrorDTO
  private disposed = false
  private readonly shutdown = new AbortController()
  private unsubscribeAgent?: () => void
  private label = ''
  private messageTimestamp?: number
  private messageCheckpoints = new WeakMap<object, string>()
  private pending: Promise<unknown> = Promise.resolve()
  constructor(private options: SessionOptions & {
    client: RewindClient
    enabled: () => boolean
    changed: () => void
  }) { this.install() }

  private install(): void {
    const { session, cwd } = this.options
    const agent = session.agent
    // Unlike session.subscribe(), agent listeners are awaited by the SDK.
    // User admission covers ordinary prompts, steers and follow-ups alike;
    // Tools and continuations within that turn do not add more timepoints.
    this.unsubscribeAgent = agent.subscribe(async (event, signal) => {
      if (event.type === 'message_start' && event.message.role === 'user') {
        const user = event.message
        this.messageTimestamp = user.timestamp
        this.label = (typeof user.content === 'string' ? user.content : user.content.filter(part => part.type === 'text').map(part => part.text).join('\n')).slice(0, 200)
        const checkpoint = await this.capture(AbortSignal.any([signal, this.shutdown.signal]))
        if (checkpoint) this.messageCheckpoints.set(user, checkpoint.id)
      } else if (event.type === 'message_end' && event.message.role === 'user') {
        const checkpointId = this.messageCheckpoints.get(event.message)
        const entry = session.sessionManager.getLeafEntry()
        if (entry?.type !== 'message' || entry.message !== event.message) return
        if (!checkpointId && this.error?.capture && !this.error.capture.messageEntryId) {
          this.error.capture.messageEntryId = entry.id
          this.options.changed()
        }
        if (checkpointId) {
          try { await this.options.client.call('bindMessage', cwd, session.sessionId, checkpointId, entry.id) }
          catch (error) { this.error = failure(error) }
          this.options.changed()
        }
      }
    })
  }
  private async capture(signal: AbortSignal): Promise<RewindCheckpointDTO | undefined> {
    const task = this.pending.then(async () => {
      const { session, cwd, client, coordinator } = this.options
      if (this.disposed || !this.options.enabled()) return
      let checkpoint: RewindCheckpointDTO | undefined
      try {
        checkpoint = await coordinator.withSnapshot(cwd, { checkpoint: verify => {
          // Resolve the exact selected leaf inside the barrier. Capturing and
          // deduplicating a checkpoint must not append hidden session entries.
          const entryId = session.sessionManager.getLeafId()
          return client.call('checkpoint', cwd, { sessionId: session.sessionId, trigger: 'before-turn',
            entryId, description: this.label, messageTimestamp: this.messageTimestamp }, verify)
        } }, signal)
        this.error = undefined
      } catch (error) {
        this.error = failure(error)
        if (this.error.code === 'recovery' && this.error.operationId) coordinator.setRecovery(cwd, this.error.operationId)
      }
      this.options.changed()
      return checkpoint
    })
    this.pending = task
    return await task
  }
  async idle(): Promise<void> { await this.pending }
  dispose(): void { this.disposed = true; this.shutdown.abort(); this.unsubscribeAgent?.() }
}
