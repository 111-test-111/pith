import { useEffect, type RefObject } from 'react'
import { wheelPixels } from '@/lib/wheel-gesture'

/** Scroll both axes independently, including nested code/diff viewports.
 * Custom canvases that consume wheel (image previews) keep their own action. */
export function useWheelScroll(rootRef: RefObject<HTMLElement | null>, dependsOn?: unknown) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented) return
      // Preserve browser/pinch shortcuts instead of scrolling the document.
      if (event.ctrlKey || event.metaKey) return
      // Source rows contain no nested scrollers. Handle vertical motion in
      // one pass and keep the general chaining policy at either boundary.
      const target = event.target instanceof Element ? event.target : null
      if (!event.deltaX && event.deltaY && !event.shiftKey) {
        const source = target?.closest<HTMLElement>('[data-file-source]')
        if (source && (event.deltaY < 0 ? source.scrollTop > 0 : source.scrollTop < source.scrollHeight - source.clientHeight - 0.5)) {
          event.preventDefault()
          source.scrollTop += wheelPixels(event, source).deltaY
          return
        }
      }
      const ports: Array<{ node: HTMLElement; style: CSSStyleDeclaration; x: boolean; y: boolean }> = []
      for (let node = target; node; node = node.parentElement) {
        if (!(node instanceof HTMLElement)) continue
        const style = getComputedStyle(node)
        const x = /^(auto|scroll)$/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1
        const y = /^(auto|scroll)$/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1
        if (x || y) ports.push({ node, style, x, y })
      }
      if (!ports.length) return
      const input = wheelPixels(event, ports[0].node)
      if (!input.deltaX && !input.deltaY) return
      event.preventDefault()
      const scrollAxis = (axis: 'x' | 'y', delta: number) => {
        if (!delta) return
        for (const port of ports) {
          if (!port[axis]) continue
          const position = axis === 'x' ? port.node.scrollLeft : port.node.scrollTop
          const extent = axis === 'x' ? port.node.scrollWidth - port.node.clientWidth : port.node.scrollHeight - port.node.clientHeight
          if (delta < 0 ? position > 0 : position < extent - 0.5) {
            if (axis === 'x') port.node.scrollLeft += delta
            else port.node.scrollTop += delta
            return
          }
          const overscroll = axis === 'x' ? port.style.overscrollBehaviorX : port.style.overscrollBehaviorY
          if (overscroll === 'contain' || overscroll === 'none') return
        }
      }
      scrollAxis('x', input.deltaX)
      scrollAxis('y', input.deltaY)
    }
    root.addEventListener('wheel', wheel, { passive: false })
    return () => root.removeEventListener('wheel', wheel)
  }, [rootRef, dependsOn])
}
