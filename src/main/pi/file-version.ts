import { createHash } from 'node:crypto'
import type { Stats } from 'node:fs'

function stamp(info: Stats): string {
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`
}

/** Do not include host device or inode numbers in model-visible references. */
export function fileVersion(info: Stats): string {
  return 'v1-' + createHash('sha256').update(stamp(info)).digest('hex').slice(0, 24)
}

export function matchesFileVersion(info: Stats, version: string): boolean {
  // Previous releases issued raw stat tuples as pagination cursors.
  return version === fileVersion(info) || version === stamp(info)
}
