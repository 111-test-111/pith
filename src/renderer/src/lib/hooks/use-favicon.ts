import { useCallback, useEffect, useState } from 'react'
import { cachedFaviconAsset, getFaviconUrl, loadFaviconAsset, type FaviconAsset } from '@/lib/favicon'
import { faviconWebUrl, isWebsiteFaviconData } from '../../../../shared/website-favicon'

let observer: IntersectionObserver | undefined
const approaching = new WeakMap<Element, () => void>()

/** Do not start hundreds of downloads when a long history menu opens. */
export function useFaviconVisibility(key: string | undefined, enabled: boolean) {
  const [nearby, setNearby] = useState<string>()
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node || !key || !enabled || nearby === key) return
    const viewport = observer ??= new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) approaching.get(target)?.()
      }
    }, { rootMargin: '160px' })
    approaching.set(node, () => setNearby(key))
    viewport.observe(node)
    return () => {
      approaching.delete(node)
      viewport.unobserve(node)
    }
  }, [key, enabled, nearby])
  return { ref, visible: nearby === key }
}

/** Use the guest's recorded artwork when available. Only the conventional
 * origin icon is requested for a page with no recorded favicon. */
export function useFavicon(url?: string, favicon?: string) {
  const source = isWebsiteFaviconData(favicon) ? favicon : (favicon && faviconWebUrl(favicon)?.href) || (url && getFaviconUrl(url)) || undefined
  const [loaded, setLoaded] = useState<{ source: string; icon: FaviconAsset | null }>()
  const icon = source && loaded?.source === source ? loaded.icon : source ? cachedFaviconAsset(source) : undefined
  const { ref, visible } = useFaviconVisibility(source, icon === undefined)
  useEffect(() => {
    if (!source || !visible || icon !== undefined) return
    let active = true
    void loadFaviconAsset(source).then(icon => { if (active) setLoaded({ source, icon }) })
    return () => { active = false }
  }, [source, visible, icon])
  return { ref, icon }
}
