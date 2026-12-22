import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { getFaviconUrl, loadFaviconAsset } from '@/lib/favicon'
import { cachedWebsiteFavicon, rememberWebsiteFavicon, type CachedIcon } from '@/lib/website-favicon-cache'
import { useFaviconVisibility } from './use-favicon'
import { faviconWebUrl, isWebsiteFaviconData, type WebsiteFaviconPage } from '../../../../shared/website-favicon'

interface IconCandidate { src: string; media: string }

const PAGE_CACHE_TTL_MS = 5 * 60_000
const PAGE_CACHE_SIZE = 128
const ICON_CACHE_TTL_MS = 7 * 24 * 60 * 60_000
const COLOR_SCHEME_MEDIA = /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/gi
const pageCache = new Map<string, { icons: Promise<IconCandidate[]>; expires: number }>()
const pendingIcons = new Map<string, Promise<CachedIcon>>()

function parseIcons(page: WebsiteFaviconPage | null | undefined): IconCandidate[] {
  if (!page) return []
  // Template contents are inert. Only the icon URLs and media conditions leave it.
  const html = document.createElement('template')
  html.innerHTML = page.html
  const baseHref = html.content.querySelector('base[href]')?.getAttribute('href')
  const base = (baseHref && faviconWebUrl(baseHref, page.url)?.href) || page.url
  const icons: IconCandidate[] = []
  for (const link of [...html.content.querySelectorAll('link[rel~="icon" i][href]')].reverse()) {
    const href = link.getAttribute('href')?.trim()
    if (!href || href.length > 32_768) continue
    const src = isWebsiteFaviconData(href) ? href : faviconWebUrl(href, base)?.href
    if (src) icons.push({ src, media: link.getAttribute('media') ?? '' })
  }
  const fallback = getFaviconUrl(page.url)
  if (fallback) icons.push({ src: fallback, media: '' })
  return icons
}

function pageIcons(url: string): Promise<IconCandidate[]> {
  const now = Date.now()
  const cached = pageCache.get(url)
  if (cached && cached.expires > now) return cached.icons
  const icons = Promise.resolve(window.pi?.browserFaviconPage?.(url)).then(parseIcons).catch(() => [])
  pageCache.delete(url)
  if (pageCache.size >= PAGE_CACHE_SIZE) {
    const oldest = pageCache.keys().next().value
    if (oldest) pageCache.delete(oldest)
  }
  pageCache.set(url, { icons, expires: now + PAGE_CACHE_TTL_MS })
  return icons
}

/** Evaluate the media condition against the app's resolved theme. Chromium
 * evaluates the remaining parts of the query (viewport width, display, etc.). */
function iconSources(icons: IconCandidate[], theme: string) {
  const themed: string[] = []
  const defaults: string[] = []
  for (const { src, media } of icons) {
    const query = media.replace(COLOR_SCHEME_MEDIA, (_match, scheme: string) =>
      scheme.toLowerCase() === theme ? '(width >= 0px)' : '(width < 0px)')
    if (query && !window.matchMedia(query).matches) continue
    if (query === media) defaults.push(src)
    else themed.push(src)
  }
  const candidates = [...new Set([...themed, ...defaults])]
  const fallback = candidates.at(-1)
  const sources = candidates.length > 4 && fallback ? [...candidates.slice(0, 3), fallback] : candidates
  return sources.map(src => ({ src, themed: themed.includes(src) }))
}

async function loadIcon(themeKey: string, page: string, theme: string): Promise<CachedIcon> {
  const previous = cachedWebsiteFavicon(page, themeKey)
  // Upgrade existing offline images locally; their original declarations are unknown.
  const fresh = previous && previous.expires > Date.now()
  if (fresh && previous.mask !== undefined) return previous
  const icons = fresh ? [] : await pageIcons(page)
  const shared = icons.length > 0 && !icons.some(icon => /prefers-color-scheme/i.test(icon.media))
  const key = shared ? page : themeKey
  const pending = pendingIcons.get(key)
  if (pending) return pending
  const work = (async (): Promise<CachedIcon> => {
    for (const { src, themed } of iconSources(icons, theme)) {
      const icon = await loadFaviconAsset(src, themed)
      if (icon) return { ...icon, expires: Date.now() + ICON_CACHE_TTL_MS }
    }
    const upgraded = previous?.src && previous.mask === undefined ? await loadFaviconAsset(previous.src) : null
    return {
      src: upgraded?.src ?? previous?.src ?? null,
      mask: upgraded?.mask ?? previous?.mask ?? false,
      expires: fresh ? previous.expires : Date.now() + PAGE_CACHE_TTL_MS
    }
  })().then(entry => {
    rememberWebsiteFavicon(page, key, entry)
    return entry
  }).finally(() => pendingIcons.delete(key))
  pendingIcons.set(key, work)
  return work
}

export function useWebsiteFavicon(href: string | undefined, incomplete: boolean) {
  const { resolvedTheme } = useTheme()
  const theme = resolvedTheme === 'dark' ? 'dark' : 'light'
  const url = href ? faviconWebUrl(href) : null
  if (url) url.hash = ''
  const page = url?.href
  const [loaded, setLoaded] = useState<CachedIcon & { key: string }>()
  const key = page ? `${theme}:${page}` : undefined
  const icon = page && key ? cachedWebsiteFavicon(page, key) ?? (loaded?.key === key ? loaded : undefined) : undefined
  const needsLookup = !icon || icon.mask === undefined || icon.expires <= Date.now()
  const { ref, visible } = useFaviconVisibility(page, !incomplete && needsLookup)

  useEffect(() => {
    if (!key || !page || !visible || incomplete || !needsLookup) return
    let active = true
    void loadIcon(key, page, theme).then(icon => { if (active) setLoaded({ key, ...icon }) })
    return () => { active = false }
  }, [key, page, visible, theme, incomplete, needsLookup])

  return { ref: page ? ref : undefined, src: icon?.src ?? null, mask: icon?.mask }
}
