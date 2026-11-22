import { useEffect, useState } from 'react'
import { Input } from '@/components/motion/input'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { FadeScroll } from './FadeScroll'
import type { GoalActionRequest, GoalErrorCode, GoalSnapshotDTO } from '../../../../shared/goal'

export function GoalPanel({ sessionPath, goal, seq, busy, restricted, visible, pending: submitting, onEnd, onState }: {
  sessionPath: string; goal: GoalSnapshotDTO; seq: number; busy: boolean; restricted: boolean; visible: boolean; pending: boolean
  onEnd: () => void
  onState: (path: string, goal: GoalSnapshotDTO | null, seq: number) => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<{ objective: string; revision: number } | null>(null)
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
        {error ? <p role="alert" className="text-xs text-destructive">{t(`goal.error.${error}`)}</p> : null}
      </div>
    </FadeScroll>
  </div>
}
