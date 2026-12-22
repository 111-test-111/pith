import { useEffect, useState } from 'react'
import type { FilePathKind } from '../../../../shared/types'

const CACHE_TTL_MS = 30_000
const CACHE_MAX = 256
const cache = new Map<string, { kind: FilePathKind; expires: number }>()
const pending = new Map<string, Promise<FilePathKind>>()

function readCache(key: string): FilePathKind | undefined {
  const entry = cache.get(key)
  if (entry && entry.expires > Date.now()) return entry.kind
  if (entry) cache.delete(key)
  return undefined
}

function remember(key: string, kind: FilePathKind) {
  cache.delete(key)
  cache.set(key, { kind, expires: Date.now() + CACHE_TTL_MS })
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

function lookup(key: string, request: { cwd: string; path: string }): Promise<FilePathKind> {
  const existing = pending.get(key)
  if (existing) return existing
  const call = typeof window !== 'undefined' && typeof window.pi?.filePathKind === 'function'
    ? window.pi.filePathKind(request)
    : Promise.resolve<FilePathKind>('other')
  const work = Promise.resolve(call)
    .then(kind => kind === 'directory' || kind === 'file' ? kind : 'other')
    .catch(() => 'other' as const)
    .then(kind => {
      remember(key, kind)
      return kind
    })
    .finally(() => pending.delete(key))
  pending.set(key, work)
  return work
}

/** Resolves a local path's filesystem type on demand for link artwork. */
export function useFilePathKind(path: string | undefined, cwd: string): FilePathKind | undefined {
  const key = path && cwd ? `${cwd}\0${path}` : undefined
  const [loaded, setLoaded] = useState<{ key: string; kind: FilePathKind } | null>(null)
  const kind = key ? readCache(key) ?? (loaded?.key === key ? loaded.kind : undefined) : undefined

  useEffect(() => {
    if (!key || !path || !cwd || kind) return
    let active = true
    void lookup(key, { cwd, path }).then(next => {
      if (active) setLoaded({ key, kind: next })
    })
    return () => { active = false }
  }, [key, path, cwd, kind])

  return kind
}
