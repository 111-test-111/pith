import type { PreviewError } from './file-preview'
import type { FileBrowserRequest } from './types'

export type TexEngine = 'pdflatex' | 'xelatex' | 'lualatex'
export type TexPreviewRequest = FileBrowserRequest & { id: string }

/** An immutable PDF lease owned by the requesting window. */
export type TexPdf = { kind: 'tex'; id: string; size: number }
export type TexPreviewFailure =
  | { error: PreviewError | 'sandboxUnavailable' }
  | { error: 'engineMissing'; engine?: TexEngine }
  | { error: 'dependencyMissing'; name: string }
  | { error: 'compilationFailed'; line?: number; detail?: string }

export type TexPreviewState =
  | { state: 'loading' }
  | { state: 'ready'; pdf: TexPdf }
  | ({ state: 'error' } & TexPreviewFailure)

export type TexPreviewUpdate = { id: string; preview: TexPreviewState }
