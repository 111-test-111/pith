import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { useOverflowFade } from '@/lib/hooks/use-overflow-fade'
import { Ban, ChevronDown, ChevronRight, CircleCheck, CircleX, Folder, FolderOpen, LoaderCircle, type IconComponent } from '@/lib/icons'
import { cn } from '@/lib/utils'
import type { SessionSidebarSubagentDTO, SessionSummaryDTO, SubagentRunStatus } from '../../../../shared/types'
import { LabelTooltip, SESSION_ROW_TOOLTIP_DELAY } from './LabelTooltip'
import { SubagentAvatar } from './SubagentAvatar'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const AVATAR_LIMIT = 12
const TOOLTIP_CLASS = 'max-w-[min(20rem,calc(100vw-16px))] font-normal leading-ui [overflow-wrap:anywhere]'

export function useSidebarTimeFormat() {
  const { locale, t } = useI18n()
  // A single clock for the sidebar, not a timer per row.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE)
    return () => window.clearInterval(timer)
  }, [])
  const formatters = useMemo(() => {
    const duration = (unit: 'minute' | 'hour' | 'day') => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow' })
    return {
      minute: duration('minute'), hour: duration('hour'), day: duration('day'),
      short: new Intl.DateTimeFormat(locale, { month: '2-digit', day: '2-digit' }),
      older: new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric' }),
      full: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
    }
  }, [locale])
  return {
    short(time: Date): string {
      const age = Math.max(0, now - time.getTime())
      if (age < MINUTE) return t('sessionSidebar.justNow')
      if (age < HOUR) return formatters.minute.format(Math.floor(age / MINUTE))
      if (age < DAY) return formatters.hour.format(Math.floor(age / HOUR))
      if (age < 7 * DAY) return formatters.day.format(Math.floor(age / DAY))
      if (time.getFullYear() !== new Date(now).getFullYear()) return formatters.older.format(time)
      return locale === 'en' ? formatters.short.format(time) : formatters.short.format(time).replace('/', '-')
    },
    full: formatters.full.format
  }
}

export function SessionSidebarGroupLabel({ id, kind, count, children }: {
  id: string; kind: string; count: number; children: ReactElement
}) {
  const project = kind === 'project'
  // The top-level section headings — Pinned, Tasks, Projects — put their
  // disclosure arrow after the label, where it trails the word it folds.
  const trailingChevron = kind === 'chats' || kind === 'projects' || kind === 'pinned'
  const chevron = <ChevronRight aria-hidden="true" data-section-chevron={trailingChevron || undefined}
    className="size-3.5 shrink-0 transition-transform group-aria-expanded/resource:rotate-90 motion-reduce:transition-none" />
  return <>
    {!trailingChevron ? <span aria-hidden="true" data-session-gutter data-sidebar-group={id}>
      {project ? <>
        <Folder className="size-4 group-aria-expanded/resource:hidden" />
        <FolderOpen className="hidden size-4 group-aria-expanded/resource:block" />
      </> : chevron}
    </span> : null}
    <span data-session-group={kind} className={cn('flex min-w-0 flex-1 items-center', trailingChevron ? 'gap-1.5' : 'gap-2')}>
      {project ? <span className="min-w-0 flex-1">{children}</span> : children}
      {trailingChevron ? chevron : null}
      {project ? <span className="session-project-count shrink-0 text-caption font-normal tabular-nums text-muted-foreground">{count}</span> : null}
    </span>
  </>
}

export function SessionSidebarSessionLabel({ title, time, formatter, running, unread }: {
  title: string; time: Date; formatter: ReturnType<typeof useSidebarTimeFormat>; running: boolean; unread: boolean
}) {
  const { t } = useI18n()
  const { viewportRef, textRef } = useOverflowFade()
  return <span data-session-row className={cn('flex min-w-0 flex-1 items-center gap-2', unread && 'font-medium')}>
    {running || unread ? <span data-session-gutter>
      <span className="relative grid place-items-center">
        {running ? <span role="status" aria-label={t('sessionSidebar.runningStatus')} className="text-status-info"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /></span> : null}
        {unread ? <span role="img" data-session-unread aria-label={t('sessionSidebar.unread')}
          className={cn('size-1.5 rounded-full bg-action-fill', running && 'absolute -right-0.5 -top-0.5 ring-1 ring-surface-sidebar')} /> : null}
      </span>
    </span> : null}
    <span data-resource-label ref={viewportRef} className="session-row-title min-w-0 flex-1 overflow-hidden whitespace-nowrap">
      <span ref={textRef} className="inline-block w-max align-top">{title}</span>
    </span>
    <span className="session-row-time shrink-0 text-end text-caption font-normal tabular-nums text-muted-foreground">
      {Number.isFinite(time.getTime()) ? <time dateTime={time.toISOString()} aria-label={formatter.full(time)}>{formatter.short(time)}</time> : null}
    </span>
  </span>
}

export function SessionSidebarRowTooltip({ session, projectCount, title, time, disabled, children }: {
  title: string; disabled: boolean; children: ReactElement
} & ({ session: SessionSummaryDTO; time?: string; projectCount?: never } | { session?: never; time?: never; projectCount: number })) {
  const { t } = useI18n()
  const content = session ? <span className="block">
    <span data-session-title-tooltip className="line-clamp-6">{title}</span>
    <span data-session-details-tooltip className="mt-1 block text-caption text-muted-foreground">
      <span className="block">{t('sessionSidebar.messages', { count: session.messageCount })}{time ? ` · ${time}` : ''}</span>
      {!session.projectless ? <span className="line-clamp-2">{session.cwd}</span> : null}
    </span>
  </span> : <span className="block">
    <span data-session-group-tooltip className="block truncate">{title}</span>
    <span data-session-group-count className="mt-1 block text-caption text-muted-foreground">{t('sessionSidebar.projectCount', { count: projectCount })}</span>
  </span>
  return <LabelTooltip content={content} wrap side="right" align="start" delay={SESSION_ROW_TOOLTIP_DELAY} disabled={disabled}
    wrapperClassName={cn('block w-full min-w-0', !session && 'session-project-anchor')} className={TOOLTIP_CLASS}>{children}</LabelTooltip>
}

const STATUS_MARKS: Record<SubagentRunStatus, { Icon: IconComponent; tone: string }> = {
  running: { Icon: LoaderCircle, tone: 'text-status-info animate-spin' },
  completed: { Icon: CircleCheck, tone: 'text-status-success' },
  failed: { Icon: CircleX, tone: 'text-status-error' },
  aborted: { Icon: Ban, tone: 'text-muted-foreground' },
  interrupted: { Icon: Ban, tone: 'text-muted-foreground' }
}

export function SessionSidebarSubagentsLabel({ agents, countLabel, expanded, activePath, onOpen }: {
  agents: SessionSidebarSubagentDTO[]; countLabel: string; expanded: boolean; activePath: string | null; onOpen: (path: string) => void
}) {
  return <span data-session-subagents={expanded ? 'expanded' : 'collapsed'} className="flex min-w-0 flex-1 items-start gap-1.5">
    <span data-subagents-disclosure aria-hidden="true" className="session-subagents-disclosure grid w-3.5 shrink-0 place-items-center">
      <ChevronRight className={cn('size-3.5 transition-transform motion-reduce:transition-none', expanded && 'rotate-90')} />
    </span>
    {expanded ? <SubagentAvatars agents={agents} activePath={activePath} onOpen={onOpen} /> : <span data-subagents-content className="session-subagents-count flex min-w-0 items-center gap-1.5 leading-ui">
      <span className="truncate">{countLabel}</span>
      {agents.some(({ status }) => status === 'running') ? <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin text-status-info" /> : null}
    </span>}
  </span>
}

function SubagentAvatars({ agents, activePath, onOpen }: {
  agents: SessionSidebarSubagentDTO[]; activePath: string | null; onOpen: (path: string) => void
}) {
  const { t } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const ordered = useMemo(() => [...agents].sort((a, b) =>
    Number(b.status === 'running') - Number(a.status === 'running') || b.createdAt.localeCompare(a.createdAt) || a.path.localeCompare(b.path)
  ), [agents])
  const visible = showAll ? ordered : ordered.slice(0, AVATAR_LIMIT)
  const selected = !showAll && activePath ? ordered.find((agent) => agent.path === activePath) : undefined
  if (selected && !visible.includes(selected)) visible[visible.length - 1] = selected
  return <span data-subagents-content className="flex min-w-0 flex-1 flex-wrap items-center gap-x-0.5 gap-y-1"
    onKeyDown={(event) => event.stopPropagation()}>
    {visible.map((agent) => {
      const { Icon, tone } = STATUS_MARKS[agent.status]
      const label = `${agent.description} · ${t(`subagent.${agent.status}`)}`
      return <LabelTooltip key={agent.path} content={label} wrap side="right" delay={SESSION_ROW_TOOLTIP_DELAY} className={TOOLTIP_CLASS}>
        <Button variant="ghost" size="icon" className="size-6 shrink-0 aria-[current=true]:bg-interactive-hover" aria-label={label}
          aria-current={agent.path === activePath || undefined} data-sidebar-subagent={agent.path} onClick={(event) => { event.stopPropagation(); onOpen(agent.path) }}>
          <span className="relative grid size-6 place-items-center">
            <SubagentAvatar path={agent.path} className="size-4" />
            <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 rounded-full bg-surface-sidebar"><Icon className={cn('size-2.5', tone)} /></span>
          </span>
        </Button>
      </LabelTooltip>
    })}
    {ordered.length > AVATAR_LIMIT ? <Button variant="ghost" size="icon" className="show-more size-6 shrink-0" aria-expanded={showAll}
      aria-label={t(showAll ? 'sessionSidebar.fewerSubagents' : 'sessionSidebar.moreSubagents')}
      onClick={(event) => { event.stopPropagation(); setShowAll((value) => !value) }}>
      <ChevronDown aria-hidden="true" className={cn('size-3.5', showAll && 'rotate-180')} />
    </Button> : null}
  </span>
}
