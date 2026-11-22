import type { SetStateAction } from 'react'
import type { AttachmentTarget, ImageAttachmentParts } from '@/lib/attachments'
import type { ModelDTO } from '../../../shared/types'

interface ComposerDraftSnapshot {
  value: string
  images: (ImageAttachmentParts & { id: string })[]
  files: (AttachmentTarget & { id: string })[]
}

const EMPTY_DRAFT: ComposerDraftSnapshot = { value: '', images: [], files: [] }

/** Draft inputs stay in memory, including pathless clipboard images. */
export class ComposerDraft {
  private snapshot = EMPTY_DRAFT
  private readonly listeners = new Set<() => void>()

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  setValue = (action: SetStateAction<ComposerDraftSnapshot['value']>) => this.update('value', action)
  setImages = (action: SetStateAction<ComposerDraftSnapshot['images']>) => this.update('images', action)
  setFiles = (action: SetStateAction<ComposerDraftSnapshot['files']>) => this.update('files', action)
  clear = () => {
    const cleared = { ...EMPTY_DRAFT }
    this.publish(cleared)
    return cleared
  }

  private update<K extends keyof ComposerDraftSnapshot>(key: K, action: SetStateAction<ComposerDraftSnapshot[K]>): void {
    const next = typeof action === 'function' ? action(this.snapshot[key]) : action
    if (next !== this.snapshot[key]) this.publish({ ...this.snapshot, [key]: next })
  }

  private publish(snapshot: ComposerDraftSnapshot): void {
    this.snapshot = snapshot
    for (const listener of this.listeners) listener()
  }
}

export interface ChildComposerDraft {
  input: ComposerDraft
  modelChoice: { runId: string; model: ModelDTO } | null
}
