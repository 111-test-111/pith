import { useId, useLayoutEffect, type RefObject } from 'react'

/** Give Chromium opaque pixels *behind the page* to sample over macOS vibrancy.
 * CSS anchors follow placement and resizing without a second layout observer. */
export function useMenuBacking(ref: RefObject<HTMLElement | null>, visible: boolean, radius = 'var(--app-radius-card)') {
  const id = useId()
  useLayoutEffect(() => {
    const menu = ref.current
    if (!visible || !menu || document.documentElement.dataset.platform !== 'darwin' ||
        !CSS.supports('position-anchor: --menu') || !CSS.supports('width: anchor-size(width)')) return

    const anchor = `--menu-${id.replace(/[^\w-]/g, '')}`
    const backing = document.createElement('div')
    backing.className = 'app-menu-backing'
    backing.setAttribute('aria-hidden', 'true')
    backing.style.positionAnchor = anchor
    backing.style.borderRadius = radius
    menu.style.anchorName = anchor
    menu.dataset.menuBacked = ''
    // The backing must follow its anchor in DOM order, including nested portals.
    document.body.append(backing)
    return () => {
      backing.remove()
      menu.style.removeProperty('anchor-name')
      delete menu.dataset.menuBacked
    }
  }, [ref, visible, radius, id])
}
