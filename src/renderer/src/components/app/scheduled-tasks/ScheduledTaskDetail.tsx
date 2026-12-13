import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { useI18n } from '@/i18n'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { AlertCircle, FileCode2, Pencil, X, Zap } from '@/lib/icons'
import { Markdown } from '@/lib/markdown'
import { cn } from '@/lib/utils'
import { scheduledErrorStatus, scheduledTaskActions } from '@/state/scheduled-tasks-store'
import { SCHEDULED_TASK_PROMPT_LIMIT, type ScheduledTask } from '../../../../../shared/scheduled-tasks'
import { FadeScroll } from '../FadeScroll'
import { SCHEDULED_DETAIL_BODY, ScheduledDetailHeader } from './ScheduledDetailLayout'
import { scheduleDetailText, scheduleText, taskNextRunText } from './schedule-text'

type PromptError = 'scheduledTasks.editor.promptRequired' | 'scheduledTasks.conflict' | 'scheduledTasks.editor.promptSaveFailed'

export function ScheduledTaskDetail({ task, onRunNow, onTogglePause, onEditConfig, onDelete }: {
  task: ScheduledTask
  onRunNow: () => void
  onTogglePause: () => void
  onEditConfig: () => void
  onDelete: () => void
}) {
  const { t, locale } = useI18n()
  const [draft, setDraft] = useState<{ source: string; original: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<PromptError | null>(null)
  const errorId = useId()
  const editButton = useRef<HTMLButtonElement>(null)
  const sourceInput = useRef<HTMLInputElement>(null)
  const wasEditing = useRef(false)
  const editing = draft !== null
  const { maskImage } = useScrollFade(sourceInput, { dependsOn: draft?.source })
  const nextRun = taskNextRunText(task, t, locale)

  useLayoutEffect(() => {
    if (!editing && wasEditing.current) editButton.current?.focus({ preventScroll: true })
    wasEditing.current = editing
  }, [editing])

  const closeEditor = () => {
    setDraft(null)
    setError(null)
  }

  const save = async () => {
    if (saving || !draft || draft.source === draft.original) return
    if (!draft.source.trim()) {
      setError('scheduledTasks.editor.promptRequired')
      return
    }
    // Schedule ticks can advance the revision with the same prompt.
    if (task.prompt !== draft.original) {
      setError('scheduledTasks.conflict')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await scheduledTaskActions.update(task.id, { prompt: draft.source }, task.revision)
      closeEditor()
    } catch (cause) {
      setError(scheduledErrorStatus(cause) === 409 ? 'scheduledTasks.conflict' : 'scheduledTasks.editor.promptSaveFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div data-scheduled-task-detail={task.id} className="flex min-h-0 flex-1 flex-col">
      <ScheduledDetailHeader
        title={task.name}
        actions={<>
          <Button variant="ghost" size="sm" onClick={onRunNow}>
            <Zap aria-hidden="true" className="size-3.5" />
            {t('scheduledTasks.runNow')}
          </Button>
          {task.status !== 'completed' ? (
            <Button variant="ghost" size="sm" onClick={onTogglePause}>
              {t(task.status === 'paused' ? 'scheduledTasks.resume' : 'scheduledTasks.pause')}
            </Button>
          ) : null}
          <div className="flex shrink-0 items-center gap-1.5">
            {draft ? (
              <>
                <Button variant="ghost" size="sm" disabled={saving} onClick={closeEditor}>
                  {t('scheduledTasks.editor.cancel')}
                </Button>
                <Button variant="primary" size="sm" disabled={saving || draft.source === draft.original} onClick={() => void save()}>
                  {t(saving ? 'scheduledTasks.editor.saving' : 'scheduledTasks.editor.save')}
                </Button>
              </>
            ) : (
              <Button ref={editButton} variant="ghost" size="sm" onClick={() => setDraft({ source: task.prompt, original: task.prompt })}>
                <FileCode2 aria-hidden="true" className="size-3.5" />
                {t('scheduledTasks.editPrompt')}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onEditConfig}>
              <Pencil aria-hidden="true" className="size-3.5" />
              {t('scheduledTasks.editConfig')}
            </Button>
          </div>
          <Button variant="destructive" size="sm" onClick={onDelete}>
            <X aria-hidden="true" className="size-3.5" />
            {t('scheduledTasks.delete')}
          </Button>
        </>}
      >
        <p className="mt-0.5 wrap-anywhere text-xs text-muted-foreground">
          {scheduleText(task.schedule, t)} · {scheduleDetailText(task, t, locale)}
          {task.model ? ` · ${task.model.provider}/${task.model.modelId}` : ''}
          {task.permissionMode ? ` · ${t(`scheduledTasks.mode.${task.permissionMode}`)}` : ''}
          {task.target.type === 'new_session' ? ` · ${t(task.target.environment === 'worktree' ? 'scheduledTasks.editor.environmentWorktree' : 'scheduledTasks.editor.environmentLocal')}` : ''}
        </p>
        <p className="mt-0.5 text-caption text-muted-foreground">
          {t(`scheduledTasks.status.${task.status}`)}
          {nextRun ? ` · ${nextRun}` : ''}
        </p>
      </ScheduledDetailHeader>
      <div
        className={cn(SCHEDULED_DETAIL_BODY, 'gap-1.5')}
        style={{ '--scheduled-source-fade': maskImage } as CSSProperties}
      >
        {draft ? (
          <Input
            ref={sourceInput}
            multiline
            autoFocus
            spellCheck={false}
            readOnly={saving}
            maxLength={SCHEDULED_TASK_PROMPT_LIMIT}
            data-scheduled-prompt-source
            aria-label={t('scheduledTasks.editor.promptSource')}
            aria-invalid={error === 'scheduledTasks.editor.promptRequired' || undefined}
            aria-describedby={error ? errorId : undefined}
            value={draft.source}
            onChange={source => { setDraft({ ...draft, source }); setError(null) }}
            className="min-h-0 flex-1"
            classNames={{
              field: 'flex min-h-0 flex-1 flex-col py-2',
              input: 'h-auto! min-h-0 max-h-[round(down,100%,1lh)] flex-1 font-mono text-content leading-content [mask-image:var(--scheduled-source-fade,none)]'
            }}
          />
        ) : (
          <div className="app-input-field flex min-h-0 flex-col overflow-hidden rounded-card">
            <FadeScroll
              key={task.revision}
              data-scheduled-prompt
              data-file-markdown
              role="region"
              aria-label={t('scheduledTasks.editor.prompt')}
              tabIndex={0}
              className="min-h-0 outline-none"
              contentClassName="px-3.5 py-2"
            >
              <Markdown>{task.prompt}</Markdown>
            </FadeScroll>
          </div>
        )}
        {error ? (
          <p id={errorId} role="alert" className="flex shrink-0 items-center gap-1.5 text-xs text-destructive">
            <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
            {t(error)}
          </p>
        ) : null}
      </div>
    </div>
  )
}
