import { useCallback, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import type { DiffLayout } from '@/lib/diff-layout'
import type { DiffNavigation } from '@/lib/hooks/use-diff-navigation'
import { ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, DiffSideBySide, DiffStacked, WrapText } from '@/lib/icons'
import { cn } from '@/lib/utils'

const NO_EXPANDED_CONTEXT: ReadonlySet<string> = new Set()

export function useDiffControls(patch?: string) {
  const handle = useRef<DiffNavigation | null>(null)
  const [available, setAvailable] = useState({ hasChanges: false, canFold: false })
  // Start folded on every surface. A new patch keeps the fold mode but
  // drops individual ranges expanded in the previous patch.
  const [context, setContext] = useState<{ patch?: string; expanded: ReadonlySet<string> } | null>(
    () => ({ patch, expanded: NO_EXPANDED_CONTEXT })
  )
  const expandedContext = context ? context.patch === patch ? context.expanded : NO_EXPANDED_CONTEXT : null
  const navigationRef = useCallback((navigation: DiffNavigation | null) => {
    handle.current = navigation
    const { hasChanges = false, canFold = false } = navigation ?? {}
    setAvailable(current => current.hasChanges === hasChanges && current.canFold === canFold ? current : { hasChanges, canFold })
  }, [])
  const onExpandContext = useCallback((id: string) => setContext(current => current ? {
    patch, expanded: new Set([...(current.patch === patch ? current.expanded : NO_EXPANDED_CONTEXT), id])
  } : null), [patch])
  return {
    body: { navigationRef, expandedContext, onExpandContext },
    available,
    folded: expandedContext !== null,
    toggleFold: () => setContext(current => current ? null : { patch, expanded: NO_EXPANDED_CONTEXT }),
    step: (direction: -1 | 1) => handle.current?.step(direction)
  }
}

export function DiffChangeButtons({ controls, className }: { controls: ReturnType<typeof useDiffControls>; className?: string }) {
  const { t } = useI18n()
  const { available, folded, step, toggleFold } = controls
  const foldLabel = t('diff.foldUnchanged')
  const FoldIcon = folded ? ChevronsUpDown : ChevronsDownUp
  return <div className={cn('flex shrink-0 items-center gap-0.5', className)}>
    {([-1, 1] as const).map(direction => {
      const Icon = direction < 0 ? ChevronUp : ChevronDown
      const label = t(direction < 0 ? 'diff.previousChange' : 'diff.nextChange')
      return <Tooltip key={direction} content={label}>
        <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={label}
          disabled={!available.hasChanges} onClick={() => step(direction)}><Icon aria-hidden className="size-3.5" /></Button>
      </Tooltip>
    })}
    <Tooltip content={foldLabel}>
      <Button type="button" variant="ghost" size="icon" className={cn('size-6', folded && available.canFold && 'bg-action-soft text-action-selected')}
        aria-label={foldLabel} aria-pressed={folded && available.canFold} disabled={!available.canFold} onClick={toggleFold}>
        <FoldIcon aria-hidden className="size-3.5" />
      </Button>
    </Tooltip>
  </div>
}

export function DiffLayoutButton({ layout, onChange, className }: {
  layout: DiffLayout
  onChange: (layout: DiffLayout) => void
  className?: string
}) {
  const { t } = useI18n()
  const split = layout === 'side-by-side'
  const Icon = split ? DiffSideBySide : DiffStacked
  return <Tooltip content={t(split ? 'diff.showStacked' : 'diff.showSideBySide')} wrapperClassName="shrink-0">
    <Button type="button" variant="ghost" size="icon" className={cn('size-7', className)} data-diff-layout-toggle
      aria-label={t('diff.sideBySide')} aria-pressed={split} onClick={() => onChange(split ? 'stacked' : 'side-by-side')}>
      <Icon aria-hidden className="size-4" />
    </Button>
  </Tooltip>
}

export function DiffWrapButton({ wrap, onChange, className }: {
  wrap: boolean; onChange: (wrap: boolean) => void; className?: string
}) {
  const { t } = useI18n()
  const label = t('files.wrap')
  return <Tooltip content={label} wrapperClassName="shrink-0">
    <Button type="button" variant="ghost" size="icon" className={cn('size-7', wrap && 'bg-action-soft text-action-selected', className)}
      aria-label={label} aria-pressed={wrap} onClick={() => onChange(!wrap)}>
      <WrapText aria-hidden className="size-4" />
    </Button>
  </Tooltip>
}
