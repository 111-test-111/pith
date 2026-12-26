import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { MorphPopover, MorphPopoverContent } from '@/components/motion/popover-morph'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { useFilePreviewPopup } from '@/lib/file-preview-activity'
import { Check, ChevronDown, MoreHorizontal, type IconComponent } from '@/lib/icons'
import { MENU_ITEM_CLASS } from '@/lib/menu-item'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { cn } from '@/lib/utils'

// The menu portals out of the pane. Let the named container decide which
// actions move there, publishing only breakpoint crossings to React.
export function useCompactToolbar(splitMinWidth = 0) {
  const ref = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const [singleColumn, setSingleColumn] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const update = () => {
      setCompact(getComputedStyle(node).getPropertyValue('--compact-toolbar') === '1')
      if (splitMinWidth && node.offsetWidth) setSingleColumn(node.offsetWidth < splitMinWidth)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [splitMinWidth])
  return { ref, compact, singleColumn }
}

interface MenuItem {
  label: string
  icon?: IconComponent
  iconImage?: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
}

export interface PaneAction extends MenuItem {
  icon: IconComponent
}

export function PaneViewPicker<T extends string>({ value, options, onChange }: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return <PaneMenu current={options.find(option => option.value === value)?.label}
    actions={options.map(option => ({
      label: option.label, active: option.value === value,
      onClick: () => { if (option.value !== value) onChange(option.value) }
    }))} />
}

export function PaneMenu({ current, actions }: { current?: string; actions: MenuItem[] }) {
  const { t } = useI18n()
  const { open, onOpenChange } = useFilePreviewPopup()
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const { maskImage } = useScrollFade(menu, { dependsOn: open })
  const label = current ?? t('titlebar.moreActions')
  useLayoutEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      const node = menu.current
      const item = node?.querySelector<HTMLButtonElement>('[role=menuitemradio][aria-checked=true]') ?? node?.querySelector<HTMLButtonElement>('button:enabled')
      item?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])
  const close = () => {
    trigger?.focus({ preventScroll: true })
    onOpenChange(false)
  }
  return <MorphPopover open={open} onOpenChange={onOpenChange} anchor={trigger} className="shrink-0">
    {current ? <Button ref={setTrigger} id={id} data-pane-view variant="secondary" size="sm"
      className="h-7 gap-1 px-2 text-xs active:bg-interactive-hover aria-expanded:bg-interactive-hover" aria-haspopup="menu" aria-expanded={open} onClick={() => onOpenChange(!open)}>
      {current}<ChevronDown aria-hidden className="size-3 text-muted-foreground" />
    </Button> : <Tooltip content={label}>
      <Button ref={setTrigger} id={id} data-pane-more variant="ghost" size="icon" className="size-7 active:bg-interactive-hover aria-expanded:bg-interactive-hover"
        aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => onOpenChange(!open)}>
        <MoreHorizontal aria-hidden className="size-4" />
      </Button>
    </Tooltip>}
    <MorphPopoverContent align={current ? 'center' : 'end'} sideOffset={6} className={cn('p-1.5', current ? 'w-32 min-w-max' : 'w-max min-w-48')}>
      <div ref={menu} style={{ maskImage }} role="menu" aria-labelledby={id} className="flex max-h-[70vh] flex-col overflow-y-auto" onKeyDown={event => {
        if (event.key === 'Tab') { close(); return }
        if (!['Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') { close(); return }
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
        if (!items.length) return
        const index = items.findIndex(item => item === document.activeElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + (event.key === 'ArrowUp' ? -1 : 1)
        items[(next + items.length) % items.length]?.focus()
      }}>
        {actions.map(({ label, icon: Icon, iconImage, active, disabled, onClick }) =>
          <Button key={label} variant="ghost" size="sm" className={cn(MENU_ITEM_CLASS, 'shrink-0 whitespace-nowrap text-foreground focus-visible:ring-inset')}
            role={current ? 'menuitemradio' : active === undefined ? 'menuitem' : 'menuitemcheckbox'} tabIndex={-1}
            aria-label={label} aria-checked={active} disabled={disabled} onClick={() => { close(); onClick() }}>
            {iconImage ? <img alt="" src={iconImage} className="size-4 object-contain" /> : Icon ? <Icon aria-hidden className="size-4 text-muted-foreground" /> : null}
            {label}{active ? <Check aria-hidden className="ml-auto size-4 text-action-selected" /> : null}
          </Button>)}
      </div>
    </MorphPopoverContent>
  </MorphPopover>
}
