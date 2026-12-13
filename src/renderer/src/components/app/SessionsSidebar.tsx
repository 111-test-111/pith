import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AISidebar, type AISidebarProps, type SidebarResource, type SidebarResourceMove } from '@/components/agents/ai-sidebar'
import { AnimatedSidebarGroup, AnimatedSidebarGroupContent, AnimatedSidebarGroupLabel } from '@/components/motion/animated-sidebar'
import { Button } from '@/components/motion/button'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/motion/context-menu'
import { MENU_ITEM_CLASS } from '@/lib/menu-item'
import { Input } from '@/components/motion/input'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { RadioGroup, RadioGroupItem } from '@/components/motion/radio'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { Tooltip } from '@/components/motion/tooltip'
import { Archive, ArrowDown, ArrowUp, Chat01, ChevronsDownUp, ChevronsUpDown, Copy, FolderInput, FolderOpen, Layers, ListFilter, MessageSquareDashed, MessageSquarePlus, Pencil, Pin, PinOff, Plus, Rewind, Trash2, type IconComponent } from '@/lib/icons'
import { basename } from '@/lib/format'
import { FORM_INPUT_LABEL, FORM_PANEL_TITLE, FORM_FIELD_TITLE } from '@/lib/form-standard'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { assignSessionGroup, buildSidebarGroups, canMoveSidebarResource, reorderSidebarResource, sessionTimestamp, setSessionArchived, setSessionUnread, sidebarGroupPage, toggleSessionPin, type SessionSidebarPreferences, type SidebarFolder, type SidebarListGroup, type SidebarSort, type SidebarFilter, type SidebarView } from '@/lib/session-sidebar'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import type { SessionSummaryDTO } from '../../../../shared/types'
import { ConfirmDialog } from './ConfirmDialog'
import { useToast } from './ToastProvider'
import { SessionSearchTrigger } from './SessionSearch'
import { SessionSidebarGroupLabel, SessionSidebarSessionLabel, SessionSidebarRowTooltip, SessionSidebarSubagentsLabel, useSidebarTimeFormat } from './SessionSidebarRows'

const subagentGroupId = (path: string) => `subagents:${path}`
type PreferenceUpdate = (current: SessionSidebarPreferences) => SessionSidebarPreferences
interface Props {
  sessions: SessionSummaryDTO[]
  folders: SidebarFolder[]
  activePath: string | null
  runningPaths: ReadonlySet<string>
  preferences: SessionSidebarPreferences
  onPreferencesChange: (update: PreferenceUpdate) => boolean
  onInteractionChange: (active: boolean) => void
  saveError: boolean
  onOpenSession: (path: string, cwd: string) => Promise<void>
  onNewSession: (cwd?: string) => void
  onOpenFolder: () => void
  onRenameSession: (path: string, name: string) => Promise<void>
  onCopySessionId: (path: string) => void
  onRewindSession: (path: string, cwd: string) => void
  onDeleteSession: (session: SessionSummaryDTO) => void
  onDeleteFolder: (cwd: string) => void
}
interface Action { key: string; label: string; icon: IconComponent; run: () => void; destructive?: boolean; separator?: boolean }
interface Editor { kind: 'new-group' | 'group' | 'session' | 'assign'; id?: string; name: string; groupId?: string; assignPath?: string }
const pointIn = (element: HTMLElement | null, point: { x: number; y: number } | null) => {
  if (!element || !point) return false
  const rect = element.getBoundingClientRect()
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
}
/**
 * A destructive action confirms in place: the menu row itself becomes Delete
 * and Cancel, so no modal leaves the menu, and either choice keeps the menu
 * exactly where the user opened it. Delete sits on the left, Cancel on the
 * right; the two buttons split the row evenly and keep the menu item's height,
 * so the panel never jumps.
 */
function DeleteMenuAction({ open, context, label, icon: Icon, onConfirm }: {
  open: boolean
  context: boolean
  label: string
  icon: IconComponent
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const [confirming, setConfirming] = useState(false)
  const [hover, setHover] = useState<'cancel' | 'delete' | 'item' | null>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const wasConfirming = useRef(false)
  const previousConfirming = useRef(false)

  useEffect(() => { if (!open) setConfirming(false) }, [open])
  // The swap replaces the hovered row under a stationary pointer. The browser
  // resolves :hover on the next frame, and its color transition would start
  // from transparent, so the row visibly blinks. Resolve the replacement
  // button from the press point before paint and paint its hover at once;
  // the first pointer move hands the state back to CSS.
  useLayoutEffect(() => {
    if (!open) { previousConfirming.current = false; setHover(null); return }
    const point = pointer.current
    if (confirming) {
      setHover(pointIn(cancelRef.current, point) ? 'cancel' : pointIn(confirmRef.current, point) ? 'delete' : null)
    } else if (previousConfirming.current) {
      setHover(pointIn(deleteRef.current, point) ? 'item' : null)
    } else {
      setHover(null)
    }
    previousConfirming.current = confirming
  }, [confirming, open])
  // Focus follows the swap: Cancel takes focus first, so Enter can never
  // repeat the destructive action, and Cancel hands focus back to the
  // restored delete row instead of leaving it on the page body.
  useEffect(() => {
    if (!open) { wasConfirming.current = false; return }
    if (confirming) {
      wasConfirming.current = true
      cancelRef.current?.focus({ preventScroll: true })
    } else if (wasConfirming.current) {
      wasConfirming.current = false
      deleteRef.current?.focus({ preventScroll: true })
    }
  }, [confirming, open])

  const itemClass = cn(MENU_ITEM_CLASS, 'min-w-0 justify-center px-2 text-center')
  const contextItem = context ? { role: 'menuitem' as const, tabIndex: -1, 'data-context-menu-item': 'true' } : {}
  if (confirming) {
    return <div role="group" aria-label={label} data-delete-confirm data-hover={hover ?? undefined} className="grid h-8 grid-cols-2 gap-1"
      onPointerMove={() => { if (hover) setHover(null) }} onPointerLeave={() => setHover(null)}>
      <Button ref={confirmRef} variant="destructive" size="sm" {...contextItem} onClick={onConfirm} className={cn(itemClass, hover === 'delete' && 'bg-destructive/10 transition-none')}>{t('common.delete')}</Button>
      <Button ref={cancelRef} variant="ghost" size="sm" {...contextItem} onClick={(event) => { if (event.clientX || event.clientY) pointer.current = { x: event.clientX, y: event.clientY }; setConfirming(false) }} className={cn(itemClass, 'text-foreground', hover === 'cancel' && 'bg-muted transition-none')}>{t('common.cancel')}</Button>
    </div>
  }
  return <Button ref={deleteRef} variant="destructive" size="sm" {...contextItem} data-hover={hover ?? undefined}
    onClick={(event) => { if (event.clientX || event.clientY) pointer.current = { x: event.clientX, y: event.clientY }; setConfirming(true) }}
    onPointerMove={() => { if (hover) setHover(null) }} onPointerLeave={() => setHover(null)}
    className={cn(MENU_ITEM_CLASS, hover === 'item' && 'bg-destructive/10 transition-none')}>
    <Icon aria-hidden="true" className="size-4 shrink-0" /><span>{label}</span>
  </Button>
}

const GROUP_LABELS = {
  pinned: 'workspace.pinnedSessions', projects: 'sessionSidebar.projects', chats: 'sessionSidebar.tasks',
  ungrouped: 'sessionSidebar.ungrouped', today: 'sessionSidebar.today', yesterday: 'sessionSidebar.yesterday',
  week: 'sessionSidebar.week', month: 'sessionSidebar.month', older: 'sessionSidebar.older'
} as const

/** All list organization is presentation state; SDK operations stay in Workspace. */
export function SessionsSidebar(props: Props) {
  const { sessions, folders, activePath, runningPaths, preferences, onPreferencesChange: update, onInteractionChange } = props
  const { t } = useI18n()
  const timeFormat = useSidebarTimeFormat()
  const [pages, setPages] = useState<Record<string, number>>({})
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [contextId, setContextId] = useState<string | null>(null)
  const contextTargetRef = useRef<string | null>(null)
  const [contextOpen, setContextOpen] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [editorBusy, setEditorBusy] = useState(false)
  const editorBusyRef = useRef(false)
  const [editorFailed, setEditorFailed] = useState(false)
  const [removeGroup, setRemoveGroup] = useState<{ id: string; name: string } | null>(null)
  const [treeInteracting, setTreeInteracting] = useState(false)
  const interacting = treeInteracting || optionsOpen || contextOpen || !!editor || !!removeGroup
  useLayoutEffect(() => onInteractionChange(interacting), [interacting, onInteractionChange])

  const [operationError, setOperationError] = useState<{ key: MessageKey; name?: string } | null>(null)
  const editorInputRef = useRef<HTMLInputElement>(null)
  const editorCancelRef = useRef<HTMLButtonElement>(null)
  const editorReturnRef = useRef<HTMLElement | null>(null)
  const optionsTriggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const { maskImage } = useScrollFade(listRef)
  const sessionsByPath = useMemo(() => new Map(sessions.map((session) => [session.path, session])), [sessions])
  const pinnedPaths = useMemo(() => new Set(preferences.pinned), [preferences.pinned])
  const unreadPaths = useMemo(() => new Set(preferences.unread), [preferences.unread])
  const groups = useMemo(() => buildSidebarGroups(sessions, folders, preferences, { runningPaths }), [sessions, folders, preferences, runningPaths])
  const groupMap = useMemo(() => {
    const map = new Map<string, SidebarListGroup>()
    const visit = (group: SidebarListGroup) => { map.set(group.id, group); group.children?.forEach(visit) }
    groups.forEach(visit)
    return map
  }, [groups])
  const subagentParents = useMemo(() => new Map(sessions.flatMap((session) =>
    session.subagents?.length ? [[subagentGroupId(session.path), session] as const] : [])), [sessions])
  const expandedGroups = useMemo(() => [...groupMap.keys()].filter((id) => !preferences.collapsed.includes(id)), [groupMap, preferences.collapsed])
  const expandedSubagentIds = useMemo(() => preferences.expandedSubagents.map(subagentGroupId), [preferences.expandedSubagents])
  const expandedSubagents = useMemo(() => new Set(expandedSubagentIds), [expandedSubagentIds])
  const expandedIds = useMemo(() => [...expandedGroups, ...expandedSubagentIds], [expandedGroups, expandedSubagentIds])
  const allExpanded = expandedGroups.length === groupMap.size
  const toggleSectionsLabel = t(allExpanded ? 'sessionSidebar.collapseAll' : 'sessionSidebar.expandAll')
  const ToggleSectionsIcon = allExpanded ? ChevronsDownUp : ChevronsUpDown
  const activeRoot = activePath && !sessionsByPath.has(activePath)
    ? sessions.find((session) => session.subagents?.some((agent) => agent.path === activePath))?.path ?? null
    : activePath
  const count = groups.reduce((sum, group) => sum + group.sessions.length, 0)
  const labelFor = (group: SidebarListGroup) => group.kind === 'project' ? basename(group.cwd!) : group.kind === 'custom' ? group.label! : t(GROUP_LABELS[group.kind])
  const subagentCountLabel = (count: number) => t(count === 1 ? 'sessionSidebar.oneSubagent' : 'sessionSidebar.subagentCount', { count })
  const items = useMemo(() => {
    const sessionResource = (session: SessionSummaryDTO, rowClassName?: string): SidebarResource => {
      const label = session.label ?? t('workspace.newChat')
      const item: SidebarResource = { id: session.path, label, kind: 'file', rowClassName }
      if (session.subagents?.length) {
        const countLabel = subagentCountLabel(session.subagents.length)
        item.alwaysShowChildren = true
        item.children = [{ id: subagentGroupId(session.path), label: countLabel, kind: 'folder', rowClassName,
          ariaLabel: t('sessionSidebar.subagentsFor', { title: label, agents: countLabel }) }]
      }
      return item
    }
    const resource = (group: SidebarListGroup): SidebarResource => {
      const { sessions: visible, hasMore } = sidebarGroupPage(group, pages[group.id] ?? 1, activeRoot)
      // Tasks are the sidebar's primary list, so their own rows start at the
      // leading column; every other section keeps the standard session indent.
      const sessionRowClassName = group.kind === 'chats' ? 'session-sidebar-leading' : undefined
      // The top-level section headings (Pinned, Tasks, Projects) share one row:
      // the leading column, the session title size and a trailing chevron.
      const headingClassName = group.kind === 'chats' || group.kind === 'projects' || group.kind === 'pinned'
        ? 'session-sidebar-leading'
        : undefined
      return {
        id: group.id, label: labelFor(group), kind: 'folder',
        rowClassName: headingClassName,
        children: group.children ? group.children.map(resource) : [
          ...visible.map((session) => sessionResource(session, sessionRowClassName)),
          ...(hasMore ? [{ id: `more:${group.id}`, label: t('workspace.showMore'), kind: 'file' as const, rowClassName: sessionRowClassName }] : [])
        ]
      }
    }
    return groups.map(resource)
  }, [groups, pages, activeRoot, t])

  useEffect(() => { setPages({}); listRef.current?.scrollTo({ top: 0 }) }, [preferences.view, preferences.sort, preferences.filter])
  useEffect(() => {
    if (!editor) return
    setEditorFailed(false)
    let frame = 0
    const focus = () => {
      const target = editor.kind === 'assign' ? editorCancelRef.current : editorInputRef.current
      if (target) { target.focus({ preventScroll: true }); if (target instanceof HTMLInputElement) target.select() }
      else frame = requestAnimationFrame(focus)
    }
    frame = requestAnimationFrame(focus)
    return () => cancelAnimationFrame(frame)
  }, [editor?.kind, editor?.id])

  const clearFilter = () => update((current) => ({ ...current, filter: 'all' }))
  const changeView = (view: SidebarView) => {
    if (update((current) => ({ ...current, view }))) setOperationError(null)
  }
  const setExpanded = (ids: string[]) => {
    const next = new Set(ids)
    const saved = update((current) => ({
      ...current,
      collapsed: [...current.collapsed.filter((id) => !groupMap.has(id)), ...[...groupMap.keys()].filter((id) => !next.has(id))],
      expandedSubagents: [...current.expandedSubagents.filter((path) => !subagentParents.has(subagentGroupId(path))),
        ...ids.flatMap((id) => subagentParents.get(id)?.path ?? [])]
    }))
    if (!saved) return
    // Only a group that was itself collapsed loses its pages. Folding Projects
    // leaves the pages of its individual folders intact.
    setPages((current) => {
      const kept = Object.entries(current).filter(([id]) => !groupMap.has(id) || next.has(id))
      return kept.length === Object.keys(current).length ? current : Object.fromEntries(kept)
    })
  }
  const move = (request: SidebarResourceMove) => update((current) => reorderSidebarResource(current, sessionsByPath, request, folders))
  const openSession = async (path: string, cwd: string) => {
    setOperationError(null)
    try {
      await props.onOpenSession(path, cwd)
    } catch { setOperationError({ key: 'sessionSidebar.openFailed' }) }
  }
  const rename = async (id: string, name: string) => {
    name = name.slice(0, 100)
    if (id.startsWith('group:')) {
      if (!update((current) => ({ ...current, groups: current.groups.map((group) => group.id === id ? { ...group, name } : group) }))) throw new Error('sidebar persistence failed')
      return
    }
    try { await props.onRenameSession(id, name); setOperationError(null) }
    catch (error) { setOperationError({ key: 'sessionSidebar.renameFailed', name: sessionsByPath.get(id)?.label ?? t('workspace.newChat') }); throw error }
  }
  const openEditor = (next: Editor) => {
    if (!editor) editorReturnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditor(next)
  }
  const selectOptionAction = (action: () => void) => {
    setOptionsOpen(false)
    optionsTriggerRef.current?.focus({ preventScroll: true })
    action()
  }
  const closeEditor = () => {
    const id = editor?.id ?? editor?.assignPath
    setEditor(null)
    requestAnimationFrame(() => {
      const row = id ? [...(listRef.current?.querySelectorAll<HTMLElement>('[data-resource-id]') ?? [])].find((node) => node.dataset.resourceId === id) : null
      // The sidebar's filter field used to be the last fallback; with it gone,
      // the row and the editor's own origin are the only restore targets.
      const target = row ?? (editorReturnRef.current?.isConnected ? editorReturnRef.current : null)
      target?.focus({ preventScroll: true })
    })
  }
  const hasActions = (id: string) => {
    const kind = groupMap.get(id)?.kind
    return sessionsByPath.has(id) || kind === 'project' || kind === 'chats' || kind === 'projects' || kind === 'custom'
  }
  const resolveContextTarget = (target: EventTarget | null): string | null => {
    const id = target instanceof Element ? target.closest('[data-resource-id]')?.getAttribute('data-resource-id') : null
    return id && hasActions(id) ? id : null
  }
  const toast = useToast()
  const openProjectFolder = async (cwd: string) => {
    try {
      if (!await window.pi.openPath(cwd)) return
    } catch { /* Rejected IPC and OS errors use the same message. */ }
    toast.error({ title: t('sessionSidebar.openProjectFailed') })
  }
  const copyProjectPath = async (cwd: string) => {
    try {
      await navigator.clipboard.writeText(cwd)
      toast.success({ title: t('sessionSidebar.projectPathCopied') })
    } catch {
      toast.error({ title: t('sessionSidebar.copyProjectFailed') })
    }
  }
  const archiveSession = (path: string) => update(current => setSessionArchived(current, path, true))
  const actionsFor = (id: string): Action[] => {
    const session = sessionsByPath.get(id), group = groupMap.get(id)
    const actions: Action[] = []
    const add = (key: string, label: string, icon: IconComponent, run: () => void, destructive = false, separator = false) => actions.push({ key, label, icon, run, destructive, separator })
    if (session) {
      add('pin', t(pinnedPaths.has(id) ? 'workspace.unpinSession' : 'workspace.pinSession'), pinnedPaths.has(id) ? PinOff : Pin, () => { update((current) => toggleSessionPin(current, id)) })
      add('group', t('sessionSidebar.assignGroup'), Layers, () => openEditor({ kind: 'assign', id, name: session.label ?? t('workspace.newChat'), groupId: preferences.groups.find((entry) => entry.sessions.includes(id))?.id ?? 'none' }))
      add('unread', t(unreadPaths.has(id) ? 'sessionSidebar.markRead' : 'sessionSidebar.markUnread'), MessageSquareDashed, () => { update((current) => setSessionUnread(current, id, !current.unread.includes(id))) })
      add('archive', t('sessionSidebar.archive'), Archive, () => archiveSession(id))
      add('rename', t('workspace.renameSession'), Pencil, () => openEditor({ kind: 'session', id, name: session.label ?? '' }), false, true)
      add('rewind', t('rewind.title'), Rewind, () => props.onRewindSession(id, session.cwd))
      add('copy', t('workspace.copySessionId'), Copy, () => props.onCopySessionId(id))
    } else if (group) {
      if (group.kind === 'project' || group.kind === 'chats') add('new', t('workspace.newChat'), MessageSquarePlus, () => props.onNewSession(group.cwd))
      if (group.kind === 'projects') add('folder', t('workspace.openFolder'), FolderInput, props.onOpenFolder)
      if (group.kind === 'custom') {
        add('rename', t('sessionSidebar.renameGroup'), Pencil, () => openEditor({ kind: 'group', id, name: group.label! }))
        add('remove', t('sessionSidebar.removeGroup'), Trash2, () => setRemoveGroup({ id, name: group.label! }), true)
      }
    }
    const peers = session
      ? [...groupMap.values()].find((entry) => !entry.children && entry.sessions.some((row) => row.path === id))?.sessions.map((row) => row.path) ?? []
      : group?.kind === 'project' ? groups.find((entry) => entry.kind === 'projects')?.children?.map((entry) => entry.id) ?? [] : groups.map((entry) => entry.id)
    if (group?.kind === 'project') {
      const cwd = group.cwd!
      add('openFolder', t('sessionSidebar.openProjectFolder'), FolderOpen, () => void openProjectFolder(cwd), false, true)
      add('copyPath', t('sessionSidebar.copyProjectPath'), Copy, () => void copyProjectPath(cwd))
      if (peers.length > 1) {
        add('focusProject', t('sessionSidebar.focusProject'), ChevronsDownUp, () => {
          setExpanded([...expandedIds.filter((key) => groupMap.get(key)?.kind !== 'project'), id])
        }, false, true)
      }
    }
    const index = peers.indexOf(id)
    for (const [targetId, position, key, icon] of [[peers[index - 1], 'before', 'workspace.moveSessionUp', ArrowUp], [peers[index + 1], 'after', 'workspace.moveSessionDown', ArrowDown]] as const) {
      const request = { itemId: id, targetId: targetId ?? null, position }
      if (canMoveSidebarResource(preferences, sessionsByPath, request)) add(position, t(key), icon, () => { move(request) })
    }
    if (session) add('delete', t('workspace.deleteSession'), Trash2, () => props.onDeleteSession(session), true, true)
    if (group?.kind === 'project') add('delete', t('workspace.deleteProject'), Trash2, () => props.onDeleteFolder(group.cwd!), true, true)
    return actions
  }
  const renderActionsMenu = (id: string, close: () => void, context = false): ReactNode => actionsFor(id).map((action) => {
    const Icon = action.icon
    return <div key={action.key}>
      {action.separator ? context ? <ContextMenuSeparator /> : <div className="my-1 h-px bg-border" /> : null}
      {action.key === 'delete'
        ? <DeleteMenuAction key={id} open={context ? contextOpen : true} context={context} label={action.label} icon={Icon}
            onConfirm={() => { close(); action.run() }} />
        : context ? <ContextMenuItem tone={action.destructive ? 'destructive' : 'default'} onSelect={action.run}>
          <Icon aria-hidden="true" className="size-4 shrink-0" /><span>{action.label}</span>
        </ContextMenuItem> : <Button variant={action.destructive ? 'destructive' : 'ghost'} size="sm" onClick={() => { close(); action.run() }}
          className={cn(MENU_ITEM_CLASS, !action.destructive && 'text-foreground')}>
          <Icon aria-hidden="true" className="size-4 shrink-0" /><span>{action.label}</span>
        </Button>}
    </div>
  })
  const labels = useMemo<AISidebarProps['labels']>(() => ({
    actionsFor: (name) => t('sessionSidebar.actionsFor', { name }), renameLabel: (name) => t('sessionSidebar.renameLabel', { name }),
    movePending: t('sessionSidebar.movePending'), moved: (name, target, position) => t(position === 'before' ? 'sessionSidebar.movedBefore' : 'sessionSidebar.movedAfter', { name, target }),
    moveFailed: (name) => t('sessionSidebar.moveFailed', { name }), renameFailed: (name) => t('sessionSidebar.renameFailed', { name })
  }), [t])
  const saveEditor = async () => {
    if (!editor || editorBusyRef.current || (editor.kind !== 'assign' && !editor.name.trim())) return
    editorBusyRef.current = true; setEditorBusy(true); setEditorFailed(false)
    try {
      if (editor.kind === 'new-group') {
        const id = `group:${crypto.randomUUID()}`
        if (!update((current) => {
          const next = { ...current, view: 'groups' as const, groups: [...current.groups, { id, name: editor.name.trim(), sessions: [] }] }
          return editor.assignPath ? assignSessionGroup(next, editor.assignPath, id) : next
        })) throw new Error('sidebar persistence failed')
      } else if (editor.kind === 'assign') {
        if (!update((current) => assignSessionGroup(current, editor.id!, editor.groupId === 'none' ? null : editor.groupId!))) throw new Error('sidebar persistence failed')
      } else await rename(editor.id!, editor.name.trim())
      closeEditor()
    } catch { setEditorFailed(true) }
    finally { editorBusyRef.current = false; setEditorBusy(false) }
  }
  const editorTitle = editor ? t(editor.kind === 'new-group' ? 'sessionSidebar.newGroup' : editor.kind === 'group' ? 'sessionSidebar.renameGroup' : editor.kind === 'assign' ? 'sessionSidebar.assignGroup' : 'workspace.renameSession') : ''

  return <AnimatedSidebarGroup className="session-sidebar min-h-0 flex-1 px-1 py-0">
    <div className="flex h-8 shrink-0 items-center justify-between gap-1 pr-1">
      <div className="flex min-w-0 items-center">
        <AnimatedSidebarGroupLabel className="session-sidebar-heading mb-0 flex h-8 min-w-0 items-center gap-2 pr-2 text-sm font-medium normal-case tracking-normal">
          <span className="truncate">{t('workspace.sessions')}</span>
          <span className="text-micro font-normal tabular-nums text-muted-foreground" aria-label={t('sessionSidebar.count', { count })}>{count}</span>
        </AnimatedSidebarGroupLabel>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Tooltip content={toggleSectionsLabel}>
          <Button variant="ghost" size="icon" aria-label={toggleSectionsLabel} disabled={!groupMap.size}
            onClick={() => setExpanded([...(allExpanded ? [] : groupMap.keys()), ...expandedSubagentIds])}>
            <ToggleSectionsIcon aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
        <SessionSearchTrigger />
        <MorphPopover open={optionsOpen} onOpenChange={setOptionsOpen}>
          <Tooltip content={t('sessionSidebar.options')}><MorphPopoverTrigger><Button ref={optionsTriggerRef} variant="ghost" size="icon" aria-label={t('sessionSidebar.options')} className={cn(preferences.filter !== 'all' && 'text-primary')}><ListFilter aria-hidden="true" className="size-4" /></Button></MorphPopoverTrigger></Tooltip>
          {/* Match the row tooltip gap (8px) plus the header's pr-1 inset (4px). */}
          <MorphPopoverContent side="right" align="start" sideOffset={12} radius="var(--app-radius-card)" className="w-56 max-h-[calc(100dvh-24px)] overflow-y-auto p-3">
            <div className="space-y-4" data-session-options>
              <fieldset><legend className="mb-2 text-xs font-medium text-muted-foreground">{t('sessionSidebar.view')}</legend>
                <RadioGroup value={preferences.view} onValueChange={(view) => changeView(view as SidebarView)} className="gap-2">
                  {(['groups', 'projects', 'timeline'] as const).map((view) => <RadioGroupItem key={view} value={view} label={t(`sessionSidebar.${view}`)} />)}
                </RadioGroup>
              </fieldset>
              <fieldset><legend className="mb-2 text-xs font-medium text-muted-foreground">{t('sessionSidebar.sort')}</legend>
                <RadioGroup value={preferences.sort === 'manual' && preferences.view === 'timeline' ? 'updated' : preferences.sort} onValueChange={(sort) => { update((current) => ({ ...current, sort: sort as SidebarSort })) }} className="gap-2">
                  <RadioGroupItem value="updated" label={t('sessionSidebar.sortUpdated')} />
                  <RadioGroupItem value="created" label={t('sessionSidebar.sortCreated')} />
                  <RadioGroupItem value="manual" label={t('sessionSidebar.sortManual')} disabled={preferences.view === 'timeline'} />
                </RadioGroup>
              </fieldset>
              <fieldset><legend className="mb-2 text-xs font-medium text-muted-foreground">{t('sessionSidebar.filter')}</legend>
                <RadioGroup value={preferences.filter} onValueChange={(filter) => { update((current) => ({ ...current, filter: filter as SidebarFilter })) }} className="gap-2">
                  <RadioGroupItem value="all" label={t('sessionSidebar.all')} /><RadioGroupItem value="running" label={t('sessionSidebar.running')} /><RadioGroupItem value="unread" label={t('sessionSidebar.unread')} />
                </RadioGroup>
              </fieldset>
              {preferences.view === 'groups' ? <div className="border-t border-border pt-2">
                <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-xs" onClick={() => selectOptionAction(() => openEditor({ kind: 'new-group', name: '' }))}><Plus aria-hidden="true" className="size-4" />{t('sessionSidebar.newGroup')}</Button>
              </div> : null}
            </div>
          </MorphPopoverContent>
        </MorphPopover>
      </div>
    </div>
    {preferences.filter !== 'all' ? <div className="flex shrink-0 items-center justify-between px-2 pb-1 text-caption text-muted-foreground"><span>{t(`sessionSidebar.${preferences.filter}`)}</span><Button variant="ghost" size="sm" className="h-6 px-1 text-caption" onClick={clearFilter}>{t('sessionSidebar.clearFilter')}</Button></div> : null}
    {props.saveError ? <p role="alert" className="px-2 pb-2 text-xs text-destructive">{t('workspace.sidebarSaveError')}</p> : null}
    {operationError ? <p role="alert" className="px-2 pb-2 text-xs text-destructive">{t(operationError.key, { name: operationError.name ?? '' })}</p> : null}
    <AnimatedSidebarGroupContent className="relative min-h-0 flex-1 overflow-hidden">
      <ContextMenu open={contextOpen} onOpenChange={(open) => setContextOpen(open && contextTargetRef.current !== null)}>
        <ContextMenuTrigger>
          <div ref={listRef} style={maskImage ? { maskImage, WebkitMaskImage: maskImage } : undefined} className="h-full overflow-y-auto overscroll-contain [overflow-anchor:none]"
            onContextMenu={(event) => {
              const id = resolveContextTarget(event.target)
              if (!id) { event.preventDefault(); return }
              contextTargetRef.current = id
              setContextId(id)
            }}
            onPointerDown={(event) => {
              if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
              const id = resolveContextTarget(event.target)
              // A long press must resolve its own row, while ordinary touch
              // scrolling and section taps remain available on synthetic rows.
              contextTargetRef.current = id
              setContextId(id)
            }}>
            <AISidebar items={items} activeId={activePath} expandedIds={expandedIds} onExpandedIdsChange={setExpanded} allowNesting={false} ariaLabel={t('workspace.sessions')}
              className="sessions-tree group-data-[state=collapsed]/sidebar:flex" labels={labels}
              onInteractionChange={setTreeInteracting}
              canDrag={(item) => item.id.startsWith('folder:') || item.id.startsWith('group:') || item.id === 'section:projects' || item.id === 'section:chats' || sessionsByPath.has(item.id) && (pinnedPaths.has(item.id) || preferences.view !== 'timeline' && preferences.sort === 'manual')}
              canMove={(request) => canMoveSidebarResource(preferences, sessionsByPath, request)}
              onMove={(request) => { if (!move(request)) throw new Error('sidebar persistence failed') }}
              canRename={(item) => sessionsByPath.has(item.id) || item.id.startsWith('group:')}
              hasMenu={(item) => hasActions(item.id)}
              menuClassName="w-52 max-h-[calc(100dvh-24px)] overflow-y-auto"
              onActiveChange={(id) => {
                if (id.startsWith('more:')) { const groupId = id.slice(5); setPages((current) => ({ ...current, [groupId]: (current[groupId] ?? 1) + 1 })); return }
                const session = sessionsByPath.get(id); if (session) void openSession(session.path, session.cwd)
              }}
              onRename={(item, name) => rename(item.id, name)}
              renderMenu={(item, controls) => renderActionsMenu(item.id, controls.close)}
              renderIcon={() => null}
              renderLabel={(item, label) => {
                if (item.id.startsWith('more:')) return <span data-more-row>{label}</span>
                const group = groupMap.get(item.id), session = sessionsByPath.get(item.id)
                if (group) return <SessionSidebarGroupLabel id={item.id} kind={group.kind} count={group.sessions.length}>{label}</SessionSidebarGroupLabel>
                const parent = subagentParents.get(item.id)
                if (parent?.subagents) return <SessionSidebarSubagentsLabel agents={parent.subagents} countLabel={item.label} expanded={expandedSubagents.has(item.id)}
                  activePath={activePath} onOpen={(childPath) => { void openSession(childPath, parent.cwd) }} />
                if (!session) return label
                return <SessionSidebarSessionLabel title={item.label} time={new Date(sessionTimestamp(session, preferences.sort))} formatter={timeFormat}
                  running={runningPaths.has(item.id)} unread={unreadPaths.has(item.id)} />
              }}
              renderRow={(item, row, state) => {
                const disabled = state.renaming || state.menuOpen || state.dragging
                const group = groupMap.get(item.id)
                if (group?.kind === 'project') return <SessionSidebarRowTooltip title={group.cwd ?? item.label} projectCount={group.sessions.length} disabled={disabled}>{row}</SessionSidebarRowTooltip>
                const session = sessionsByPath.get(item.id)
                if (!session) return row
                const time = new Date(sessionTimestamp(session, preferences.sort))
                return <SessionSidebarRowTooltip session={session} title={item.label} time={Number.isFinite(time.getTime()) ? timeFormat.full(time) : undefined}
                  disabled={disabled}>{row}</SessionSidebarRowTooltip>
              }}
              renderActions={(item) => {
                if (sessionsByPath.has(item.id)) {
                  const label = t('sessionSidebar.archive')
                  return <Tooltip content={label} wrapperClassName="pointer-events-none absolute right-11 top-1/2 z-10 -translate-y-1/2">
                    <Button variant="ghost" size="icon" aria-label={label} className="session-group-action size-7 rounded-control hover:bg-transparent"
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() }}
                      onClick={(event) => { event.stopPropagation(); archiveSession(item.id) }}>
                      <Archive aria-hidden="true" className="size-4" />
                    </Button>
                  </Tooltip>
                }
                const group = groupMap.get(item.id)
                if (!group || !['projects', 'project', 'chats'].includes(group.kind)) return null
                const label = group.kind === 'projects' ? t('workspace.openFolder') : group.kind === 'chats' ? t('workspace.newChat') : t('workspace.newChatInFolder', { label: labelFor(group) })
                const Icon = group.kind === 'project' ? MessageSquarePlus : Plus
                return <Tooltip content={label} wrapperClassName="absolute right-11 top-1/2 z-10 -translate-y-1/2"><Button variant="ghost" size="icon" aria-label={label} onClick={(event) => { event.stopPropagation(); if (group.kind === 'projects') props.onOpenFolder(); else props.onNewSession(group.cwd) }} className="session-group-action size-7 rounded-control hover:bg-transparent"><Icon aria-hidden="true" className="size-4" /></Button></Tooltip>
              }}
            />
            {!count && (!sessions.length || preferences.filter !== 'all' || preferences.view === 'timeline') ? <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-xs text-muted-foreground"><Chat01 className="size-5" aria-hidden="true" /><p>{t(preferences.filter !== 'all' ? 'sessionSidebar.noMatches' : 'sessionSidebar.noSessions')}</p></div> : null}
          </div>
        </ContextMenuTrigger>
        {/* The right-click surface must match the row's "…" popover (w-52);
            the shared content's own min-w-56 would otherwise win over a bare w-52. */}
        <ContextMenuContent className="w-52 min-w-52">{contextId ? renderActionsMenu(contextId, () => setContextOpen(false), true) : null}</ContextMenuContent>
      </ContextMenu>
    </AnimatedSidebarGroupContent>
    <CenterMorphModal open={!!editor} onOpenChange={(open) => { if (!open && !editorBusyRef.current) closeEditor() }}>
      <CenterMorphModalContent ariaLabel={editorTitle} closeButtonLabel={t('common.cancel')} initialFocusRef={editor?.kind === 'assign' ? editorCancelRef : editorInputRef} dismissible={!editorBusy} showCloseButton={!editorBusy} className="max-w-md">
        {editor ? <form className="p-5" data-session-editor={editor.kind} onSubmit={(event) => { event.preventDefault(); void saveEditor() }}>
          <h2 className={cn(FORM_PANEL_TITLE, 'pr-8')}>{editorTitle}</h2>
          {editor.kind === 'new-group' || editor.kind === 'assign' ? <p className="mt-1.5 text-caption text-muted-foreground">{t('sessionSidebar.groupDescription')}</p> : null}
          <div data-form-items className="mt-5 grid grid-cols-2 gap-5">
            <div className="col-span-2 flex flex-col gap-1.5">
              {editor.kind === 'assign' ? <><span className={FORM_FIELD_TITLE}>{t('sessionSidebar.groups')}</span><Select value={editor.groupId} onValueChange={(groupId) => setEditor({ ...editor, groupId })} disabled={editorBusy}>
                <SelectTrigger aria-label={t('sessionSidebar.groups')}><SelectValue className="text-sm" /></SelectTrigger>
                <SelectContent portal><SelectItem value="none">{t('sessionSidebar.ungrouped')}</SelectItem>{preferences.groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>)}</SelectContent>
              </Select><Button variant="ghost" size="sm" className="justify-start gap-2 self-start px-0 text-xs" onClick={() => openEditor({ kind: 'new-group', name: '', assignPath: editor.id })}><Plus aria-hidden="true" className="size-4" />{t('sessionSidebar.newGroup')}</Button></> :
                <Input ref={editorInputRef} label={editor.kind === 'session' ? undefined : t('sessionSidebar.groupName')} aria-label={editor.kind === 'session' ? t('workspace.renameSession') : undefined} classNames={FORM_INPUT_LABEL} value={editor.name} maxLength={100} disabled={editorBusy} onChange={(name) => setEditor({ ...editor, name })} />}
            </div>
          </div>
          {editorFailed ? <p role="alert" className="mt-1.5 text-xs text-destructive">{t(editor.kind === 'session' ? 'sessionSidebar.renameFailed' : 'workspace.sidebarSaveError', { name: editor.name })}</p> : null}
          <div className="mt-5 flex justify-end gap-2"><Button ref={editorCancelRef} variant="outline" size="sm" disabled={editorBusy} onClick={closeEditor}>{t('common.cancel')}</Button><Button type="submit" size="sm" disabled={editorBusy || editor.kind !== 'assign' && !editor.name.trim()}>{t('common.save')}</Button></div>
        </form> : null}
      </CenterMorphModalContent>
    </CenterMorphModal>
    <ConfirmDialog open={!!removeGroup} title={t('sessionSidebar.removeGroupTitle')} message={t('sessionSidebar.removeGroupMessage', { name: removeGroup?.name ?? '' })} confirmLabel={t('sessionSidebar.removeGroup')} onClose={() => setRemoveGroup(null)} onConfirm={() => { if (removeGroup) update((current) => ({ ...current, groups: current.groups.filter((group) => group.id !== removeGroup.id), collapsed: current.collapsed.filter((id) => id !== removeGroup.id) })) }} />
  </AnimatedSidebarGroup>
}
