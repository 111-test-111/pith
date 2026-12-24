import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { formatElapsed } from '@/lib/format'
import { ArrowUpRight, ChevronDown, Circle, Stop } from '@/lib/icons'
import { useSystemReducedMotion } from '@/lib/reduce-motion'
import { StatusRing, type StatusRingStatus } from '@/lib/status-ring'
import { cn } from '@/lib/utils'
import { LabelTooltip, SESSION_ROW_TOOLTIP_DELAY } from './LabelTooltip'
import { useToast } from './ToastProvider'

export interface PanelActivity {
  id: string
  title: string
  note?: string
  label: string
  status: StatusRingStatus | 'idle'
  agentSessionId?: string
  trailing?: string
  time?: number
  stop?: () => Promise<unknown>
  onOpen?: () => void
  actionLabel?: string
  content?: () => ReactNode
}

const Clock = createContext(0)

/** Even a fully expanded roster needs only one clock. Only time labels subscribe. */
export function ActivityClock({ interval, children }: { interval: number; children: ReactNode }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!interval) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(timer)
  }, [interval])
  return <Clock.Provider value={now}>{children}</Clock.Provider>
}

function ActivityTime({ time, running }: { time: number; running: boolean }) {
  const now = useContext(Clock)
  const { locale, t } = useI18n()
  const relative = useMemo(() => new Intl.RelativeTimeFormat(locale, { style: 'narrow' }), [locale])
  const seconds = Math.max(0, (now - time) / 1000)
  if (running) return formatElapsed(seconds)
  if (seconds < 60) return t('sessionSidebar.justNow')
  const [unit, size] = seconds < 3600 ? ['minute', 60] as const
    : seconds < 86400 ? ['hour', 3600] as const : ['day', 86400] as const
  return relative.format(-Math.floor(seconds / size), unit)
}

function StopActivity({ title, stop }: { title: string; stop: () => Promise<unknown> }) {
  const { t } = useI18n()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  const run = async () => {
    if (!confirm) { setConfirm(true); return }
    setConfirm(false)
    setPending(true)
    try { await stop() }
    catch { toast.error({ title: t('sessionPanel.stopFailed'), description: title }) }
    finally { setPending(false) }
  }
  return <Button variant="destructive" size={confirm || pending ? 'sm' : 'icon'} disabled={pending}
    data-activity-stop={confirm ? 'confirm' : 'ready'}
    aria-label={t(confirm ? 'sessionPanel.confirmStop' : 'sessionPanel.stop', { name: title })}
    className={cn('pointer-events-auto relative h-6 shrink-0 text-xs', confirm || pending ? 'px-1.5' : 'w-6 opacity-0 group-hover/activity:opacity-100 focus-visible:opacity-100')}
    onClick={run} onBlur={() => setConfirm(false)} onPointerLeave={() => setConfirm(false)}>
    {pending ? t('bashTask.stopping') : confirm ? t('subagent.stop') : <Stop className="size-3.5" />}
  </Button>
}

const tones: Record<StatusRingStatus, string> = {
  success: 'text-status-success',
  error: 'text-status-error',
  cancelled: 'text-status-warn',
  running: 'text-status-info'
}

function ActivityMark({ status }: Pick<PanelActivity, 'status'>) {
  const systemReduced = useSystemReducedMotion()
  return status === 'idle' ? <Circle className="size-4 shrink-0 text-status-idle" />
    : <StatusRing status={status} reduce={systemReduced} className={cn('size-4', tones[status])} />
}

export function TodoRow({ row }: { row: PanelActivity }) {
  return <li data-session-panel-row={row.id} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2 px-1.5 py-1 text-sm leading-5">
    <span role="img" aria-label={row.label} className="grid h-5 place-items-center"><ActivityMark status={row.status} /></span>
    <span className={cn('whitespace-pre-wrap wrap-anywhere', row.status === 'success' && 'text-muted-foreground line-through')}>{row.title}
      {row.note && row.note !== row.title && <span className="block text-xs text-muted-foreground">{row.note}</span>}
    </span>
  </li>
}

export function ActivityRow({ row, background }: { row: PanelActivity; background: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const { title, note, status, label, time, stop, onOpen, content } = row
  const running = status === 'running'
  const trailing = row.trailing ?? (time != null && Number.isFinite(time) ? <ActivityTime time={time} running={running} /> : null)
  const details = !background && <span className="flex flex-col gap-1">
    <span className="whitespace-pre-wrap font-medium">{title}</span>
    <span className="text-muted-foreground">{label}</span>
    {note && <span className="line-clamp-6 whitespace-pre-wrap">{note}</span>}
  </span>
  const trigger = <Button data-activity-trigger="" size="sm" variant="secondary"
    className="h-7 min-w-0 flex-1 justify-start gap-2 px-1.5 text-sm hover:bg-transparent active:bg-transparent after:absolute after:inset-0"
    data-subagent-open={row.agentSessionId} aria-expanded={content ? expanded : undefined}
    aria-label={[title, label, row.actionLabel].filter(Boolean).join(' · ')}
    onClick={onOpen ?? (() => setExpanded(!expanded))}>
    <ActivityMark status={status} />
    <span className="min-w-0 flex-1 truncate text-left">{title}</span>
    {!background && trailing && <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{trailing}</span>}
  </Button>
  return <div data-session-panel-row={row.id}>
    <div className="session-activity-row group/activity relative flex items-center rounded-control transition-colors hover:bg-interactive-hover has-focus-visible:bg-interactive-hover">
      {background ? trigger : <LabelTooltip side="left" delay={row.agentSessionId ? SESSION_ROW_TOOLTIP_DELAY : 500}
        content={details} className="max-h-[60vh] max-w-80 overflow-hidden whitespace-normal wrap-anywhere p-3"
        wrapperClassName="static min-w-0 flex-1">{trigger}</LabelTooltip>}
      {background ? <div className="pointer-events-none grid shrink-0 items-center justify-items-end text-muted-foreground">
        <span data-activity-time="" className="col-start-1 row-start-1 mr-1.5 text-caption tabular-nums group-hover/activity:invisible group-has-focus-visible/activity:invisible">{trailing}</span>
        <div className="col-start-1 row-start-1 flex items-center opacity-0 group-hover/activity:opacity-100 group-has-focus-visible/activity:opacity-100">
          {stop && <StopActivity title={title} stop={stop} />}
          <ChevronDown aria-hidden="true" className={cn('mx-1.5 size-4', expanded && 'rotate-180')} />
        </div>
      </div> : row.agentSessionId ? null : onOpen ? <ArrowUpRight className="pointer-events-none mx-1.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        : <ChevronDown aria-hidden="true" className={cn('pointer-events-none mx-1.5 size-4 shrink-0 text-muted-foreground opacity-0 group-hover/activity:opacity-100 group-focus-within/activity:opacity-100', expanded && 'rotate-180 opacity-100')} />}
    </div>
    {expanded && content && <div className="my-1.5 overflow-hidden rounded-item bg-muted/50 wrap-anywhere">{content()}</div>}
  </div>
}
