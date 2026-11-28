import { isWebsiteFaviconData } from '../../../shared/website-favicon'

interface CachedIcon { src: string | null; expires: number }

const STORAGE_KEY = 'pi-app:website-favicons-v1'
const MAX_ENTRIES = 128
const MAX_CHARS = 768 * 1024
let icons: Map<string, CachedIcon> | undefined
let saveTimer: number | undefined

function readCache(): Map<string, CachedIcon> {
  const cache = new Map<string, CachedIcon>()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw || raw.length > MAX_CHARS) return cache
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored)) return cache
    for (const entry of stored.slice(-MAX_ENTRIES)) {
      if (!Array.isArray(entry)) continue
      const [key, icon] = entry
      if (typeof key === 'string' && isWebsiteFaviconData(icon?.src) && Number.isFinite(icon?.expires)) {
        cache.set(key, { src: icon.src, expires: icon.expires })
      }
    }
  } catch { /* The in-memory cache also works when storage is unavailable. */ }
  return cache
}

export function cachedWebsiteFavicon(key: string): CachedIcon | undefined {
  return (icons ??= readCache()).get(key)
}

function iconChars(key: string, icon: CachedIcon): number {
  return key.length + (icon.src?.length ?? 0) + 64
}

export function rememberWebsiteFavicon(key: string, icon: CachedIcon): void {
  const cache = icons ??= readCache()
  cache.delete(key)
  cache.set(key, icon)
  let chars = 0
  for (const [key, icon] of cache) chars += iconChars(key, icon)
  while (cache.size > MAX_ENTRIES || chars > MAX_CHARS) {
    const oldest = cache.entries().next().value
    if (!oldest) break
    chars -= iconChars(...oldest)
    cache.delete(oldest[0])
  }
  if (saveTimer !== undefined) return
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined
    // Only inline images can paint offline after reopening the app. Remote
    // fallbacks and negative results are local to this renderer's lifetime.
    const saved = JSON.stringify([...cache].filter(([, entry]) => isWebsiteFaviconData(entry.src)))
    if (saved.length <= MAX_CHARS) {
      try { window.localStorage.setItem(STORAGE_KEY, saved) } catch { /* storage is optional */ }
    }
  }, 0)
}
