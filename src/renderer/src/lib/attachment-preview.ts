import type { RenderTask } from 'pdfjs-dist'
import { mediaUrl } from '../../../shared/media'
import type { OfficePdf } from '../../../shared/office-preview'
import { ATTACHMENT_THUMBNAIL_EDGE } from '../../../shared/preview'
import type { FileBrowserRequest } from '../../../shared/types'
import { loadPdfEngine, openPdfDocument } from './pdf-document'
import { tableClient, type TableJob } from './table-client'

const ROWS = 6

function tableResult<T>(job: TableJob<T>, signal: AbortSignal): Promise<T> {
  signal.addEventListener('abort', job.cancel, { once: true })
  return job.promise.finally(() => signal.removeEventListener('abort', job.cancel))
}

export async function readAttachmentTable(request: FileBrowserRequest, signal: AbortSignal) {
  const stat = await window.pi.tableStat(request)
  signal.throwIfAborted()
  if (stat.error || !stat.format) return []
  if (stat.format === 'xlsx') {
    const sheet = await tableResult(tableClient.readSheet(request, stat.size, 0, undefined, ROWS), signal)
    return sheet.rows
  }
  const slice = await window.pi.tableSlice(request, 0, 4096)
  signal.throwIfAborted()
  if (slice.error) return []
  const table = await tableResult(tableClient.parseRows(request, slice.text, stat.delimiter ?? ','), signal)
  return table.rows.slice(0, ROWS)
}

export async function readAttachmentArchive(request: FileBrowserRequest, signal: AbortSignal) {
  const id = crypto.randomUUID()
  const cancel = () => window.pi.cancelBinaryPreview(id)
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const result = await window.pi.binaryPreview({ ...request, id, query: { type: 'archive-index' } })
    if (result.value?.type !== 'archive-index') return []
    const items = result.value.entries.filter(entry => entry.kind === 'file')
    return (items.length ? items : result.value.entries).slice(0, ROWS).map(entry => entry.name)
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export async function drawAttachmentPdf(canvas: HTMLCanvasElement, request: FileBrowserRequest, signal: AbortSignal) {
  const stat = await window.pi.pdfStat(request)
  if (stat.error || !stat.size || signal.aborted) return false
  const pdfjs = await loadPdfEngine()
  return drawPdfCover(canvas, request, stat.size, signal, pdfjs)
}

export async function drawAttachmentOffice(
  canvas: HTMLCanvasElement, request: FileBrowserRequest, signal: AbortSignal, hasThumbnail: () => boolean, fitPage: boolean
) {
  signal.throwIfAborted()
  const id = crypto.randomUUID()
  const release = () => window.pi.releaseOfficePreview(id)
  signal.addEventListener('abort', release, { once: true })
  try {
    const { pdf } = await window.pi.prepareOfficePreview({ ...request, id, purpose: 'prefetch' })
    if (!pdf || signal.aborted || hasThumbnail()) return false
    return await drawPdfCover(canvas, pdf, pdf.size, signal, await loadPdfEngine(), fitPage)
  } finally {
    signal.removeEventListener('abort', release)
    release()
  }
}

async function drawPdfCover(
  canvas: HTMLCanvasElement, source: FileBrowserRequest | OfficePdf, size: number,
  signal: AbortSignal, pdfjs: Awaited<ReturnType<typeof loadPdfEngine>>, fitPage = false
) {
  const { task, interrupted } = await openPdfDocument(pdfjs, source, size, signal, 8 * 1024 * 1024)
  let render: RenderTask | undefined
  try {
    const doc = await Promise.race([task.promise, interrupted])
    const page = await Promise.race([doc.getPage(1), interrupted])
    const unscaled = page.getViewport({ scale: 1 })
    if (!(unscaled.width > 0 && unscaled.height > 0)) return false

    // Fit slides inside the raster budget. Document covers show the top of the page at card width.
    const dimension = fitPage ? Math.max(unscaled.width, unscaled.height) : unscaled.width
    const viewport = page.getViewport({ scale: ATTACHMENT_THUMBNAIL_EDGE / dimension })
    canvas.width = Math.max(1, Math.min(ATTACHMENT_THUMBNAIL_EDGE, Math.ceil(viewport.width)))
    canvas.height = Math.max(1, Math.min(ATTACHMENT_THUMBNAIL_EDGE, Math.ceil(viewport.height)))
    render = page.render({ canvas, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE })
    await Promise.race([render.promise, interrupted])
    return true
  } finally {
    render?.cancel()
    void task.destroy().catch(() => {})
  }
}

/** Stop the stream as soon as its first frame (or audio duration) is available. */
export async function withAttachmentMedia<T>(
  kind: 'audio' | 'video', request: FileBrowserRequest, signal: AbortSignal, read: (media: HTMLMediaElement) => T
): Promise<T | undefined> {
  const path = await window.pi.resolveFilePath(request)
  if (signal.aborted) return
  return new Promise((resolve, reject) => {
    const media = document.createElement(kind)
    const ready = kind === 'video' ? 'loadeddata' : 'loadedmetadata'
    const release = () => {
      signal.removeEventListener('abort', stop)
      media.removeEventListener(ready, loaded)
      media.removeEventListener('error', stop)
      media.removeAttribute('src')
      media.load()
    }
    const stop = () => { release(); resolve(undefined) }
    const loaded = () => {
      try { resolve(read(media)) } catch (error) { reject(error) } finally { release() }
    }
    signal.addEventListener('abort', stop, { once: true })
    media.addEventListener(ready, loaded, { once: true })
    media.addEventListener('error', stop, { once: true })
    media.preload = kind === 'video' ? 'auto' : 'metadata'
    media.muted = true
    media.src = mediaUrl(path)
  })
}

export async function drawAttachmentVideo(canvas: HTMLCanvasElement, request: FileBrowserRequest, signal: AbortSignal) {
  return withAttachmentMedia('video', request, signal, media => {
    const video = media as HTMLVideoElement
    const context = canvas.getContext('2d')
    if (!context || !video.videoWidth || !video.videoHeight) return false
    const scale = Math.min(1, ATTACHMENT_THUMBNAIL_EDGE / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return true
  })
}
