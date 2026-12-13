import { useEffect, useState, type ReactNode } from 'react'

import { AnimatedNumber } from '@/components/motion/animated-number'
import { Button } from '@/components/motion/button'
import { NumberTicker } from '@/components/motion/number-ticker'
import { ContextMeter } from '@/components/agents/context-meter'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { useI18n } from '@/i18n'
import type { ContextDetailDTO, ContextUsageDTO } from '../../../../shared/types'

/**
 * Placeholder a translated sentence marks, then has swapped for a live number
 * node. `t()` interpolates strings only, so the slot is written as a sentinel
 * and split back out — the sentence stays one i18n key, which keeps word order
 * (and `%` / `~` placement) the translator's call.
 */
const NUMBER_SLOT = '\u0000'

function fillSlot(template: string, node: ReactNode): ReactNode {
  const [before, after] = template.split(NUMBER_SLOT)
  return (
    <>
      {before}
      {node}
      {after ?? ''}
    </>
  )
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}

function formatCost(cost: number, reported = false): string | null {
  if (!(cost > 0) && !(reported && cost === 0)) return null
  return `$${cost.toFixed(4)}`
}

// Only mounted while the popover is open. Pi's captured request (or branch
// projection) is an independent estimate, never scaled to match live usage.
function Composition({ usage, sessionPath }: { usage: ContextUsageDTO; sessionPath: string | null }) {
  const { t, locale } = useI18n()
  const [detail, setDetail] = useState<Pick<ContextDetailDTO, 'breakdown' | 'request'> | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    void window.pi.contextDetail(sessionPath ?? undefined).then(({ breakdown, request }) => {
      if (current) {
        setDetail({ breakdown, request })
        setFailed(false)
      }
    }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [sessionPath, usage])

  // Keep the same rows from the first measurement. The top popover is
  // positioned by its height, so adding the list after IPC would shift it.
  const breakdown = failed ? null : detail?.breakdown
  const caption = failed ? 'contextDetail.error' : !detail ? 'contextDetail.breakdown'
    : detail.request ? 'context.requestEstimate' : 'context.sessionEstimate'
  return (
    <div className="mt-3" aria-busy={!failed && !detail}>
      <div className="mb-1.5 text-muted-foreground">{t(caption)}</div>
      <ContextMeter
        limit={usage.contextWindow}
        freeLabel={t('context.free')}
        formatTokens={n => n.toLocaleString(locale)}
        segments={[
          { key: 'other', label: t('contextDetail.breakdownOther'), tokens: breakdown?.other ?? null },
          { key: 'user', label: t('contextDetail.breakdownUser'), tokens: breakdown?.user ?? null },
          { key: 'assistant', label: t('contextDetail.breakdownAssistant'), tokens: breakdown?.assistant ?? null },
          { key: 'toolResults', label: t('contextDetail.breakdownTools'), tokens: breakdown?.toolResults ?? null }
        ]}
      />
    </div>
  )
}

export function ContextRing({ usage, sessionPath, compact = false }: {
  usage: ContextUsageDTO | null
  sessionPath: string | null
  compact?: boolean
}) {
  const { t } = useI18n()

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
    <MorphPopover>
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
                className="stroke-primary transition-[stroke-dasharray] duration-500"
              />
            ) : null}
          </svg>
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent side="top" align="end" radius="var(--app-radius-card)"
        className="w-[27.5em] max-w-[calc(100vw-2rem)] text-xs">
        <div className="px-3.5 py-3 text-left font-normal">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 whitespace-nowrap">
            <p className="text-sm font-medium tabular-nums text-foreground">
              {percent !== null
                ? fillSlot(
                    t('context.used', { percent: NUMBER_SLOT }),
                    <AnimatedNumber value={percent} format={(n) => n.toFixed(1)} duration={0.7} />
                  )
                : '—'}
            </p>
            <p className="tabular-nums text-muted-foreground">
              {usedTokens !== null
                ? fillSlot(
                    t('context.tokens', {
                      used: NUMBER_SLOT,
                      total: formatTokens(usage.contextWindow)
                    }),
                    <NumberTicker value={usedTokens} prefix="~" locale duration={0.7} />
                  )
                : '—'}
            </p>
          </div>
          <Composition usage={usage} sessionPath={sessionPath} />
          {compact ? null : <div className="mt-2.5 flex justify-between gap-3 border-t border-border pt-2.5">
            <div className="min-w-0">
              <p className="truncate text-muted-foreground">
                {t('context.cacheHitLabel')}
              </p>
              <p
                className={`mt-0.5 font-medium tabular-nums ${
                  cacheHit !== null && usage.cacheHitRate! >= 0.8
                    ? 'text-emerald-600 dark:text-emerald-400'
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
