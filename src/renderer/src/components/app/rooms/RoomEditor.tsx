import { useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Input } from '@/components/motion/input'
import { useI18n } from '@/i18n'
import { FORM_FIELD_HEADING, FORM_FIELD_TITLE, FORM_INPUT_LABEL, FORM_PANEL_TITLE } from '@/lib/form-standard'
import { FolderOpen, X } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { ROOM_LIMITS, type RoomBot, type RoomError, type RoomSummary } from '../../../../../shared/rooms'
import { FadeScroll } from '../FadeScroll'

export function RoomEditor({ room, bots, onSaved, onOpenBots, onClose }: {
  room: RoomSummary | null
  bots: readonly RoomBot[]
  onSaved: (room: RoomSummary) => void
  onOpenBots: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState(room?.name ?? '')
  const [projectPath, setProjectPath] = useState(room?.projectPath ?? null)
  const [botIds, setBotIds] = useState(room?.botIds ?? [])
  const [error, setError] = useState<RoomError | null>(null)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const nameField = useRef<HTMLInputElement>(null)
  const title = t(room ? 'rooms.edit' : 'rooms.new')

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    if (!name.trim()) { nameField.current?.focus(); return }
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await window.pi.roomsSaveRoom({
        ...(room ? { id: room.id, expectedRevision: room.revision } : {}),
        name: name.trim(), botIds, projectPath
      })
      if (!result.ok) { setError(result.code); return }
      onSaved(result.value)
    } catch {
      setError('storage')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const chooseFolder = async () => {
    try {
      const result = await window.pi.roomsPickDirectory()
      if ('path' in result) setProjectPath(result.path)
    } catch { setError('storage') }
  }

  return (
    <CenterMorphModal open onOpenChange={(open) => { if (!open && !inFlight.current) onClose() }}>
      <CenterMorphModalContent
        ariaLabel={title}
        initialFocusRef={nameField}
        className="w-[min(36rem,calc(100vw-2rem))] max-w-none p-5"
        showCloseButton={false}
        dismissible={!saving}
      >
        <form onSubmit={save} className="flex min-h-0 flex-col" noValidate>
          <h2 className={FORM_PANEL_TITLE}>{title}</h2>
          <FadeScroll className="mt-5 max-h-[min(60vh,29rem)] overscroll-contain" contentClassName="p-0.5">
            <div data-form-items className="grid gap-5 md:grid-cols-2">
              <Input ref={nameField} label={t('rooms.name')} classNames={FORM_INPUT_LABEL} value={name}
                maxLength={ROOM_LIMITS.name} onChange={setName} disabled={saving} />
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className={FORM_FIELD_TITLE}>{t('rooms.project')}</p>
                <div className="flex min-w-0 items-center gap-1.5">
                  <Button variant="outline" type="button" disabled={saving}
                    className="min-w-0 flex-1 justify-start gap-2 text-sm" title={projectPath ?? undefined}
                    onClick={() => void chooseFolder()}>
                    <FolderOpen className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{projectPath ?? t('rooms.chooseProject')}</span>
                  </Button>
                  {projectPath && (
                    <Button type="button" variant="ghost" size="icon" aria-label={t('rooms.clearProject')} disabled={saving}
                      onClick={() => setProjectPath(null)}><X className="size-4" aria-hidden="true" /></Button>
                  )}
                </div>
                <p className="text-caption text-muted-foreground">{t('rooms.projectScope')}</p>
              </div>
              <fieldset className="min-w-0 md:col-span-2" disabled={saving}>
                <legend className={FORM_FIELD_HEADING}>{t('rooms.chooseBots', { count: ROOM_LIMITS.bots })}</legend>
                {bots.length ? (
                  <div className="grid gap-2 md:grid-cols-2">
                    {bots.map((bot) => {
                      const checked = botIds.includes(bot.id)
                      return (
                        <Checkbox key={bot.id} mark="square" checked={checked}
                          disabled={saving || (!checked && botIds.length >= ROOM_LIMITS.bots)}
                          label={`${roomDisplayName(bot, t)} · @${bot.handle}`}
                          onCheckedChange={(enabled) => setBotIds((current) => enabled
                            ? [...current, bot.id] : current.filter((id) => id !== bot.id))} />
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm text-muted-foreground">{t('rooms.noBots')}</p>
                    <Button type="button" variant="outline" size="sm" onClick={onOpenBots}>{t('rooms.manageBots')}</Button>
                  </div>
                )}
              </fieldset>
              {error && <p role="alert" className="text-caption text-destructive md:col-span-2">{t(`rooms.error.${error}`)}</p>}
            </div>
          </FadeScroll>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" type="button" disabled={saving} onClick={onClose}>{t('common.cancel')}</Button>
            <Button variant="primary" type="submit" disabled={saving || !name.trim()}>{t(saving ? 'common.saving' : 'common.save')}</Button>
          </div>
        </form>
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}
