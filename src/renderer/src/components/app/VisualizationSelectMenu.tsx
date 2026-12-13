import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { Select, SelectContent, SelectItem } from '@/components/motion/select'
import type { VisualizationSelectEvent, VisualizationSelectReply } from '../../../../shared/visualization'

export function VisualizationSelectMenu({ requestId, menu, guest, viewport, onReply }: {
  requestId: number
  menu: NonNullable<VisualizationSelectEvent['menu']>
  guest: RefObject<HTMLElement | null>
  viewport?: RefObject<HTMLElement | null>
  onReply(reply: VisualizationSelectReply): void
}) {
  const replied = useRef(false)
  const { anchor, label, options, value } = menu
  const reply = useCallback((restoreFocus: boolean, value?: string) => {
    if (replied.current) return
    replied.current = true
    onReply({ requestId, restoreFocus, value })
  }, [onReply, requestId])
  const anchorInApp = useCallback(() => {
    const rect = guest.current?.getBoundingClientRect()
    if (!rect || anchor.left + anchor.width > rect.width + 1) return
    return new DOMRect(rect.left + anchor.left, rect.top + anchor.top, anchor.width, anchor.height)
  }, [anchor, guest])

  useLayoutEffect(() => {
    const target = guest.current
    if (!target || !anchorInApp()) { reply(false); return }
    const scrollport = viewport?.current
    const dismiss = () => reply(false)
    const keepVisible = () => {
      const box = anchorInApp(), bounds = scrollport?.getBoundingClientRect()
      if (!box || (bounds && (box.bottom <= bounds.top || box.top >= bounds.bottom))) dismiss()
    }
    const { clientWidth, clientHeight } = target
    const observer = new ResizeObserver(() => {
      if (target.clientWidth !== clientWidth || target.clientHeight !== clientHeight) dismiss()
    })
    let focusFrame = 0
    const checkFocus = () => {
      // The pointer starts in the guest and the list takes focus in the app.
      cancelAnimationFrame(focusFrame)
      focusFrame = requestAnimationFrame(() => { if (!document.hasFocus()) dismiss() })
    }
    observer.observe(target)
    scrollport?.addEventListener('scroll', keepVisible)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', checkFocus)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(focusFrame)
      scrollport?.removeEventListener('scroll', keepVisible)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', checkFocus)
    }
  }, [anchorInApp, guest, reply, viewport])

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      reply(true)
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')]
    const current = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + step + items.length) % items.length
    event.preventDefault()
    items[next]?.focus()
  }

  return <Select open value={value} onOpenChange={open => { if (!open) reply(false) }} onValueChange={choice => reply(true, choice)}>
    <SelectContent portal portalAnchor={anchorInApp} ariaLabel={label} className="min-w-0">
      <ul className="max-h-[min(16rem,45vh)] overflow-y-auto overscroll-contain" onKeyDown={onKeyDown}>
        {options.map(option => <SelectItem key={option.value} value={option.value} className="[overflow-wrap:anywhere]">{option.label}</SelectItem>)}
      </ul>
    </SelectContent>
  </Select>
}
