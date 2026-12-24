import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { useIsSidebarMobile } from '@/components/motion/animated-sidebar'
import {
  CHAT_MIN, RIGHT_PANEL_MIN, dragDivider, fitPanelLayout, loadPanelLayout, resizeWindow,
  savePanelLayout, type PanelFit, type PanelLayout, type PanelSide
} from '@/lib/panel-layout'
import type { WorkspacePaneSession } from '@/state/workspace-panes'
import { resizeEdge } from '../../../../shared/workspace-layout'

type PanelMode = ReturnType<WorkspacePaneSession['getSnapshot']>['mode']
interface Drag {
  side: PanelSide
  start: PanelFit
  next: PanelLayout
}

/** Window fitting is temporary. A divider owns a fixed starting split until
 * release, unless a different conversation, mode or window size supersedes it. */
export function useWorkspacePanels(scope: WorkspacePaneSession, mode: PanelMode, home: boolean) {
  const mobile = useIsSidebarMobile()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [preferred, setPreferred] = useState(loadPanelLayout)
  const [fit, setFit] = useState(() => fitPanelLayout(preferred, window.innerWidth,
    { left: true, right: mode === 'docked' }, 'right'))
  const latestFit = useRef(fit)
  const beforeFullscreen = useRef<PanelFit | null>(null)
  const observed = useRef<{ scope: WorkspacePaneSession; mode: PanelMode } | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const leftRef = useRef<HTMLElement>(null)
  const rightRef = useRef<HTMLElement>(null)
  const drag = useRef<Drag | null>(null)
  const [dragging, setDragging] = useState(false)
  const [windowResizing, setWindowResizing] = useState(false)
  const resizeTimer = useRef(0)

  // Never write inherited variables above the panels. Doing so restyles the
  // entire transcript, even when only a few pixels of one panel have changed.
  const paint = useCallback((panels: PanelLayout) => {
    // Hovering the titlebar toggle previews the same fitted width as a click to dock.
    const left = panels.left || fitPanelLayout(preferred, latestFit.current.viewport,
      { left: true, right: Boolean(panels.right) }, 'left').panels.left
    leftRef.current?.style.setProperty('--sidebar-width', (left || preferred.left) + 'px')
    rightRef.current?.style.setProperty('--panel-right', (panels.right || preferred.right) + 'px')
  }, [preferred])

  const cancel = useCallback(() => {
    if (!drag.current) return
    drag.current = null
    setDragging(false)
    paint(latestFit.current.panels)
  }, [paint])

  // Scope remains the single owner of the right panel's mode and active tab.
  // Remember our own transitions so a window fold is not handled a second
  // time as a manual toggle, which would discard its restore point.
  const publish = useCallback((next: PanelFit) => {
    latestFit.current = next
    setFit(next)
    const before = scope.getSnapshot().mode
    if (before !== 'fullscreen') scope.setOpen(Boolean(next.panels.right))
    observed.current = { scope, mode: scope.getSnapshot().mode }
  }, [scope])

  const syncMode = useEffectEvent(() => {
    const previous = observed.current
    if (previous?.scope === scope && previous.mode === mode) return
    cancel()
    const { panels, viewport, restore } = latestFit.current
    const wantsLeft = Boolean(panels.left || restore.left)
    const wasFullscreen = previous?.scope === scope && previous.mode === 'fullscreen'
    if (mode === 'docked' && viewport < CHAT_MIN + RIGHT_PANEL_MIN) {
      // An explicitly requested tab must still be reachable in a narrow
      // window. Exiting its overlay returns to the conversation.
      if (wasFullscreen) scope.setOpen(false)
      else scope.toggleFullscreen()
    }
    const actual = scope.getSnapshot().mode
    const saved = beforeFullscreen.current
    beforeFullscreen.current = null
    if (actual === 'fullscreen' && previous?.scope === scope) {
      if (panels.right) beforeFullscreen.current = latestFit.current
      publish({ viewport, panels: { left: panels.left, right: 0 }, restore: restore.left ? { left: restore.left } : {} })
    } else if (wasFullscreen && actual === 'docked' && saved?.viewport === viewport && saved.panels.left === panels.left) {
      // Preserve the exact pre-gesture split, even if a previous window
      // resize had temporarily compressed the rail below its preference.
      publish(saved)
    } else {
      publish(fitPanelLayout(preferred, viewport, { left: wantsLeft, right: actual === 'docked' }, 'right'))
    }
  })
  useLayoutEffect(() => { syncMode() }, [scope, mode])
  useLayoutEffect(() => {
    cancel()
    if (!mobile || !home) setMobileOpen(false)
  }, [home, mobile, cancel])

  const onViewport = useEffectEvent((viewport: number, edge: PanelSide) => {
    const before = latestFit.current
    if (viewport === before.viewport || viewport <= 0) return
    cancel()
    const next = resizeWindow(before, preferred, viewport, edge)
    latestFit.current = next
    if (next.panels.left === before.panels.left && next.panels.right === before.panels.right) {
      if (!next.panels.left) paint(next.panels)
      return
    }
    // A native resize can fire faster than paint. Only a fold or reopening
    // needs a React commit mid-gesture. Keep both panels on their direct CSS
    // paths until the final size settles, just like a divider drag.
    if (!resizeTimer.current) setWindowResizing(true)
    window.clearTimeout(resizeTimer.current)
    resizeTimer.current = window.setTimeout(() => {
      resizeTimer.current = 0
      setWindowResizing(false)
      setFit(latestFit.current)
    }, 140)
    paint(next.panels)
    if (!!next.panels.left !== !!before.panels.left || !!next.panels.right !== !!before.panels.right) {
      publish(next)
    } else if (home) {
      window.pi.setWindowPanelWidths?.(next.panels)
    }
  })
  useLayoutEffect(() => {
    const element = contentRef.current
    if (!element) return
    // Native updates carry the origin and width from one bounds snapshot.
    // Embedded shells without native window wiring use their content box.
    let native = false
    const unsubscribe = window.pi.observeWindowResize?.(({ width, edge, fullscreen }) => {
      native = true
      if (fullscreen !== undefined) document.documentElement.toggleAttribute('data-window-fullscreen', fullscreen)
      onViewport(width, edge)
    })
    let bounds = { x: window.screenX, width: window.outerWidth }
    const measure = () => {
      if (native) return
      const next = { x: window.screenX, width: window.outerWidth }
      onViewport(element.clientWidth, resizeEdge(bounds, next))
      bounds = next
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      unsubscribe?.()
      document.documentElement.removeAttribute('data-window-fullscreen')
      observer.disconnect()
      window.clearTimeout(resizeTimer.current)
      resizeTimer.current = 0
    }
  }, [])

  useLayoutEffect(() => {
    const { panels } = latestFit.current
    if (!drag.current) paint(panels)
    window.pi.setWindowPanelWidths?.(home ? panels : null)
  }, [fit, paint, mode, home, mobile])
  useEffect(() => () => window.pi.setWindowPanelWidths?.(null), [])

  const setSidebarOpen = useCallback((open: boolean) => {
    if (mobile) { setMobileOpen(open); return }
    cancel()
    const { viewport, panels, restore } = latestFit.current
    publish(fitPanelLayout(preferred, viewport, {
      left: open, right: Boolean(panels.right || restore.right)
    }, 'left'))
  }, [mobile, cancel, publish, preferred])

  const start = (side: PanelSide) => {
    const initial = latestFit.current
    if (initial.panels[side]) drag.current = { side, start: initial, next: initial.panels }
  }
  const resize = (delta: number) => {
    const active = drag.current
    if (!active) return
    const { side, start } = active
    const { panels, action } = dragDivider(start, side, delta)
    if (action === 'fullscreen' || !panels[side]) {
      // The handle is about to unmount. Do not roll back through the old
      // width or save the stop as the user's docked preference.
      drag.current = null
      setDragging(false)
      if (action === 'fullscreen') scope.toggleFullscreen()
      else publish({ ...start, panels })
      return
    }
    if (action === 'fold-right') {
      // Pushing the rail away does not end the left divider's gesture.
      active.start = { ...start, panels: { ...start.panels, right: 0 } }
      publish({ ...start, panels })
    }
    if (active.next === start.panels) setDragging(true)
    active.next = panels
    paint(panels)
  }
  const commit = () => {
    const active = drag.current
    if (!active) return
    drag.current = null
    setDragging(false)
    const { next, side, start } = active
    if (next[side] !== start.panels[side]) {
      const preference = { ...preferred, [side]: next[side] }
      setPreferred(preference)
      savePanelLayout(preference)
    }
    publish({ ...start, panels: next })
  }

  const sidebarOpen = !mobile && Boolean(fit.panels.left)
  const toggleSidebar = useCallback(() => setSidebarOpen(!(mobile ? mobileOpen : sidebarOpen)),
    [mobile, mobileOpen, sidebarOpen, setSidebarOpen])
  return {
    contentRef, leftRef, rightRef, mobile, mobileOpen, setMobileOpen, sidebarOpen, setSidebarOpen,
    toggleSidebar,
    rightWidth: fit.panels.right || preferred.right,
    dockedRightWidth: dragging || windowResizing ? null : fit.panels.right,
    resizing: dragging || windowResizing,
    handle: (side: PanelSide) => ({
      onResizeStart: () => start(side), onResize: resize, onResizeEnd: commit, onResizeCancel: cancel
    })
  }
}
