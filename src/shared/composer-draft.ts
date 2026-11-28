import type { FileKind, ImageContent } from './types'

/** Persist the payload used for sending. The renderer derives image preview URLs. */
export interface ComposerDraftDTO {
  value: string
  images: { id: string; name: string; image: ImageContent }[]
  files: { id: string; path: string; relPath: string; kind: FileKind; size: number }[]
}

export interface ComposerDraftUpdate {
  sessionPath: string
  sessionId: string
  /** A text edit need not send any attachment bytes over IPC. */
  draft: Partial<ComposerDraftDTO>
}
