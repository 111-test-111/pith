import { constants, createWriteStream, type BigIntStats } from 'node:fs'
import { mkdir, mkdtemp, open, rm, stat } from 'node:fs/promises'
import { availableParallelism, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileExtension } from '../shared/extension'
import { OFFICE_PREVIEW_TIMEOUT_MS, type OfficePreviewError, type OfficePreviewRequest, type OfficePreviewResult } from '../shared/office-preview'
import { previewKindOf } from '../shared/preview'
import { resolveFilePath } from './file-path'
import { OfficeConverters, type OfficeConverterHost } from './office-converter'
import { readOfficeThumbnail } from './office-thumbnail'
import { readPdfRange } from './pdf'

const MAX_BYTES = 128 * 1024 * 1024
const MAX_PREVIEWS = 12
const GIB = 1024 ** 3

export function officeConversionParallelism(cpus = availableParallelism(), bytes = totalmem()): number {
  // Large presentations can expand considerably during export. Leave room
  // for the desktop and use the rest up to the available CPU capacity.
  const memorySlots = Math.floor((bytes / GIB - 2) / 1.5)
  return Math.max(1, Math.min(cpus, memorySlots, MAX_PREVIEWS))
}

class OfficeFailure extends Error {
  constructor(readonly code: OfficePreviewError) { super(code) }
}

interface Lease {
  owner: number
  id: string
  key: string
  purpose: OfficePreviewRequest['purpose']
  reuse: string | undefined
  timer: ReturnType<typeof setTimeout>
  resolve: (value: OfficePreviewResult) => void
  conversion?: Conversion
  cached?: CachedPdf
}

interface Conversion {
  key: string
  path: string
  revision: string
  thumbnail: boolean
  serial: number
  abort: AbortController
  waiting: Set<Lease>
  directory?: string
}

interface CachedPdf {
  cacheKey: string
  revision: string
  serial: number
  directory: string
  file: string
  size: number
  leases: number
  reads: Set<Promise<Uint8Array>>
}

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,96}$/.test(id)
}

function sourceRevision(info: BigIntStats): string {
  if (info.isDirectory()) throw new OfficeFailure('directory')
  if (!info.isFile()) throw new OfficeFailure('unreadable')
  if (info.size > MAX_BYTES) throw new OfficeFailure('tooLarge')
  if (info.size === 0n) throw new OfficeFailure('invalid')
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':')
}

async function copySource(source: string, input: string, revision: string, signal: AbortSignal): Promise<void> {
  const handle = await open(source, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat({ bigint: true })
    if (sourceRevision(info) !== revision) throw new OfficeFailure('changed')
    // Read at most the validated size, even if the original grows during export.
    await pipeline(handle.createReadStream({ autoClose: false, end: Number(info.size) - 1 }),
      createWriteStream(input, { flags: 'wx', mode: 0o600 }), { signal })
  } finally {
    await handle.close()
  }
}

async function pdfSize(file: string): Promise<number> {
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (!info.isFile()) throw new OfficeFailure('conversionFailed')
    if (info.size > MAX_BYTES) throw new OfficeFailure('tooLarge')
    const signature = Buffer.alloc(5)
    await handle.read(signature, 0, signature.length, 0)
    if (signature.toString('ascii') !== '%PDF-') throw new OfficeFailure('conversionFailed')
    // A converter interrupted during export can leave a valid header on disk.
    const tail = Buffer.alloc(Math.min(info.size, 32))
    await handle.read(tail, 0, tail.length, info.size - tail.length)
    if (!/%%EOF\s*$/.test(tail.toString('latin1'))) throw new OfficeFailure('conversionFailed')
    return info.size
  } finally {
    await handle.close()
  }
}

function removeDirectory(directory: string): Promise<void> {
  return rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
}

function previewError(error: unknown): OfficePreviewError {
  if (error instanceof OfficeFailure) return error.code
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT' ? 'missing' : 'unreadable'
}

/** Keep opened exports until quit and bound the extra exports created by cards.
 * Each window holds independent leases, including on replaced PDF revisions. */
export class OfficePreviewService {
  private leases = new Map<string, Lease>()
  private cache = new Map<string, CachedPdf>()
  private attachmentExports = new Set<CachedPdf>()
  private conversions = new Map<string, Conversion>()
  private queue: Conversion[] = []
  private converting = new Set<Promise<void>>()
  private thumbnailQueue: Conversion[] = []
  private readingThumbnails = new Set<Promise<void>>()
  private thumbnails = new Map<string, string>()
  private cleaning = new Set<Promise<void>>()
  private serial = 0
  private enabled = false
  private closing = false

  constructor(
    private readonly converters: OfficeConverterHost = new OfficeConverters(),
    private readonly parallelism = officeConversionParallelism()
  ) {}

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled || (this.closing && enabled)) return
    this.enabled = enabled
    if (enabled) {
      void this.converters.warmup().catch(() => {})
    } else {
      for (const lease of this.leases.values()) this.release(lease.owner, lease.id)
      this.thumbnails.clear()
      const cleanup = this.converters.reset().catch(() => {}).finally(() => this.cleaning.delete(cleanup))
      this.cleaning.add(cleanup)
    }
  }

  prepare(owner: number, request: OfficePreviewRequest): Promise<OfficePreviewResult> {
    if (this.closing) return Promise.resolve({ error: 'cancelled' })
    if (!this.enabled) return Promise.resolve({ error: 'disabled' })
    const { id, reuse, purpose } = request ?? {}
    if (!validId(id) || (reuse !== undefined && !validId(reuse)) ||
        (purpose !== undefined && purpose !== 'cover' && purpose !== 'prefetch')) return Promise.resolve({ error: 'invalid' })
    let path: string
    try { path = resolveFilePath(request) } catch { return Promise.resolve({ error: 'invalid' }) }
    if (previewKindOf(path) !== 'office') return Promise.resolve({ error: 'unsupported' })

    const key = `${owner}:${id}`
    const count = [...this.leases.values()].filter(lease => lease.purpose === purpose).length
    if (this.leases.has(key) || count >= MAX_PREVIEWS) return Promise.resolve({ error: 'busy' })
    return new Promise(resolve => {
      const lease: Lease = {
        owner, id, key, purpose, reuse, resolve,
        timer: setTimeout(() => this.release(owner, id, 'timeout'), OFFICE_PREVIEW_TIMEOUT_MS)
      }
      this.leases.set(key, lease)
      void this.load(lease, path)
    })
  }

  range(owner: number, id: string, begin: number, end: number): Promise<Uint8Array> {
    const cached = validId(id) ? this.leases.get(`${owner}:${id}`)?.cached : undefined
    if (!cached || end > cached.size) return Promise.reject(new Error('Unavailable Office PDF range'))
    const request = readPdfRange({ cwd: cached.directory, path: cached.file }, begin, end)
    cached.reads.add(request)
    return request.finally(() => cached.reads.delete(request))
  }

  release(owner: number, id: string, reason: 'cancelled' | 'timeout' = 'cancelled'): void {
    const lease = validId(id) ? this.leases.get(`${owner}:${id}`) : undefined
    if (!lease) return
    this.finish(lease, { error: reason })
    if (lease.cached) {
      lease.cached.leases--
      this.removeIfUnused(lease.cached)
    }
    const conversion = lease.conversion
    if (conversion) {
      conversion.waiting.delete(lease)
      if (!conversion.waiting.size) {
        this.conversions.delete(conversion.key)
        const queue = conversion.thumbnail ? this.thumbnailQueue : this.queue
        const queued = queue.indexOf(conversion)
        if (queued >= 0) queue.splice(queued, 1)
        conversion.abort.abort(new OfficeFailure(reason))
      }
    }
  }

  releaseOwner(owner: number): void {
    for (const lease of this.leases.values()) {
      if (lease.owner === owner) this.release(owner, lease.id)
    }
  }

  async dispose(): Promise<void> {
    this.closing = true
    this.setEnabled(false)
    const cached = [...this.cache.values()]
    this.cache.clear()
    this.attachmentExports.clear()
    for (const pdf of cached) this.removeIfUnused(pdf)
    await Promise.allSettled([...this.converting, ...this.readingThumbnails, ...this.cleaning])
  }

  private async load(lease: Lease, path: string): Promise<void> {
    let revision: string
    try { revision = sourceRevision(await stat(path, { bigint: true })) }
    catch (error) { this.finish(lease, { error: previewError(error) }); return }
    if (this.leases.get(lease.key) !== lease) return

    const thumbnail = lease.purpose === 'cover'
    const key = `${path}\0${revision}${thumbnail ? '\0cover' : ''}`
    const full = this.cache.get(path)
    if (thumbnail) {
      const src = this.thumbnails.get(key)
      if (src || full?.revision === revision) {
        this.finish(lease, src ? { thumbnail: src } : { error: 'unsupported' })
        return
      }
    } else if (full?.revision === revision) {
      this.attach(lease, full)
      return
    }

    let conversion = this.conversions.get(key)
    if (!conversion) {
      conversion = { key, path, revision, thumbnail, serial: ++this.serial, abort: new AbortController(), waiting: new Set() }
      this.conversions.set(key, conversion)
      const queue = thumbnail ? this.thumbnailQueue : this.queue
      queue.push(conversion)
    }
    lease.conversion = conversion
    conversion.waiting.add(lease)
    this.drain()
  }

  private attach(lease: Lease, cached: CachedPdf): void {
    clearTimeout(lease.timer)
    lease.conversion = undefined
    if (lease.purpose === undefined) this.attachmentExports.delete(cached)
    const previous = lease.reuse ? this.leases.get(`${lease.owner}:${lease.reuse}`) : undefined
    if (previous?.cached === cached) {
      this.leases.delete(lease.key)
      lease.resolve({ pdf: { id: previous.id, size: cached.size } })
      return
    }
    lease.cached = cached
    cached.leases++
    lease.resolve({ pdf: { id: lease.id, size: cached.size } })
  }

  private finish(lease: Lease, result: OfficePreviewResult): void {
    if (this.leases.get(lease.key) !== lease) return
    this.leases.delete(lease.key)
    clearTimeout(lease.timer)
    lease.resolve(result)
  }

  private removeIfUnused(cached: CachedPdf): void {
    if (cached.leases || this.cache.get(cached.cacheKey) === cached) return
    const cleanup = Promise.allSettled(cached.reads)
      .then(() => removeDirectory(cached.directory).catch(() => {}))
      .finally(() => this.cleaning.delete(cleanup))
    this.cleaning.add(cleanup)
  }

  private evict(cached: CachedPdf): void {
    if (this.cache.get(cached.cacheKey) === cached) this.cache.delete(cached.cacheKey)
    this.attachmentExports.delete(cached)
    this.removeIfUnused(cached)
  }

  private drain(): void {
    if (!this.enabled || this.closing) return
    // A thumbnail must remain available while every LibreOffice slot is occupied.
    while (this.readingThumbnails.size < 2 && this.thumbnailQueue.length) {
      this.start(this.thumbnailQueue.shift()!, this.readingThumbnails)
    }
    while (this.converting.size < this.parallelism && this.queue.length) {
      let index = this.queue.findIndex(item => [...item.waiting].some(lease => lease.purpose === undefined))
      if (index < 0) {
        // Leave room for interactive work when more than one converter can run.
        if (this.converting.size >= Math.max(1, this.parallelism - 1)) return
        index = 0
      }
      const [conversion] = this.queue.splice(index, 1)
      this.start(conversion, this.converting)
    }
  }

  private start(conversion: Conversion, running: Set<Promise<void>>): void {
    const work = this.run(conversion).finally(() => {
      running.delete(work)
      this.drain()
    })
    running.add(work)
  }

  private async run(conversion: Conversion): Promise<void> {
    const signal = conversion.abort.signal
    try {
      if (conversion.thumbnail) {
        const src = await readOfficeThumbnail(conversion.path, signal)
        if (!src) throw new OfficeFailure('unsupported')
        if (sourceRevision(await stat(conversion.path, { bigint: true })) !== conversion.revision) throw new OfficeFailure('changed')
        signal.throwIfAborted()
        this.thumbnails.set(conversion.key, src)
        if (this.thumbnails.size > MAX_PREVIEWS) this.thumbnails.delete(this.thumbnails.keys().next().value!)
        for (const lease of conversion.waiting) this.finish(lease, { thumbnail: src })
        return
      }
      const next = await this.exportPdf(conversion, signal)
      signal.throwIfAborted()
      const previous = this.cache.get(next.cacheKey)
      if (previous && previous.serial > next.serial) throw new OfficeFailure('changed')
      this.cache.set(next.cacheKey, next)
      this.attachmentExports.add(next)
      if (previous) this.evict(previous)
      for (const lease of conversion.waiting) this.attach(lease, next)
      if (this.attachmentExports.size > MAX_PREVIEWS) this.evict(this.attachmentExports.values().next().value!)
    } catch (error) {
      if (conversion.directory) await removeDirectory(conversion.directory).catch(() => {})
      const failure = previewError(signal.aborted ? signal.reason : error)
      for (const lease of conversion.waiting) this.finish(lease, { error: failure })
    } finally {
      if (this.conversions.get(conversion.key) === conversion) this.conversions.delete(conversion.key)
    }
  }

  private async exportPdf(conversion: Conversion, signal: AbortSignal): Promise<CachedPdf> {
    const { path, revision, serial } = conversion
    const convert = await this.converters.find()
    signal.throwIfAborted()
    if (!convert) throw new OfficeFailure('converterMissing')
    const directory = conversion.directory = await mkdtemp(join(tmpdir(), 'pith-office-preview-'))
    const work = join(directory, 'work')
    const input = join(work, `document${fileExtension(path)}`)
    await mkdir(work)
    await copySource(path, input, revision, signal)

    const file = join(directory, 'document.pdf')
    let size: number
    try {
      await convert(input, directory, signal)
      size = await pdfSize(file)
    } catch (error) {
      if (error instanceof OfficeFailure) throw error
      throw new OfficeFailure('conversionFailed')
    }
    await removeDirectory(work)
    if (sourceRevision(await stat(path, { bigint: true })) !== revision) throw new OfficeFailure('changed')
    return { cacheKey: path, revision, serial, directory, file, size, leases: 0, reads: new Set() }
  }
}

export const officePreviews = new OfficePreviewService()
