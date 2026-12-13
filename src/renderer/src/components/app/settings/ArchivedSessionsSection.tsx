import { useMemo, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { basename } from '@/lib/format'
import { Archive, ArchiveRestore, Chat01, Search, Trash2 } from '@/lib/icons'
import type { SessionSummaryDTO } from '../../../../../shared/types'
import { ConfirmDialog } from '../ConfirmDialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { ArchivedRooms } from './ArchivedRooms'
import { SettingsList, SettingsRow } from './SettingsRow'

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
    <Tabs value={section} onValueChange={setSection} variant="pill">
      <TabsList ariaLabel={t('settings.archivedSessions')}>
        <TabsTrigger value="sessions">{t('workspace.sessions')}</TabsTrigger>
        <TabsTrigger value="rooms">{t('rooms.title')}</TabsTrigger>
      </TabsList>
      <TabsContent value="sessions" className="mt-4"><ArchivedSessions {...props} /></TabsContent>
      <TabsContent value="rooms" className="mt-4">{section === 'rooms' && <ArchivedRooms />}</TabsContent>
    </Tabs>
  )
}

function ArchivedSessions({ paths, sessionsByPath, onOpen, onRestore, onDelete }: ArchivedSessionsProps) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [project, setProject] = useState('all')
  const [deletePath, setDeletePath] = useState<string | null>(null)
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale])
  // Preserve archive order and never expose a standalone task's internal cwd.
  const sessions = useMemo(() => paths.flatMap(path => sessionsByPath.get(path) ?? []), [paths, sessionsByPath])
  const projects = useMemo(() => {
    const folders = [...new Set(sessions.filter(s => !s.projectless).map(s => s.cwd))].sort((a, b) => a.localeCompare(b, locale))
    const names = new Map<string, number>()
    for (const cwd of folders) names.set(basename(cwd), (names.get(basename(cwd)) ?? 0) + 1)
    return folders.map(cwd => ({ cwd, label: names.get(basename(cwd)) === 1 ? basename(cwd) || cwd : cwd }))
  }, [sessions, locale])
  const hasTasks = sessions.some(session => session.projectless)
  const selected = (project === 'tasks' ? hasTasks : projects.some(p => p.cwd === project)) ? project : 'all'
  const title = (session: SessionSummaryDTO) => session.label ?? t('workspace.newChat')
  const location = (session: SessionSummaryDTO) => session.projectless ? t('sessionSidebar.tasks') : session.cwd
  const search = query.trim().toLocaleLowerCase(locale)
  const visible = sessions.filter(session => {
    if (selected !== 'all' && selected !== (session.projectless ? 'tasks' : session.cwd)) return false
    return !search || [title(session), location(session)].some(text => text.toLocaleLowerCase(locale).includes(search))
  })
  const pending = sessions.find(session => session.path === deletePath)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={setQuery} leftIcon={<Search className="size-4" />} className="min-w-0 flex-[1_1_14rem]"
          aria-label={t('settings.archiveSearch')} placeholder={t('settings.archiveSearch')} />
        <Select className="min-w-0 flex-[1_1_11rem] @min-[44rem]/settings:max-w-56" value={selected} onValueChange={setProject}>
          <SelectTrigger aria-label={t('settings.archiveProject')}>
            <SelectValue className="truncate text-sm" />
          </SelectTrigger>
          <SelectContent portal>
            <SelectItem value="all">{t('settings.archiveAllProjects')}</SelectItem>
            {hasTasks ? <SelectItem value="tasks">{t('sessionSidebar.tasks')}</SelectItem> : null}
            {projects.map(({ cwd, label }) => <SelectItem key={cwd} value={cwd} className="break-all">{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <SettingsList>
        {!visible.length ? <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
          <Archive aria-hidden="true" className="size-5" />
          {t(sessions.length ? 'sessionSidebar.noMatches' : 'sessionSidebar.noArchive')}
        </div> : null}
        {visible.map(session => (
          <SettingsRow key={session.path} data-archived-session={session.path}
            label={<span className="block truncate">{title(session)}</span>}
            description={<span className="flex flex-wrap gap-x-3">
              <span className="truncate">{location(session)}</span>
              <time dateTime={session.modified}>{date.format(new Date(session.modified))}</time>
            </span>}>
            <Tooltip content={t('settings.archiveOpen')}>
              <Button variant="ghost" size="icon" aria-label={t('settings.archiveOpen')} onClick={() => void onOpen(session.path, session.cwd)}>
                <Chat01 aria-hidden="true" className="size-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t('sessionSidebar.unarchive')}>
              <Button variant="ghost" size="icon" aria-label={t('sessionSidebar.unarchive')} onClick={() => onRestore(session.path)}>
                <ArchiveRestore aria-hidden="true" className="size-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t('workspace.deleteSession')}>
              <Button variant="ghost" size="icon" className="hover:bg-destructive/10 hover:text-destructive" aria-label={t('workspace.deleteSession')} onClick={() => setDeletePath(session.path)}>
                <Trash2 aria-hidden="true" className="size-4" />
              </Button>
            </Tooltip>
          </SettingsRow>
        ))}
      </SettingsList>
      <ConfirmDialog open={!!pending} title={t('workspace.confirmDeleteSessionTitle')}
        message={t('workspace.confirmDeleteSessionMessage', { label: pending ? title(pending) : '' })}
        onClose={() => setDeletePath(null)} onConfirm={() => { if (pending) onDelete(pending.path) }} />
    </div>
  )
}
