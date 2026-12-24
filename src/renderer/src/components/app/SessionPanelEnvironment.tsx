import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/motion/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/motion/context-menu'
import { useI18n } from '@/i18n'
import { basename } from '@/lib/format'
import { Copy, FileDiff, Folder, FolderOpen, FolderX, GitFork } from '@/lib/icons'
import type { WorkspacePaneSession } from '@/state/workspace-panes'
import { GitLineTotals } from './git/GitLineCounts'
import { useToast } from './ToastProvider'

function DirectoryRow({ cwd }: { cwd: string }) {
  const { t } = useI18n()
  const toast = useToast()
  const name = basename(cwd) || cwd
  const parent = cwd.slice(0, -name.length).replace(/[\\/]$/, '')
  const open = async () => {
    try { if (!await window.pi.openPath(cwd)) return } catch { /* Also handle OS errors. */ }
    toast.error({ title: t('sessionSidebar.openProjectFailed') })
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cwd)
      toast.success({ title: t('sessionSidebar.projectPathCopied') })
    } catch { toast.error({ title: t('sessionSidebar.copyProjectFailed') }) }
  }
  return <ContextMenu>
    <ContextMenuTrigger>
      <Button variant="secondary" size="sm" className="h-7 w-full justify-start gap-2 px-1.5 text-sm hover:bg-interactive-hover" onClick={open}
        aria-label={t('sessionSidebar.openProjectFolder') + ' · ' + cwd}>
        <Folder className="size-4 shrink-0" />
        <span className="truncate">{name}</span>
        {parent && <span className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground">{parent}</span>}
      </Button>
    </ContextMenuTrigger>
    <ContextMenuContent>
      <ContextMenuItem onSelect={open}><FolderOpen className="size-4" />{t('sessionSidebar.openProjectFolder')}</ContextMenuItem>
      <ContextMenuItem onSelect={copy}><Copy className="size-4" />{t('sessionSidebar.copyProjectPath')}</ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
}

export function SessionPanelEnvironment({ cwd, scope, dismiss, active }: {
  cwd: string | null
  scope: WorkspacePaneSession
  dismiss: () => void
  active: boolean
}) {
  const { t } = useI18n()
  const { git } = scope
  const revision = useSyncExternalStore(git.subscribe, () => git.getState().repository?.revision)
  const [summary, setSummary] = useState(() => cwd ? git.cachedSummary(cwd) : null)
  useEffect(() => {
    if (!cwd) return
    let disposed = false
    let reading = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      if (reading || document.hidden) return
      reading = true
      clearTimeout(timer)
      try {
        const result = await git.readSummary(cwd)
        if (!disposed) {
          setSummary(result)
          if (result) timer = setTimeout(refresh, active ? 5000 : 15000)
        }
      } finally { reading = false }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [git, cwd, revision, active])
  if (!cwd) return <div className="flex h-7 items-center gap-2 px-1.5 text-sm text-muted-foreground">
    <FolderX className="size-4" />{t('newSession.noProjectLabel')}
  </div>
  const branch = summary?.branch ?? [t('git.detached'), summary?.head?.slice(0, 8)].filter(Boolean).join(' · ')
  const openChanges = () => {
    dismiss()
    git.bind(cwd)
    if (git.getState().view !== 'changes') git.setView('changes')
    scope.open('git')
  }
  return <>
    <DirectoryRow cwd={cwd} />
    {summary === undefined && <div aria-hidden="true" className="h-14" />}
    {summary && <>
      <div data-session-branch="" className="flex h-7 w-full min-w-0 items-center gap-2 px-1.5 text-sm">
        <GitFork className="size-4 shrink-0" />
        <span className="truncate select-text">{branch}</span>
        {summary.linked && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t('sessionPanel.worktree')}</span>}
      </div>
      <Button data-session-changes="" variant="secondary" size="sm" onClick={openChanges}
        className="h-7 w-full justify-start gap-2 px-1.5 text-sm hover:bg-interactive-hover">
        <FileDiff className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{t('sessionPanel.localChanges')}
          {summary.count > 0 && <> · {t(summary.count === 1 ? 'sessionPanel.oneFile' : 'sessionPanel.files', { count: summary.count })}</>}
        </span>
        <GitLineTotals totals={summary} />
      </Button>
    </>}
  </>
}
