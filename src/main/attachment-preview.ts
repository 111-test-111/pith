import { nativeImage } from 'electron'
import { stat } from 'node:fs/promises'
import { ATTACHMENT_THUMBNAIL_EDGE, hasNativeAttachmentThumbnail, previewKindOf, readsAsText } from '../shared/preview'
import type { AttachmentPreviewDTO, FileBrowserRequest } from '../shared/types'
import { readFileText } from './file-browser'
import { resolveFilePath } from './file-path'

const EXCERPT_BYTES = 4096
const NATIVE_FILE_BYTES = 24 * 1024 * 1024

export async function readAttachmentPreview(request: FileBrowserRequest): Promise<AttachmentPreviewDTO | null> {
  try {
    const path = resolveFilePath(request)
    const kind = previewKindOf(path)
    if (hasNativeAttachmentThumbnail(path)) {
      if (process.platform !== 'darwin' && process.platform !== 'win32') return null
      const info = await stat(path)
      if (!info.isFile() || info.size > NATIVE_FILE_BYTES) return null
      const edge = ATTACHMENT_THUMBNAIL_EDGE
      const image = await nativeImage.createThumbnailFromPath(path, { width: edge, height: edge })
      if (image.isEmpty()) return null
      const { width, height } = image.getSize()
      // The Windows provider sizes by width, which can leave a tall thumbnail.
      const fitted = Math.max(width, height) <= edge ? image : image.resize(width >= height ? { width: edge } : { height: edge })
      return { type: 'image', src: fitted.toDataURL({ scaleFactor: 1 }) }
    }
    if (!readsAsText(kind)) return null
    const { text } = await readFileText(path, EXCERPT_BYTES)
    return text?.trim() ? { type: 'text', text } : null
  } catch {
    return null
  }
}
