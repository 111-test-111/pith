import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ComposerDraftDTO, ComposerDraftUpdate } from '../../shared/composer-draft'

const SAVE_DELAY_MS = 180
const MAX_TEXT = 256 * 1024
const MAX_PATH = 32 * 1024
const MAX_ID = 256
const MAX_IMAGES = 64
const MAX_FILES = 256
const MAX_METADATA = 256 * 1024 // Aggregate string length per attachment list.
const MAX_IMAGE_DATA = 32 * 1024 * 1024 // Aggregate base64 length, about 24 MiB of original image bytes.
const MAX_BATCH_BYTES = 64 * 1024 * 1024
const MAX_PENDING = 16
const MAX_FILE_BYTES = MAX_IMAGE_DATA + 6 * (MAX_TEXT + 2 * MAX_METADATA + MAX_ID)
  + 128 * (MAX_IMAGES + MAX_FILES) + 128
const EMPTY_DRAFT: ComposerDraftDTO = { value: '', images: [], files: [] }
const utf8 = new TextDecoder('utf8', { fatal: true })

type SavedDraft = { sessionId: string; draft: ComposerDraftDTO }
type PendingDraft = SavedDraft & { maxBytes: number }

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function boundedString(value: unknown, max: number, min = 0): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max
}

function pathString(value: unknown): value is string {
  return boundedString(value, MAX_PATH, 1) && !value.includes('\0')
}

function imagesFrom(value: unknown): ComposerDraftDTO['images'] | undefined {
  if (!Array.isArray(value) || value.length > MAX_IMAGES) return
  const images: ComposerDraftDTO['images'] = []
  let metadata = 0, dataLength = 0
  for (const item of value) {
    if (!record(item) || !boundedString(item.id, MAX_ID, 1) || !boundedString(item.name, MAX_PATH) || !record(item.image)) return
    const { type, data, mimeType } = item.image
    if (type !== 'image' || !boundedString(data, MAX_IMAGE_DATA, 1) || !boundedString(mimeType, 128)) return
    metadata += item.id.length + item.name.length + mimeType.length
    dataLength += data.length
    if (metadata > MAX_METADATA || dataLength > MAX_IMAGE_DATA ||
        !/^image\/[a-z0-9!#$&^_.+-]+$/i.test(mimeType) || data.length % 4 === 1 ||
        (data.length % 4 !== 0 && data.includes('=')) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return
    // Keep the original base64 and media type; validating the representation
    // doesn't require decoding, resizing, or reconstructing a clipboard image.
    images.push({ id: item.id, name: item.name, image: { type, data, mimeType } })
  }
  return images
}

function filesFrom(value: unknown): ComposerDraftDTO['files'] | undefined {
  if (!Array.isArray(value) || value.length > MAX_FILES) return
  const files: ComposerDraftDTO['files'] = []
  let metadata = 0
  for (const item of value) {
    if (!record(item)) return
    const { id, path, relPath, kind, size } = item
    if (!boundedString(id, MAX_ID, 1) || !pathString(path) || !boundedString(relPath, MAX_PATH) || relPath.includes('\0') ||
        (kind !== 'image' && kind !== 'text' && kind !== 'other') ||
        typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) return
    metadata += id.length + path.length + relPath.length
    if (metadata > MAX_METADATA) return
    files.push({ id, path, relPath, kind, size })
  }
  return files
}

function patchFrom(value: unknown): Partial<ComposerDraftDTO> | undefined {
  if (!record(value)) return
  const patch: Partial<ComposerDraftDTO> = {}
  if (Object.hasOwn(value, 'value')) {
    if (!boundedString(value.value, MAX_TEXT)) return
    patch.value = value.value
  }
  if (Object.hasOwn(value, 'images')) {
    const images = imagesFrom(value.images)
    if (!images) return
    patch.images = images
  }
  if (Object.hasOwn(value, 'files')) {
    const files = filesFrom(value.files)
    if (!files) return
    patch.files = files
  }
  return patch
}

function isEmpty(draft: ComposerDraftDTO): boolean {
  return !draft.value && !draft.images.length && !draft.files.length
}

function maxBytes({ sessionId, draft }: SavedDraft): number {
  if (isEmpty(draft)) return 0
  // JSON may take up to six bytes per UTF-16 code unit. Base64 needs no
  // escaping; only count its length, even on a text-only update.
  let bytes = 128 + 6 * (sessionId.length + draft.value.length)
  for (const { id, name, image } of draft.images) bytes += 128 + 6 * (id.length + name.length + image.mimeType.length) + image.data.length
  for (const { id, path, relPath } of draft.files) bytes += 128 + 6 * (id.length + path.length + relPath.length)
  return bytes
}

/** Coalesces partial edits while storing one atomic snapshot per session path. */
export class ComposerDrafts {
  private readonly pending = new Map<string, PendingDraft>()
  private timer?: ReturnType<typeof setTimeout>
  // Avoid parsing the active session's saved attachment bytes again on the
  // next text edit. Keep at most one clean snapshot resident.
  private recent?: { path: string; saved: SavedDraft }

  constructor(private readonly directory: string) {}

  private file(path: string): string {
    return join(this.directory, `${createHash('sha256').update(path).digest('hex')}.json`)
  }

  read(path: string, sessionId: string): ComposerDraftDTO | undefined {
    if (!pathString(path) || !boundedString(sessionId, MAX_ID, 1)) return
    const draft = this.lookup(path, sessionId)
    if (!draft || isEmpty(draft)) return
    return {
      value: draft.value,
      images: draft.images.map(item => ({ ...item, image: { ...item.image } })),
      files: draft.files.map(item => ({ ...item }))
    }
  }

  private lookup(path: string, sessionId: string): ComposerDraftDTO | undefined {
    const pending = this.pending.get(path)
    if (pending) return pending.sessionId === sessionId ? pending.draft : undefined
    if (this.recent?.path === path) {
      return this.recent.saved.sessionId === sessionId ? this.recent.saved.draft : undefined
    }
    try {
      const fd = openSync(this.file(path), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
      let saved: unknown
      try {
        const stat = fstatSync(fd)
        if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_FILE_BYTES) return
        // Bound the actual read as well as the stat, even if a file grows.
        const bytes = Buffer.allocUnsafe(stat.size)
        for (let offset = 0; offset < bytes.length;) {
          const count = readSync(fd, bytes, offset, bytes.length - offset, null)
          if (!count) return
          offset += count
        }
        saved = JSON.parse(utf8.decode(bytes))
      } finally { closeSync(fd) }
      if (!record(saved) || saved.sessionId !== sessionId) return
      let draft: ComposerDraftDTO
      if (Object.hasOwn(saved, 'draft')) {
        const parsed = patchFrom(saved.draft)
        if (parsed?.value === undefined || !parsed.images || !parsed.files) return
        draft = { value: parsed.value, images: parsed.images, files: parsed.files }
      } else {
        // Migrate the original text-only format in place on the next edit.
        if (!boundedString(saved.text, MAX_TEXT)) return
        draft = { ...EMPTY_DRAFT, value: saved.text }
      }
      this.recent = { path, saved: { sessionId, draft } }
      return draft
    } catch { /* Missing or unreadable draft. */ }
  }

  /** Returns true when the resulting draft contains input. */
  update(update: ComposerDraftUpdate): boolean | undefined {
    if (!record(update) || !pathString(update.sessionPath) || !boundedString(update.sessionId, MAX_ID, 1)) return
    const { sessionPath, sessionId } = update
    const patch = patchFrom(update.draft)
    if (!patch || (patch.value === undefined && !patch.images && !patch.files)) return
    const draft = { ...(this.lookup(sessionPath, sessionId) ?? EMPTY_DRAFT), ...patch }
    const saved = { sessionId, draft }
    const pending = { ...saved, maxBytes: maxBytes(saved) }
    if (!this.fits(sessionPath, pending.maxBytes)) {
      this.flush()
      if (!this.fits(sessionPath, pending.maxBytes)) return
    }
    this.pending.set(sessionPath, pending)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS)
    this.timer.unref()
    return !isEmpty(draft)
  }

  private fits(path: string, bytes: number): boolean {
    if (this.pending.size >= MAX_PENDING && !this.pending.has(path)) return false
    for (const [otherPath, item] of this.pending) if (path !== otherPath) bytes += item.maxBytes
    return bytes <= MAX_BATCH_BYTES
  }

  flush(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    // Count and total bytes are bounded even if many chats change just before quit.
    for (const [path, saved] of this.pending) this.save(path, saved)
  }

  forget(path: string): void {
    if (!pathString(path)) return
    this.pending.delete(path)
    if (this.recent?.path === path) this.recent = undefined
    try { rmSync(this.file(path), { force: true }) } catch { /* Best effort after trashing the chat. */ }
  }

  private save(path: string, { sessionId, draft }: SavedDraft): void {
    const file = this.file(path)
    const tmp = `${file}.${randomUUID()}.tmp`
    try {
      if (isEmpty(draft)) rmSync(file, { force: true })
      else {
        mkdirSync(this.directory, { recursive: true, mode: 0o700 })
        const dir = lstatSync(this.directory)
        if (!dir.isDirectory()) throw new Error('Invalid composer draft directory')
        if (process.platform !== 'win32' && (dir.mode & 0o777) !== 0o700) chmodSync(this.directory, 0o700)
        writeFileSync(tmp, JSON.stringify({ sessionId, draft }), { flag: 'wx', mode: 0o600, flush: true })
        renameSync(tmp, file)
      }
      this.pending.delete(path)
      this.recent = { path, saved: { sessionId, draft } }
    } catch (error) {
      try { rmSync(tmp, { force: true }) } catch { /* Best effort. */ }
      console.warn('[Pith] Could not save a composer draft', (error as NodeJS.ErrnoException).code ?? '')
    }
  }
}
