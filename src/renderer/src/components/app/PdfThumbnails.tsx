import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { motion } from 'motion/react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { FileText, Pin, PinOff } from '@/lib/icons'
import { useHoverGesture } from '@/lib/hooks/use-hover-gesture'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { useOverlayMotion } from '@/lib/overlay-motion'
import { hasShortcutLayer } from '@/lib/shortcuts/shortcut-dispatcher'
import { cn } from '@/lib/utils'

const LEAVE_DELAY = 100
const THUMBNAIL_WIDTH = 112
const WARM_PAGES = 4
const CACHE_SIZE = 32

type PanelMode = 'closed' | 'floating' | 'pinned'

export function usePdfThumbnailPanel(available: boolean, active: boolean) {
  const [mode, setMode] = useState<PanelMode>('closed')
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const closeTimer = useRef(0)
  const focusOnOpen = useRef(false)
  const gesture = useHoverGesture()
  const pinned = available && mode === 'pinned'
  const open = available && (pinned || (active && mode !== 'closed'))
  const floating = open && !pinned
  const cancelClose = useCallback(() => window.clearTimeout(closeTimer.current), [])
  const focusPin = useCallback(() => panelRef.current?.querySelector('button')?.focus({ preventScroll: true }), [])
  const show = () => setMode(current => current === 'closed' ? 'floating' : current)

  const close = useCallback(() => {
    cancelClose()
    if (panelRef.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
    setMode('closed')
  }, [cancelClose])

  const scheduleClose = () => {
    if (!floating) return
    cancelClose()
    // Let the pointer cross the gap below the toolbar, or focus move inside the panel.
    closeTimer.current = window.setTimeout(() => {
      if (triggerRef.current?.matches(':hover') || panelRef.current?.matches(':hover')) return
      const focused = document.activeElement
      if (focused?.matches(':focus-visible') && (focused === triggerRef.current || panelRef.current?.contains(focused))) return
      setMode(current => current === 'floating' ? 'closed' : current)
    }, LEAVE_DELAY)
  }

  useLayoutEffect(() => {
    if (!available || !active) {
      focusOnOpen.current = false
      setMode(current => current === 'pinned' ? current : 'closed')
    }
  }, [available, active])

  useLayoutEffect(() => {
    if (open && focusOnOpen.current) {
      focusOnOpen.current = false
      focusPin()
    }
  }, [open, focusPin])

  useEffect(() => cancelClose, [cancelClose, floating])
  useEffect(() => {
    if (!floating) return
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented || hasShortcutLayer(document)) return
      event.preventDefault()
      close()
    }
    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) close()
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('pointerdown', outside, true)
    }
  }, [floating, close])

  const enter = (event: PointerEvent<HTMLElement>) => {
    if (!gesture.enter(event)) return false
    cancelClose()
    return true
  }
  const leave = (event: PointerEvent<HTMLElement>) => { if (gesture.leave(event)) scheduleClose() }

  return {
    open, pinned,
    togglePin: () => { if (pinned) close(); else setMode('pinned') },
    trigger: {
      ref: triggerRef,
      'aria-expanded': open,
      'aria-controls': available ? id : undefined,
      onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
        if (available && active && enter(event)) show()
      },
      onPointerLeave: leave,
      onPointerCancel: leave,
      onBlur: scheduleClose,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        if (pinned) { close(); return }
        cancelClose()
        if (event.detail === 0) {
          if (open) focusPin()
          else focusOnOpen.current = true
        }
        show()
      }
    },
    panel: { id, ref: panelRef, onPointerEnter: enter, onPointerLeave: leave, onPointerCancel: leave, onBlur: scheduleClose }
  }
}

type ThumbnailPanel = ReturnType<typeof usePdfThumbnailPanel>
type ThumbnailImages = ReadonlyMap<number, HTMLCanvasElement | null>

function useThumbnailImages(pdf: PDFDocumentProxy, height: number, priority: number, first: number, last: number, enabled: boolean, visible: boolean) {
  const cache = useRef(new Map<number, HTMLCanvasElement | null>())
  const [images, setImages] = useState<ThumbnailImages>(() => new Map())

  useEffect(() => {
    if (!enabled) return
    const wanted = new Set([priority])
    for (let number = first; number <= last; number++) wanted.add(number)
    if (visible && last < pdf.numPages) wanted.add(last + 1)
    let cancelled = false
    let task: RenderTask | undefined

    const render = async () => {
      // Keep one rasterization in flight and paint the current page first.
      // The small backing surfaces stay reusable across hover and pin changes.
      const outputScale = Math.max(2, Math.min(3, window.devicePixelRatio))
      for (const number of wanted) {
        if (cache.current.has(number)) continue
        let image: HTMLCanvasElement | null = null
        try {
          const page = await pdf.getPage(number)
          if (cancelled) return
          const unscaled = page.getViewport({ scale: 1 })
          const scale = Math.min(THUMBNAIL_WIDTH / unscaled.width, height / unscaled.height)
          const viewport = page.getViewport({ scale: scale * outputScale })
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.ceil(viewport.width))
          canvas.height = Math.max(1, Math.ceil(viewport.height))
          canvas.style.width = `${viewport.width / outputScale}px`
          canvas.className = 'h-auto max-w-full rounded-item ring-1 ring-border'
          task = page.render({ canvas, viewport })
          await task.promise
          image = canvas
        } catch {
          // A damaged page leaves its page button available for navigation.
        } finally {
          task = undefined
        }
        if (cancelled) return
        cache.current.set(number, image)
        for (const candidate of cache.current.keys()) {
          if (cache.current.size <= CACHE_SIZE) break
          if (!wanted.has(candidate)) cache.current.delete(candidate)
        }
        setImages(new Map(cache.current))
      }
    }

    // Warm a small neighborhood after the main viewer paints. Coalesce page
    // changes while the reader scrolls with the thumbnails hidden.
    const idle = visible ? undefined : window.requestIdleCallback(() => void render(), { timeout: 180 })
    if (visible) void render()
    return () => {
      cancelled = true
      if (idle !== undefined) window.cancelIdleCallback(idle)
      task?.cancel()
    }
  }, [pdf, height, priority, first, last, enabled, visible])

  return images
}

export function PdfThumbnails({ pdf, aspect, page, active, prewarm, panel, onSelect }: {
  pdf: PDFDocumentProxy
  aspect: number
  page: number
  active: boolean
  prewarm: boolean
  panel: ThumbnailPanel
  onSelect: (page: number) => void
}) {
  const { t } = useI18n()
  const { open, pinned } = panel
  const total = pdf.numPages
  const height = Math.round(Math.min(148, Math.max(62, THUMBNAIL_WIDTH / aspect)))
  const scroll = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: total,
    getScrollElement: () => scroll.current,
    estimateSize: () => height + 12,
    overscan: 2,
    gap: 2,
    paddingStart: 4,
    paddingEnd: 4
  })
  const items = virtualizer.getVirtualItems()
  useLayoutEffect(() => {
    if (open && active) virtualizer.scrollToIndex(page - 1, { align: 'auto' })
  }, [open, active, page, virtualizer])

  const { maskImage } = useScrollFade(scroll, { contentRef: content })
  const first = open ? (virtualizer.range?.startIndex ?? page - 1) + 1 : Math.min(page, Math.max(1, total - WARM_PAGES + 1))
  const last = open ? (virtualizer.range?.endIndex ?? page - 1) + 1 : Math.min(total, first + WARM_PAGES - 1)
  const priority = page >= first && page <= last ? page : first
  const images = useThumbnailImages(pdf, height, priority, first, last, active && (open || prewarm), open)
  const animation = useOverlayMotion('center', false, 'fade')

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
    const target = { ArrowUp: page - 1, ArrowDown: page + 1, Home: 1, End: total }[event.key]
    if (target === undefined) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    onSelect(target)
  }

  return <motion.nav {...panel.panel} data-pdf-thumbnails={pinned ? 'pinned' : open ? 'floating' : 'closed'}
    aria-label={t('files.pdf.thumbnails')} inert={!open} aria-hidden={!open || undefined}
    variants={animation.variants} initial={false} animate={open ? 'open' : 'closed'}
    className={cn('absolute z-10 flex min-h-0 flex-col rounded-card border border-border/60 bg-background shadow-overlay', !open && 'pointer-events-none')}>
    <div className="flex min-h-9 shrink-0 items-center justify-between gap-1 border-b border-border/40 px-2">
      <span className="truncate text-caption tabular-nums text-muted-foreground">{t(total === 1 ? 'files.pdf.singlePage' : 'files.pdf.pageCount', { count: total })}</span>
      <Tooltip content={t(pinned ? 'files.pdf.unpinThumbnails' : 'files.pdf.pinThumbnails')}>
        <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t(pinned ? 'files.pdf.unpinThumbnails' : 'files.pdf.pinThumbnails')} onClick={panel.togglePin}>
          {pinned ? <PinOff aria-hidden className="size-3.5" /> : <Pin aria-hidden className="size-3.5" />}
        </Button>
      </Tooltip>
    </div>
    <div ref={scroll} data-pdf-thumbnail-scroll tabIndex={0} aria-label={t('files.pdf.thumbnails')} onKeyDown={onKeyDown}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring" style={{ maskImage }}>
      <div ref={content} className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {items.map(({ key, index, start }) => {
          const number = index + 1
          const image = images.get(number)
          return <div key={key} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${start}px)` }}>
            <Button variant="ghost" data-pdf-thumbnail={number} aria-label={t('files.pdf.goToPage', { page: number })} aria-current={number === page ? 'page' : undefined} tabIndex={-1} onClick={() => onSelect(number)}
              className={cn('h-auto w-full items-start justify-start gap-1.5 rounded-item p-1.5', number === page && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary')}>
              <span className="w-6 shrink-0 truncate pt-0.5 text-end text-caption tabular-nums">{number}</span>
              <span aria-hidden className="flex min-w-0 flex-1 items-center justify-center" style={{ height }}>
                {image ? <span className="flex max-w-full items-center justify-center" ref={node => {
                  if (node && node.firstChild !== image) node.replaceChildren(image)
                }} />
                  : <span className="flex h-full max-w-full items-center justify-center rounded-item bg-muted/70" style={{ width: Math.min(THUMBNAIL_WIDTH, height * aspect) }}>
                    {image === null && <FileText className="size-4 text-muted-foreground" />}
                  </span>}
              </span>
            </Button>
          </div>
        })}
      </div>
    </div>
  </motion.nav>
}
