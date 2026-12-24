import { useState } from 'react'
import { ArrowUpRight } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { Button } from '@/components/motion/button'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { useI18n } from '@/i18n'
import type { ContextUsageDTO } from '../../../../shared/types'

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}

function formatCost(cost: number, reported = false): string | null {
  if (!(cost > 0) && !(reported && cost === 0)) return null
  return `$${cost.toFixed(4)}`
}

export function ContextRing({ usage, onOpenContext, compact = false }: {
  usage: ContextUsageDTO | null
  onOpenContext?: () => void
  compact?: boolean
}) {
  const { t, locale } = useI18n()

  const [open, setOpen] = useState(false)
  if (!usage || !usage.contextWindow) return null

  const percent = usage.percent
  // A wider ring with a thinner band: the arc reads as a ring rather than a
  // heavy dot beside the other 14/16px composer controls.
  const radius = 6.6
  const circumference = 2 * Math.PI * radius
  const used = percent !== null ? Math.min(Math.max(percent, 0), 100) / 100 : 0
  // Tokens are an estimate; fall back to a percent-derived count when the SDK
  // cannot anchor one yet (e.g. right after compaction).
  const usedTokens =
    usage.tokens ?? (percent !== null ? Math.round((usage.contextWindow * percent) / 100) : null)
  const cost = formatCost(usage.sessionCost, usage.totalFromProvider)
  // One decimal: high-hit sessions sit near the ceiling and integer rounding
  // reports a misleading 100%.
  const cacheHit =
    usage.cacheHitRate !== null ? `${(usage.cacheHitRate * 100).toFixed(1)}%` : null

  return (
    <MorphPopover open={open} onOpenChange={setOpen}>
      <MorphPopoverTrigger>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('context.label')}
        >
          <svg width={16} height={16} viewBox="0 0 16 16" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
            <circle cx={8} cy={8} r={radius} fill="none" strokeWidth={2} className="stroke-muted-foreground/30" />
            {used > 0 ? (
              <circle
                cx={8}
                cy={8}
                r={radius}
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray={`${used * circumference} ${circumference}`}
                className="stroke-chart-messages transition-[stroke-dasharray] duration-500"
              />
            ) : null}
          </svg>
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent surface="panel" side="top" align="end" radius="var(--app-radius-card)"
        className={cn('max-w-[calc(100vw-2rem)] text-xs', compact ? 'w-max' : 'w-[20.5em]')}>
        <div className="px-3 py-3 text-left font-normal">
          <div className={cn('items-center gap-y-0.5', compact
            ? 'flex flex-wrap gap-x-3'
            : 'grid grid-cols-[1fr_auto] gap-x-1')}>
            {onOpenContext && (
              <Button type="button" variant="ghost" size="icon" className="order-last col-start-2 row-start-1 -my-1 -mr-1 size-7"
                aria-label={t('shortcuts.openContext')} title={t('shortcuts.openContext')}
                onClick={() => { setOpen(false); onOpenContext() }}>
                <ArrowUpRight className="size-4" />
              </Button>
            )}
            <p className={cn('col-start-1 row-start-1 tabular-nums text-foreground', !compact && 'text-sm font-medium')}>
              {percent !== null
                ? t('context.used', { percent: percent.toFixed(1) })
                : '—'}
            </p>
            <p className="col-span-2 tabular-nums text-muted-foreground">
              {usedTokens !== null
                ? t('context.tokens', {
                    used: '~' + usedTokens.toLocaleString(locale),
                    total: formatTokens(usage.contextWindow)
                  })
                : '—'}
            </p>
          </div>
          {compact ? null : <div className="mt-2.5 flex justify-between gap-3 border-t border-border pt-2.5">
            <div className="min-w-0">
              <p className="truncate text-muted-foreground">
                {t('context.cacheHitLabel')}
              </p>
              <p
                className={`mt-0.5 font-medium tabular-nums ${
                  cacheHit !== null && usage.cacheHitRate! >= 0.8
                    ? 'text-success-text'
                    : 'text-foreground'
                }`}
              >
                {cacheHit ?? '—'}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="truncate text-muted-foreground">
                {t('context.costLabel')}{cost && ` · ${t(usage.totalFromProvider ? 'billing.reported' : 'billing.estimated')}`}
              </p>
              <p className="mt-0.5 truncate font-medium tabular-nums text-foreground">
                {cost ?? '—'}
              </p>
            </div>
          </div>}
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  )
}
