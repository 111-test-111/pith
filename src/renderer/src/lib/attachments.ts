import type { FileKind, ImageContent } from '../../../shared/types'

/** Match persisted file chips while their bounded contents are still loading. */
export function optimisticEchoText(text: string, files: readonly string[]): string {
  const blocks = files.map(file => `<file path="${file}">(pending)</file>`).join('\n\n')
  return blocks ? text ? `${text}\n\n${blocks}` : blocks : text
}

/** What a chip needs to describe a workspace document: the absolute path the
 * main process resolves at send time, plus the label the draft mentions. */
export interface AttachmentTarget {
  path: string
  relPath: string
  kind: FileKind
  size: number
}

/** An image File read into the shape both attachment lists store. */
export interface ImageAttachmentParts {
  name: string
  dataUrl: string
  image: ImageContent
}

export type ComposerImageAttachment = ImageAttachmentParts & { id: string }
/** Sent file references have a path but no saved byte count. */
export type ComposerFileAttachment = Pick<AttachmentTarget, 'path' | 'relPath'> & { id: string; size?: number }
export type AttachmentIntakeMode = 'images' | 'files' | 'mixed'
export type RegisterAttachmentUndo = (action: (applied: boolean) => void) => void

export interface ComposerAttachmentList<FileAttachment = ComposerFileAttachment> {
  images: ComposerImageAttachment[]
  files: FileAttachment[]
}

export type ResolvedAttachments = ComposerAttachmentList<AttachmentTarget & { id: string }>

let attachmentSeq = 0
export const nextAttachmentId = () => `att-${Date.now()}-${attachmentSeq++}`

/** Resolve a picker/paste/drop as one batch; a failed read doesn't drop its siblings. */
async function readComposerAttachments(picked: readonly File[], mode: AttachmentIntakeMode): Promise<ResolvedAttachments> {
  const resolved = await Promise.all(picked.map(async file => {
    try {
      return mode === 'images' || (mode === 'mixed' && file.type.startsWith('image/'))
        ? { image: await readImageAttachment(file) }
        : { target: await resolveAttachmentFile(file) }
    } catch { return null }
  }))
  return {
    images: resolved.flatMap(result => result?.image ? [{ id: nextAttachmentId(), ...result.image }] : []),
    files: resolved.flatMap(result => result?.target ? [{ id: nextAttachmentId(), ...result.target }] : [])
  }
}

function appendAttachmentFiles<T extends ComposerFileAttachment>(current: T[], picked: readonly T[]): T[] {
  const seen = new Set(current.map(file => file.path))
  const added = picked.filter(file => !seen.has(file.path) && seen.add(file.path))
  return added.length ? [...current, ...added] : current
}

function removeAttachments<T extends { id: string }>(current: T[], removed: readonly T[]): T[] {
  if (!removed.length) return current
  const ids = new Set(removed.map(attachment => attachment.id))
  const remaining = current.filter(attachment => !ids.has(attachment.id))
  return remaining.length === current.length ? current : remaining
}

export function updateComposerAttachments<T extends ComposerFileAttachment>(
  current: ComposerAttachmentList<T>, batch: ComposerAttachmentList<NoInfer<T>>, applied: boolean
): ComposerAttachmentList<T> {
  const images = applied
    ? batch.images.length ? [...current.images, ...batch.images] : current.images
    : removeAttachments(current.images, batch.images)
  const files = applied ? appendAttachmentFiles(current.files, batch.files) : removeAttachments(current.files, batch.files)
  return images === current.images && files === current.files ? current : { images, files }
}

/** Register at paste time so lookup completion cannot reorder the undo steps. */
export function intakeComposerAttachments(picked: readonly File[], mode: AttachmentIntakeMode, {
  begin, update, registerUndo
}: {
  begin: () => () => void
  update: (attachments: ResolvedAttachments, applied: boolean) => void
  registerUndo?: RegisterAttachmentUndo
}): void {
  let batch: ResolvedAttachments | undefined
  let finish: (() => void) | undefined = begin()
  const release = () => {
    const done = finish
    finish = undefined
    done?.()
  }
  registerUndo?.(applied => {
    if (batch) update(batch, applied)
    else if (applied) finish = begin()
    else release()
  })
  void readComposerAttachments(picked, mode).then(resolved => {
    batch = resolved
    if (finish) update(resolved, true)
  }).finally(release)
}

/**
 * Resolve a File from a picker, a paste or a drop to its workspace document.
 *
 * Electron removed the non-standard `File.path` in v32, so the backing path
 * only comes through the preload's `webUtils` bridge; a File with no local
 * backing (dragged out of a browser page) falls back to a name search in the
 * workspace index. The shared composer uses the same resolution in both
 * the chat and the edit-and-resend dialog.
 */
export async function resolveAttachmentFile(file: File): Promise<AttachmentTarget | null> {
  const path = window.pi.pathForFile(file)
  if (path) {
    try { return await readAttachmentTarget(path) } catch {
      // Unreadable or already deleted — the name search below may still find it.
    }
  }
  const hits = await window.pi.searchFiles(file.name)
  const hit = hits.find((candidate) => candidate.name === file.name) ?? hits[0]
  if (!hit) return null
  return { path: hit.path, relPath: hit.relPath, kind: hit.kind, size: hit.size }
}

/** An explicit path from the file browser needs only its attachment metadata. */
export async function readAttachmentTarget(path: string): Promise<AttachmentTarget> {
  const { path: absolutePath, relPath, kind, size } = await window.pi.readFile(path, 'metadata')
  return { path: absolutePath, relPath, kind, size }
}

/**
 * Read an image File into the attachment shape both intakes store. A clipboard
 * image and a picked one arrive the same way — only bytes exist, never a path —
 * so this is the whole intake for them; `null` means the read failed and the
 * file is dropped rather than attached half-read.
 */
export function readImageAttachment(file: File): Promise<ImageAttachmentParts | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      resolve({
        name: file.name,
        dataUrl,
        image: {
          type: 'image',
          data: dataUrl.slice(dataUrl.indexOf(',') + 1),
          mimeType: file.type || 'image/png'
        }
      })
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}
