import { existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { RewindCaptureBlocker } from '../../shared/types'
import { RewindFailure } from './types'

type Writer = 'subagent-start' | 'tool' | 'process' | 'command'
type Kind = 'run' | 'subagent' | 'terminal' | Writer
type Activity = Pick<RewindCaptureBlocker, 'tool' | 'taskId'>
// Only the before-turn worker can prove stability before publishing. All
// other snapshot callers require an entirely writer-free checkout.
type SnapshotOperation<T> = (() => Promise<T>) | { checkpoint: (verify: boolean) => Promise<T> }
interface Lease extends Activity { root: string; kind: Kind; sessionPath?: string }
function isWriter(lease: Lease): lease is Lease & { kind: Writer } {
  return lease.kind === 'tool' || lease.kind === 'process' || lease.kind === 'command' || lease.kind === 'subagent-start'
}

/** The live facts that refuse a restore of one checkout, as data rather than a
 * yes/no: `PiManager` turns them into the single named reason the rewind panel
 * shows, so the banner can tell an in-flight turn from a writing tool, an open
 * terminal or an unfinished recovery instead of listing all of them. */
export interface RestoreBlockers {
  /** An interactive terminal is open (any checkout), or the terminal host was
   * lost — a shell can cd, so both conservatively fence restores. */
  terminal: boolean
  /** An unfinished recovery owns this checkout until it is resolved. */
  recovery: boolean
  /** A snapshot or restore window is open on this checkout. */
  exclusive: boolean
  /** Model turns and child runs, including child cleanup. */
  runs: number
  /** Leases that can write the checkout: tool, process and child creation. */
  writers: number
  /** The app is shutting down. */
  closing: boolean
}
/** Canonical checkout identity, independent for linked worktrees. Never key by
 * common Git directory: each linked worktree has its own files and index. */
export function checkoutRoot(cwd: string): string {
  let root: string
  try { root = realpathSync(cwd) } catch { root = resolve(cwd) }
  let cursor = root
  while (true) {
    if (existsSync(join(cursor, '.git'))) { root = cursor; break }
    const parent = dirname(cursor); if (parent === cursor) break; cursor = parent
  }
  return process.platform === 'win32' ? root.toLowerCase() : root
}
/** One authority in main for admission and actual process lifetimes. Restores
 * fail closed instead of implicitly killing other sessions or shell processes.
 * A shell can cd, so open interactive terminals conservatively block restores. */
export class CheckoutCoordinator {
  constructor(private readonly describeOwner?: (path: string) => RewindCaptureBlocker['owner']) {}
  private leases = new Set<Lease>()
  private exclusive = new Map<string, 'snapshot' | 'restore' | 'git'>()
  /** An owned process whose cleanup could not be proved fences this app lifetime. */
  private uncertain = new Set<string>()
  fence(cwd: string): void { this.uncertain.add(checkoutRoot(cwd)); this.wake() }
  private closed = false
  private terminalHostLost = false
  markTerminalHostLost(): void { this.terminalHostLost = true }
  restoreError(): { code: 'terminal' } | undefined { return this.terminalHostLost ? { code: 'terminal' } : undefined }
  private recovery = new Map<string, string>()
  private readiness: Promise<void> = Promise.resolve()
  private initializationError: unknown
  initialize(operation: () => Promise<{ root: string; operationId: string }[]>): void {
    this.readiness = operation().then(markers => { for (const marker of markers) this.setRecovery(marker.root, marker.operationId) }, error => { this.initializationError = error })
  }
  async ready(): Promise<void> { await this.readiness; if (this.initializationError) throw this.initializationError }
  needsRecovery(cwd: string): boolean { return this.recovery.has(checkoutRoot(cwd)) }
  private waiters = new Set<() => void>()
  private wake(): void { for (const wake of [...this.waiters]) wake() }
  private waitForChange(signal?: AbortSignal, timeoutMs?: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const cleanup = () => { this.waiters.delete(wake); signal?.removeEventListener('abort', abort); clearTimeout(timer) }
      const wake = () => { cleanup(); resolve() }
      const abort = () => { cleanup(); reject(new RewindFailure('cancelled')) }
      if (signal?.aborted) { abort(); return }
      this.waiters.add(wake); signal?.addEventListener('abort', abort, { once: true })
      if (timeoutMs !== undefined) timer = setTimeout(wake, timeoutMs)
    })
  }
  async enter(cwd: string, kind: Kind, sessionPath?: string, signal?: AbortSignal, activity?: Activity): Promise<() => void> {
    await this.ready()
    while (this.exclusive.get(checkoutRoot(cwd)) === 'snapshot' && !this.closed) {
      await this.waitForChange(signal)
    }
    if (signal?.aborted) throw new RewindFailure('cancelled')
    return this.acquire(cwd, kind, sessionPath, activity)
  }
  acquire(cwd: string, kind: Kind, sessionPath?: string, activity?: Activity): () => void {
    const root = checkoutRoot(cwd)
    const operationId = this.recovery.get(root) ?? (kind === 'terminal' ? this.recovery.values().next().value : undefined)
    if (operationId) throw new RewindFailure('recovery', [], operationId)
    if (this.closed || this.uncertain.has(root) || this.exclusive.has(root) || (kind === 'terminal' && (this.uncertain.size > 0 || [...this.exclusive.values()].some(purpose => purpose !== 'snapshot')))) throw new RewindFailure('busy')
    const lease: Lease = { ...activity, root, kind, sessionPath }; this.leases.add(lease)
    return () => { if (this.leases.delete(lease)) this.wake() }
  }
  /** `busy` and the named reason the UI shows read the same facts. */
  restoreBlockers(cwd: string): RestoreBlockers {
    const root = checkoutRoot(cwd)
    let runs = 0, writers = 0
    for (const lease of this.leases) {
      if (lease.root !== root) continue
      if (isWriter(lease)) writers++
      else if (lease.kind !== 'terminal') runs++
    }
    return {
      terminal: this.terminalHostLost || [...this.leases].some(lease => lease.kind === 'terminal'),
      recovery: this.recovery.has(root),
      exclusive: this.exclusive.has(root) || this.uncertain.has(root),
      runs,
      writers,
      closing: this.closed
    }
  }
  busy(cwd: string, purpose: 'snapshot' | 'restore' = 'restore'): boolean {
    const blockers = this.restoreBlockers(cwd)
    // A snapshot waits only for work that can write the checkout; a restore is
    // stricter (any lease on this root, plus terminals anywhere).
    if (purpose === 'snapshot') return blockers.closing || blockers.recovery || blockers.exclusive || blockers.writers > 0
    return blockers.closing || blockers.recovery || blockers.exclusive || blockers.writers > 0 || blockers.terminal || blockers.runs > 0
  }
  /** Prefer the actual process over its enclosing bash tool. Never send
   * command arguments, tool inputs or session paths to the renderer. */
  private snapshotBlocker(root: string, skipCommands = false): RewindCaptureBlocker | undefined {
    if (this.closed) return { kind: 'closing' }
    if (this.uncertain.has(root)) return { kind: 'uncertain' }
    const exclusive = this.exclusive.get(root)
    if (exclusive) return { kind: exclusive }
    let writer: (Lease & { kind: Writer }) | undefined
    for (const lease of this.leases) {
      if (lease.root !== root || !isWriter(lease)) continue
      // Only BashTaskManager acquires command leases. A diagnostic task
      // ID alone never relaxes admission for other processes.
      if (skipCommands && lease.kind === 'command') continue
      writer = lease
      if (lease.kind === 'process' || lease.kind === 'command') break
    }
    if (!writer) return
    return {
      kind: writer.kind === 'command' ? 'process' : writer.kind,
      owner: writer.sessionPath ? this.describeOwner?.(writer.sessionPath) : undefined,
      tool: writer.tool?.slice(0, 80), taskId: writer.taskId
    }
  }
  /** Hold user admission while writers drain. Do not reserve the checkout
   * during the wait, since existing work can require nested tools to finish. */
  async withSnapshot<T>(cwd: string, operation: SnapshotOperation<T>, signal?: AbortSignal, timeoutMs = 30_000): Promise<T> {
    await this.ready()
    const deadline = Date.now() + timeoutMs
    const checkpoint = typeof operation !== 'function'
    let indexRetries = 0, unstableRetries = 0
    const root = checkoutRoot(cwd)
    while (true) {
      if (signal?.aborted) throw new RewindFailure('cancelled')
      if (checkoutRoot(cwd) !== root) throw new RewindFailure('changed')
      const pending = this.recovery.get(root)
      if (pending) throw new RewindFailure('recovery', [], pending)
      const blocker = this.snapshotBlocker(root, checkpoint)
      if (!blocker) {
        // Check every lease before entering. The command keeps its writer
        // lease through process cleanup, including during verification.
        const command = checkpoint ? this.snapshotBlocker(root) : undefined
        if (command && unstableRetries && Date.now() >= deadline) {
          throw new RewindFailure('busy', [], undefined, { ...command, kind: 'unstable', waitMs: timeoutMs })
        }
        try {
          return await this.runExclusive(root, 'snapshot', () =>
            checkpoint ? operation.checkpoint(!!command) : operation())
        } catch (error) {
          if (command && error instanceof RewindFailure && error.capture?.kind === 'unstable') {
            const remaining = deadline - Date.now()
            // Drop exclusivity between attempts. A command exiting wakes
            // admission immediately, even during the backoff.
            const backoff = 250 * 2 ** Math.min(3, unstableRetries++)
            if (remaining > 0 && this.snapshotBlocker(root)) await this.waitForChange(signal, Math.min(remaining, backoff))
            continue
          }
          // Git status can briefly hold index.lock. Only retry this explicit
          // pre-capture refusal, never an ambiguous worker/storage failure.
          const remaining = deadline - Date.now()
          if (!(error instanceof RewindFailure) || error.capture?.kind !== 'index-lock' || indexRetries >= 3 || remaining <= 0) throw error
          await this.waitForChange(signal, Math.min(remaining, 100 * 2 ** indexRetries++))
          continue
        }
      }
      if (blocker.kind === 'closing' || blocker.kind === 'uncertain' || blocker.kind === 'restore') {
        throw new RewindFailure('busy', [], undefined, blocker)
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw new RewindFailure('busy', [], undefined, { ...blocker, waitMs: timeoutMs })
      await this.waitForChange(signal, remaining)
    }
  }
  /** Tool/process and child creation leases fence snapshots. Child model
   * runs and parent turns fence restore and Git mutations only. */
  async withExclusive<T>(cwd: string, purpose: 'snapshot' | 'restore' | 'git', operation: () => Promise<T>, recovering = false): Promise<T> {
    if (purpose !== 'snapshot' && this.terminalHostLost) throw new RewindFailure('terminal')
    const pending = this.recovery.get(checkoutRoot(cwd))
    if (pending && !recovering) throw new RewindFailure('recovery', [], pending)
    const blockers = this.restoreBlockers(cwd)
    const blocked = blockers.closing || blockers.exclusive || blockers.writers > 0 || (purpose !== 'snapshot' && (blockers.terminal || blockers.runs > 0))
    if (blocked) throw new RewindFailure('busy')
    return this.runExclusive(checkoutRoot(cwd), purpose, operation)
  }
  /** The caller must complete admission synchronously before this call. */
  private async runExclusive<T>(root: string, purpose: 'snapshot' | 'restore' | 'git', operation: () => Promise<T>): Promise<T> {
    this.exclusive.set(root, purpose)
    try { return await operation() } finally { this.exclusive.delete(root); this.wake() }
  }
  setRecovery(cwd: string, operationId?: string): void {
    if (operationId) this.recovery.set(checkoutRoot(cwd), operationId)
    else this.recovery.delete(checkoutRoot(cwd))
    this.wake()
  }
  canStart(cwd: string): boolean { return !this.closed && !this.uncertain.has(checkoutRoot(cwd)) && !this.recovery.has(checkoutRoot(cwd)) && !this.exclusive.has(checkoutRoot(cwd)) }
  /** Persistent remote owners can survive snapshots, but cannot start while
   * a restore changes their conversation/checkout ownership. */
  isRestoring(cwd: string): boolean { return this.exclusive.get(checkoutRoot(cwd)) === 'restore' }
  close(): void { this.closed = true; this.wake() }
}
