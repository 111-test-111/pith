import { createHash, randomUUID } from 'node:crypto'
import { constants, watch, type FSWatcher } from 'node:fs'
import { mkdir, mkdtemp, open, realpath, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { TexPreviewFailure, TexPreviewRequest, TexPreviewState, TexPreviewUpdate } from '../shared/tex-preview'
import { previewKindOf } from '../shared/preview'
import { resolveFilePath } from './file-path'
import { readGeneratedPdfSize, readPdfRange } from './pdf'
import { compileTex, TexPreviewError, type TexCompiler } from './tex-compiler'

const SOURCE_LIMIT = 16 * 1024 * 1024
const PDF_LIMIT = 128 * 1024 * 1024
const COMPILE_TIMEOUT = 45_000
const SAVE_DEBOUNCE = 150
const MAX_VIEWERS = 32

interface Snapshot {
  revision: string
  stamp: string
  target: string
  text: string
}

interface TexSource {
  path: string
  viewers: Set<Viewer>
  watchers: Map<string, FSWatcher>
  timer?: ReturnType<typeof setTimeout>
  check: number
  target?: string
  revision?: string
  job?: Job
  pdf?: CachedPdf
  failure?: TexPreviewFailure
}

interface CachedPdf {
  file: string
  size: number
  refs: number
  retained: boolean
}

interface Viewer {
  id: string
  owner: number
  source: TexSource
  active: boolean
  publish: (update: TexPreviewUpdate) => void
  pdf?: { id: string; value: CachedPdf }
}

interface Job {
  source: TexSource
  snapshot: Snapshot
  abort: AbortController
}

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,96}$/.test(id)
}

async function sourceSnapshot(path: string): Promise<Snapshot> {
  const target = await realpath(path)
  const file = await open(target, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const before = await file.stat({ bigint: true })
    if (before.isDirectory()) throw new TexPreviewError({ error: 'directory' })
    if (!before.isFile()) throw new TexPreviewError({ error: 'unreadable' })
    if (before.size > SOURCE_LIMIT) throw new TexPreviewError({ error: 'tooLarge' })
    const bytes = Buffer.alloc(Number(before.size))
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) throw new TexPreviewError({ error: 'changed' })
      offset += bytesRead
    }
    const after = await file.stat({ bigint: true })
    if (after.size !== before.size || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) {
      throw new TexPreviewError({ error: 'changed' })
    }
    const revision = createHash('sha256').update(target).update('\0').update(bytes).digest('hex')
    const stamp = [before.dev, before.ino, before.mtimeNs, before.ctimeNs].join(':')
    return { revision, stamp, target, text: bytes.subarray(0, 256 * 1024).toString('utf8') }
  } finally {
    await file.close()
  }
}

function sourceFailure(error: unknown): TexPreviewFailure {
  if (error instanceof TexPreviewError) return error.failure
  return { error: (error as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'missing' : 'unreadable' }
}

function remove(path: string): Promise<void> {
  return rm(path, { force: true, recursive: true, maxRetries: 2, retryDelay: 50 }).catch(() => {})
}

/** Source observation and work are independent of any one PDF viewer. */
export class TexPreviewService {
  private readonly sources = new Map<string, TexSource>()
  private readonly viewers = new Map<string, Viewer>()
  private readonly pdfs = new Map<string, Viewer>()
  private readonly queue = new Map<TexSource, Job>()
  private readonly reads = new Set<Promise<Uint8Array>>()
  private readonly cleaning = new Set<Promise<void>>()
  private running?: Promise<void>
  private root?: Promise<string>
  private closing = false

  constructor(private readonly compile: TexCompiler = compileTex) {}

  open(owner: number, request: TexPreviewRequest, publish: Viewer['publish']): TexPreviewFailure | undefined {
    if (this.closing) return { error: 'cancelled' }
    if (!validId(request?.id)) return { error: 'invalid' }
    let path: string
    try { path = resolveFilePath(request) } catch { return { error: 'invalid' } }
    if (previewKindOf(path) !== 'tex') return { error: 'unsupported' }
    const key = this.key(owner, request.id)
    if (this.viewers.has(key) || this.viewers.size >= MAX_VIEWERS) return { error: 'busy' }

    let source = this.sources.get(path)
    if (!source) {
      source = { path, viewers: new Set(), watchers: new Map(), check: 0 }
      this.sources.set(path, source)
    }
    const viewer = { id: request.id, owner, source, active: false, publish }
    source.viewers.add(viewer)
    this.viewers.set(key, viewer)
  }

  setActive(owner: number, id: string, active: boolean): void {
    const viewer = this.getViewer(owner, id)
    if (!viewer || typeof active !== 'boolean') return
    const retry = active && !viewer.active
    viewer.active = active
    this.syncWatchers(viewer.source)
    if (active) this.refresh(viewer.source, retry)
    else if (!this.isActive(viewer.source) && this.queue.has(viewer.source)) this.cancelJob(viewer.source)
  }

  recompile(owner: number, id: string): void {
    const viewer = this.getViewer(owner, id)
    if (!viewer?.active) return
    const source = viewer.source
    this.invalidate(source)
    this.publish(source, { state: 'loading' })
    this.refresh(source, true)
  }

  release(owner: number, id: string): void {
    const viewer = this.getViewer(owner, id)
    if (!viewer) return
    this.viewers.delete(this.key(owner, id))
    this.releasePdf(viewer)
    const source = viewer.source
    source.viewers.delete(viewer)
    this.syncWatchers(source)
    if (!source.viewers.size || (!this.isActive(source) && this.queue.has(source))) this.cancelJob(source)
    this.forgetIfUnused(source)
  }

  releaseOwner(owner: number): void {
    for (const viewer of this.viewers.values()) {
      if (viewer.owner === owner) this.release(owner, viewer.id)
    }
  }

  range(owner: number, id: string, begin: number, end: number): Promise<Uint8Array> {
    const viewer = validId(id) ? this.pdfs.get(id) : undefined
    const pdf = viewer?.pdf?.value
    if (viewer?.owner !== owner || !pdf || end > pdf.size) return Promise.reject(new Error('Unavailable TeX PDF range'))
    pdf.refs++
    const read = readPdfRange({ cwd: dirname(pdf.file), path: pdf.file }, begin, end).finally(() => {
      this.reads.delete(read)
      pdf.refs--
      this.reclaim(pdf)
    })
    this.reads.add(read)
    return read
  }

  async dispose(): Promise<void> {
    this.closing = true
    for (const viewer of this.viewers.values()) this.release(viewer.owner, viewer.id)
    for (const source of this.sources.values()) this.invalidate(source)
    this.sources.clear()
    await Promise.allSettled([this.running, ...this.reads])
    await Promise.allSettled(this.cleaning)
    if (this.root) await this.root.then(remove, () => {})
  }

  private key(owner: number, id: string) { return `${owner}:${id}` }

  private getViewer(owner: number, id: string) {
    return validId(id) ? this.viewers.get(this.key(owner, id)) : undefined
  }

  private isActive(source: TexSource): boolean {
    for (const viewer of source.viewers) if (viewer.active) return true
    return false
  }

  private syncWatchers(source: TexSource): void {
    const paths = this.isActive(source) ? new Set([source.path, source.target ?? source.path]) : new Set<string>()
    for (const [path, watcher] of source.watchers) {
      if (paths.has(path)) continue
      watcher.close()
      source.watchers.delete(path)
    }
    if (!paths.size) {
      clearTimeout(source.timer)
      source.timer = undefined
    }
    for (const path of paths) {
      if (source.watchers.has(path)) continue
      try {
        // Watch the directory so atomic saves that replace the inode are visible.
        const watcher = watch(dirname(path), { persistent: false }, (_, filename) => {
          if (filename && filename !== basename(path)) return
          clearTimeout(source.timer)
          source.timer = setTimeout(() => this.refresh(source), SAVE_DEBOUNCE)
        })
        source.watchers.set(path, watcher)
        watcher.on('error', () => {
          watcher.close()
          source.watchers.delete(path)
        })
      } catch { /* Revalidate on every activation and file refresh as well. */ }
    }
  }

  private refresh(source: TexSource, retry = false): void {
    if (this.closing || !this.isActive(source)) return
    const check = ++source.check
    const current = () => !this.closing && source.check === check && this.isActive(source)
    void sourceSnapshot(source.path).then(snapshot => {
      if (!current()) return
      if (source.revision !== snapshot.revision) this.invalidate(source)
      source.revision = snapshot.revision
      source.target = snapshot.target
      this.syncWatchers(source)
      if (source.pdf) this.ready(source, source.pdf)
      else if (source.job) this.publish(source, { state: 'loading' })
      else if (source.failure && !retry) this.publish(source, { state: 'error', ...source.failure })
      else {
        source.failure = undefined
        const job = { source, snapshot, abort: new AbortController() }
        source.job = job
        this.queue.set(source, job)
        this.publish(source, { state: 'loading' })
        this.drain()
      }
    }, error => {
      if (!current()) return
      this.invalidate(source)
      this.fail(source, sourceFailure(error))
    })
  }

  private cancelJob(source: TexSource): void {
    source.job?.abort.abort()
    source.job = undefined
    this.queue.delete(source)
  }

  private invalidate(source: TexSource): void {
    source.check++
    source.revision = undefined
    source.failure = undefined
    this.cancelJob(source)
    const pdf = source.pdf
    if (pdf) {
      source.pdf = undefined
      pdf.retained = false
      this.reclaim(pdf)
    }
  }

  private publish(source: TexSource, preview: TexPreviewState): void {
    for (const viewer of source.viewers) {
      if (!viewer.active) continue
      this.releasePdf(viewer)
      viewer.publish({ id: viewer.id, preview })
    }
  }

  private ready(source: TexSource, pdf: CachedPdf): void {
    for (const viewer of source.viewers) {
      if (!viewer.active || viewer.pdf?.value === pdf) continue
      this.releasePdf(viewer)
      const id = randomUUID()
      viewer.pdf = { id, value: pdf }
      pdf.refs++
      this.pdfs.set(id, viewer)
      viewer.publish({ id: viewer.id, preview: { state: 'ready', pdf: { id, size: pdf.size, kind: 'tex' } } })
    }
  }

  private fail(source: TexSource, failure: TexPreviewFailure): void {
    source.failure = failure
    this.publish(source, { state: 'error', ...failure })
  }

  private releasePdf(viewer: Viewer): void {
    const pdf = viewer.pdf
    if (!pdf) return
    viewer.pdf = undefined
    this.pdfs.delete(pdf.id)
    pdf.value.refs--
    this.reclaim(pdf.value)
  }

  private reclaim(pdf: CachedPdf): void {
    if (pdf.retained || pdf.refs) return
    const cleanup = remove(pdf.file).finally(() => this.cleaning.delete(cleanup))
    this.cleaning.add(cleanup)
  }

  private forgetIfUnused(source: TexSource): void {
    if (!source.viewers.size && !source.job && !source.pdf && this.sources.get(source.path) === source) {
      this.sources.delete(source.path)
    }
  }

  private drain(): void {
    if (this.closing || this.running) return
    const job = this.queue.values().next().value
    if (!job) return
    this.queue.delete(job.source)
    // Serialized jobs can reuse the same font and auxiliary tool caches.
    this.running = this.run(job).finally(() => {
      this.running = undefined
      this.drain()
    })
  }

  private directory(): Promise<string> {
    return this.root ??= (async () => {
      const root = await realpath(await mkdtemp(join(tmpdir(), 'pith-tex-')))
      try {
        await mkdir(join(root, 'runtime'))
        return root
      } catch (error) {
        await remove(root)
        throw error
      }
    })().catch(error => { this.root = undefined; throw error })
  }

  private async run(job: Job): Promise<void> {
    const { source, snapshot } = job
    const timeout = AbortSignal.timeout(COMPILE_TIMEOUT)
    const signal = AbortSignal.any([job.abort.signal, timeout])
    let directory: string | undefined
    let output: string | undefined
    let published = false
    try {
      const root = await this.directory()
      signal.throwIfAborted()
      directory = await mkdtemp(join(root, 'job-'))
      const result = await this.compile({ path: source.path, source: snapshot.text, directory, runtime: join(root, 'runtime'), signal })
      signal.throwIfAborted()
      const size = await readGeneratedPdfSize(result, PDF_LIMIT)
      if (typeof size !== 'number') throw new TexPreviewError({ error: size === 'tooLarge' ? size : 'compilationFailed' })
      const after = await sourceSnapshot(source.path)
      signal.throwIfAborted()
      if (after.revision !== snapshot.revision || after.stamp !== snapshot.stamp) throw new TexPreviewError({ error: 'changed' })

      // Publish outside the compiler's writable roots, with a fresh path for
      // every revision. Old ranges can finish without touching the new PDF.
      output = join(root, randomUUID() + '.pdf')
      await rename(result, output)
      signal.throwIfAborted()
      const pdf = { file: output, size, refs: 0, retained: true }
      source.pdf = pdf
      published = true
      this.ready(source, pdf)
    } catch (error) {
      if (source.job !== job || this.closing) return
      const failure = timeout.aborted ? { error: 'timeout' } as const
        : error instanceof TexPreviewError ? error.failure : { error: 'compilationFailed' } as const
      if (failure.error === 'changed') {
        this.invalidate(source)
        this.refresh(source)
      } else this.fail(source, failure)
    } finally {
      if (source.job === job) source.job = undefined
      if (output && !published) await remove(output)
      if (directory) await remove(directory)
      this.forgetIfUnused(source)
    }
  }
}

export const texPreviews = new TexPreviewService()
