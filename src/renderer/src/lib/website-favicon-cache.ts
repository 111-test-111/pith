import { isWebsiteFaviconData } from '../../../shared/website-favicon'

// A missing mask flag denotes an older, unprocessed inline image.
export interface CachedIcon { src: string | null; mask?: boolean; expires: number }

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
        const mask = icon.mask === undefined ? undefined : icon.mask === true && /^data:image\/png;base64,[\w+/]+=*$/.test(icon.src)
        cache.set(key, { src: icon.src, mask, expires: icon.expires })
      }
    }
  } catch { /* The in-memory cache also works when storage is unavailable. */ }
  return cache
}

export function cachedWebsiteFavicon(page: string, key: string): CachedIcon | undefined {
  const cache = icons ??= readCache()
  return cache.get(page) ?? cache.get(key)
}

function iconChars(key: string, icon: CachedIcon): number {
  return key.length + (icon.src?.length ?? 0) + 64
}

export function rememberWebsiteFavicon(page: string, key: string, icon: CachedIcon): void {
  const cache = icons ??= readCache()
  // A site may add or remove theme-specific declarations between refreshes.
  cache.delete(page)
  if (key === page) {
    cache.delete(`light:${page}`)
    cache.delete(`dark:${page}`)
  } else cache.delete(key)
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
