import { useCallback, useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { getFaviconUrl } from '@/lib/favicon'
import { cachedWebsiteFavicon, rememberWebsiteFavicon } from '@/lib/website-favicon-cache'
import { faviconWebUrl, isWebsiteFaviconData, type WebsiteFaviconPage } from '../../../../shared/website-favicon'

interface IconCandidate { src: string; media: string }

const PAGE_CACHE_TTL_MS = 5 * 60_000
const PAGE_CACHE_SIZE = 128
const ICON_CACHE_TTL_MS = 7 * 24 * 60 * 60_000
const ICON_TIMEOUT_MS = 4_000
const COLOR_SCHEME_MEDIA = /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/gi
const pageCache = new Map<string, { icons: Promise<IconCandidate[]>; expires: number }>()
const pendingIcons = new Map<string, Promise<{ src: string | null; expires: number }>>()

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
function iconSources(icons: IconCandidate[], theme: string): string[] {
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
  return candidates.length > 4 && fallback ? [...candidates.slice(0, 3), fallback] : candidates
}

async function decodeIcon(src: string): Promise<boolean> {
  const image = new Image()
  image.referrerPolicy = 'no-referrer'
  image.src = src
  const timer = window.setTimeout(() => image.removeAttribute('src'), ICON_TIMEOUT_MS)
  try {
    await image.decode()
    return true
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

function loadIcon(key: string, page: string, theme: string): Promise<{ src: string | null; expires: number }> {
  const pending = pendingIcons.get(key)
  if (pending) return pending
  const work = pageIcons(page).then(async (icons) => {
    for (const src of iconSources(icons, theme)) {
      const asset = isWebsiteFaviconData(src) || !window.pi?.browserFaviconImage
        ? src : await window.pi.browserFaviconImage(src).catch(() => src)
      if (asset && await decodeIcon(asset)) return asset
    }
    return null
  }).then(src => {
    const entry = {
      src: src ?? cachedWebsiteFavicon(key)?.src ?? null,
      expires: Date.now() + (src ? ICON_CACHE_TTL_MS : PAGE_CACHE_TTL_MS)
    }
    rememberWebsiteFavicon(key, entry)
    return entry
  }).finally(() => pendingIcons.delete(key))
  pendingIcons.set(key, work)
  return work
}

let observer: IntersectionObserver | undefined
const approachingLinks = new WeakMap<Element, () => void>()

function observeLink(link: HTMLAnchorElement, ready: () => void): () => void {
  const viewport = observer ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) approachingLinks.get(target)?.()
    }
  }, { rootMargin: '160px' })
  approachingLinks.set(link, ready)
  viewport.observe(link)
  return () => {
    approachingLinks.delete(link)
    viewport.unobserve(link)
  }
}

export function useWebsiteFavicon(href: string | undefined, incomplete: boolean) {
  const { resolvedTheme } = useTheme()
  const theme = resolvedTheme === 'dark' ? 'dark' : 'light'
  const url = href ? faviconWebUrl(href) : null
  if (url) url.hash = ''
  const page = url?.href
  const [nearbyPage, setNearbyPage] = useState<string>()
  const [loaded, setLoaded] = useState<{ key: string; src: string | null; expires: number }>()
  const key = page ? `${theme}:${page}` : undefined
  const icon = key ? cachedWebsiteFavicon(key) ?? (loaded?.key === key ? loaded : undefined) : undefined
  const needsLookup = !icon || icon.expires <= Date.now()
  const ref = useCallback((link: HTMLAnchorElement | null) => {
    if (!link || !page || incomplete || !needsLookup || nearbyPage === page) return
    return observeLink(link, () => setNearbyPage(page))
  }, [nearbyPage, page, incomplete, needsLookup])

  useEffect(() => {
    if (!key || !page || page !== nearbyPage || incomplete || !needsLookup) return
    let active = true
    void loadIcon(key, page, theme).then(icon => { if (active) setLoaded({ key, ...icon }) })
    return () => { active = false }
  }, [key, page, nearbyPage, theme, incomplete, needsLookup])

  return { ref: page ? ref : undefined, src: icon?.src ?? null }
}
