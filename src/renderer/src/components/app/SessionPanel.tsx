import { memo, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { motion } from 'motion/react'
import { ActionSwapRollText } from '@/components/motion/action-swap-roll'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { useDismiss } from '@/lib/hooks/use-dismiss'
import { FlatList } from '@/lib/icons'
import { useOverlayMotion } from '@/lib/overlay-motion'
import { useReduceMotion, useSystemReducedMotion } from '@/lib/reduce-motion'
import { hasShortcutLayer } from '@/lib/shortcuts/shortcut-dispatcher'
import { cn } from '@/lib/utils'
import { FadeScroll } from './FadeScroll'
import type { WorkspacePaneSession } from '@/state/workspace-panes'
import { PanelSections, useActivitySections, type ActivityProps } from './SessionPanelSections'

const DOCK_KEY = 'pi-app:session-panel-docked'

export interface SessionPanelTarget {
  element: HTMLElement
  scope: WorkspacePaneSession
  /** Zero when closed, null during direct resizing. */
  railWidth: number | null
}

function save(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* Still usable for this mount. */ }
}

/** The title button and the panel share the strip's session-scoped data. Only
 * explicit toggles animate. Changing the available space never writes a preference. */
export const SessionPanel = memo(function SessionPanel({ target, cwd, ...activities }: ActivityProps & {
  target: SessionPanelTarget
  cwd: string | null
}) {
  const { t } = useI18n()
  const id = useId()
  const probe = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem(DOCK_KEY) !== 'off' } catch { return true }
  })
  const [room, setRoom] = useState(false)
  const [overlay, setOverlay] = useState(false)
  const [changing, setChanging] = useState(false)
  const systemReduced = useSystemReducedMotion()
  const reduced = useReduceMotion() || systemReduced
  const open = room ? pinned : overlay
  const surface = useOverlayMotion('right', !changing, 'fade')
  const { git } = target.scope
  useEffect(() => {
    if (cwd && git.cachedSummary(cwd) === undefined) void git.readSummary(cwd)
  }, [cwd, git])

  const returnFocus = useCallback(() => {
    if (panel.current?.contains(document.activeElement)) button.current?.focus({ preventScroll: true })
  }, [])
  const measure = useEffectEvent(() => {
    const fits = probe.current?.offsetWidth === 1
    if (fits === room) return
    if (!fits || !pinned) returnFocus()
    setRoom(fits)
    setChanging(false)
    setOverlay(false)
  })
  useLayoutEffect(() => {
    // CSS expresses the clearance for the left scrubber and the reading
    // measure. Observe only the one-pixel threshold, never transcript growth.
    const node = probe.current!
    measure()
    // An instant rail jumps straight to its final width. Commit the dock and
    // its gutter before that layout paints, while the resize observer runs.
    const observer = new ResizeObserver(() => {
      if (reduced) flushSync(() => measure())
      else measure()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [reduced])

  // Only a rail toggle crossing the dock threshold needs a different gutter.
  // Use the same endpoints on reversal. CSS reads the live chat width, so
  // neither the transcript nor the composer starts a second animation.
  const previousRail = useRef(target.railWidth)
  useLayoutEffect(() => {
    const from = previousRail.current
    const to = target.railWidth
    previousRail.current = to
    if (reduced || !pinned || from === null || to === null || !!from === !!to) return
    const node = probe.current!
    const chat = node.closest<HTMLElement>('[data-main-chat]')!
    const frame = chat.parentElement!
    const wide = frame.clientWidth
    const narrow = wide - (to || from)
    const threshold = parseFloat(getComputedStyle(node).getPropertyValue('--session-dock-min'))
    if (wide < threshold || narrow >= threshold) return

    if (to) returnFocus()
    chat.style.setProperty('--rail-wide-chat', wide + 'px')
    chat.style.setProperty('--rail-narrow-chat', narrow + 'px')
    chat.setAttribute('data-rail-crossing', to ? 'opening' : 'closing')
    const release = () => {
      observer.disconnect()
      chat.removeAttribute('data-rail-crossing')
      chat.style.removeProperty('--rail-wide-chat')
      chat.style.removeProperty('--rail-narrow-chat')
    }
    // A window resize or left sidebar toggle can supersede the original split.
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const width = entry.contentRect.width
        if (entry.target === frame ? Math.abs(width - wide) > 0.5 : Math.abs(width - (wide - to)) < 0.5) {
          release()
          break
        }
      }
    })
    observer.observe(chat)
    observer.observe(frame)
    return release
  }, [target.railWidth, reduced, pinned, returnFocus])

  const dismiss = useCallback(() => {
    if (!overlay) return
    returnFocus()
    setChanging(!reduced)
    setOverlay(false)
  }, [overlay, returnFocus, reduced])
  const ignorePress = useCallback((target: Element) => !!button.current?.contains(target) ||
    !!target.closest('[role="menu"], [role="dialog"], [role="listbox"]') || !!document.querySelector('[aria-modal="true"]'), [])
  useDismiss(overlay, dismiss, panel, { escape: false, ignore: ignorePress })
  useEffect(() => {
    if (!overlay) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented || hasShortcutLayer(document)) return
      event.preventDefault()
      dismiss()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [overlay, dismiss])

  function toggle() {
    setChanging(!reduced)
    if (room) {
      save(DOCK_KEY, pinned ? 'off' : 'on')
      setPinned(!pinned)
    } else setOverlay(!overlay)
  }
  const sections = useActivitySections(activities, dismiss)
  const active = sections.filter(section => section.running)
  const summarize = active.length > 0
  const name = t('sessionPanel.title')
  const label = summarize ? [name, ...active.map(({ label, running }) => label + ' ' + running)].join(' · ') : name
  return <>
    {createPortal(
      <Tooltip content={t(open ? 'sessionPanel.hide' : 'sessionPanel.show')} side="bottom" delay={500}>
        <Button ref={button} variant="ghost" size="icon" data-titlebar-action="session-panel" data-session-panel-toggle=""
          aria-label={label} aria-controls={open ? id : undefined} aria-expanded={open} onClick={toggle}
          data-running={summarize || undefined}
          className={cn('relative size-8', open && 'bg-muted text-foreground', summarize && 'w-auto gap-1.5 rounded-control px-2 text-xs text-foreground')}>
          {summarize ? active.map(({ id, icon: Icon, label, running }) => (
            <span key={id} aria-hidden="true" className="session-panel-part flex shrink-0 items-center gap-1 tabular-nums not-first:border-l not-first:border-border not-first:pl-1.5">
              <Icon className="size-4 text-muted-foreground" />
              {active.length === 1 && <span className="session-panel-activity-label">{label}</span>}
              <ActionSwapRollText value={String(running)}>{running}</ActionSwapRollText>
            </span>
          )) : <FlatList className="size-4" aria-hidden="true" />}
          {active.length > 2 && <span className="session-panel-total items-center gap-1 tabular-nums" aria-hidden="true">
            <FlatList className="size-4" />{active.reduce((sum, part) => sum + part.running, 0)}
          </span>}
        </Button>
      </Tooltip>, target.element)}
    <div ref={probe} aria-hidden="true" className="session-panel-probe" data-has-room={room || undefined} />
    {(open || changing) && <motion.aside ref={panel} id={id} aria-label={name} inert={!open}
      data-session-panel={room ? 'docked' : 'overlay'} data-moving={changing || undefined}
      initial={changing ? 'closed' : false} animate={open ? 'open' : 'closed'}
      variants={{ open: surface.variants.open, closed: { ...surface.variants.closed, x: reduced ? 0 : 6 } }}
      onAnimationComplete={() => setChanging(false)}
      className="pointer-events-auto z-10 flex min-h-0 flex-col overflow-hidden rounded-card text-popover-foreground shadow-panel data-[session-panel=overlay]:shadow-overlay inert:pointer-events-none">
      <FadeScroll className="overscroll-contain" contentClassName="px-2 py-1.5">
        <PanelSections cwd={cwd} scope={target.scope} sections={sections} dismiss={dismiss} />
      </FadeScroll>
    </motion.aside>}
  </>
})
