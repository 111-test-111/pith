import { useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import { FORM_FIELD_TITLE } from '@/lib/form-standard'
import type { RoomError, RoomMember, RoomSummary } from '../../../../../shared/rooms'
import type { ModelDTO, ThinkingLevel } from '../../../../../shared/types'
import { ModelPicker } from '../ModelPicker'

const INHERIT = 'inherit'

export function RoomMemberEditor({ room, member, models, disabled, onSaved, onClose }: {
  room: RoomSummary
  member: RoomMember
  models: readonly ModelDTO[]
  disabled: boolean
  onSaved: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [model, setModel] = useState(member.model)
  const [thinking, setThinking] = useState(member.thinkingLevel)
  const [error, setError] = useState<RoomError | null>(null)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const revision = useRef(room.revision)
  const effectiveModel = model ?? member.defaultModel
  const effective = models.find(candidate => candidate.providerId === effectiveModel?.providerId && candidate.id === effectiveModel?.id)
  const levels: readonly ThinkingLevel[] = effective?.thinkingLevels ?? (effective && !effective.reasoning ? ['off'] : [])
  const changed = model?.id !== member.model?.id || model?.providerId !== member.model?.providerId || thinking !== member.thinkingLevel
  const invalidThinking = thinking !== null && !levels.includes(thinking)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (inFlight.current || disabled || !changed || invalidThinking) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await window.pi.roomsSaveMember({
        roomId: room.id, memberId: member.id, expectedRevision: revision.current, model, thinkingLevel: thinking
      })
      if (!result.ok) { setError(result.code); return }
      onSaved()
    } catch {
      setError('storage')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
        <form onSubmit={save} data-room-member-editor={member.id} className="mx-1.5 ml-5 rounded-item bg-background/65 p-2">
          <div data-form-items className="grid gap-5">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={FORM_FIELD_TITLE}>{t('rooms.model')}</span>
              <ModelPicker models={models} value={model ? `${model.providerId}/${model.id}` : null}
                onChange={item => setModel({ providerId: item.providerId, id: item.id })}
                onInheritModel={() => setModel(null)}
                inheritLabel={t('rooms.inheritModel')} unknownModelLabel={model?.id}
                disabled={saving || disabled} ariaLabel={t('rooms.model')}
                textClassName="text-sm" fluidLabels portal triggerClassName="w-full justify-between" />
              {model === null && member.defaultModel && (
                <p className="truncate text-caption text-muted-foreground">{effective?.name ?? member.defaultModel.id}</p>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={FORM_FIELD_TITLE}>{t('rooms.thinking')}</span>
              <Select value={thinking ?? INHERIT} disabled={saving || disabled} onValueChange={(value) => {
                setThinking(value === INHERIT ? null : value as ThinkingLevel)
              }}>
                <SelectTrigger aria-label={t('rooms.thinking')} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent portal>
                  <SelectItem value={INHERIT} className="text-sm">{t('rooms.inheritThinking')}</SelectItem>
                  {levels.map((level) => <SelectItem key={level} value={level} className="text-sm">{t(`thinking.${level}`)}</SelectItem>)}
                  {invalidThinking && thinking && <SelectItem value={thinking} className="text-sm" disabled>{t(`thinking.${thinking}`)}</SelectItem>}
                </SelectContent>
              </Select>
              {thinking === null && member.defaultThinkingLevel && (
                <p className="text-caption text-muted-foreground">{t(`thinking.${member.defaultThinkingLevel}`)}</p>
              )}
              {invalidThinking && <p role="alert" className="text-caption text-destructive">{t('rooms.invalidThinking')}</p>}
            </div>
            {(error || disabled) && <p role="alert" className="text-caption text-destructive">
              {t(`rooms.error.${error ?? 'busy'}`)}
            </p>}
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" variant="primary" disabled={saving || disabled || !changed || invalidThinking}>
              {t(saving ? 'common.saving' : 'common.save')}
            </Button>
          </div>
        </form>
  )
}
