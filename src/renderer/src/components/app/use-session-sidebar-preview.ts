import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useHoverGesture } from '@/lib/hooks/use-hover-gesture'
import { hasShortcutLayer } from '@/lib/shortcuts/shortcut-dispatcher'

const LEAVE_DELAY = 80

export function useSessionSidebarPreview(enabled: boolean, interacting: boolean, panelRef: RefObject<HTMLElement | null>) {
  const [previewOpen, setPreviewOpen] = useState<boolean>()
  const open = enabled && previewOpen === true
  const triggerRef = useRef<HTMLButtonElement>(null)
  const hovering = useRef(false)
  const closeTimer = useRef<number>(0)
  const gesture = useHoverGesture()

  const cancelClose = useCallback(() => window.clearTimeout(closeTimer.current), [])
  const close = useCallback(() => {
    hovering.current = false
    setPreviewOpen(false)
  }, [])
  const scheduleClose = useCallback(() => {
    cancelClose()
    if (!open || interacting || hovering.current) return
    // Allow the pointer to cross the gutter, and let keyboard focus finish
    // moving between controls before checking whether it still owns the list.
    closeTimer.current = window.setTimeout(() => {
      if (panelRef.current?.matches(':hover') || triggerRef.current?.matches(':hover')) return
      const focused = document.activeElement
      if (focused?.matches(':focus-visible') && panelRef.current?.contains(focused)) return
      close()
    }, LEAVE_DELAY)
  }, [cancelClose, close, interacting, open, panelRef])

  useLayoutEffect(() => {
    scheduleClose()
    return cancelClose
  }, [cancelClose, scheduleClose])

  useLayoutEffect(() => {
    if (enabled) return
    hovering.current = false
    setPreviewOpen(undefined)
  }, [enabled])

  useEffect(() => {
    if (!open || interacting) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || hasShortcutLayer(document)) return
      event.preventDefault()
      if (panelRef.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
      close()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [close, interacting, open, panelRef])

  const enter = (event: PointerEvent<HTMLElement>) => {
    if (!gesture.enter(event)) return false
    hovering.current = true
    cancelClose()
    return true
  }
  const leave = (event: PointerEvent<HTMLElement>) => {
    if (!gesture.leave(event)) return
    hovering.current = false
    scheduleClose()
  }

  return {
    open,
    previewOpen: enabled ? previewOpen : undefined,
    triggerRef,
    close,
    enterTrigger: (event: PointerEvent<HTMLButtonElement>) => { if (enter(event)) setPreviewOpen(true) },
    enterPanel: enter,
    leave,
    scheduleClose
  }
}
