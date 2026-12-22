import { existsSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import type { MemoryRef } from '../../../shared/memory'
import type { MemoryOrganizationCommit } from './organization-protocol'
import type { MemoryStore } from './store'

type StoreMethods = Pick<MemoryStore, 'list' | 'get' | 'search' | 'select' | 'hasRecords' | 'save' | 'forget' |
  'lastOrganization' | 'backupForOrganization' | 'commitOrganization'>
type Calls = { [K in keyof StoreMethods]: [K, ...Parameters<StoreMethods[K]>] }
export type MemoryCall = Calls[keyof Calls]

interface Pending {
  resolve(value: unknown): void
  reject(error: Error): void
  timer?: ReturnType<typeof setTimeout>
}

/** SQLite work and contention stay away from request preparation and UI IPC. */
export class MemoryClient {
  private worker: Worker | null = null
  private id = 0
  private pending = new Map<number, Pending>()
  private closed = false
  private ready = false
  private initializing: Promise<void> | undefined
  hasRecords = false
  revision = 0

  constructor(private readonly path: string) {}

  exists(): boolean { return this.worker !== null || existsSync(this.path) }

  initialize(): Promise<void> {
    if (this.ready || !this.exists()) return Promise.resolve()
    this.initializing ??= this.request(['hasRecords']).then(() => undefined).finally(() => { this.initializing = undefined })
    return this.initializing
  }

  private async request<C extends MemoryCall>(call: C, timeout: number | null = 5_000): Promise<ReturnType<StoreMethods[C[0]]>> {
    if (this.closed) throw new Error('Memory store is closed')
    const worker = this.worker ?? this.open()
    const id = ++this.id
    const reply = await new Promise<unknown>((resolve, reject) => {
      const timer = timeout === null ? undefined : setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Memory store timed out'))
      }, timeout)
      this.pending.set(id, { resolve, reject, timer })
      try { worker.postMessage({ id, call }) } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      }
    })
    return reply as ReturnType<StoreMethods[C[0]]>
  }

  private open(): Worker {
    const worker = new Worker(new URL('./memory-worker.mjs', import.meta.url), { workerData: this.path })
    this.worker = worker
    worker.on('message', ({ id, value, hasRecords, changed, error }) => {
      if (this.worker !== worker) return
      const pending = this.pending.get(id)
      this.pending.delete(id)
      if (!error) {
        this.ready = true
        this.hasRecords = hasRecords
        if (changed) this.revision++
      }
      if (!pending) return
      clearTimeout(pending.timer)
      if (error) pending.reject(new Error('Memory store unavailable'))
      else pending.resolve(value)
    })
    worker.on('error', () => this.fail(worker))
    worker.on('exit', () => this.fail(worker))
    return worker
  }

  private fail(worker: Worker): void {
    if (worker !== this.worker) return
    this.worker = null
    this.ready = false
    this.hasRecords = false
    this.revision++
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('Memory store unavailable'))
    }
    this.pending.clear()
  }

  list(args: Parameters<MemoryStore['list']>[0]) {
    return this.exists() ? this.request(['list', args]) : Promise.resolve({ records: [], total: 0, pinned: null })
  }
  get(ref: MemoryRef) { return this.exists() ? this.request(['get', ref]) : Promise.resolve(null) }
  save(...args: Parameters<MemoryStore['save']>) { return this.request(['save', ...args]) }
  forget(ref: MemoryRef) { return this.request(['forget', ref]) }
  search(query: string | undefined, limit: number, offset = 0) { return this.request(['search', query, limit, offset], 250) }
  select(query: string, refs: MemoryRef[], includeTotal: boolean) {
    return this.request(['select', query, refs, includeTotal], 100)
  }
  lastOrganization() { return this.exists() ? this.request(['lastOrganization']) : Promise.resolve(null) }
  backupForOrganization(path: string) { return this.exists() ? this.request(['backupForOrganization', path], null) : Promise.resolve(null) }
  // Once posted, await the commit receipt rather than reporting a timeout that could still commit.
  commitOrganization(input: MemoryOrganizationCommit) { return this.request(['commitOrganization', input], null) }

  async close(): Promise<void> {
    this.closed = true
    const worker = this.worker
    if (!worker) return
    this.fail(worker)
    await worker.terminate()
  }
}
