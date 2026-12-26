import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Check } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { useOverlayMotion } from '@/lib/overlay-motion'
import { PresenceGate } from '@/lib/presence-gate'
import { cn } from '@/lib/utils'
import { ProviderIcon } from './ProviderIcon'
import { modelInputLabelKeys } from './ModelInputBadges'
import type { ModelDTO, ThinkingLevel } from '../../../../shared/types'

type Translate = ReturnType<typeof useI18n>['t']

/** i18n keys for the SDK's thinking-level ids. */
const THINKING_KEYS: Record<ThinkingLevel, MessageKey> = {
  off: 'thinking.off',
  minimal: 'thinking.minimal',
  low: 'thinking.low',
  medium: 'thinking.medium',
  high: 'thinking.high',
  xhigh: 'thinking.xhigh',
  max: 'thinking.max'
}

function levelLabel(t: Translate, level: ThinkingLevel): string {
  return t(THINKING_KEYS[level])
}

interface ModelPickerProps {
  models: readonly ModelDTO[]
  /** `providerId/modelId` of the active model, or null before a session. */
  value: string | null
  thinkingLevel?: ThinkingLevel | null
  /** Levels the ACTIVE model supports (SDK getAvailableThinkingLevels). */
  availableThinkingLevels?: readonly ThinkingLevel[]
  onChange: (model: ModelDTO) => void | Promise<void>
  /** Omit for preferences that select only a model, without a thinking submenu. */
  onThinkingLevelChange?: (level: ThinkingLevel) => void
  /** Scheduled tasks can leave either override unset. Composer omits these. */
  onInheritModel?: () => void
  onInheritThinking?: () => void
  inheritLabel?: string
  /** Forms may inherit a model while leaving thinking independently unset. */
  inheritThinkingLabel?: string
  /** Keep a saved model visible when it is absent from the current catalog. */
  unknownModelLabel?: string
  /** Interface scale shared by the trigger and selectable rows. */
  textClassName?: string
  /** Let the trigger use the room it has instead of the toolbar's fixed caps. */
  fluidLabels?: boolean
  /** Portalled placement keeps this exact picker usable inside a modal scrollport. */
  portal?: boolean
  /** Separate simultaneous picker instances keep distinct ARIA panel targets. */
  panelId?: string
  ariaLabel?: string
  className?: string
  triggerClassName?: string
  disabled?: boolean
}

const modelKey = (model: { providerId: string; id: string }) => `${model.providerId}/${model.id}`

const NO_THINKING_LEVELS: readonly ThinkingLevel[] = []
const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 8
const SUBMENU_GAP = 4

interface PanelPosition {
  side: 'top' | 'bottom'
  left: number
  top: number
}

function focusAdjacent(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  const current = options.findIndex((option) => option === event.target)
  if (current === -1) return
  let index = current
  if (event.key === 'Home') index = 0
  if (event.key === 'End') index = options.length - 1
  if (event.key === 'ArrowUp') index = Math.max(0, current - 1)
  if (event.key === 'ArrowDown') index = Math.min(options.length - 1, current + 1)
  event.preventDefault()
  options[index]?.focus()
}

/** Reveal a row without scrolling the surrounding chat or modal. */
function revealRow(viewport: HTMLDivElement, row: HTMLElement) {
  const top = row.offsetTop
  const bottom = top + row.offsetHeight
  if (top < viewport.scrollTop) viewport.scrollTop = top
  else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight
}

/**
 * Browse providers and pick a model from one popup. Composer placement stays
 * relative to the trigger through workspace reflow. Clipped surfaces use a portal.
 *
 * Model changes apply immediately. The thinking submenu is anchored to the
 * chosen row once the session snapshot carries that model's supported levels.
 */
export function ModelPicker({
  models,
  value,
  thinkingLevel = null,
  availableThinkingLevels = NO_THINKING_LEVELS,
  onChange,
  onThinkingLevelChange,
  onInheritModel,
  onInheritThinking,
  inheritLabel,
  inheritThinkingLabel,
  unknownModelLabel,
  textClassName = 'text-xs',
  fluidLabels = false,
  portal = false,
  panelId,
  ariaLabel,
  className,
  triggerClassName,
  disabled
}: ModelPickerProps) {
  const { t } = useI18n()
  const rowClassName = cn(
    'flex h-auto w-full min-w-0 items-center justify-between gap-2 px-2.5 py-1.5 text-left font-normal leading-ui-tight focus-visible:ring-offset-0',
    'aria-selected:bg-interactive-hover aria-selected:text-foreground aria-checked:bg-interactive-hover aria-checked:text-foreground',
    textClassName
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const providerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const submenuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [browsedProvider, setBrowsedProvider] = useState<string | null>(null)
  const [position, setPosition] = useState<PanelPosition | null>(null)
  /** Keep the row itself: it may scroll while the model snapshot is in flight. */
  const [submenu, setSubmenu] = useState<{ key: string | null; row: HTMLButtonElement } | null>(null)
  const [submenuPosition, setSubmenuPosition] = useState<{ top: number; left: number; side: 'left' | 'right' }>({ top: 0, left: 0, side: 'right' })
  const close = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement)) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    setSubmenu(null)
    setOpen(false)
  }, [])

  /**
   * Model key whose snapshot is in flight. Cleared in a render-phase adjust
   * the moment `value` becomes that key (the snapshot landed); the ref-free
   * state keeps the level rows' disabled state honest in that exact render.
   */
  const [pendingModel, setPendingModel] = useState<string | null>(null)
  if (pendingModel !== null && pendingModel === value) setPendingModel(null)

  const grouped = useMemo(() => {
    const byProvider = new Map<string, { providerName: string; models: ModelDTO[] }>()
    for (const model of models) {
      if (!model.available) continue
      const entry = byProvider.get(model.providerId) ?? {
        providerName: model.providerName || model.providerId,
        models: []
      }
      entry.models.push(model)
      byProvider.set(model.providerId, entry)
    }
    return [...byProvider.entries()]
      .map(([providerId, entry]) => ({
        providerId,
        providerName: entry.providerName,
        models: entry.models.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      }))
      .sort((a, b) => a.providerName.localeCompare(b.providerName))
  }, [models])

  const current = useMemo(
    () => models.find((m) => modelKey(m) === value) ?? null,
    [models, value]
  )

  const activeProvider = grouped.find((group) => group.providerId === browsedProvider)
    ?? grouped.find((group) => group.providerId === current?.providerId)
    ?? grouped[0]
  const activeProviderId = activeProvider?.providerId
  const hasProviders = grouped.length > 0
  const { maskImage: providerFade } = useScrollFade(providerRef, { dependsOn: hasProviders })
  const { maskImage: modelFade } = useScrollFade(listRef)

  const switching = pendingModel !== null
  const showLevel = Boolean(onThinkingLevelChange && (current?.reasoning || (onInheritModel && value === null)) && availableThinkingLevels.length > 1)
  const showSubmenu = open && submenu !== null && submenu.key === value && !switching && showLevel
  const placement = position?.side ?? 'bottom'
  const submenuSide = submenuPosition.side
  const overlay = useOverlayMotion(placement)
  const submenuOverlay = useOverlayMotion(submenuSide)

  // Keep the panel's resting box inside the viewport. Inline placement stays
  // attached to the composer when its containing layout moves.
  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const panel = panelRef.current
    if (!trigger || !panel) return
    const update = () => {
      const rect = trigger.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom
      const above = rect.top
      const maxHeight = Math.max(0, Math.max(below, above) - VIEWPORT_MARGIN - TRIGGER_GAP)
      panel.style.setProperty('--model-picker-available-height', `${maxHeight}px`)
      const height = panel.offsetHeight
      const side = below < height + VIEWPORT_MARGIN + TRIGGER_GAP && above > below ? 'top' : 'bottom'
      const width = panel.offsetWidth
      const maxLeft = window.innerWidth - width - VIEWPORT_MARGIN
      const anchorLeft = rect.left <= maxLeft ? rect.left : rect.right - width
      const left = Math.max(VIEWPORT_MARGIN, Math.min(anchorLeft, maxLeft))
      const next: PanelPosition = {
        side,
        left: portal ? left : left - rect.left,
        top: portal ? (side === 'top' ? rect.top - height - TRIGGER_GAP : rect.bottom + TRIGGER_GAP) : 0
      }
      setPosition((previous) =>
        previous?.side === next.side && previous.left === next.left && previous.top === next.top
          ? previous : next
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    observer.observe(trigger)
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return
      update()
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', update)
    }
  }, [open, portal])

  useLayoutEffect(() => {
    if (!open) return
    const rail = providerRef.current
    const provider = rail?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (rail && provider) revealRow(rail, provider)
    const list = listRef.current
    if (!list) return
    list.scrollTop = 0
    const selected = list.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    if (selected) revealRow(list, selected)
  }, [open, activeProviderId])

  const positioned = position !== null
  useLayoutEffect(() => {
    if (open && positioned && document.activeElement === triggerRef.current) {
      panelRef.current?.focus({ preventScroll: true })
    }
  }, [open, positioned])

  // Outside pointer / Escape close the whole cascade.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || event.key !== 'Escape') return
      event.preventDefault()
      close()
    }
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) {
        close()
      }
    }
    // A picker in a modal gets Escape before its parent.
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [open, close])

  // Measure the final level list before its first paint. Center on the actual
  // visible row, allowing the submenu to extend above/below the model panel;
  // only the viewport can displace it. Both panels stay layout-anchored.
  useLayoutEffect(() => {
    if (!submenu || switching || submenu.key !== value) return
    if (!showLevel) {
      close()
      return
    }
    if (!submenu.row.isConnected) {
      setSubmenu(null)
      return
    }
    const panel = panelRef.current
    const sub = submenuRef.current
    if (!panel || !sub) return
    const measure = () => {
      const panelBox = panel.getBoundingClientRect()
      const rowBox = submenu.row.getBoundingClientRect()
      // Undo the model panel's entrance scale before writing layout pixels.
      const scale = panelBox.height / panel.offsetHeight || 1
      const center = (rowBox.top + rowBox.height / 2 - panelBox.top) / scale - panel.clientTop
      const restingTop = placement === 'top' ? panelBox.bottom - panel.offsetHeight : panelBox.top
      const minTop = VIEWPORT_MARGIN - restingTop - panel.clientTop
      const maxTop = window.innerHeight - VIEWPORT_MARGIN - restingTop - panel.clientTop - sub.offsetHeight
      const top = Math.max(minTop, Math.min(center - sub.offsetHeight / 2, maxTop))
      const rightStart = panelBox.left + panel.offsetWidth + SUBMENU_GAP
      const leftStart = panelBox.left - sub.offsetWidth - SUBMENU_GAP
      const maxLeft = window.innerWidth - VIEWPORT_MARGIN - sub.offsetWidth
      const side = rightStart <= maxLeft || leftStart < VIEWPORT_MARGIN ? 'right' : 'left'
      const target = side === 'right' ? rightStart : leftStart
      const left = Math.max(VIEWPORT_MARGIN, Math.min(target, maxLeft)) - panelBox.left - panel.clientLeft
      setSubmenuPosition((previous) => previous.top === top && previous.left === left && previous.side === side
        ? previous : { top, left, side })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    observer.observe(sub)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [submenu, switching, value, showLevel, placement, position, activeProviderId, close])

  // Scrolling the model list moves every row under the level panel's anchor.
  // The cascade closes instead of drifting along: the panel is positioned
  // against one row, and a scrolled list no longer says which one. The offset
  // is compared rather than trusting the event itself, so a scroll event the
  // list already had queued when the panel opened cannot dismiss it.
  useEffect(() => {
    if (!submenu) return
    const list = listRef.current
    if (!list) return
    const openedAt = list.scrollTop
    const onScroll = () => {
      if (list.scrollTop !== openedAt) setSubmenu(null)
    }
    list.addEventListener('scroll', onScroll)
    return () => list.removeEventListener('scroll', onScroll)
  }, [submenu])

  const pickModel = (model: ModelDTO, row: HTMLButtonElement) => {
    const key = modelKey(model)
    const hasLevels = Boolean(onThinkingLevelChange && model.reasoning && (key !== value || availableThinkingLevels.length > 1))
    if (key !== value) {
      if (onThinkingLevelChange) setPendingModel(key)
      void Promise.resolve(onChange(model)).catch(() => {
        setPendingModel((pending) => pending === key ? null : pending)
        setSubmenu((anchor) => anchor?.row === row ? null : anchor)
      })
    }
    if (!hasLevels) {
      close()
      return
    }
    setSubmenu({ key, row })
  }

  const pickLevel = (level: ThinkingLevel) => {
    onThinkingLevelChange?.(level)
    close()
  }

  const pickInherited = (row: HTMLButtonElement) => {
    onInheritModel?.()
    if (onThinkingLevelChange && availableThinkingLevels.length > 1) setSubmenu({ key: null, row })
    else close()
  }

  const pickerId = panelId ?? 'model-picker-panel'
  const listId = `${pickerId}-models`
  const modelLabel = current ? [current.name, current.label].filter(Boolean).join(' · ')
    : (value ? unknownModelLabel : undefined) ?? inheritLabel ?? t('model.choose')

  const panel = (
    <motion.div
      ref={panelRef}
      id={pickerId}
      role={open ? 'dialog' : undefined}
      aria-label={ariaLabel ?? t('model.choose')}
      aria-hidden={!open}
      inert={!open}
      tabIndex={-1}
      {...overlay}
      animate={open ? 'open' : 'closed'}
      style={{
        pointerEvents: open ? 'auto' : 'none',
        transformOrigin: placement === 'top' ? 'bottom left' : 'top left',
        visibility: positioned ? undefined : 'hidden',
        left: position?.left,
        top: portal ? position?.top : undefined
      }}
      className={cn(
        portal ? 'fixed z-[110]' : 'absolute left-0 z-20',
        'flex max-h-[min(22rem,var(--model-picker-available-height,100vh))] w-104 max-w-[calc(100vw-1rem)] flex-col rounded-card app-menu-surface leading-ui-tight shadow-overlay-menu outline-none',
        grouped.length > 1 && 'h-88',
        !portal && (placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'),
        textClassName
      )}
    >
      <div className="flex min-h-0 flex-auto overflow-hidden rounded-inherit">
        {hasProviders ? (
          <div className="flex w-13 shrink-0 flex-col border-r border-border/70 bg-muted/40">
            <div
              ref={providerRef}
              role="group"
              aria-label={t('settings.providers')}
              onKeyDown={focusAdjacent}
              style={{ maskImage: providerFade }}
              className="relative min-h-0 overflow-y-auto overscroll-contain"
            >
              <div className="flex flex-col items-center gap-1 py-2">
                {grouped.map(({ providerId, providerName }) => (
                  <Button
                    key={providerId}
                    variant="ghost"
                    size="icon"
                    aria-label={providerName}
                    aria-pressed={activeProviderId === providerId}
                    aria-controls={listId}
                    title={providerName}
                    data-model-provider={providerId}
                    onClick={() => {
                      if (activeProviderId === providerId) return
                      setSubmenu(null)
                      setBrowsedProvider(providerId)
                    }}
                    className="size-9 shrink-0 aria-pressed:bg-surface-selected aria-pressed:text-foreground focus-visible:ring-offset-0"
                  >
                    <ProviderIcon providerId={providerId} name={providerName} size={20} inheritFontSize />
                  </Button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          {activeProvider ? (
            <h3 className="shrink-0 truncate px-4 pb-1 pt-2 font-medium leading-ui text-foreground" title={activeProvider.providerName}>
              {activeProvider.providerName}
            </h3>
          ) : (
            <p role="status" className="px-4 py-4 text-muted-foreground">{t('model.noProviders')}</p>
          )}
          <div id={listId} role="listbox" aria-label={t('model.listAria')} onKeyDown={focusAdjacent}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div ref={listRef} data-model-list="" style={{ maskImage: modelFade }}
              className="relative min-h-0 overflow-y-auto overscroll-contain"
            >
              <div className={cn('grid gap-0.5', activeProvider && 'px-2 py-1.5')}>
                {activeProvider?.models.map((model) => {
                  const key = modelKey(model)
                  const selected = key === value
                  const inputLabels = modelInputLabelKeys(model.input).map((key) => t(key)).join(t('model.inputSeparator'))
                  const description = [
                    t(model.reasoning ? 'model.reasoning' : 'model.standard'),
                    model.contextWindow ? t('model.contextK', { k: Math.round(model.contextWindow / 1000) }) : null,
                    inputLabels || null
                  ].filter(Boolean).join(' · ')
                  return (
                    <Button
                      key={key}
                      variant="ghost"
                      role="option"
                      aria-selected={selected}
                      data-model-option={key}
                      onClick={(event) => pickModel(model, event.currentTarget)}
                      className={rowClassName}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="truncate text-foreground" title={model.name}>{model.name}</span>
                          {model.label && <span className="max-w-[45%] shrink-0 truncate text-muted-foreground" title={model.label}>{model.label}</span>}
                        </span>
                        <span className="flex min-h-[var(--app-line-ui)] min-w-0 items-center text-xs text-muted-foreground">
                          <span data-model-meta className="min-w-0 truncate" title={description}>{description}</span>
                        </span>
                      </span>
                      {selected ? <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" /> : null}
                    </Button>
                  )
                })}
              </div>
            </div>
            {onInheritModel ? (
              <div className="mt-auto shrink-0 border-t app-divider px-2 py-1.5">
                <Button variant="ghost"
                  role="option"
                  aria-selected={value === null}
                  onClick={(event) => pickInherited(event.currentTarget)}
                  className={rowClassName}
                >
                  <span className="truncate">{inheritLabel ?? t('model.choose')}</span>
                  {value === null ? <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" /> : null}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showSubmenu ? (
          <PresenceGate key={submenu?.key ?? '__inherit__'}>
            {({ gate }) => (
              <motion.div
                ref={submenuRef}
                role="menu"
                aria-label={t('model.thinkingTitle')}
                data-thinking-panel=""
                onKeyDown={focusAdjacent}
                {...submenuOverlay}
                {...gate}
                style={{
                  ...gate.style,
                  top: submenuPosition.top,
                  left: submenuPosition.left,
                  transformOrigin: submenuSide === 'right' ? 'center left' : 'center right'
                }}
                className="absolute z-10 max-h-[calc(100vh-1rem)] w-44 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-card app-menu-surface p-1.5 shadow-overlay-menu"
              >
                <div aria-hidden="true" className="px-2.5 pb-1 pt-1.5 font-medium text-foreground">
                  {t('model.thinkingTitle')}
                </div>
                {onInheritThinking ? (
                  <Button variant="ghost"
                    role="menuitemradio"
                    aria-checked={thinkingLevel === null}
                    onClick={() => { onInheritThinking(); close() }}
                    className={rowClassName}
                  >
                    <span className="truncate">{inheritThinkingLabel ?? inheritLabel ?? t('model.choose')}</span>
                    {thinkingLevel === null ? <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" /> : null}
                  </Button>
                ) : null}
                {availableThinkingLevels.map((level) => (
                  <Button variant="ghost"
                    key={level}
                    role="menuitemradio"
                    aria-checked={level === thinkingLevel}
                    data-thinking-option={level}
                    onClick={() => pickLevel(level)}
                    className={rowClassName}
                  >
                    <span className="truncate">{levelLabel(t, level)}</span>
                    {level === thinkingLevel ? <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" /> : null}
                  </Button>
                ))}
              </motion.div>
            )}
          </PresenceGate>
        ) : null}
      </AnimatePresence>
    </motion.div>
  )

  return (
    <div ref={rootRef} className={cn('relative min-w-0', fluidLabels ? 'w-full' : 'w-auto', className)}>
      <Button variant="ghost"
        type="button"
        ref={triggerRef}
        disabled={disabled}
        aria-label={ariaLabel ?? t('model.choose')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={pickerId}
        onClick={() => {
          if (open) close()
          else {
            setBrowsedProvider(null)
            setOpen(true)
          }
        }}
        className={cn("app-picker-trigger relative z-10 flex w-full items-center justify-between gap-2 px-2.5 font-normal text-foreground", textClassName, triggerClassName)}
      >
        <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          {current ? (
            <ProviderIcon providerId={current.providerId} name={current.providerName} size={14} />
          ) : null}
          <span className={cn('min-w-0 truncate', !fluidLabels && 'max-w-36')} title={modelLabel}>{modelLabel}</span>
          {showLevel ? (
            <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
              <span aria-hidden="true">·</span>
              <span className={cn('truncate', fluidLabels ? 'min-w-0 max-w-full' : 'max-w-16')}>{thinkingLevel === null ? inheritThinkingLabel ?? inheritLabel ?? t('model.choose') : levelLabel(t, thinkingLevel)}</span>
            </span>
          ) : null}
        </span>
      </Button>

      {portal ? createPortal(panel, document.body) : panel}
    </div>
  )
}
