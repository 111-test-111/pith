import { useBashTasks, bashTaskStatus } from '@/lib/bash-tasks'
import { Fragment, memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { AgentActivity } from '@/components/agents/agent-activity'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import { DURATION, EASE_OUT } from '@/lib/ease'
import { useReduceMotion } from '@/lib/reduce-motion'
import { useI18n } from '@/i18n'
import type { ToolCallContent, ToolResultMsg } from '../../../../shared/types'
import type { ToolRun } from '@/state/pi-store'
import type { ToolCategory } from '@/lib/tool-categories'
import { ToolCallView, statusOf } from './ToolCallView'

export interface ToolGroupViewProps {
  category: ToolCategory
  /** Adjacent same-category calls, in the model's output order. */
  calls: ToolCallContent[]
  toolResults: Map<string, ToolResultMsg>
  toolRuns: Record<string, ToolRun>
  /** Session working directory, forwarded to each row's file label. */
  cwd?: string | null
}

/**
 * One run of adjacent same-category tool calls, folded into a single trigger
 * row. Collapsed by default (per the grouping spec); expanding reveals every
 * call as its normal `ToolCallView` row, indented under the group icon.
 *
 * The trigger is deliberately status-free while the run is live; once every
 * call has settled it appends a compact tally (`· 3 completed, 0 failed`), so a
 * finished group reports its outcome without a second glyph competing with the
 * rows' own check/x.
 */
export const ToolGroupView = memo(function ToolGroupView({
  category,
  calls,
  toolResults,
  toolRuns,
  cwd
}: ToolGroupViewProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const contentId = useId()
  const Icon = category.icon

  const names = useMemo(() => {
    const seen = new Set<string>()
    for (const call of calls) seen.add(call.name)
    return [...seen].join(' · ')
  }, [calls])

  const tasks = useBashTasks()
  const statuses = calls.map((call) => {
    const task = call.name === 'bash' ? tasks.slice().reverse().find((item) => item.toolCallId === call.id) : undefined
    const saved = toolResults.get(call.id)?.details?.bashTask
    if (call.name === 'bash' && !task && saved?.background && (saved.status === 'running' || saved.status === 'stopping')) return 'unavailable'
    return task?.background ? bashTaskStatus(task) : statusOf(toolResults.get(call.id), toolRuns[call.id])
  })
  const settled = statuses.every((status) => status !== 'running')
  const completed = statuses.filter((status) => status === 'success').length
  const failed = statuses.filter((status) => status === 'error').length
  const cancelled = statuses.filter((status) => status === 'cancelled').length
  const unavailable = statuses.filter((status) => status === 'unavailable').length
  // Each value is its own node inside the sentence (a count that ticks over
  // when it changes): a settling call repaints one digit instead of
  // re-interpolating the whole line into a fresh string.
  const details = (
    <>
      {fillTemplate(t('tool.groupCount'), { count: <SummaryCount value={calls.length} /> })}
      {' · '}
      {names}
      {settled ? <>{' · '}{fillTemplate(t('tool.groupStats'), {
        completed: <SummaryCount value={completed} />,
        failed: <SummaryCount value={failed} />
      })}</> : null}
      {settled && cancelled ? <>{' · '}{fillTemplate(t('tool.groupCancelled'), {
        count: <SummaryCount value={cancelled} />
      })}</> : null}
      {settled && unavailable ? <>{' · '}{t('bashTask.groupUnavailable', { count: unavailable })}</> : null}
    </>
  )

  const summary = (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="inline-flex min-w-0 items-baseline gap-2">
        <span className="transcript-label shrink-0 font-normal text-foreground">{t(category.labelKey)}</span>
        <span className="transcript-label min-w-0 truncate font-normal tabular-nums text-muted-foreground/60">
          {details}
        </span>
      </span>
    </span>
  )

  return (
    <div className="w-full">
      <AgentActivity
        status="complete"
        summary={summary}
        open={open}
        onOpenChange={setOpen}
        externalContentIds={contentId}
        collapseOnComplete={false}
        items={[]}
        className="[&>[data-agent-trigger]]:w-full [&>[data-agent-trigger]]:justify-between [&>[data-agent-trigger]]:rounded-control [&>[data-agent-trigger]>:last-child]:text-muted-foreground/50"
      />
      <AgentDisclosure id={contentId} open={open} data-agent-body>
        {/* Group children share the transcript stack, including its gap. */}
        <div className="pl-6" data-transcript-rows data-transcript-tool-rows>
          {calls.map((call) => (
            <ToolCallView
              key={call.id}
              call={call}
              result={toolResults.get(call.id)}
              run={toolRuns[call.id]}
              cwd={cwd}
            />
          ))}
        </div>
      </AgentDisclosure>
    </div>
  )
}, toolGroupPropsEqual)

/**
 * Render one translated sentence with its `{placeholder}` segments replaced by
 * live nodes. The locale keeps a single readable string while a value stays its
 * own element, so an update never rebuilds the sentence around it.
 */
function fillTemplate(template: string, values: Record<string, ReactNode>): ReactNode {
  return (
    <>
      {template.split(/(\{\w+\})/).map((part, index) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1]
        return name && name in values ? <Fragment key={index}>{values[name]}</Fragment> : part
      })}
    </>
  )
}

/**
 * One tally in the group summary. The digits stay ordinary text — one text run,
 * the sentence's own baseline, selection and copy intact — and a value that
 * actually changes plays a short rise into place. A count landing mid-stream
 * therefore ticks over instead of the label flashing a new string; the first
 * mount stays still so opening a settled session replays nothing.
 */
const SummaryCount = memo(function SummaryCount({ value }: { value: number }) {
  const appReduce = useReduceMotion()
  const osReduce = useReducedMotion() ?? false
  const reduce = appReduce || osReduce
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true }, [])
  return (
    <motion.span
      // One key per value replays the rise on a real change; an unchanged count
      // keeps its node across every other re-render.
      key={value}
      initial={mounted.current && !reduce ? { y: '0.3em' } : false}
      animate={{ y: 0 }}
      transition={{ duration: DURATION.fast, ease: EASE_OUT }}
      data-summary-count
      className="inline-block tabular-nums"
    >
      {value}
    </motion.span>
  )
})

function toolGroupPropsEqual(prev: ToolGroupViewProps, next: ToolGroupViewProps): boolean {
  if (prev.category !== next.category || prev.cwd !== next.cwd) return false
  if (prev.calls.length !== next.calls.length) return false
  for (let index = 0; index < prev.calls.length; index++) {
    if (prev.calls[index].id !== next.calls[index].id) return false
    if (prev.calls[index].name !== next.calls[index].name) return false
  }
  if (prev.toolResults === next.toolResults && prev.toolRuns === next.toolRuns) return true
  for (const call of prev.calls) {
    if (prev.toolResults.get(call.id) !== next.toolResults.get(call.id)) return false
    if (prev.toolRuns[call.id] !== next.toolRuns[call.id]) return false
  }
  return true
}
