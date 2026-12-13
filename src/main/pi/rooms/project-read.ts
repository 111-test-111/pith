import { isUtf8 } from 'node:buffer'
import { constants } from 'node:fs'
import { lstat, open, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { previewKindOf, readsAsText } from '../../../shared/preview'
import { utf8Page } from '../utf8-page'

const MAX_READ_BYTES = 8 * 1024

function inside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/** Only small UTF-8 files in the room's explicitly attached project can enter model context. */
export async function readRoomProjectText(root: string, path: string, signal: AbortSignal, limit = MAX_READ_BYTES) {
  if (!path || isAbsolute(path) || path.includes('\0') || /^[a-z]:/i.test(path)) throw new Error('Use a project-relative file path.')
  const requested = resolve(root, path)
  if (!inside(root, requested) || await realpath(root) !== root) throw new Error('File is outside the attached project.')
  const canonical = await realpath(requested)
  if (!inside(root, canonical) || !readsAsText(previewKindOf(canonical))) throw new Error('File is outside the project or is not a text document.')
  const expected = await lstat(canonical)
  if (!expected.isFile()) throw new Error('Choose a regular text file.')
  signal.throwIfAborted()
  const file = await open(canonical, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await file.stat()
    const current = await stat(canonical)
    if (!opened.isFile() || opened.dev !== expected.dev || opened.ino !== expected.ino ||
      opened.dev !== current.dev || opened.ino !== current.ino ||
      await realpath(canonical) !== canonical || await realpath(requested) !== canonical) {
      throw new Error('File changed while opening it.')
    }
    signal.throwIfAborted()
    const cap = Math.min(limit, MAX_READ_BYTES)
    const bytes = Buffer.alloc(Math.min(cap + 4, opened.size))
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
    const after = await file.stat()
    signal.throwIfAborted()
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) {
      throw new Error('File changed while reading it.')
    }
    const page = utf8Page(bytes.subarray(0, bytesRead), cap)
    if (!isUtf8(page) || page.includes(0)) throw new Error('Choose a UTF-8 text file.')
    return { label: relative(root, canonical), text: page.toString('utf8'), truncated: page.length < opened.size }
  } finally { await file.close() }
}
