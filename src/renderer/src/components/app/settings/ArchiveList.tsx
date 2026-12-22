import { useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import { basename } from '@/lib/format'
import { Archive, ArchiveRestore, Chat01, Search, Trash2 } from '@/lib/icons'
import { SettingsList, SettingsRow } from './SettingsRow'

interface ArchiveEntry {
  id: string
  title: string
  projectPath: string | null
  modified: string | number
  onOpen?: () => void
  onRestore: () => void
  onDelete: () => void
}

export function ArchiveList({ kind, entries, busy, status }: {
  kind: 'sessions' | 'rooms'
  entries: ArchiveEntry[]
  busy?: boolean
  status?: ReactNode
}) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [project, setProject] = useState('all')
  const rooms = kind === 'rooms'
  const searchLabel = t(rooms ? 'rooms.archiveSearch' : 'settings.archiveSearch')
  const unassigned = t(rooms ? 'newSession.noProjectLabel' : 'sessionSidebar.tasks')
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale])
  const projects = useMemo(() => {
    const paths = [...new Set(entries.flatMap(entry => entry.projectPath ?? []))].sort((a, b) => a.localeCompare(b, locale))
    const names = new Map<string, number>()
    for (const path of paths) names.set(basename(path), (names.get(basename(path)) ?? 0) + 1)
    return paths.map(path => ({ path, label: names.get(basename(path)) === 1 ? basename(path) || path : path }))
  }, [entries, locale])
  const hasUnassigned = entries.some(entry => entry.projectPath === null)
  const selected = (project === 'unassigned' ? hasUnassigned : projects.some(p => p.path === project)) ? project : 'all'
  const search = query.trim().toLocaleLowerCase(locale)
  const visible = entries.filter(entry => {
    if (selected !== 'all' && selected !== (entry.projectPath ?? 'unassigned')) return false
    return !search || [entry.title, entry.projectPath ?? unassigned].some(text => text.toLocaleLowerCase(locale).includes(search))
  })

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Input value={query} onChange={setQuery} leftIcon={<Search className="size-4" />} className="min-w-0 flex-[1_1_14rem]"
        classNames={{ input: 'text-sm' }} aria-label={searchLabel} placeholder={searchLabel} />
      <Select className="min-w-0 flex-[1_1_11rem] @min-[44rem]/settings:max-w-56" value={selected} onValueChange={setProject}>
        <SelectTrigger aria-label={t('settings.archiveProject')}>
          <SelectValue className="truncate text-sm" />
        </SelectTrigger>
        <SelectContent portal>
          <SelectItem value="all">{t('settings.archiveAllProjects')}</SelectItem>
          {hasUnassigned && <SelectItem value="unassigned">{unassigned}</SelectItem>}
          {projects.map(({ path, label }) => <SelectItem key={path} value={path} className="break-all">{label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    <SettingsList>
      {status ?? (!visible.length ? <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
        <Archive aria-hidden="true" className="size-5" />
        {entries.length ? t(rooms ? 'rooms.archiveNoMatches' : 'sessionSidebar.noMatches') : t(rooms ? 'rooms.archiveEmpty' : 'sessionSidebar.noArchive')}
      </div> : visible.map(entry => {
        const modified = new Date(entry.modified)
        return <SettingsRow key={entry.id} data-archived-session={rooms ? undefined : entry.id} data-archived-room={rooms ? entry.id : undefined}
          controlClassName="ml-auto flex-wrap justify-end gap-1"
          label={<span className="block truncate">{entry.title}</span>}
          description={<span className="flex flex-wrap gap-x-3">
            <span className="truncate">{entry.projectPath ?? unassigned}</span>
            <time dateTime={modified.toISOString()}>{date.format(modified)}</time>
          </span>}>
          {entry.onOpen && <Button variant="ghost" size="sm" className="whitespace-nowrap px-2" onClick={entry.onOpen}>
            <Chat01 aria-hidden="true" className="size-4" />{t('settings.archiveOpen')}
          </Button>}
          <Button variant="ghost" size="sm" className="whitespace-nowrap px-2" disabled={busy} onClick={entry.onRestore}>
            <ArchiveRestore aria-hidden="true" className="size-4" />{t(rooms ? 'rooms.restoreRoom' : 'sessionSidebar.unarchive')}
          </Button>
          <Button variant="destructive" size="sm" className="whitespace-nowrap px-2" disabled={busy} onClick={entry.onDelete}>
            <Trash2 aria-hidden="true" className="size-4" />{t(rooms ? 'rooms.deletePermanently' : 'workspace.deleteSession')}
          </Button>
        </SettingsRow>
      }))}
    </SettingsList>
  </div>
}
