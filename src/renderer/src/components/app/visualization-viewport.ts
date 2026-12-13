interface Viewport {
  observer: IntersectionObserver
  pending: Map<Element, () => void>
}

const viewports = new WeakMap<Element | Document, Viewport>()

export function observeVisualization(target: Element, root: Element | null, start: () => void): () => void {
  const key = root ?? target.ownerDocument
  let viewport = viewports.get(key)
  if (!viewport) {
    const pending = new Map<Element, () => void>()
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) pending.get(target)?.()
      }
    }, { root, rootMargin: '240px 0px' })
    viewport = { observer, pending }
    viewports.set(key, viewport)
  }
  const { observer, pending } = viewport
  pending.set(target, start)
  observer.observe(target)
  return () => {
    pending.delete(target)
    observer.unobserve(target)
    if (pending.size === 0) {
      observer.disconnect()
      viewports.delete(key)
    }
  }
}
