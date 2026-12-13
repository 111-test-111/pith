import { parentPort, workerData } from 'node:worker_threads'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { accumulateSessionFile, createUsageAccumulator, finalizeUsage } from './usage-stats'
import type { UsageStatsDTO } from '../../shared/types'

export interface UsageWorkerJob {
  agentDir: string
  cachePath?: string
  loadCache: boolean
}

const READ_CONCURRENCY = 8
const MAX_USAGE_RECORDS = 1000
const CACHE_VERSION = 2

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasNumbers(value: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.every(key => Number.isFinite(value[key]))
}

function hasValidOutput(value: Record<string, unknown>): boolean {
  return ['reasoning', 'imageOutput'].every(key => value[key] === undefined ||
    (typeof value[key] === 'number' && Number.isSafeInteger(value[key]) && value[key] >= 0))
}

function hasTotals(value: Record<string, unknown>): boolean {
  return hasNumbers(value, 'totalTokens', 'totalCost', 'totalRequests')
}

function isUsageStats(value: unknown): value is UsageStatsDTO {
  return isRecord(value) && hasTotals(value) && hasNumbers(value, 'generatedAt') &&
    (value.firstDay === null || typeof value.firstDay === 'string') &&
    (value.lastDay === null || typeof value.lastDay === 'string') &&
    typeof value.recordsTruncated === 'boolean' &&
    Array.isArray(value.models) && value.models.every(model =>
      isRecord(model) && typeof model.key === 'string' && typeof model.provider === 'string' &&
      typeof model.model === 'string' && hasTotals(model) && isRecord(model.days) &&
      Object.values(model.days).every(day => isRecord(day) && hasValidOutput(day) && hasNumbers(day, 'tokens', 'cost', 'requests'))
    ) && Array.isArray(value.records) && value.records.every(record =>
      isRecord(record) && hasValidOutput(record) && hasNumbers(record, 'startTs', 'endTs', 'tokens', 'cost', 'requests') &&
      Array.isArray(record.models) && record.models.every(model =>
        isRecord(model) && typeof model.provider === 'string' && typeof model.model === 'string' && hasNumbers(model, 'tokens')
      )
    )
}

async function readCache(cachePath: string, agentDir: string): Promise<UsageStatsDTO | null> {
  try {
    const cache: unknown = JSON.parse(await readFile(cachePath, 'utf8'))
    if (isRecord(cache) && cache.version === CACHE_VERSION && cache.agentDir === agentDir && isUsageStats(cache.stats)) {
      return cache.stats
    }
  } catch {
    // Missing, unreadable or malformed cache: the background scan still runs.
  }
  return null
}

async function writeCache(cachePath: string, agentDir: string, stats: UsageStatsDTO): Promise<void> {
  const temporary = `${cachePath}.${randomUUID()}.tmp`
  try {
    await mkdir(dirname(cachePath), { recursive: true })
    await writeFile(temporary, JSON.stringify({ version: CACHE_VERSION, agentDir, stats }), { mode: 0o600, flag: 'wx' })
    await rename(temporary, cachePath)
  } catch {
    await rm(temporary, { force: true }).catch(() => {})
    // Persistence is optional; this scan has already published to memory.
  }
}

async function readSessionDirectories(path: string, allowNonDirectory = false) {
  try {
    return await readdir(path, { withFileTypes: true })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || (allowNonDirectory && code === 'ENOTDIR')) return []
    throw error
  }
}

async function readSessionFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    // Sessions may disappear during a live scan. Real access or I/O failures
    // abort it instead of replacing the last successful snapshot with partial totals.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function refresh({ agentDir, cachePath, loadCache }: UsageWorkerJob): Promise<void> {
  if (loadCache && cachePath) {
    const cached = await readCache(cachePath, agentDir)
    if (cached) parentPort?.postMessage(cached)
  }

  const acc = createUsageAccumulator()
  const sessionsDir = join(agentDir, 'sessions')
  for (const directory of await readSessionDirectories(sessionsDir)) {
    if (!directory.isDirectory() && !directory.isSymbolicLink()) continue
    const folder = join(sessionsDir, directory.name)
    const files = (await readSessionDirectories(folder, directory.isSymbolicLink()))
      .filter(file => (file.isFile() || file.isSymbolicLink()) && file.name.endsWith('.jsonl'))
    for (let i = 0; i < files.length; i += READ_CONCURRENCY) {
      const batch = files.slice(i, i + READ_CONCURRENCY)
      const texts = await Promise.all(batch.map(file => readSessionFile(join(folder, file.name))))
      for (const text of texts) if (text !== null) accumulateSessionFile(acc, text)
    }
  }
  const stats = finalizeUsage(acc, MAX_USAGE_RECORDS)
  parentPort?.postMessage(stats)
  if (cachePath) await writeCache(cachePath, agentDir, stats)
}

// One worker per scan, with all cache I/O and session parsing off the main thread.
// An unexpected failure exits the worker without publishing a fresh snapshot.
await refresh(workerData as UsageWorkerJob)
