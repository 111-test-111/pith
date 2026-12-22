import { useEffect, useState } from 'react'
import type { RoomError, RoomSummary } from '../../../../../shared/rooms'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { Archive } from '@/lib/icons'
import { ConfirmDialog } from '../ConfirmDialog'
import { ArchiveList } from './ArchiveList'

export function ArchivedRooms({ active }: { active: boolean }) {
  const { t } = useI18n()
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState<RoomError | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<RoomSummary | null>(null)

  useEffect(() => {
    if (!active) return
    return window.pi.onRoomsEvent(event => {
      if (event.type === 'catalog') setRefresh(n => n + 1)
    })
  }, [active])

  useEffect(() => {
    if (!active) return
    let current = true
    setLoadFailed(false)
    window.pi.roomsListArchivedRooms().then(result => {
      if (!current) return
      if (result.ok) setRooms(result.value)
      else setLoadFailed(true)
    }).catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [active, refresh])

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
    <ArchiveList kind="rooms" busy={busy} entries={(rooms ?? []).map(room => ({
      id: room.id, title: room.name, modified: room.updatedAt, projectPath: room.projectPath,
      onRestore: () => void apply(room, 'restore'),
      onDelete: () => setPending(room)
    }))} status={loadFailed ? <div role="alert" className="flex items-center justify-center gap-3 py-8 text-sm">
      {t('rooms.catalogError')}
      <Button variant="outline" size="sm" onClick={() => setRefresh(n => n + 1)}>{t('rooms.retry')}</Button>
    </div> : !rooms ? <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
      <Archive aria-hidden="true" className="size-5" />
      {t('rooms.loading')}
    </div> : null} />
    <ConfirmDialog open={!!pending} title={t('rooms.deleteTitle', { name: pending?.name ?? '' })}
      message={t('rooms.deleteMessage')} confirmLabel={t('rooms.deletePermanently')}
      onClose={() => setPending(null)} onConfirm={() => { if (pending) void apply(pending, 'delete') }} />
  </div>
}
