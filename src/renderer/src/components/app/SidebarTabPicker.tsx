import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import { requestBrowserOpenLink } from '@/lib/browser/open-link'
import {
  clearBrowserRecents, getBrowserHistory, getRecentUrls, isRecordableUrl,
  subscribeBrowserHistory, subscribeBrowserRecents
} from '@/lib/browser/session'
import { fileDirname } from '@/lib/file-navigation'
import { basename } from '@/lib/format'
import { ArrowUpRight, type IconComponent } from '@/lib/icons'
import type { ShortcutId } from '@/lib/shortcuts/keyboard-shortcuts'
import type { SidebarTabKind } from '@/lib/sidebar-tabs'
import { normalizeSlashes } from '@/lib/tool-path'
import type { FileBrowserStore } from '@/state/file-browser-store'
import { isAllowedNavigationUrl } from '../../../../shared/browser'
import { WebsiteFavicon } from './WebsiteFavicon'
import { FadeScroll } from './FadeScroll'
import { FileTypeIcon } from './FileTypeIcon'
import { MiddleEllipsis } from './MiddleEllipsis'
import { ShortcutBindingChip } from './ShortcutKeys'
import { useToast } from './ToastProvider'

export interface SidebarPaneChoice {
  id: SidebarTabKind
  labelKey: MessageKey
  /** The chip follows this pane command's current binding. */
  shortcutId: ShortcutId
  icon: IconComponent
}

function RecentSection({ title, clearLabel, onClear, disabled, children }: {
  title: string; clearLabel: string; onClear: () => void; disabled: boolean; children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2 border-b border-border px-1 pb-1">
        <h2 className="text-xs font-normal text-muted-foreground">{title}</h2>
        <Button variant="ghost" size="sm" className="h-6 shrink-0 border border-border px-2 font-normal" aria-label={clearLabel}
          disabled={disabled} onClick={onClear}>
          {t('sidebar.clearRecent')}
        </Button>
      </div>
      {children}
    </section>
  )
}

function RecentRow({ name, detail, destination, icon, onOpen }: {
  name: string; detail: string; destination: string; icon: ReactNode; onOpen: () => void
}) {
  return (
    <Button variant="ghost" className="flex h-auto min-h-10 w-full justify-start gap-2 rounded-item px-1.5 py-1.5 text-left font-normal"
      data-sidebar-recent={destination} onClick={onOpen}>
      <span className="grid size-7 shrink-0 place-items-center rounded-control bg-muted">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col leading-ui-tight">
        <MiddleEllipsis name={name} className="text-foreground" />
        <span className="truncate text-xs font-normal text-muted-foreground">{detail}</span>
      </span>
      <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/70" />
    </Button>
  )
}

function RecentPages() {
  const { t } = useI18n()
  const urls = useSyncExternalStore(subscribeBrowserRecents, getRecentUrls)
  const history = useSyncExternalStore(subscribeBrowserHistory, getBrowserHistory)
  const recent = urls.filter(url => isRecordableUrl(url) && isAllowedNavigationUrl(url)).slice(0, 5)
  return (
    <RecentSection title={t('sidebar.recentPages')} clearLabel={t('sidebar.clearRecentPages')}
      disabled={recent.length === 0} onClear={clearBrowserRecents}>
      {recent.length === 0 ? <p className="px-1.5 py-2 text-xs text-muted-foreground">{t('sidebar.noRecentPages')}</p> : null}
      {recent.map(url => {
        const page = history.find(entry => entry.url === url)
        return (
          <RecentRow key={url} name={page?.title || new URL(url).host} detail={url} destination={url}
            icon={<WebsiteFavicon url={url} favicon={page?.favicon} />} onOpen={() => requestBrowserOpenLink(url)} />
        )
      })}
    </RecentSection>
  )
}

function fileFolder(path: string, cwd: string): string {
  const folder = fileDirname(path)
  const root = normalizeSlashes(cwd).replace(/\/+$/, '') || '/'
  if (folder === root) return basename(root) || root
  const prefix = root.endsWith('/') ? root : root + '/'
  return folder.startsWith(prefix) ? folder.slice(prefix.length) : folder
}

function ProjectRecentFiles({ cwd, files }: { cwd: string; files: FileBrowserStore }) {
  const { t } = useI18n()
  const toast = useToast()
  const [paths, setPaths] = useState<string[] | 'loading' | 'error'>('loading')
  useEffect(() => {
    let revision = 0
    const refresh = () => {
      const request = ++revision
      void window.pi.listRecentFiles(cwd).then(result => {
        if (request === revision) setPaths(result)
      }).catch(() => {
        if (request === revision) setPaths('error')
      })
    }
    const unsubscribe = window.pi.onRecentFilesChanged(refresh)
    refresh()
    return () => { revision++; unsubscribe() }
  }, [cwd])

  const clear = () => {
    void window.pi.clearRecentFiles(cwd).catch(() => toast.error({ title: t('sidebar.clearRecentFilesFailed') }))
  }
  const empty = paths === 'loading' ? t('sidebar.loadingRecentFiles')
    : paths === 'error' ? t('sidebar.loadRecentFilesFailed') : t('sidebar.noRecentFiles')
  return (
    <RecentSection title={t('sidebar.recentFiles')} clearLabel={t('sidebar.clearRecentFiles')}
      disabled={!Array.isArray(paths) || paths.length === 0} onClear={clear}>
      {Array.isArray(paths) && paths.length > 0 ? paths.map(path => (
        <RecentRow key={path} name={basename(path)} detail={fileFolder(path, cwd)} destination={path}
          icon={<FileTypeIcon path={path} variant="card" className="shrink-0" />}
          onOpen={() => files.open(cwd, { path }, undefined, { expandTree: false })} />
      )) : <p className="px-1.5 py-2 text-xs text-muted-foreground">{empty}</p>}
    </RecentSection>
  )
}

export function SidebarTabPicker({ choices, projectCwd, files, onOpen }: {
  choices: readonly SidebarPaneChoice[]
  projectCwd: string | null
  files: FileBrowserStore
  onOpen: (kind: SidebarTabKind) => void
}) {
  const { t } = useI18n()
  return (
    <FadeScroll className="absolute inset-0" contentClassName="flex min-h-full items-center pr-0">
      <div className="pane-picker flex flex-col gap-5 px-4 py-4" data-sidebar-tab-picker>
        <div className="grid grid-cols-2 gap-2" data-sidebar-pane-choices>
          {choices.map(({ id, labelKey, shortcutId, icon: Icon }) => {
            const label = t(labelKey)
            return (
              <Button key={id} variant="secondary" aria-label={label} onClick={() => onOpen(id)}
                className="h-auto min-h-10 min-w-0 gap-1.5 border border-border bg-card px-2 py-1.5 text-left">
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate font-normal">{label}</span>
                <ShortcutBindingChip id={shortcutId} compact className="pane-picker-shortcut max-w-1/2 overflow-hidden rounded-full bg-muted px-2 py-1" />
              </Button>
            )
          })}
        </div>
        <div className="pane-picker-recents grid gap-5" data-project={projectCwd !== null}>
          <RecentPages />
          {projectCwd ? <ProjectRecentFiles key={projectCwd} cwd={projectCwd} files={files} /> : null}
        </div>
      </div>
    </FadeScroll>
  )
}
