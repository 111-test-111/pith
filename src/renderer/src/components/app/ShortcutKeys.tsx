import { Fragment, useMemo } from 'react'
import {
  shortcutAriaLabel,
  shortcutKeyLabels,
  type ShortcutId
} from '@/lib/shortcuts/keyboard-shortcuts'
import { useShortcutBindings, useShortcutLabel } from '@/lib/shortcuts/use-shortcuts'
import {
  KeyArrowDown,
  KeyArrowLeft,
  KeyArrowRight,
  KeyArrowUp,
  Backspace,
  type IconComponent
} from '@/lib/icons'
import { cn } from '@/lib/utils'
import { UI_ICON_SIZE } from '@/lib/icon-metrics'

/** Windows and Linux use word labels for modifiers and Lucide for these keys. */
const SPECIAL_KEY_ICONS: Partial<Record<string, IconComponent>> = {
  '⌫': Backspace,
  '←': KeyArrowLeft,
  '→': KeyArrowRight,
  '↑': KeyArrowUp,
  '↓': KeyArrowDown
}

/**
 * One cap per key. macOS uses Unicode symbols in the system UI font. Letter
 * keys use the interface font. Reactive bindings go through ShortcutBindingChip.
 */
export function ShortcutKeys({
  binding,
  mac,
  compact = false,
  className
}: {
  binding: string
  mac: boolean
  compact?: boolean
  className?: string
}) {
  const keys = useMemo(() => shortcutKeyLabels(binding, mac), [binding, mac])
  return (
    <span
      role="group"
      aria-label={shortcutAriaLabel(binding, mac)}
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap font-sans font-normal leading-none',
        compact ? 'gap-0.5 text-xs text-muted-foreground' : 'gap-1 text-keycap text-foreground',
        className
      )}
    >
      {keys.map((key, index) => {
        const Icon = SPECIAL_KEY_ICONS[key]
        const systemSymbol = mac && (Icon !== undefined || '⌃⌥⇧⌘'.includes(key))
        return (
          <Fragment key={index}>
            {index > 0 && !(compact && mac) ? <span aria-hidden="true" className="text-xs text-muted-foreground">+</span> : null}
            <kbd
              aria-hidden="true"
              className={cn(
                'inline-flex shrink-0 items-center justify-center font-sans font-normal leading-none',
                !compact && 'h-[max(1.5rem,1.5em)] min-w-[max(1.5rem,1.5em)] rounded-control border border-border bg-card',
                !compact && key.length > 1 && 'px-1.5'
              )}
            >
              {Icon && !mac ? (
                <Icon
                  size={UI_ICON_SIZE.compact}
                  strokeWidth={2}
                  className={cn('shrink-0', key === '⌫' ? 'size-[1.2cap]' : 'size-[1.5cap]')}
                />
              ) : (
                <span className={cn(systemSymbol && '[font-family:system-ui,sans-serif]', key.length > 1 && 'text-micro')}>
                  {key}
                </span>
              )}
            </kbd>
          </Fragment>
        )
      })}
    </span>
  )
}

/** The picker hint follows rebindings and hides when the command is disabled or unassigned. */
export function ShortcutBindingChip({ id, compact, className }: { id: ShortcutId; compact?: boolean; className?: string }) {
  const { mac, disabled, bindings } = useShortcutBindings()
  const binding = bindings[id][0]
  if (!binding || disabled[id]) return null
  return <ShortcutKeys binding={binding} mac={mac} compact={compact} className={className} />
}

/** Joined glyph text ("⌘K") for tooltips and other plain-string slots. */
export function useShortcutGlyphText(id: ShortcutId): string {
  return useShortcutLabel(id).display
}
