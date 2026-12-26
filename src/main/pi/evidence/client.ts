import { Worker } from 'node:worker_threads'
import type { EvidenceQuery, EvidenceResult, EvidenceSource } from './index'

export type LookupFailure = 'busy' | 'timeout' | 'unavailable'
type Response = EvidenceResult | 'timeout' | undefined

/** One immutable selection per worker. A reset cancels pending results too. */
export class EvidenceClient {
  private worker?: Worker
  private idle?: NodeJS.Timeout
  private sequence = 0
  private pending = new Map<number, (result?: Response) => void>()

  private memo = new Map<string, Promise<Response>>()

  // The session resets this client on every selection or permission change.
  // Cache misses too. An aborted waiter must not cancel another tool call.
  async query(sources: EvidenceSource[], query: EvidenceQuery, signal?: AbortSignal, failed?: (reason: LookupFailure) => void) {
    if (signal?.aborted) return
    const key = JSON.stringify([query.terms.map(t => t.replace(/[A-Z]/g, c => c.toLowerCase())),
      !!query.exact, !!query.diagnostics, query.source, query.offset ?? 0])
    let request = this.memo.get(key)
    const reused = !!request
    if (!request) {
      if (this.pending.size >= 6) { failed?.('busy'); return }
      request = this.dispatch(sources, query)
      this.memo.set(key, request)
      if (this.memo.size > 32) this.memo.delete(this.memo.keys().next().value!)
      void request.then(result => {
        if ((!result || result === 'timeout') && this.memo.get(key) === request) this.memo.delete(key)
      })
    }
    const result = signal ? await new Promise<Response>(resolve => {
      const abort = () => resolve(undefined)
      signal.addEventListener('abort', abort, { once: true })
      void request.then(value => { signal.removeEventListener('abort', abort); resolve(value) })
    }) : await request
    if (signal?.aborted) return
    if (result === 'timeout' || !result) { failed?.(result ?? 'unavailable'); return }
    return { ...result, reused }
  }

  private dispatch(sources: EvidenceSource[], query: EvidenceQuery): Promise<Response> {
    const cold = !this.worker
    const worker = this.worker ??= this.start(sources)
    clearTimeout(this.idle)
    const id = ++this.sequence
    return new Promise(resolve => {
      const timer = setTimeout(() => finish('timeout'), query.exact ? (cold ? 350 : 150) : 1000)
      const finish = (result?: Response) => {
        clearTimeout(timer)
        this.pending.delete(id)
        if (!this.pending.size && worker === this.worker) this.idle = setTimeout(() => this.reset(), 45000).unref()
        resolve(result)
      }
      this.pending.set(id, finish)
      try { worker.postMessage({ id, query }) } catch { finish() }
    })
  }

  private start(sources: EvidenceSource[]): Worker {
    const worker = new Worker(new URL('./evidence-worker.mjs', import.meta.url), { workerData: sources })
    worker.on('message', ({ id, result }) => { if (worker === this.worker) this.pending.get(id)?.(result) })
    const stop = () => { if (worker === this.worker) this.reset() }
    worker.on('exit', stop)
    worker.on('error', stop)
    return worker
  }

  reset(): void {
    clearTimeout(this.idle)
    this.memo.clear()
    const worker = this.worker
    this.worker = undefined
    for (const cancel of this.pending.values()) cancel()
    void worker?.terminate()
  }
}
