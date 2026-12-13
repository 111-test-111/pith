import { useEffect, useMemo, useState } from 'react'
import type { RoomError, RoomSummary } from '../../../../../shared/rooms'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { Archive, ArchiveRestore, Trash2 } from '@/lib/icons'
import { ConfirmDialog } from '../ConfirmDialog'
import { SettingsList, SettingsRow } from './SettingsRow'

export function ArchivedRooms() {
  const { t, locale } = useI18n()
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState<RoomError | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<RoomSummary | null>(null)
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale])

  useEffect(() => window.pi.onRoomsEvent(event => {
    if (event.type === 'catalog') setRefresh(n => n + 1)
  }), [])

  useEffect(() => {
    let current = true
    setLoadFailed(false)
    window.pi.roomsListArchivedRooms().then(result => {
      if (!current) return
      if (result.ok) setRooms(result.value)
      else setLoadFailed(true)
    }).catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [refresh])

  const apply = async (room: RoomSummary, action: 'restore' | 'delete') => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const input = { id: room.id, expectedRevision: room.revision }
      const result = action === 'restore' ? await window.pi.roomsRestoreRoom(input) : await window.pi.roomsDeleteArchivedRoom(input)
      if (!result.ok) {
        setError(result.code)
        if (result.code === 'conflict' || result.code === 'not-found') setRefresh(n => n + 1)
      } else {
        setRooms(list => list?.filter(item => item.id !== room.id || item.revision !== room.revision) ?? null)
      }
    } catch { setError('storage') }
    finally { setBusy(false) }
  }

  return <div className="space-y-4">
    {error && <p role="alert" className="text-sm text-destructive">{t(`rooms.error.${error}`)}</p>}
    <SettingsList>
      {loadFailed ? <div role="alert" className="flex items-center justify-center gap-3 py-8 text-sm">
        {t('rooms.catalogError')}
        <Button variant="outline" size="sm" onClick={() => setRefresh(n => n + 1)}>{t('rooms.retry')}</Button>
      </div> : !rooms?.length ? <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
        <Archive aria-hidden="true" className="size-5" />
        {t(rooms ? 'rooms.archiveEmpty' : 'rooms.loading')}
      </div> : rooms.map(room => (
        <SettingsRow key={room.id} data-archived-room={room.id} label={<span className="block truncate">{room.name}</span>}
          description={<span className="flex flex-wrap gap-x-3">
            {room.projectPath && <span className="truncate">{room.projectPath}</span>}
            <time dateTime={new Date(room.updatedAt).toISOString()}>{date.format(room.updatedAt)}</time>
          </span>}>
          <Tooltip content={t('rooms.restoreRoom')}>
            <Button variant="ghost" size="icon" disabled={busy} aria-label={t('rooms.restoreRoom')} onClick={() => void apply(room, 'restore')}>
              <ArchiveRestore aria-hidden="true" className="size-4" />
            </Button>
          </Tooltip>
          <Tooltip content={t('rooms.deletePermanently')}>
            <Button variant="ghost" size="icon" disabled={busy} aria-label={t('rooms.deletePermanently')}
              className="hover:bg-destructive/10 hover:text-destructive" onClick={() => setPending(room)}>
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </Tooltip>
        </SettingsRow>
      ))}
    </SettingsList>
    <ConfirmDialog open={!!pending} title={t('rooms.deleteTitle', { name: pending?.name ?? '' })}
      message={t('rooms.deleteMessage')} confirmLabel={t('rooms.deletePermanently')}
      onClose={() => setPending(null)} onConfirm={() => { if (pending) void apply(pending, 'delete') }} />
  </div>
}
