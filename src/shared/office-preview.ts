import type { PreviewError } from './file-preview'
import type { FileBrowserRequest } from './types'

export type OfficePreviewRequest = FileBrowserRequest & {
  id: string
  /** Cover reads a small raster. Prefetch prepares the same full PDF the pane opens. */
  purpose?: 'cover' | 'prefetch'
  /** The current preview can be reused if the source is still the same. */
  reuse?: string
}

export const OFFICE_PREVIEW_TIMEOUT_MS = 45_000

/** A PDF lease scoped to the requesting window. No temporary paths cross IPC. */
export type OfficePdf = { id: string; size: number }
export type OfficePreviewError = PreviewError | 'disabled' | 'converterMissing' | 'conversionFailed'
export type OfficePreviewResult =
  | { pdf: OfficePdf; thumbnail?: never; error?: never }
  | { thumbnail: string; pdf?: never; error?: never }
  | { error: OfficePreviewError; pdf?: never; thumbnail?: never }
