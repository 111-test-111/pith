import type { OfficePdf } from '../../../shared/office-preview'
import type { TexPdf } from '../../../shared/tex-preview'
import type { FileBrowserRequest } from '../../../shared/types'

const CHUNK_BYTES = 65536
type PdfEngine = typeof import('pdfjs-dist')
export type GeneratedPdf = OfficePdf | TexPdf

export async function loadPdfEngine(): Promise<PdfEngine> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

/** Use the same exclusive-end range grid for the full viewer and card covers. */
export async function openPdfDocument(pdfjs: PdfEngine, source: FileBrowserRequest | GeneratedPdf, size: number, signal: AbortSignal, byteLimit = Infinity) {
  signal.throwIfAborted()
  const readRange = 'id' in source
    ? 'kind' in source ? (begin: number, end: number) => window.pi.texPdfRange(source.id, begin, end)
      : (begin: number, end: number) => window.pi.officePdfRange(source.id, begin, end)
    : (begin: number, end: number) => window.pi.pdfRange(source, begin, end)
  const initial = new Uint8Array(await readRange(0, Math.min(CHUNK_BYTES, size)))
  signal.throwIfAborted()
  let received = initial.byteLength
  const { promise: interrupted, reject } = Promise.withResolvers<never>()
  // The owner also races later operations on the document against this failure.
  void interrupted.catch(() => {})
  const onAbort = () => reject(signal.reason)
  signal.addEventListener('abort', onAbort, { once: true })

  class RangeTransport extends pdfjs.PDFDataRangeTransport {
    private stopped = false

    constructor() { super(size, initial, false) }

    override requestDataRange(begin: number, end: number) {
      if (signal.aborted || this.stopped) return
      received += end - begin
      if (received > byteLimit) {
        this.abort()
        reject(new Error('PDF preview byte limit'))
        return
      }
      void readRange(begin, end).then(data => {
        if (!signal.aborted && !this.stopped) this.onDataRange(begin, new Uint8Array(data))
      }).catch(error => {
        this.abort()
        reject(error)
      })
    }

    override abort() {
      this.stopped = true
      signal.removeEventListener('abort', onAbort)
    }
  }

  const range = new RangeTransport()
  try {
    const task = pdfjs.getDocument({
      range,
      rangeChunkSize: CHUNK_BYTES,
      disableAutoFetch: true,
      // Use local assets in Vite and packaged file:// windows. Leave worker
      // fetch detection to PDF.js so file:// uses its renderer XHR fallback.
      cMapUrl: new URL('pdfjs-cmaps/', document.baseURI).href,
      standardFontDataUrl: new URL('pdfjs-standard-fonts/', document.baseURI).href,
      wasmUrl: new URL('pdfjs-wasm/', document.baseURI).href,
      iccUrl: new URL('pdfjs-iccs/', document.baseURI).href
    })
    return { task, interrupted }
  } catch (error) {
    range.abort()
    throw error
  }
}
