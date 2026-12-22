import { useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { useI18n } from '@/i18n'
import type { SessionSummaryDTO } from '../../../../../shared/types'
import { ConfirmDialog } from '../ConfirmDialog'
import { ArchiveList } from './ArchiveList'
import { ArchivedRooms } from './ArchivedRooms'

export interface ArchivedSessionsProps {
  paths: readonly string[]
  sessionsByPath: ReadonlyMap<string, SessionSummaryDTO>
  onOpen: (path: string, cwd: string) => Promise<void>
  onRestore: (path: string) => void
  onDelete: (path: string) => void
}

export function ArchivedSessionsSection(props: ArchivedSessionsProps) {
  const { t } = useI18n()
  const [section, setSection] = useState('sessions')
  return (
    <Tabs value={section} onValueChange={setSection} variant="underline" keyboardNavigation>
      <TabsList className="flex w-full border-b-0" ariaLabel={t('settings.archivedSessions')}>
        <TabsTrigger value="sessions" className="min-h-0 px-2.5 py-1.5">{t('workspace.sessions')}</TabsTrigger>
        <TabsTrigger value="rooms" className="min-h-0 px-2.5 py-1.5">{t('rooms.title')}</TabsTrigger>
      </TabsList>
      <TabsContent value="sessions"><ArchivedSessions {...props} /></TabsContent>
      <TabsContent value="rooms"><ArchivedRooms active={section === 'rooms'} /></TabsContent>
    </Tabs>
  )
}

function ArchivedSessions({ paths, sessionsByPath, onOpen, onRestore, onDelete }: ArchivedSessionsProps) {
  const { t } = useI18n()
  const [deletePath, setDeletePath] = useState<string | null>(null)
  // Preserve archive order and never expose a standalone task's internal cwd.
  const entries = paths.flatMap(path => {
    const session = sessionsByPath.get(path)
    if (!session) return []
    return [{
      id: path, title: session.label ?? t('workspace.newChat'), modified: session.modified,
      projectPath: session.projectless ? null : session.cwd,
      onOpen: () => void onOpen(path, session.cwd),
      onRestore: () => onRestore(path),
      onDelete: () => setDeletePath(path)
    }]
  })
  const pending = entries.find(entry => entry.id === deletePath)

  return <>
    <ArchiveList kind="sessions" entries={entries} />
    <ConfirmDialog open={!!pending} title={t('workspace.confirmDeleteSessionTitle')}
      message={t('workspace.confirmDeleteSessionMessage', { label: pending?.title ?? '' })}
      onClose={() => setDeletePath(null)} onConfirm={() => { if (pending) onDelete(pending.id) }} />
  </>
}
