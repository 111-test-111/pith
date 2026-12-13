import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { CHAT_MIN, RIGHT_PANEL_MIN, clampPanelWidth } from '@/lib/panel-layout'

const STORAGE_KEY = 'pi-app:room-members-width'
const MAX_WIDTH = 520
const DEFAULT_WIDTH = 314

function loadWidth(): number {
  try {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(saved) && saved > 0
      ? clampPanelWidth(saved, RIGHT_PANEL_MIN, MAX_WIDTH, 0, CHAT_MIN + MAX_WIDTH)
      : DEFAULT_WIDTH
  } catch { return DEFAULT_WIDTH }
}

export const roomMemberPanelStyle = {
  '--rooms-chat-min': `${CHAT_MIN}px`,
  '--rooms-panel-min': `${RIGHT_PANEL_MIN}px`,
  '--rooms-panel-max': `${MAX_WIDTH}px`
} as CSSProperties

export function useRoomMemberPanel(enabled: boolean) {
  const panel = useRef<HTMLDivElement>(null)
  const [preferred, setPreferred] = useState(loadWidth)
  const [fitted, setFitted] = useState<{ width: number; max: number }>()
  const drag = useRef<{ start: number; next: number; max: number } | null>(null)

  const range = () => {
    const element = panel.current
    if (!element?.parentElement || !element.offsetWidth) return undefined
    return {
      width: element.offsetWidth,
      max: clampPanelWidth(MAX_WIDTH, RIGHT_PANEL_MIN, MAX_WIDTH, 0, element.parentElement.clientWidth)
    }
  }

  useLayoutEffect(() => {
    const element = panel.current
    if (!enabled || !element?.parentElement) return
    element.style.setProperty('--rooms-panel-width', `${preferred}px`)
    const measure = () => {
      const next = range()
      setFitted(current => current?.width === next?.width && current?.max === next?.max ? current : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element.parentElement)
    return () => observer.disconnect()
  }, [enabled, preferred])

  const start = () => {
    const current = range()
    drag.current = current ? { start: current.width, next: current.width, max: current.max } : null
  }
  const resize = (delta: number) => {
    const current = drag.current
    if (!current) return
    current.next = Math.round(Math.max(RIGHT_PANEL_MIN, Math.min(current.max, current.start + delta)))
    panel.current?.style.setProperty('--rooms-panel-width', `${current.next}px`)
  }
  const end = () => {
    const current = drag.current
    drag.current = null
    if (!current || current.next === current.start) return
    setPreferred(current.next)
    setFitted({ width: current.next, max: current.max })
    try { window.localStorage.setItem(STORAGE_KEY, String(current.next)) } catch { /* preference is optional */ }
  }

  return {
    panel,
    handleProps: {
      grow: 'left' as const, className: 'rooms-members-resize focus-visible:bg-primary/20',
      value: fitted?.width, minValue: RIGHT_PANEL_MIN, maxValue: fitted?.max,
      onResizeStart: start, onResize: resize, onResizeEnd: end,
      onStep: (delta: number) => { start(); resize(-delta); end() },
      onActiveChange: (active: boolean) => panel.current?.style.setProperty('border-inline-start-color', active ? 'var(--color-primary)' : '')
    }
  }
}
