import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { CHAT_MIN, LEFT_PANEL_MAX, LEFT_PANEL_MIN, RIGHT_PANEL_MIN, clampPanelWidth } from '@/lib/panel-layout'

const STORAGE_KEY = 'pi-app:rooms-list-width'
const DEFAULT_WIDTH = 240

function loadWidth(): number {
  try {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY))
    if (Number.isFinite(saved) && saved > 0) {
      return clampPanelWidth(saved, LEFT_PANEL_MIN, LEFT_PANEL_MAX, 0, LEFT_PANEL_MAX + CHAT_MIN)
    }
  } catch { /* storage can be unavailable */ }
  return DEFAULT_WIDTH
}

function measure(panel: HTMLElement | null) {
  if (!panel?.offsetWidth) return undefined
  const max = Math.floor(Number.parseFloat(getComputedStyle(panel).maxWidth))
  return Number.isFinite(max) ? { width: panel.offsetWidth, max } : undefined
}

export function useRoomListPanel(enabled: boolean) {
  const panel = useRef<HTMLElement>(null)
  const [preferred, setPreferred] = useState(loadWidth)
  const [fitted, setFitted] = useState<ReturnType<typeof measure>>()
  const drag = useRef<{ start: number; next: number; max: number } | null>(null)

  useLayoutEffect(() => {
    const element = panel.current
    if (!enabled || !element) return
    const update = () => {
      if (element.hasAttribute('data-resizing')) return
      const next = measure(element)
      setFitted(current => current?.width === next?.width && current?.max === next?.max ? current : next)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    if (element.parentElement) observer.observe(element.parentElement)
    return () => {
      observer.disconnect()
      element.removeAttribute('data-resizing')
      drag.current = null
    }
  }, [enabled])

  const start = () => {
    const range = measure(panel.current)
    drag.current = range ? { start: range.width, next: range.width, max: range.max } : null
  }
  const resize = (delta: number) => {
    const current = drag.current
    if (!current || !panel.current) return
    current.next = Math.round(Math.min(current.max, Math.max(LEFT_PANEL_MIN, current.start + delta)))
    panel.current.setAttribute('data-resizing', '')
    panel.current.style.setProperty('--rooms-list-width', `${current.next}px`)
  }
  const end = () => {
    const current = drag.current
    const element = panel.current
    drag.current = null
    if (!current || !element) return
    if (current.next === current.start) {
      element.style.setProperty('--rooms-list-width', `${preferred}px`)
    } else {
      setPreferred(current.next)
      try { window.localStorage.setItem(STORAGE_KEY, String(current.next)) } catch { /* preference is optional */ }
    }
    setFitted(measure(element))
    element.removeAttribute('data-resizing')
  }

  return {
    panel,
    style: {
      '--rooms-list-width': `${preferred}px`,
      '--rooms-list-min': `${LEFT_PANEL_MIN}px`,
      '--rooms-list-max': `${LEFT_PANEL_MAX}px`,
      '--rooms-list-chat-min': `${CHAT_MIN}px`,
      '--rooms-list-members-min': `${RIGHT_PANEL_MIN}px`
    } as CSSProperties,
    handleProps: {
      grow: 'right' as const, inset: false, className: 'rooms-list-resize focus-visible:bg-primary/20',
      value: fitted?.width, minValue: LEFT_PANEL_MIN, maxValue: fitted?.max ?? LEFT_PANEL_MAX,
      onResizeStart: start, onResize: resize, onResizeEnd: end,
      onStep: (delta: number) => { start(); resize(delta); end() },
      onActiveChange: (active: boolean) => panel.current?.style.setProperty('border-inline-end-color', active ? 'var(--color-primary)' : '')
    }
  }
}
