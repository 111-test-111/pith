import { useEffect, useState } from 'react'
import { Input } from '@/components/motion/input'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { FadeScroll } from './FadeScroll'
import { GOAL_MAX_CRITERIA, validGoalCriteria, type GoalCriterionInput, type GoalActionRequest, type GoalErrorCode, type GoalSnapshotDTO } from '../../../../shared/goal'

export function GoalPanel({ sessionPath, goal, seq, busy, restricted, visible, pending: submitting, onEnd, onState }: {
  sessionPath: string; goal: GoalSnapshotDTO; seq: number; busy: boolean; restricted: boolean; visible: boolean; pending: boolean
  onEnd: () => void
  onState: (path: string, goal: GoalSnapshotDTO | null, seq: number) => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<{ objective: string; revision: number } | null>(null)
  const [expanded, setExpanded] = useState(goal.status === 'paused' && goal.reason !== 'user')
  const [budget, setBudget] = useState('')
  const budgetReached = goal.limits.tokenBudget !== null && goal.tokens >= goal.limits.tokenBudget
  const [acting, setActing] = useState(false)
  const [error, setError] = useState<GoalErrorCode | null>(null)
  useEffect(() => {
    if (!visible) return
    let disposed = false
    void window.pi.goalAction({ sessionPath, expectedSeq: seq, goalId: goal.id, action: 'inspect' }).then(result => {
      if (!disposed && result.ok) onState(sessionPath, result.goal, result.seq)
    }).catch(() => {})
    return () => { disposed = true }
    // Opening refreshes disk observations; ordinary metadata must not loop IPC.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, sessionPath, goal.id])

  const pending = acting || submitting
  const terminal = goal.status === 'completed' || goal.status === 'cancelled'
  const active = goal.status === 'active' || goal.status === 'verifying'
  const canEdit = goal.status !== 'cancelled' && !pending && goal.accountingAvailable
  const quotaReached = goal.autoRuns >= goal.limits.maxAutoRuns || (goal.limits.tokenBudget !== null && goal.tokens >= goal.limits.tokenBudget)
  const identity = { sessionPath, expectedSeq: seq, goalId: goal.id }
  const act = async (request: GoalActionRequest) => {
    if (pending) return
    setActing(true)
    setError(null)
    try {
      const result = await window.pi.goalAction(request)
      if (result.ok) {
        onState(sessionPath, result.goal, result.seq)
        if (request.action === 'definition') setDraft(null)
      } else setError(result.code)
    } catch { setError('unavailable') }
    finally { setActing(false) }
  }
  const save = () => {
    if (!draft) return
    const objective = draft.objective.trim()
    const mirrorsObjective = goal.criteria.length === 1 && goal.criteria[0].text === goal.objective
    const criteria = goal.criteria.map(({ id, text }) => ({ id, text: mirrorsObjective ? objective : text }))
    void act({ ...identity, action: 'definition', objective, criteriaRevision: draft.revision, criteria })
  }
  const editedObjective = draft?.objective.trim()
  const actions = <div className="flex flex-wrap items-center justify-end gap-1 px-2 pt-2">
    <Button size="sm" variant="secondary" disabled={!canEdit || !editedObjective || editedObjective === goal.objective}
      data-goal-action="saveObjective" onClick={save}>{t('common.save')}</Button>
    {!terminal ? active ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => void act({ ...identity, action: 'pause' })} data-goal-action="pause">{t('goal.pause')}</Button> :
      <Button size="sm" variant="secondary" disabled={pending || busy || restricted || quotaReached || !goal.accountingAvailable || goal.pendingInput?.available === false}
        onClick={() => void act({ ...identity, action: 'resume' })} data-goal-action="resume">{t('goal.resume')}</Button> : null}
    <Button size="sm" variant="destructive" disabled={pending} data-goal-action="end" onClick={onEnd}>{t('goal.end')}</Button>
  </div>
  return <div data-goal-panel data-goal-status={goal.status}>
    <FadeScroll className="max-h-[min(55vh,25rem)] p-4" contentClassName="pr-0">
      <div className="flex flex-col gap-1.5">
        <Input multiline rows={3} maxRows={8} maxLength={8000} aria-label={t('goal.objective')} footer={actions}
          value={draft?.objective ?? goal.objective} readOnly={!canEdit} onChange={objective => {
            setError(null)
            setDraft(current => objective === goal.objective ? null : { objective, revision: current?.revision ?? goal.criteriaRevision })
          }} data-goal-objective-input />
        <Button size="sm" variant="ghost" className="w-full justify-between text-xs"
          data-goal-action="details" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <span>{t('goal.criteria')} · {goal.criteria.length}</span>
        </Button>
        {expanded && <div className="space-y-3 px-1 text-xs">
          {goal.reason && !active && <p className="text-muted-foreground">{t(`goal.reason.${goal.reason}`)}</p>}
          {budgetReached && !terminal && <div className="flex items-center gap-2">
            <Input aria-label={t('goal.budget')} placeholder={t('goal.budget')} value={budget}
              onChange={setBudget} maxLength={10} />
            <Button variant="outline" size="sm" disabled={pending || busy || !goal.accountingAvailable ||
              !/^\d+$/.test(budget) || Number(budget) <= goal.tokens || Number(budget) > 1_000_000_000}
              onClick={() => void act({ ...identity, action: 'limits', limits: { ...goal.limits, tokenBudget: Number(budget) } })}>
              {t('goal.raise')}
            </Button>
          </div>}
          <GoalCriteria key={goal.id + ':' + goal.criteriaRevision} goal={goal} disabled={!canEdit || !!draft}
            onSave={criteria => void act({ ...identity, action: 'criteria', criteria, criteriaRevision: goal.criteriaRevision })} />
        </div>}
        {error ? <p role="alert" className="text-xs text-destructive">{t(`goal.error.${error}`)}</p> : null}
      </div>
    </FadeScroll>
  </div>
}

function GoalCriteria({ goal, disabled, onSave }: {
  goal: GoalSnapshotDTO
  disabled: boolean
  onSave: (criteria: GoalCriterionInput[]) => void
}) {
  const { t } = useI18n()
  const [rows, setRows] = useState<GoalCriterionInput[] | null>(null)
  const original = goal.criteria.map(({ id, text }) => ({ id, text }))
  if (rows) return <div className="space-y-2">
    {rows.map((row, index) => <div key={row.id ?? index} className="flex gap-2">
      <div className="min-w-0 flex-1">
        <Input multiline rows={1} maxRows={5} readOnly={disabled} aria-label={t('goal.row', { index: index + 1 })}
          value={row.text} onChange={text => setRows(rows.map((item, i) => index === i ? { ...item, text } : item))} />
      </div>
      <Button variant="ghost" size="sm" disabled={disabled || rows.length === 1}
        onClick={() => setRows(rows.filter((_, i) => i !== index))}>{t('goal.deleteRow')}</Button>
    </div>)}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={disabled || rows.length >= GOAL_MAX_CRITERIA}
        onClick={() => setRows([...rows, { text: '' }])}>{t('goal.addRow')}</Button>
      <Button size="sm" variant="primary" data-goal-action="saveCriteria"
        disabled={disabled || !validGoalCriteria(rows) || JSON.stringify(rows) === JSON.stringify(original)}
        onClick={() => onSave(rows)}>{t('common.save')}</Button>
      <Button size="sm" variant="ghost" onClick={() => setRows(null)}>{t('common.cancel')}</Button>
    </div>
  </div>
  return <div className="space-y-2" data-goal-criteria>
    {goal.criteria.map((criterion, i) => {
      return <div key={criterion.id} data-goal-outcome={criterion.state} className="rounded-item bg-muted/50 p-2.5 [overflow-wrap:anywhere]">
        <p className="whitespace-pre-wrap text-foreground">{i + 1}. {criterion.text}</p>
        <p className="mt-1 text-muted-foreground">{t(`goal.outcome.${criterion.state}`)}</p>
        {criterion.proof?.sources.map(source => {
          const result = goal.evidenceResults.find(e => e.id === source.id)
          return <p key={source.id} className="mt-1 text-muted-foreground">
            {result && <span>{result.tool} {result.path?.split(/[\\/]/).at(-1) ?? result.goalCheck} · </span>}
            <code>{source.id}</code>
          </p>
        })}
      </div>
    })}
    <Button size="sm" variant="ghost" data-goal-action="editCriteria" disabled={disabled} onClick={() => setRows(original)}>
      {t('goal.editCriteria')}
    </Button>
  </div>
}
