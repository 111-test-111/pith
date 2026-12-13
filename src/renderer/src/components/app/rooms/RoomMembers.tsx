import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { formatElapsed } from '@/lib/format'
import { Edit02, RefreshCw, Square } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { cn } from '@/lib/utils'
import type { RoomActivity, RoomAuthor, RoomCommandActivity, RoomRun, RoomRunStatus, RoomSnapshot } from '../../../../../shared/rooms'
import type { ModelDTO } from '../../../../../shared/types'
import { FadeScroll } from '../FadeScroll'
import { RoomMemberEditor } from './RoomMemberEditor'

type MemberStatus = 'idle' | 'stopped' | 'queued' | 'running' | 'stopping' | 'failed' | 'interrupted'

function memberStatus(runs: readonly RoomRun[], stopped: boolean): { status: MemberStatus; retry?: RoomRun } {
  if (runs.some(run => run.status === 'stopping')) return { status: 'stopping' }
  if (stopped) return { status: 'stopped' }
  if (runs.some((run) => run.status === 'running')) return { status: 'running' }
  if (runs.some((run) => run.status === 'queued')) return { status: 'queued' }
  const latest = runs[0]
  if (latest?.status === 'failed' || latest?.status === 'interrupted') return { status: latest.status, retry: latest }
  return { status: 'idle' }
}

export function roomColor(author: RoomAuthor): string | number {
  return author.id === null ? 'human' : ((author.color % 8) + 8) % 8
}

export function hasRoomWork(run: { status: RoomRunStatus }): boolean {
  return run.status === 'running' || run.status === 'stopping' || run.status === 'queued'
}

function RoomCommands({ commands }: { commands: RoomCommandActivity[] }) {
  const { t, locale } = useI18n()
  const [now, setNow] = useState(Date.now)
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <span role="list" className="mt-1 block space-y-1" aria-label={t('rooms.command.list')}>
      {commands.map(command => {
        const status = command.status === 'stopping' ? 'stopping' : command.background ? 'background' : 'running'
        const elapsed = formatElapsed((now - command.startedAt) / 1000)
        return (
          <span role="listitem" key={command.taskId} data-room-command={command.taskId} data-room-command-status={command.status}
            className="block min-w-0 border-s border-border ps-1.5 text-caption">
            <span className="block text-foreground">{command.label || t('rooms.activity.running-command')}</span>
            <span className="flex flex-wrap items-baseline gap-x-1.5 text-muted-foreground tabular-nums">
              <span>{t(`rooms.command.${status}`)}</span>
              <span title={t('rooms.command.elapsed', { time: elapsed })}>{elapsed}</span>
              {command.outputChars > 0 && <span>{t('rooms.command.output', { count: number.format(command.outputChars) })}</span>}
            </span>
          </span>
        )
      })}
    </span>
  )
}

function RoomProgress({ activity, error, stopping }: { activity?: RoomActivity; error?: string; stopping: boolean }) {
  const { t } = useI18n()
  const phase = activity?.phase
  const commands = activity?.commands ?? []
  const command = commands.find(command => !command.background) ?? commands[0]
  const commandText = command && (command.label || t('rooms.activity.running-command'))
  const codemode = activity?.codemodeDescription
  const editTarget = activity?.editTarget
  const detail = activity?.detail ?? (phase === 'codemode' ? codemode : phase === 'editing-file' ? editTarget : undefined)
  const phaseLabel = !stopping && phase ? t(`rooms.activity.${phase}`) : undefined
  const phaseText = phaseLabel && [phaseLabel, detail].filter(Boolean).join(' · ')
  const phaseSummary = phaseLabel && phase === 'running-command' ? detail || phaseLabel : phaseText
  const commandLabelListed = phase === 'running-command' && commands.some(command => command.label === detail)
  const codemodeText = codemode && (stopping || phase !== 'codemode' || detail !== codemode)
    ? `${t('rooms.activity.codemode')} · ${codemode}` : undefined
  const editText = editTarget && (stopping || phase !== 'editing-file' || detail !== editTarget)
    ? t('rooms.editTarget', { path: editTarget }) : undefined
  const summary = error ?? phaseSummary ?? commandText ?? codemodeText ?? editText
  if (!summary) return null

  return (
    <Tooltip side="left" wrapperClassName="min-w-0 flex-1"
      className="max-w-80 whitespace-normal wrap-anywhere"
      content={<>
        {error && <span className="block text-destructive">{error}</span>}
        {phaseText && <span className="block">{commandLabelListed ? phaseLabel : phaseText}</span>}
        {codemodeText && <span className="block text-muted-foreground" data-room-codemode>{codemodeText}</span>}
        {editText && <span className="block text-muted-foreground" data-room-edit-target>{editText}</span>}
        {commands.length > 0 && <RoomCommands commands={commands} />}
      </>}>
      <span tabIndex={0} className={cn('min-w-0 truncate', error ? 'text-destructive' : 'text-muted-foreground')}
        data-room-activity={phase} data-room-progress-summary>{summary}</span>
    </Tooltip>
  )
}

export function RoomMembers({ snapshot, activity, models, editedMemberId, disabled, onStop, onStopAll, onResume, onRetry, onEdit, onEditRoom, onSaved, className }: {
  snapshot: RoomSnapshot
  activity: ReadonlyMap<string, NonNullable<RoomRun['activity']>>
  models: readonly ModelDTO[]
  editedMemberId: string | null
  disabled: boolean
  onStop: (memberId: string) => void
  onStopAll: () => void
  onResume: () => void
  onRetry: (runId: string) => void
  onEdit: (memberId: string | null) => void
  onEditRoom: () => void
  onSaved: () => void
  className?: string
}) {
  const { t } = useI18n()
  const stopped = new Set(snapshot.stoppedMemberIds)
  return (
    <section className={cn('flex min-h-0 flex-col gap-3.5', className)} aria-label={t('rooms.members')} data-room-members>
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-0.5">
        <h3 className="flex-1 text-sm font-semibold">{t('rooms.members')}</h3>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip content={t('rooms.edit')}>
            <Button size="icon" variant="ghost" className="size-7" aria-label={t('rooms.edit')} onClick={onEditRoom}>
              <Edit02 className="size-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
          <Button variant="outline" size="sm" disabled={disabled} onClick={snapshot.paused ? onResume : onStopAll} data-room-stop-all>
            {t(snapshot.paused ? 'rooms.resume' : 'rooms.stopAll')}
          </Button>
        </div>
      </div>
      <FadeScroll className="min-h-0 overscroll-contain" contentClassName="space-y-2.5 p-0.5">
        {snapshot.members.map((member) => {
          const id = member.id
          const name = roomDisplayName(member, t)
          const runs = snapshot.runs.filter(run => run.memberId === id)
          const { status, retry } = memberStatus(runs, snapshot.paused || stopped.has(id))
          const running = runs.find(run => run.status === 'running' || run.status === 'stopping')
          const liveProgress = running ? activity.get(running.id) : undefined
          const progress = running?.status === 'stopping' ? running.activity ?? liveProgress : liveProgress ?? running?.activity
          const active = runs.some(hasRoomWork)
          const editing = editedMemberId === id
          const modelRef = member.model ?? member.defaultModel
          const modelName = modelRef && (models.find(model => model.providerId === modelRef.providerId && model.id === modelRef.id)?.name ?? modelRef.id)
          const thinking = member.thinkingLevel ?? member.defaultThinkingLevel
          const modelAndThinking = [modelName, thinking && t(`thinking.${thinking}`)].filter(Boolean).join(' · ')
          const error = retry?.error ? t(`rooms.runError.${retry.error}`) : undefined
          const stopLabel = t('rooms.stopMember', { name })
          const retryLabel = t('rooms.retryMember', { name })
          const description = member.presetId ? t(`bots.market.${member.presetId}.description`) : member.description
          return (
            <article key={id} data-room-member={id} data-room-member-status={status} data-room-color={roomColor(member)}
              className="min-w-0 rounded-item border border-border/80 bg-background/80">
              <div className="flex items-start gap-2.5 px-3 py-2.5">
                <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-(--room-member-color)" />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5 leading-ui-tight" data-room-status-line>
                    <span className="min-w-0 truncate text-sm font-semibold leading-ui-tight" data-room-member-name
                      title={description ? `${name} · ${description}` : name}>{name}</span>
                    <span aria-live="polite" data-room-status-badge
                      className={cn('shrink-0 whitespace-nowrap rounded-capsule px-1.5 py-0.5 text-caption font-medium',
                        status === 'running' ? 'bg-primary/10 text-primary'
                          : status === 'failed' || status === 'stopping' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground')}>
                      {t(`rooms.run.${status}`)}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-baseline gap-2 text-caption text-muted-foreground">
                    <span className="max-w-1/2 shrink-0 truncate" title={`@${member.handle}`}>@{member.handle}</span>
                    {modelAndThinking && <span className="min-w-0 truncate" title={modelAndThinking}>{modelAndThinking}</span>}
                  </div>
                  <div className="flex min-h-[1lh] min-w-0 items-center text-caption leading-ui" data-room-activity-line>
                    <RoomProgress activity={progress} error={error} stopping={status === 'stopping'} />
                  </div>
                </div>
                {!snapshot.paused && active && status !== 'stopping' && (
                  <Tooltip content={stopLabel}>
                    <Button size="icon" variant="destructive" className="size-7" aria-label={stopLabel}
                      disabled={disabled} onClick={() => onStop(id)} data-room-stop-member={id}>
                      <Square className="size-3.5" aria-hidden="true" />
                    </Button>
                  </Tooltip>
                )}
                {!snapshot.paused && retry && (
                  <Tooltip content={retryLabel}>
                    <Button size="icon" variant="ghost" className="size-7" aria-label={retryLabel}
                      disabled={disabled} onClick={() => onRetry(retry.id)} data-room-retry={retry.id}>
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                    </Button>
                  </Tooltip>
                )}
                {!active && (
                  <Tooltip content={t('rooms.editMember', { name })}>
                    <Button size="icon" variant="ghost" className="size-7" aria-label={t('rooms.editMember', { name })}
                      aria-expanded={editing} disabled={disabled} onClick={() => onEdit(editing ? null : id)} data-room-edit-member={id}>
                      <Edit02 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </Tooltip>
                )}
              </div>
              {editing && <RoomMemberEditor room={snapshot.room} member={member} models={models} disabled={disabled || active}
                onSaved={onSaved} onClose={() => onEdit(null)} />}
            </article>
          )
        })}
        {!snapshot.members.length && <p className="text-sm text-muted-foreground">{t('rooms.noRoomBots')}</p>}
      </FadeScroll>
    </section>
  )
}
