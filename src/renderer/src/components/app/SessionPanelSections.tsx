import { useState, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import type { WorkspacePaneSession } from '@/state/workspace-panes'
import { useI18n } from '@/i18n'
import { bashTaskLive, bashTaskStatus } from '@/lib/bash-tasks'
import { ChevronDown, ChevronRight, ChevronUp, CircleHelp, ListChecks, Subagent, Target, Terminal, type IconComponent } from '@/lib/icons'
import { askUserRecordKind, type AskUserRecordDTO } from '../../../../shared/ask-user'
import type { GoalSnapshotDTO } from '../../../../shared/goal'
import type { BashTaskDTO, SubagentRunDTO, TodoItemDTO } from '../../../../shared/types'
import { AskUserResultCard } from './AskUserPanel'
import { ASK_USER_KIND_LABEL, ASK_USER_KIND_STATUS, askUserRecordDetails } from './AskUserRecordList'
import { BashCommandHeader, BashOutput } from './BashTaskView'
import { SessionPanelEnvironment } from './SessionPanelEnvironment'
import { ActivityClock, ActivityRow, TodoRow, type PanelActivity } from './SessionPanelActivity'

type SectionId = 'goal' | 'todo' | 'agents' | 'bash' | 'ask'
type Section = {
  id: SectionId
  label: string
  icon: IconComponent
  running: number
  completed?: number
  rows: PanelActivity[]
}

export interface ActivityProps {
  items?: readonly TodoItemDTO[]
  working?: boolean
  retained?: boolean
  subagents?: readonly SubagentRunDTO[]
  tasks?: readonly BashTaskDTO[]
  records?: readonly AskUserRecordDTO[]
  goal?: GoalSnapshotDTO | null
  onOpenSession?: (path: string) => void
  onOpenGoal?: () => void
}

export function useActivitySections({
  goal, items = [], working, retained, subagents = [], tasks = [], records = [], onOpenSession, onOpenGoal
}: ActivityProps, dismiss: () => void): Section[] {
  const { t } = useI18n()
  const sections: Section[] = []
  if (goal) {
    const running = goal.executing || goal.status === 'verifying'
    const label = t(`goal.status.${goal.status}`)
    sections.push({
      id: 'goal', label: t('goal.title'), icon: Target, running: Number(running),
      rows: [{
        id: goal.id, title: goal.objective, label, trailing: label,
        status: running ? 'running' : goal.status === 'completed' ? 'success' : goal.status === 'cancelled' ? 'cancelled' : 'idle',
        onOpen: () => { dismiss(); onOpenGoal?.() }
      }]
    })
  }
  if (subagents.length) {
    sections.push({
      id: 'agents', label: t('taskPanel.agents'), icon: Subagent, running: subagents.filter(run => run.status === 'running').length,
      rows: subagents.map(run => ({
        id: run.runId, agentSessionId: run.sessionId, title: run.description, label: t(`subagent.${run.status}`),
        status: run.status === 'running' ? 'running' : run.status === 'completed' ? 'success' : run.status === 'failed' ? 'error' : 'cancelled',
        note: [run.profile, run.model, run.tokens != null && t('subagent.tokens', { count: run.tokens }), run.error].filter(Boolean).join(' · '),
        time: Date.parse(run.completedAt ?? run.createdAt),
        actionLabel: t('subagent.openSession'),
        onOpen: onOpenSession && (() => { dismiss(); onOpenSession(run.sessionPath) })
      }))
    })
  }
  if (items.length) {
    const running = working ? items.filter(item => item.status === 'in_progress').length : 0
    sections.push({
      id: 'todo', label: t('todo.title'), icon: ListChecks, running,
      completed: items.filter(item => item.status === 'completed').length,
      rows: items.map(item => {
        const started = item.status === 'in_progress'
        const paused = started && !working && !retained
        const label = t(paused ? 'todo.paused' : `todo.${item.status}`)
        return {
          id: item.id, title: item.content, note: started && working ? item.activeForm : undefined,
          label,
          status: started && working ? 'running' : item.status === 'completed' ? 'success' : item.status === 'cancelled' ? 'cancelled' : 'idle',
        }
      })
    })
  }
  if (tasks.length) {
    sections.push({
      id: 'bash', label: t('taskPanel.background'), icon: Terminal, running: tasks.filter(bashTaskLive).length,
      rows: tasks.map(task => ({
        id: task.id, title: task.description || task.command,
        label: t(`bashTask.${task.status}`), status: bashTaskStatus(task), time: task.endedAt ?? task.startedAt,
        trailing: task.status === 'stopping' ? t('bashTask.stopping') : undefined,
        stop: task.status === 'running' ? () => window.pi.stopBashTask({ sessionPath: task.sessionPath, taskId: task.id }) : undefined,
        content: () => <>
          <BashCommandHeader command={task.command} />
          <div className="border-t border-border px-3 py-2"><BashOutput task={task} compact /></div>
        </>
      }))
    })
  }
  if (records.length) {
    sections.push({
      id: 'ask', label: t('askUser.recordsTitle'), icon: CircleHelp, running: records.filter(record => record.status === 'pending').length,
      rows: records.map(record => {
        const kind = askUserRecordKind(record)
        return {
          id: record.toolCallId, title: record.questions[0]?.question ?? '', label: t(ASK_USER_KIND_LABEL[kind]),
          status: ASK_USER_KIND_STATUS[kind], time: record.at,
          content: () => <div className="p-2"><AskUserResultCard details={askUserRecordDetails(record)} /></div>
        }
      })
    })
  }
  for (const section of sections) {
    // The author's checklist order has meaning. Other lists surface active work first.
    if (section.id !== 'todo') section.rows.sort((a, b) =>
      Number(b.status === 'running') - Number(a.status === 'running') || (b.time ?? 0) - (a.time ?? 0))
  }
  return sections
}

// A long list earns a fold only if the control saves at least one full row.
// Count only expanded sections, keep running rows first, and prefer folding
// the lower section on ties. An explicit expansion affects just that list.
function foldLimits(sections: Section[], collapsed: Set<string>) {
  const shown = sections.filter(section => section.id !== 'todo' && !collapsed.has(section.id))
  let total = shown.reduce((sum, section) => sum + section.rows.length, 0)
  const limits = new Map<SectionId, number>()
  const candidates = shown.reverse().map(({ id, rows, running }) => ({
    id, count: rows.length, keep: Math.min(4, running)
  })).filter(({ count, keep }) => count - keep >= 2).sort((a, b) => (a.count - a.keep) - (b.count - b.keep))
  for (const { id, count, keep } of candidates) {
    if (total <= 10) break
    limits.set(id, keep)
    total -= count - keep
  }
  return limits
}

export function PanelSections({ cwd, sections, scope, dismiss }: {
  cwd: string | null
  sections: Section[]
  scope: WorkspacePaneSession
  dismiss: () => void
}) {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const [expanded, setExpanded] = useState(new Set<string>())
  const limits = foldLimits(sections, collapsed)
  const timed = sections.filter(section => !collapsed.has(section.id) && section.rows.some(row => row.time !== undefined))
  const interval = timed.some(section => section.running) ? 1000 : timed.length ? 60_000 : 0
  const toggle = (current: Set<string>, id: string) => {
    const next = new Set(current)
    if (!next.delete(id)) next.add(id)
    return next
  }
  function sectionView(id: SectionId | 'environment', label: string, body: ReactNode, section?: Section) {
    const folded = collapsed.has(id)
    return <section key={id} data-session-panel-section={id}
      className="py-1.5 not-first:border-t not-first:border-border/60">
      <Button variant="ghost" size="sm" className="group/head h-auto min-h-7 w-full min-w-0 justify-start gap-1.5 px-1.5 py-0 font-medium hover:bg-transparent active:bg-transparent"
        aria-label={label} aria-description={section?.completed != null ? t('todo.progress', { done: section.completed, total: section.rows.length }) : undefined}
        aria-expanded={!folded} onClick={() => setCollapsed(toggle(collapsed, id))}>
        {label}
        {section?.completed != null && <span className="font-normal tabular-nums">{section.completed}/{section.rows.length}</span>}
        {section && id !== 'goal' && id !== 'todo' && <span className="min-w-4 rounded-capsule bg-muted px-1 text-caption leading-4 tabular-nums">{section.rows.length}</span>}
        {folded ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5 opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100" />}
      </Button>
      {!folded && body}
    </section>
  }
  return <ActivityClock interval={interval}>
    {sectionView('environment', t('sessionPanel.environment'), <SessionPanelEnvironment key={cwd} cwd={cwd}
      scope={scope} dismiss={dismiss} active={sections.some(section => section.running > 0)} />)}
    {sections.map(section => {
      const { id, label, rows } = section
      if (id === 'todo') return sectionView(id, label, <ul>
        {rows.map(row => <TodoRow key={row.id} row={row} />)}
      </ul>, section)
      const limit = limits.get(id)
      const all = expanded.has(id)
      const Chevron = all ? ChevronUp : ChevronDown
      return sectionView(id, label, <>
        {(limit === undefined || all ? rows : rows.slice(0, limit)).map(row => <ActivityRow key={row.id} row={row} background={id === 'bash'} />)}
        {limit !== undefined && <Button variant="ghost" size="sm" className="show-more h-7 w-full justify-start gap-2 px-1.5"
          aria-expanded={all} onClick={() => setExpanded(toggle(expanded, id))}>
          <Chevron className="size-4" />{t(all ? 'tool.filesShowLess' : 'tool.filesShowMore')}
        </Button>}
      </>, section)
    })}
  </ActivityClock>
}
