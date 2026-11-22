import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import { getAgentDir } from '@earendil-works/pi-coding-agent'
import type { UsageStatsDTO } from '../../shared/types'
import type { UsageWorkerJob } from './usage-worker'

const REFRESH_MS = 5 * 60_000

/** Process-owned background aggregation; reading the last good snapshot never starts work. */
export class UsageAggregator {
  private worker: Worker | null = null
  private timer: NodeJS.Timeout | null = null
  private snapshot: UsageStatsDTO | null = null
  private disposed = false

  start(cachePath?: string, onUpdate?: (stats: UsageStatsDTO) => void): void {
    if (this.timer || this.disposed) return
    const agentDir = resolve(getAgentDir())
    this.timer = setInterval(() => this.refresh({ agentDir, cachePath, loadCache: false }, onUpdate), REFRESH_MS)
    this.timer.unref()
    this.refresh({ agentDir, cachePath, loadCache: true }, onUpdate)
  }

  getSnapshot(): UsageStatsDTO | null {
    return this.snapshot
  }

  private refresh(job: UsageWorkerJob, onUpdate?: (stats: UsageStatsDTO) => void): void {
    if (this.worker || this.disposed) return
    let worker: Worker
    try {
      worker = new Worker(new URL('./usage-worker.mjs', import.meta.url), { workerData: job })
    } catch {
      // Leave the last good snapshot in place and retry on the next tick.
      return
    }
    this.worker = worker
    worker.on('message', (stats: UsageStatsDTO) => {
      if (this.worker !== worker) return
      this.snapshot = stats
      onUpdate?.(stats)
    })
    worker.on('error', () => {
      // Uncaught worker errors are followed by exit. Wait for exit before
      // allowing another scan; a failed scan does not replace the snapshot.
    })
    worker.once('exit', () => {
      if (this.worker === worker) this.worker = null
    })
    worker.unref()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const worker = this.worker
    this.worker = null
    void worker?.terminate().catch(() => {})
  }
}
