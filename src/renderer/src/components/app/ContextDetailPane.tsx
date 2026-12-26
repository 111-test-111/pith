import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AlertCircle, ChevronRight } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import type { ContextBreakdownDTO, ContextCategoryDTO, ContextCategoryKind, ContextDetailDTO } from '../../../../shared/types'
import type { PiStore } from '@/state/pi-store'
import { FadeScroll } from './FadeScroll'
import { ContextMemorySection } from './ContextMemorySection'
import { SystemPromptSection } from './SystemPromptSection'

/** The chart palette is independent of the user's action colour. */
const BUCKETS: Array<{ key: keyof Omit<ContextBreakdownDTO, 'total'>; labelKey: MessageKey; dot: string; bar: string }> = [
  { key: 'user', labelKey: 'contextDetail.breakdownUser', dot: 'bg-chart-messages', bar: 'bg-chart-messages' },
  { key: 'assistant', labelKey: 'contextDetail.breakdownAssistant', dot: 'bg-chart-assistant', bar: 'bg-chart-assistant' },
  { key: 'toolResults', labelKey: 'contextDetail.breakdownTools', dot: 'bg-chart-tools', bar: 'bg-chart-tools' }
]

/** One label-over-value cell of the responsive statistics grid. */
function Stat({ label, value, emphasis = false, className }: { label: string; value: ReactNode; emphasis?: boolean; className?: string }) {
  return (
    <div data-context-stat={label} className={cn('flex min-w-0 flex-col', className)}>
      <p className={cn('text-xs', emphasis ? 'text-foreground/65' : 'text-muted-foreground')}>{label}</p>
      <p data-context-stat-value title={typeof value === 'string' ? value : undefined}
        className={cn('mt-0.5 wrap-anywhere text-sm tabular-nums text-foreground', emphasis && 'font-medium')}>
        {value}
      </p>
    </div>
  )
}

const CATEGORY_GROUPS: Array<{ key: string; labelKey: MessageKey; kinds: ContextCategoryKind[] }> = [
  { key: 'instructions', labelKey: 'contextDetail.instructions', kinds: ['system', 'projectFiles', 'skills', 'toolSchemas'] },
  { key: 'conversation', labelKey: 'contextDetail.conversation', kinds: ['userText', 'images', 'assistantText', 'thinking',
    'toolCalls', 'toolResults', 'summaries', 'extensions', 'bash', 'requestOnly', 'other'] }
]

/** Each category keeps its own expansion through polls and CSS-only resizing. */
function CategoryRow({ category, total }: { category: ContextCategoryDTO; total: number }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const label = t(`contextDetail.category.${category.kind}`)
  const expandable = category.items.length > 0 || category.omittedItems > 0
  const cells = <>
    <span className="flex min-w-0 items-center gap-1.5 text-foreground">
      {expandable ? <ChevronRight aria-hidden="true" className={cn('size-3 shrink-0 text-muted-foreground', open && 'rotate-90')} />
        : <span aria-hidden="true" className="size-3 shrink-0" />}
      <span className="min-w-0">{label}</span>
    </span>
    <span className="text-right tabular-nums text-foreground">~{formatCount(category.tokens, locale)}</span>
    <span className="text-right tabular-nums text-muted-foreground">{formatEstimatePercent(percentOf(category.tokens, total))}</span>
  </>
  const rowClass = 'context-category-row grid h-auto min-h-9 w-full gap-2 px-1 py-2 text-left text-xs font-normal'
  return (
    <div data-context-category={category.kind} role="listitem" className="min-w-0 border-b app-divider">
      {expandable ? (
        // Square hover fill by design: a category row is a table line, not a
        // control, so its hover fill spans the full row.
        <Button variant="ghost" size="sm" className={cn(rowClass, 'rounded-none')} aria-expanded={open} aria-controls={panelId}
          onClick={() => setOpen(value => !value)}>{cells}</Button>
      ) : <div className={rowClass}>{cells}</div>}
      {expandable ? (
        <AgentDisclosure id={panelId} open={open} data-context-category-items>
          <dl className="context-category-items mb-2 ml-2.5 border-l border-border pl-3">
            {category.items.map(item => (
              <div key={item.name} className="flex min-w-0 justify-between gap-3 py-1 text-xs text-muted-foreground">
                <dt className="min-w-0 truncate" title={item.name}>{item.name}</dt>
                <dd className="shrink-0 tabular-nums">~{formatCount(item.tokens, locale)}</dd>
              </div>
            ))}
          </dl>
          {category.omittedItems ? <p className="mb-2 pl-6 text-xs text-muted-foreground">{t('contextDetail.moreItems', { count: String(category.omittedItems) })}</p> : null}
        </AgentDisclosure>
      ) : null}
    </div>
  )
}

function CompositionCategories({ detail }: { detail: ContextDetailDTO }) {
  const { t } = useI18n()
  return (
    <div className="context-category-grid mt-4" data-context-categories>
      {CATEGORY_GROUPS.map(group => {
        const categories = group.kinds.flatMap(kind => detail.categories.filter(category => category.kind === kind))
        if (!categories.length) return null
        return (
          <section key={group.key} data-context-category-group={group.key} className="min-w-0">
            <div className="context-category-row grid items-end gap-2 border-b border-border px-1 pb-2 text-xs text-muted-foreground">
              <h3 className="font-medium text-foreground">{t(group.labelKey)}</h3>
              <span className="text-right">{t('contextDetail.categoryTokens')}</span>
              <span className="text-right">{t('contextDetail.categoryShare')}</span>
            </div>
            <div role="list">
              {categories.map(category => <CategoryRow key={category.kind} category={category} total={detail.breakdown.total} />)}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function EstimateNotes({ request }: { request: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <div className="mt-3">
      <Button variant="ghost" size="sm" className="group h-auto min-h-8 justify-start px-1 py-1.5 font-normal hover:bg-transparent active:bg-transparent"
        aria-expanded={open} aria-controls={panelId} data-context-estimate-toggle onClick={() => setOpen(value => !value)}>
        <ChevronRight aria-hidden="true" className={cn('size-3 shrink-0 group-hover:text-foreground', open && 'rotate-90')} />
        {t('contextDetail.estimateDetails')}
      </Button>
      <AgentDisclosure id={panelId} open={open} data-context-estimate-notes>
        <div className="space-y-1 pt-2 text-xs leading-ui text-muted-foreground">
          <p>{t(request ? 'contextDetail.requestNote' : 'contextDetail.projectionNote')}</p>
          <p>{t('contextDetail.breakdownNote')}</p>
        </div>
      </AgentDisclosure>
    </div>
  )
}

/** The grid cannot show a number it does not have; `—` keeps the row present so
 * the pane does not reflow as fields become known. */
const NONE = '—'

/** Exact, locale-grouped counts: this pane is where a reader comes for the real
 * number, so nothing here is abbreviated to `53.5k`. */
function formatCount(n: number, locale: string): string {
  return n.toLocaleString(locale)
}

/** One decimal — all an estimated percentage can honestly carry. */
function formatEstimatePercent(percent: number): string {
  return `${percent.toFixed(1)}%`
}

/** Two decimals: the cache hit rate is a ratio of two provider-reported
 * integers, so the second decimal is real information, not noise. */
function formatRate(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`
}

/** Cost at the precision the provider priced it: two decimals for ordinary
 * amounts, and up to six for a session that has spent a fraction of a cent
 * (`$0.00` for money that was really spent would be worse than noise). `Intl`
 * also gets the currency's own placement right per locale (`US$` in zh-CN). */
function formatCost(cost: number, locale: string): string {
  const small = cost !== 0 && Math.abs(cost) < 0.01
  return cost.toLocaleString(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: small ? 4 : 2,
    maximumFractionDigits: small ? 6 : 4
  })
}

function percentOf(value: number, total: number): number {
  return total > 0 ? (value / total) * 100 : 0
}

/** Scope pending reads, errors and disclosure state to the selected chat. */
export function ContextDetailPane({ store }: { store: PiStore }) {
  const sessionPath = useSyncExternalStore(store.subscribe, () => store.getShell().sessionPath)
  const sessionId = useSyncExternalStore(store.subscribe, () => store.getShell().sessionId)
  const sessionKey = sessionPath ?? sessionId
  return sessionKey ? <SessionContext key={sessionKey} store={store} sessionPath={sessionPath} /> : null
}

function SessionContext({ store, sessionPath }: { store: PiStore; sessionPath: string | null }) {
  const { t } = useI18n()
  const ringUsage = useSyncExternalStore(store.subscribe, () => store.getShell().contextUsage)
  const isStreaming = useSyncExternalStore(store.subscribe, () => store.getShell().isStreaming)
  const [detail, setDetail] = useState<ContextDetailDTO | null>(null)
  const [failed, setFailed] = useState(false)
  // Load generations: an overlapping refresh must not be overwritten by the
  // answer to an older request.
  const generation = useRef(0)

  const load = useCallback(async () => {
    const id = ++generation.current
    try {
      const next = await window.pi.contextDetail(sessionPath ?? undefined)
      if (id !== generation.current) return
      setDetail(next)
      setFailed(false)
    } catch {
      if (id === generation.current) setFailed(true)
    }
  }, [sessionPath])

  // Mount, session switch, and every ring update. The turn boundary is included
  // on top because the counts and totals move there even when the ring's own
  // payload happens to be unchanged.
  useEffect(() => {
    void load()
  }, [load, ringUsage, isStreaming])

  // A warm decision may stop without a usage receipt. Refresh at that
  // deadline only while this chat is visible, then follow an in-flight call.
  useEffect(() => {
    const live = detail?.warming?.live
    if (!live || live.state === 'inactive' || detail?.sessionPath !== sessionPath || failed) return
    const wait = live.nextWarmAt ? Math.max(1000, live.nextWarmAt - Date.now() + 250) : 2000
    const timer = window.setTimeout(() => void load(), Math.min(wait, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [detail, sessionPath, failed, load])

  return (
    <div data-context-pane data-context-session={sessionPath ?? undefined} className="sidebar-pane-container h-full min-h-0 min-w-0">
      <FadeScroll className="h-full px-4 pt-2 pb-4" contentClassName="pr-0 text-xs wrap-anywhere">
        <SystemPromptSection sessionPath={sessionPath ?? undefined} revision={ringUsage?.revision} />
        <ContextMemorySection sessionPath={sessionPath ?? undefined}
          revision={ringUsage?.revision} branchRevision={ringUsage?.branchRevision} />

        {failed && (
          <div role="alert" data-context-error className="mt-2 flex items-center justify-between gap-2 rounded-item border border-status-error/40 bg-status-error/5 px-2.5 py-1.5">
            <span className="flex items-center gap-1.5 text-xs text-error-text">
              <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
              {t('contextDetail.error')}
            </span>
            <Button variant="ghost" size="sm" onClick={() => void load()}>
              {t('contextDetail.retry')}
            </Button>
          </div>
        )}

        {detail && <ContextStatistics detail={detail} />}
      </FadeScroll>
    </div>
  )
}

function CacheWarming({ warming }: { warming: ContextDetailDTO['warming'] }) {
  const { t, locale } = useI18n()
  const { live, calls, cost, totalFromProvider } = warming
  const bill = cost === null ? NONE : calls === 0 ? formatCost(cost, locale)
    : `${formatCost(cost, locale)} · ${t(totalFromProvider ? 'billing.reported' : 'billing.estimated')}`
  return (
    <section className="context-section" data-context-section="warming">
      <h2 className="text-sm font-medium text-foreground">{t('contextDetail.warming')}</h2>
      <div className="pane-stat-grid context-request-grid mt-3">
        <Stat label={t('contextDetail.warmMode')} value={live ? t(`contextDetail.warmMode.${live.mode}`) : NONE} />
        <Stat label={t('contextDetail.warmStatus')} value={live ? t(`contextDetail.warmState.${live.state}`) : NONE} />
        <Stat label={t('contextDetail.warmCalls')} value={formatCount(calls, locale)} />
        <Stat label={t('contextDetail.warmBill')} value={bill} />
        {live?.nextWarmAt !== undefined && <Stat label={t('contextDetail.warmNext')} value={formatStamp(live.nextWarmAt, locale)} />}
        {live?.estimatedCost !== undefined && <Stat label={t('contextDetail.warmEstimate')} value={formatCost(live.estimatedCost, locale)} />}
        {live?.expectedSavings !== undefined && <Stat label={t('contextDetail.warmSavings')} value={formatCost(live.expectedSavings, locale)} />}
      </div>
      {live?.reason && <p className="mt-2 text-xs leading-ui text-muted-foreground">{t(`contextDetail.warmReason.${live.reason}`)}</p>}
      {(calls > 0 || (live && live.state !== 'inactive')) && (
        <p className="mt-2 text-xs leading-ui text-muted-foreground">{t('contextDetail.warmNote')}</p>
      )}
    </section>
  )
}

/** Keep both rows on the same tracks. Only the four live measurements
 * determine when to fold, so long model IDs can wrap within their column. */
function CurrentContext({ detail }: { detail: ContextDetailDTO }) {
  const { t, locale } = useI18n()
  const { usage, compaction } = detail
  const grid = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = grid.current!
    const cells = [...root.querySelectorAll<HTMLElement>('[data-context-current] [data-context-stat]')]
    const fit = () => {
      const gap = parseFloat(getComputedStyle(root).columnGap)
      const required = cells.reduce((width, cell) => width + cell.getBoundingClientRect().width, gap * (cells.length - 1))
      root.toggleAttribute('data-compact', required > root.getBoundingClientRect().width)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(root)
    for (const cell of cells) observer.observe(cell)
    fit()
    return () => observer.disconnect()
  }, [])

  return (
    <section className="context-section" data-context-section="current">
      <h2 className="text-sm font-medium text-foreground">{t('contextDetail.current')}</h2>
      <div ref={grid} className="context-current-grid mt-3">
        <div data-context-current>
          <Stat emphasis label={t('contextDetail.usage')} value={usage.percent !== null ? formatEstimatePercent(usage.percent) : NONE} />
          <Stat emphasis label={t('contextDetail.contextTokens')} value={usage.tokens !== null ? `~${formatCount(usage.tokens, locale)}` : NONE} />
          <Stat emphasis label={t('contextDetail.contextLimit')} value={usage.contextWindow > 0 ? formatCount(usage.contextWindow, locale) : NONE} />
          <Stat emphasis label={t('contextDetail.cacheHitLabel')} value={usage.cacheHitRate !== null ? formatRate(usage.cacheHitRate) : NONE} />
        </div>
        <div data-context-config>
          <Stat label={t('contextDetail.provider')} value={detail.provider ?? NONE} />
          <Stat label={t('contextDetail.model')} value={detail.model ?? NONE} />
          <Stat label={t('contextDetail.thinking')} value={detail.thinkingLevel ?? NONE} />
          <Stat label={t('contextDetail.compactThreshold')} value={!compaction ? NONE
            : compaction.enabled ? formatCount(compaction.threshold, locale) : t('contextDetail.compactDisabled')} />
        </div>
      </div>
      {compaction?.enabled && <p data-context-compaction className="mt-3 text-xs leading-ui text-muted-foreground">
        {t('contextDetail.compactPolicy', { recent: formatCount(compaction.keepRecentTokens, locale) })}
      </p>}
    </section>
  )
}

function ContextStatistics({ detail }: { detail: ContextDetailDTO }) {
  const { t, locale } = useI18n()
  const { usage, breakdown } = detail
  const reasoning = detail.tokens.reasoning

  return (
    <>
      <CurrentContext detail={detail} />

      <section className="context-section" data-context-section="composition">
        <h2 className="text-sm font-medium text-foreground">{t('contextDetail.breakdown')}</h2>
        <div className="pane-stat-grid context-source-grid mt-3" data-context-source>
          <Stat label={t('contextDetail.source')} value={t(detail.request ? 'contextDetail.sourceRequest' : 'contextDetail.sourceProjection')} />
          <Stat emphasis label={t('contextDetail.estimatedTotal')} value={`~${formatCount(breakdown.total, locale)}`} />
        </div>
        <div data-context-breakdown className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-muted">
          {BUCKETS.map((bucket) => (
            <span
              key={bucket.key}
              data-context-segment={bucket.key}
              className={bucket.bar}
              style={{ width: `${percentOf(breakdown[bucket.key], breakdown.total)}%` }}
            />
          ))}
          <span
            data-context-segment="other"
            className="bg-chart-other"
            style={{ width: `${percentOf(breakdown.other, breakdown.total)}%` }}
          />
        </div>
        <ul data-context-legend className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {[...BUCKETS, { key: 'other' as const, labelKey: 'contextDetail.breakdownOther' as MessageKey, dot: 'bg-chart-other', bar: '' }].map((bucket) => (
            <li key={bucket.key} className="flex flex-auto items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden="true" className={cn('size-2 rounded-full', bucket.dot)} />
              <span className="text-xs text-muted-foreground">{t(bucket.labelKey)}</span>
              <span className="shrink-0 text-xs tabular-nums text-foreground">
                {formatEstimatePercent(percentOf(breakdown[bucket.key], breakdown.total))}
              </span>
            </li>
          ))}
        </ul>
        <CompositionCategories detail={detail} />
        <EstimateNotes request={!!detail.request} />
      </section>

      {detail.request ? (
        <section className="context-section" data-context-section="request">
          <h2 className="text-sm font-medium text-foreground">{t('contextDetail.request')}</h2>
          <div className="pane-stat-grid context-request-grid mt-3" data-context-request>
            <Stat label={t('contextDetail.capturedAt')} value={formatStamp(detail.request.startedAt, locale)} />
            <Stat label={t('contextDetail.requestModel')} value={`${detail.request.provider} / ${detail.request.model}`} />
            <Stat label={t('contextDetail.requestId')} value={detail.request.id} />
            <Stat label={t('contextDetail.reportedInput')} value={detail.request.inputTokens === null ? NONE : formatCount(detail.request.inputTokens, locale)} />
            <Stat label={t('contextDetail.estimateDifference')} value={detail.request.inputTokens === null ? NONE
              : `${breakdown.total > detail.request.inputTokens ? '+' : ''}${formatCount(breakdown.total - detail.request.inputTokens, locale)}`} />
            <Stat label={t('contextDetail.payloadObserved')} value={t(detail.request.payloadCaptured ? 'contextDetail.observed' : 'contextDetail.unavailable')} />
            {detail.request.prefix && (
              <>
                <Stat label={t('contextDetail.prefixLabel')} value={t(`contextDetail.prefix.${detail.request.prefix.status}`)} />
                <Stat label={t('contextDetail.prefixMatched')} value={detail.request.prefix.previous
                  ? `${formatCount(detail.request.prefix.matched, locale)} / ${formatCount(detail.request.prefix.previous, locale)}` : NONE} />
                <Stat label={t('contextDetail.requestRate')} value={detail.request.cache && detail.request.inputTokens
                  ? formatRate(detail.request.cache.read / detail.request.inputTokens) : NONE} />
              </>
            )}
            {detail.request.cache && (
              <>
                <Stat label={t('contextDetail.freshInput')} value={formatCount(detail.request.cache.input, locale)} />
                <Stat label={t('contextDetail.cacheRead')} value={formatCount(detail.request.cache.read, locale)} />
                <Stat label={t('contextDetail.cacheWrite')} value={formatCount(detail.request.cache.write, locale)} />
              </>
            )}
          </div>
          {(detail.request.evidence || !!detail.request.shortenedEstimate) && (
            <div className="mt-3" data-context-evidence>
              <h3 className="text-xs font-medium text-foreground">{t('contextDetail.evidence')}</h3>
              <div className="pane-stat-grid context-request-grid mt-2">
                <Stat label={t('contextDetail.shortened')} value={formatCount(detail.request.shortenedEstimate ?? 0, locale)} />
                {detail.request.evidence && <>
                  <Stat label={t('contextDetail.inserted')} value={formatCount(detail.request.evidence.insertedEstimate, locale)} />
                  <Stat label={t('contextDetail.sources')} value={formatCount(detail.request.evidence.sources, locale)} />
                  <Stat label={t('contextDetail.recalled')} value={formatCount(detail.request.evidence.autoLines, locale)} />
                  <Stat label={t('contextDetail.historyHits')} value={`${detail.request.evidence.hits} / ${detail.request.evidence.searches}`} />
                  {detail.request.evidence.automatic && (
                    <Stat label={t('contextDetail.automatic')} value={t(`contextDetail.automatic.${detail.request.evidence.automatic}`)} />
                  )}
                  <Stat label={t('contextDetail.reusedQueries')} value={formatCount(detail.request.evidence.reusedQueries ?? 0, locale)} />
                  <Stat label={t('contextDetail.duplicateLines')} value={formatCount(detail.request.evidence.duplicateLines ?? 0, locale)} />
                  <Stat label={t('contextDetail.lookupTime')} value={`${formatCount(detail.request.evidence.lookupMs, locale)} ms`} />
                </>}
              </div>
              <p className="mt-2 text-xs leading-ui text-muted-foreground">{t('contextDetail.evidenceNote')}</p>
            </div>
          )}
          {detail.request.prefix && <p className="mt-2 text-xs leading-ui text-muted-foreground">{t('contextDetail.prefixNote')}</p>}
        </section>
      ) : null}

      {detail.warming && <CacheWarming warming={detail.warming} />}

      <section className="context-section" data-context-section="session">
        <h2 className="text-sm font-medium text-foreground">{t('contextDetail.session')}</h2>
        <p data-context-note className="mt-1 text-xs leading-ui text-muted-foreground">{t('contextDetail.cumulativeNote')}</p>
        <div className="context-session-groups mt-4">
          <section className="min-w-0" data-context-section="billing">
            <h3 className="text-xs font-medium text-foreground">{t('contextDetail.billing')}</h3>
            <div data-context-billing className="pane-stat-grid context-session-grid mt-3">
              <Stat label={t('contextDetail.billedTokens')} value={formatCount(detail.tokens.total, locale)} />
              <Stat label={t('contextDetail.cost')} value={`${formatCost(detail.cost, locale)} · ${t(detail.totalFromProvider ? 'billing.reported' : 'billing.estimated')}`} />
              <Stat label={t('contextDetail.inputTokens')} value={formatCount(detail.tokens.input, locale)} />
              <Stat label={t('contextDetail.outputTokens')} value={formatCount(detail.tokens.output, locale)} />
              <Stat label={t('contextDetail.reasoningTokens')} value={reasoning !== null ? formatCount(reasoning, locale) : NONE} />
              <Stat label={t('contextDetail.imageOutput')} value={detail.tokens.imageOutput != null ? formatCount(detail.tokens.imageOutput, locale) : NONE} />
              <Stat label={t('contextDetail.cacheHitLabel')} value={usage.cacheHitRate !== null ? formatRate(usage.cacheHitRate) : NONE} />
              <Stat label={t('contextDetail.cachedTokens')} value={`${formatCount(detail.tokens.cacheRead, locale)} / ${formatCount(detail.tokens.cacheWrite, locale)}`} />
            </div>
          </section>
          <section className="min-w-0" data-context-section="activity">
            <h3 className="text-xs font-medium text-foreground">{t('contextDetail.activity')}</h3>
            <div data-context-activity className="pane-stat-grid context-session-grid mt-3">
              <Stat className="col-span-full" label={t('contextDetail.messages')} value={formatCount(detail.totalMessages, locale)} />
              <Stat label={t('contextDetail.userMessages')} value={formatCount(detail.userMessages, locale)} />
              <Stat label={t('contextDetail.assistantMessages')} value={formatCount(detail.assistantMessages, locale)} />
              <Stat label={t('contextDetail.toolCalls')} value={formatCount(detail.toolCalls, locale)} />
              <Stat label={t('contextDetail.toolResults')} value={formatCount(detail.toolResults, locale)} />
              <Stat label={t('contextDetail.createdAt')} value={detail.createdAt !== null ? formatStamp(detail.createdAt, locale) : NONE} />
              <Stat label={t('contextDetail.lastActivity')} value={detail.lastActivity !== null ? formatStamp(detail.lastActivity, locale) : NONE} />
            </div>
          </section>
        </div>
      </section>
    </>
  )
}

/** Absolute session timestamps at minute precision — the pane answers "when",
 * not "how long ago", and a relative label would go stale under a pane that
 * re-reads on every ring update. */
function formatStamp(timestamp: number, locale: string): string {
  return new Date(timestamp).toLocaleString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}
