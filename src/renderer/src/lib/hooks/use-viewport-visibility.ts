import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'

const OVERSCAN_PX = 240
type Proximity = 'outside' | 'near' | 'visible'
type ScrollRoot = RefObject<HTMLElement | null>
interface Viewport {
  callbacks: Map<Element, (position: Proximity) => void>
  observers?: IntersectionObserver[]
}

const viewports = new WeakMap<ScrollRoot, Viewport>()

function proximity(bounds: DOMRect, rect: DOMRect): Proximity {
  if (!bounds.height || !bounds.width || !rect.height) return 'outside'
  const distance = Math.max(bounds.top - rect.bottom, rect.top - bounds.bottom)
  // IntersectionObserver counts a touching edge at threshold zero.
  if (distance <= 0) return 'visible'
  return distance <= OVERSCAN_PX ? 'near' : 'outside'
}

function observe(root: HTMLElement, viewport: Viewport) {
  // A shared observer at each boundary distinguishes a body on screen from
  // nearby work while scrolling, without a per-file scroll listener.
  viewport.observers = [0, OVERSCAN_PX].map(margin => new IntersectionObserver(entries => {
    const bounds = root.getBoundingClientRect()
    for (const { target } of entries) viewport.callbacks.get(target)?.(proximity(bounds, target.getBoundingClientRect()))
  }, { root, rootMargin: `${margin}px 0px` }))
  for (const target of viewport.callbacks.keys()) {
    for (const observer of viewport.observers) observer.observe(target)
  }
}

/** Disclosures change layout synchronously, even when the scroll position stays
 * put. Read the committed geometry before expanding any diff bodies. */
export function refreshViewportVisibility(rootRef: ScrollRoot): void {
  const root = rootRef.current, viewport = viewports.get(rootRef)
  if (!root || !viewport) return
  if (!viewport.observers) observe(root, viewport)
  const bounds = root.getBoundingClientRect()
  for (const [target, callback] of viewport.callbacks) callback(proximity(bounds, target.getBoundingClientRect()))
}

export function useViewportVisibility<T extends HTMLElement>(rootRef: ScrollRoot, expanded: boolean) {
  const ref = useRef<T>(null)
  const open = useRef(expanded)
  open.current = expanded
  const [measured, setMeasured] = useState<{ position: Proximity; showBody: boolean }>({ position: 'outside', showBody: false })
  const update = useCallback((position: Proximity) => {
    const showBody = position !== 'outside' && open.current
    setMeasured(previous => previous.position === position && previous.showBody === showBody ? previous : { position, showBody })
  }, [])
  const checkVisibility = useCallback(() => {
    const root = rootRef.current, target = ref.current
    const next = root && target ? proximity(root.getBoundingClientRect(), target.getBoundingClientRect()) : 'outside'
    update(next)
    return next
  }, [rootRef, update])
  const canReadBody = useCallback(() => open.current && checkVisibility() === 'visible', [checkVisibility])

  useLayoutEffect(() => {
    const target = ref.current
    if (!target) return
    let viewport = viewports.get(rootRef)
    if (!viewport) {
      viewport = { callbacks: new Map() }
      viewports.set(rootRef, viewport)
    }
    viewport.callbacks.set(target, update)
    if (viewport.observers) {
      for (const observer of viewport.observers) observer.observe(target)
    } else if (rootRef.current) observe(rootRef.current, viewport)
    // On a cold mount the scroll root's ref can attach after the rows.
    // The parent's layout effect will then connect and measure these targets.
    if (rootRef.current) checkVisibility()
    return () => {
      viewport.callbacks.delete(target)
      for (const observer of viewport.observers ?? []) observer.unobserve(target)
      if (!viewport.callbacks.size) {
        for (const observer of viewport.observers ?? []) observer.disconnect()
        viewports.delete(rootRef)
      }
    }
  }, [rootRef, update, checkVisibility])

  // An opening row first takes its estimated height. A measurement from the
  // collapsed list must never nominate the newly opened body for rendering.
  return { ref, position: measured.position, showBody: expanded && measured.showBody, canReadBody }
}
