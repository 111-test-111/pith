import { faviconWebUrl, isWebsiteFaviconData } from '../../../shared/website-favicon'
import { websiteFaviconMask } from './website-favicon-mask'

export interface FaviconAsset { src: string; mask: boolean }

/** A history row or citation needs only the icon, never a revisit to its page. */
export function getFaviconUrl(value: string): string | null {
  const page = faviconWebUrl(value)
  return page ? `${page.origin}/favicon.ico` : null
}

const ICON_TIMEOUT_MS = 4_000
const MAX_ASSETS = 64
const assets = new Map<string, { work: Promise<FaviconAsset | null>; icon?: FaviconAsset | null; expires: number }>()

async function prepareFavicon(source: string, themed: boolean): Promise<FaviconAsset | null> {
  const src = isWebsiteFaviconData(source) || !window.pi?.browserFaviconImage
    ? source : await window.pi.browserFaviconImage(source).catch(() => source)
  if (!src) return null
  const image = new Image()
  image.referrerPolicy = 'no-referrer'
  image.src = src
  const timer = window.setTimeout(() => image.removeAttribute('src'), ICON_TIMEOUT_MS)
  try {
    await image.decode()
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
  // Preserve explicit theme artwork. Only inline assets are safe to read back;
  // Chromium can still display a cross-origin fallback as a regular image.
  if (!themed && isWebsiteFaviconData(src)) {
    try {
      const mask = websiteFaviconMask(image)
      if (mask) return { src: mask, mask: true }
    } catch { /* Pixel access is optional, not a decoding failure. */ }
  }
  return { src, mask: false }
}

// Share downloads, decoding and masks across tabs, history, citations and links.
// Browser-only URLs stay in memory, not in the persistent Markdown page cache.
export function cachedFaviconAsset(source: string) {
  const entry = assets.get(source)
  return entry && entry.expires > Date.now() ? entry.icon : undefined
}

export function loadFaviconAsset(source: string, themed = false): Promise<FaviconAsset | null> {
  const key = themed ? `themed:${source}` : source
  const cached = assets.get(key)
  if (cached && cached.expires > Date.now()) return cached.work
  assets.delete(key)
  if (assets.size >= MAX_ASSETS) assets.delete(assets.keys().next().value!)
  const work = prepareFavicon(source, themed).catch(() => null)
  const entry = { work, expires: Infinity, icon: undefined as FaviconAsset | null | undefined }
  assets.set(key, entry)
  void work.then(icon => {
    entry.icon = icon
    entry.expires = Date.now() + (icon ? 30 * 60_000 : 30_000)
  })
  return work
}
