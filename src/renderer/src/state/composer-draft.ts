import type { SetStateAction } from 'react'
import { updateComposerAttachments, type ResolvedAttachments } from '../lib/attachments'
import type { ModelDTO } from '../../../shared/types'
import type { ComposerDraftDTO } from '../../../shared/composer-draft'

interface ComposerDraftSnapshot extends ResolvedAttachments {
  value: string
}

const EMPTY_DRAFT: ComposerDraftSnapshot = { value: '', images: [], files: [] }

type SaveDraft = (update: Partial<ComposerDraftDTO>) => void
let nextEditorKey = 0

function storedImages(images: ComposerDraftSnapshot['images']): ComposerDraftDTO['images'] {
  return images.map(({ id, name, image }) => ({ id, name, image }))
}

/** A bound conversation persists its draft independently of the editor mount. */
export class ComposerDraft {
  private snapshot = EMPTY_DRAFT
  private editKey = ++nextEditorKey
  private persistence?: { key: string; save: SaveDraft }
  private pendingIntakes = 0
  private readonly listeners = new Set<() => void>()

  getSnapshot = () => this.snapshot
  hasPendingAttachments = () => this.pendingIntakes > 0
  get editorKey(): number { return this.editKey }

  /** The pending signal belongs to the draft and can be released on undo. */
  beginAttachmentIntake = () => {
    if (++this.pendingIntakes === 1) this.notify()
    return () => { if (--this.pendingIntakes === 0) this.notify() }
  }

  async trackAttachmentIntake(work: () => Promise<void>): Promise<void> {
    const finish = this.beginAttachmentIntake()
    try { await work() }
    finally { finish() }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  bindPersistence(key: string, save: SaveDraft, restored?: ComposerDraftDTO): void {
    if (this.persistence?.key === key) return
    this.persistence = { key, save }
    // First hydrate only an untouched draft. Input already typed during
    // startup or explicitly carried to a new chat wins over an old snapshot.
    const { value, images, files } = this.snapshot
    if (restored && this.snapshot === EMPTY_DRAFT) {
      this.publish({ ...restored, images: restored.images.map(attachment => ({
        ...attachment, dataUrl: `data:${attachment.image.mimeType};base64,${attachment.image.data}`
      })) })
    } else if (value || images.length || files.length) {
      save({ value, images: storedImages(images), files })
    }
  }

  detachPersistence(): void {
    this.persistence = undefined
  }

  setValue = (action: SetStateAction<ComposerDraftSnapshot['value']>) => {
    const value = typeof action === 'function' ? action(this.snapshot.value) : action
    if (value === this.snapshot.value) return
    this.persistence?.save({ value })
    this.publish({ ...this.snapshot, value })
  }
  setImages = (action: SetStateAction<ComposerDraftSnapshot['images']>) => {
    const images = typeof action === 'function' ? action(this.snapshot.images) : action
    if (images === this.snapshot.images) return
    this.persistence?.save({ images: storedImages(images) })
    this.publish({ ...this.snapshot, images })
  }
  setFiles = (action: SetStateAction<ComposerDraftSnapshot['files']>) => {
    const files = typeof action === 'function' ? action(this.snapshot.files) : action
    if (files === this.snapshot.files) return
    this.persistence?.save({ files })
    this.publish({ ...this.snapshot, files })
  }
  applyAttachments = (batch: ResolvedAttachments, applied: boolean) => {
    const next = updateComposerAttachments(this.snapshot, batch, applied)
    if (next === this.snapshot) return
    const { images, files } = next
    this.persistence?.save({
      ...(images !== this.snapshot.images ? { images: storedImages(images) } : {}),
      ...(files !== this.snapshot.files ? { files } : {})
    })
    this.publish({ ...this.snapshot, images, files })
  }
  clear = () => {
    const cleared = { ...EMPTY_DRAFT }
    this.editKey = ++nextEditorKey
    this.persistence?.save(cleared)
    this.publish(cleared)
    return cleared
  }

  private publish(snapshot: ComposerDraftSnapshot): void {
    this.snapshot = snapshot
    this.notify()
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}

export interface ChildComposerDraft {
  input: ComposerDraft
  modelChoice: { runId: string; model: ModelDTO } | null
}
