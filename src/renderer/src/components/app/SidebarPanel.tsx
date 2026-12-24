import { TrajectoryPane } from './TrajectoryPane'
import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type Ref, type ReactNode } from 'react'
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react'
import {
  CalendarCheck,
  Chart,
  CheckSquareOffset,
  Folder,
  Globe2,
  MessageSquare,
  Plus,
  SquareTerminal,
  Bug,
  Waypoints,
  GitFork,
  SideChat,
  X
} from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/motion/context-menu'
import { Tooltip } from '@/components/motion/tooltip'
import { DURATION, EASE_OUT } from '@/lib/ease'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { basename } from '@/lib/format'
import { LabelTooltip } from './LabelTooltip'
import { FileTypeIcon } from './FileTypeIcon'
import { MiddleEllipsis } from './MiddleEllipsis'
import { SideChatPane } from './SideChatPane'
import { ReviewPane } from './ReviewPane'
import { ContextDetailPane } from './ContextDetailPane'
import { TerminalPane } from './TerminalPane'
import { DebugPane } from './DebugPane'
import { FilesPane } from './FilesPane'
import { BrowserPane } from './BrowserPane'
import { SubagentAvatar } from './SubagentAvatar'
import { SubagentSessionPane } from './SubagentSessionPane'
import { ScheduledSessionPane } from './ScheduledSessionPane'
import { SidebarTabPicker, type SidebarPaneChoice } from './SidebarTabPicker'
import { GitPane } from './git/GitPane'
import type { GitStore } from '@/state/git-store'
import type { FileBrowserStore } from '@/state/file-browser-store'
import { FilePreviewRetention } from '@/state/file-preview-retention'
import { FilePreviewActivity } from '@/lib/file-preview-activity'
import type { TerminalStore } from '@/state/terminal-store'
import type { DebugStore } from '@/state/debug-store'
import type { SideChatStore } from '@/state/side-chat-store'
import type { PiStore } from '@/state/pi-store'
import type { ChildComposerDraft } from '@/state/composer-draft'
import type { BrowserStore } from '@/lib/browser/store'
import { agentPathForTab, filePathForTab, scheduledPathForTab, type SidebarTabKind, type SidebarTabId, type WorkspaceTabId } from '@/lib/sidebar-tabs'
import { getOpenBrowserPagesRevision } from '@/lib/browser/session'
import type { ModelDTO, SubagentRunDTO } from '../../../../shared/types'

export { agentTabId, agentPathForTab, fileTabId, filePathForTab, scheduledTabId, scheduledPathForTab } from '@/lib/sidebar-tabs'
export type { SidebarTabKind, SidebarTabId } from '@/lib/sidebar-tabs'

/** Fallback width before the workspace has applied the user's panel layout. */
export const SIDEBAR_PANEL_WIDTH = 400

interface SidebarTabSpec extends SidebarPaneChoice {
  /** Content of an opened tab — each pane lands here as it is implemented. */
  render: (props: SidebarPaneProps) => ReactNode
}

/**
 * Data a pane may render, handed in by the workspace that owns it. Panes that
 * don't need it ignore the argument (only the side chat does today).
 */
export interface SidebarPaneProps {
  git?: GitStore
  files: FileBrowserStore
  terminals: TerminalStore
  onNewTerminal: () => void
  onTerminalsEmpty: () => void
  /** Browser state for the visible conversation. Other conversations may
   * still host live guests in independent hidden layers. */
  browserStore: BrowserStore
  onBrowserEmpty: (store: BrowserStore) => void
  /** The workspace store, for panes that read the session's transcript. */
  store: PiStore
  debug: DebugStore
  reviewTurnId: number | null
  onReviewTurnChange: (id: number | null) => void
  onRevealReviewPrompt?: (id: string) => void
  reviewWrapLines: boolean
  onReviewWrapLinesChange: (wrap: boolean) => void
  reviewCollapsed: Record<string, boolean>
  onReviewCollapsedChange: (collapsed: Record<string, boolean>) => void
  sideChat: SideChatStore | null
  /** This session's subagent runs, keyed by the CHILD session file: it names
   * the rail's agent tabs and feeds the pane's status header. */
  agentRuns: ReadonlyMap<string, SubagentRunDTO>
  models: readonly ModelDTO[]
  draftForChild: (path: string) => ChildComposerDraft
  /** Open the rail child in the main chat. */
  onOpenSessionInChat: (path: string) => void
}

/**
 * One registry for the picker, the tab strip and the pane header: adding a
 * pane is one entry here plus its content component, never a shell change.
 */
export const SIDEBAR_TABS: SidebarTabSpec[] = [
  { id: 'git', labelKey: 'git.title', shortcutId: 'openGit', icon: GitFork, render: props => props.git ? <GitPane git={props.git} store={props.store} /> : null },
  { id: 'trajectory', labelKey: 'sidebar.trajectory', shortcutId: 'openTrajectory', icon: Waypoints, render: props => <TrajectoryPane store={props.store} agentRuns={props.agentRuns} /> },
  {
    id: 'review',
    labelKey: 'sidebar.review',
    shortcutId: 'openReview',
    icon: CheckSquareOffset,
    render: (props) => <ReviewPane store={props.store} focusTurnId={props.reviewTurnId} onSelectTurn={props.onReviewTurnChange}
      onRevealPrompt={props.onRevealReviewPrompt}
      wrapLines={props.reviewWrapLines} onWrapLinesChange={props.onReviewWrapLinesChange}
      savedCollapsed={props.reviewCollapsed} onCollapsedChange={props.onReviewCollapsedChange} />
  },
  {
    id: 'context',
    labelKey: 'sidebar.context',
    shortcutId: 'openContext',
    icon: Chart,
    render: (props) => <ContextDetailPane store={props.store} />
  },
  {
    id: 'terminal',
    labelKey: 'sidebar.terminal',
    shortcutId: 'openTerminal',
    icon: SquareTerminal,
    render: (props) => <TerminalPane terminals={props.terminals} onNew={props.onNewTerminal} onEmpty={props.onTerminalsEmpty} />
  },
  {
    id: 'debug',
    labelKey: 'sidebar.debug',
    shortcutId: 'openDebug',
    icon: Bug,
    render: (props) => <DebugPane store={props.store} debug={props.debug} />
  },
  {
    id: 'browser',
    labelKey: 'sidebar.browser',
    shortcutId: 'openBrowser',
    icon: Globe2,
    // Browser guests are hosted in the retained layers below.
    render: () => null
  },
  {
    id: 'files',
    labelKey: 'sidebar.files',
    shortcutId: 'openFiles',
    icon: Folder,
    render: (props) => <FilesPane files={props.files} store={props.store} debug={props.debug} filePath={null} />
  },
  {
    id: 'chat',
    labelKey: 'sidebar.chat',
    shortcutId: 'openSideChat',
    icon: SideChat,
    render: (props) => props.sideChat ? <SideChatPane store={props.sideChat} owner={props.store} models={props.models} /> : null
  }
]

const SIDEBAR_TAB_BY_ID = new Map(SIDEBAR_TABS.map((spec) => [spec.id, spec]))
// Temporarily hide the trajectory card from the new-tab picker.
const PICKER_CHOICES = SIDEBAR_TABS.filter(({ id }) => id !== 'trajectory')

function specFor(kind: SidebarTabKind): SidebarTabSpec {
  const spec = SIDEBAR_TAB_BY_ID.get(kind)
  if (!spec) throw new Error(`Unknown sidebar tab: ${kind}`)
  return spec
}

function tabClass(active: boolean) {
  return cn(
    'h-8 max-w-[calc(100cqw-3rem)] gap-2 pl-2.5 pr-8 duration-100 ease-out motion-reduce:transition-none',
    // Fade in on the target only. A departing fill must not trail across the gap.
    active ? 'bg-surface-selected' : 'transition-[color] hover:bg-interactive-hover motion-safe:hover:transition-colors'
  )
}

/** The add button follows the last tab and stays outside the scrollport. */
function SidebarTabStrip({
  sessionTitle,
  tabs,
  active,
  pickerOpen,
  agentRuns,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseAll,
  onTogglePicker
}: {
  tabs: SidebarTabId[]
  sessionTitle?: string
  active: WorkspaceTabId | null
  pickerOpen: boolean
  agentRuns: ReadonlyMap<string, SubagentRunDTO>
  onSelect: (kind: WorkspaceTabId) => void
  onClose: (kind: SidebarTabId) => void
  onCloseOthers: (kind: SidebarTabId) => void
  onCloseAll: () => void
  onTogglePicker: () => void
}) {
  const { t } = useI18n()
  const scroll = useRef<HTMLDivElement>(null)
  // The tab under the pointer, resolved from the DOM: the strip renders one
  // menu for every tab, so the row identity has to be read at the moment of the
  // right-click (a ref cannot race the trigger's own open).
  const menuTab = useRef<SidebarTabId | null>(null)
  useLayoutEffect(() => {
    const viewport = scroll.current
    const selected = viewport?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (!viewport || !selected) return
    const reveal = () => {
      const tab = selected.getBoundingClientRect(), bounds = viewport.getBoundingClientRect()
      if (tab.left < bounds.left) viewport.scrollLeft += tab.left - bounds.left - 4
      else if (tab.right > bounds.right) viewport.scrollLeft += tab.right - bounds.right + 4
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [active, tabs, sessionTitle])
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <div className="@container flex min-w-0 flex-[1_1_10rem] items-center gap-1"
          onContextMenu={(event) => {
            const wrapper = (event.target as HTMLElement).closest<HTMLElement>('[data-sidebar-tab]')
            menuTab.current = (wrapper?.getAttribute('data-sidebar-tab') as SidebarTabId | null) ?? null
          }}>
          <div ref={scroll} data-window-interactive className="min-w-0 overflow-x-auto px-1 py-1.5">
            <Tabs
              value={active ?? ''}
              onValueChange={(value) => onSelect(value as WorkspaceTabId)}
              variant="pill"
              className="flex w-max"
            >
              <TabsList className="h-8 gap-0.5 bg-transparent p-0">
                {sessionTitle !== undefined && (
                  <div data-sidebar-tab="session" className="flex items-center"
                    onContextMenu={event => event.preventDefault()}
                    onPointerDown={event => { if (event.pointerType !== 'mouse') event.stopPropagation() }}
                    onKeyDown={event => {
                      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) event.preventDefault()
                    }}>
                    <LabelTooltip content={sessionTitle} wrap>
                      <TabsTrigger value="session" showIndicator={false} className={cn(tabClass(active === 'session'), 'pr-2.5')}>
                        <MessageSquare aria-hidden="true" className="size-3.5 shrink-0" />
                        <MiddleEllipsis name={sessionTitle} className="max-w-32 text-sm" />
                      </TabsTrigger>
                    </LabelTooltip>
                  </div>
                )}
                {tabs.map((kind) => {
                  const path = filePathForTab(kind)
                  const agentPath = agentPathForTab(kind)
                  const scheduledPath = scheduledPathForTab(kind)
                  // `specFor` only knows the fixed kinds: an agent/scheduled tab
                  // (like a file tab) takes its own label and icon, and must NOT
                  // be resolved through the registry.
                  const spec = agentPath || scheduledPath ? null : specFor(path ? 'files' : kind as SidebarTabKind)
                  const label = agentPath
                    ? agentRuns.get(agentPath)?.description ?? t('subagent.sessionTab')
                    : scheduledPath ? t('scheduledTasks.pane.title') : path ? basename(path) : t(spec!.labelKey)
                  // A JSX tag name cannot carry a non-null assertion, so the icon
                  // component is bound here where the union still narrows.
                  const TabIcon = spec?.icon
                  const isActive = active === kind
                  return (
                    <div key={kind} data-sidebar-tab={kind} className="group/tab relative flex items-center">
                      <LabelTooltip content={path ?? (agentPath ?? scheduledPath ? label : '')}>
                        <TabsTrigger value={kind} showIndicator={false}
                          className={tabClass(isActive)}>
                          {agentPath ? <SubagentAvatar path={agentPath} className="size-4 shrink-0" /> : scheduledPath ? <CalendarCheck aria-hidden="true" className="size-4 shrink-0" /> : path ? <FileTypeIcon path={path} variant="tab" className="size-4 shrink-0" /> : TabIcon ? <TabIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
                          <MiddleEllipsis name={label} className="max-w-32 text-sm" />
                        </TabsTrigger>
                      </LabelTooltip>
                      <Tooltip
                        content={t('sidebar.closeTab', { label })}
                        wrapperClassName="absolute right-1 z-10"
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('sidebar.closeTab', { label })}
                          onClick={() => onClose(kind)}
                          className={cn(
                            'size-5 rounded-md focus-visible:opacity-100 group-hover/tab:opacity-100',
                            // The active tab keeps its close button visible; the others
                            // reveal it on hover, so the strip stays quiet.
                            isActive ? 'opacity-100' : 'opacity-0'
                          )}
                        >
                          <X aria-hidden="true" className="size-3" />
                        </Button>
                      </Tooltip>
                    </div>
                  )
                })}
              </TabsList>
            </Tabs>
          </div>
          <Tooltip content={t('sidebar.newTab')}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('sidebar.newTab')}
              aria-pressed={pickerOpen}
              onClick={onTogglePicker}
              className={cn('shrink-0', pickerOpen && 'bg-surface-selected text-foreground hover:bg-surface-selected-hover')}
            >
              <Plus aria-hidden="true" className="size-4" />
            </Button>
          </Tooltip>
        </div>
      </ContextMenuTrigger>
      {/* One menu for the whole strip; the tab comes from the row under the
          pointer, so no per-tab wrapper is needed. */}
      <ContextMenuContent ariaLabel={t('sidebar.tabMenu')}>
        <ContextMenuItem onSelect={() => menuTab.current && onClose(menuTab.current)}>
          {t('sidebar.tabClose')}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={tabs.length < 2}
          onSelect={() => menuTab.current && onCloseOthers(menuTab.current)}
        >
          {t('sidebar.tabCloseOthers')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={onCloseAll}>{t('sidebar.tabCloseAll')}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

interface SidebarPanelProps {
  panelRef?: Ref<HTMLElement>
  open: boolean
  titlebarActions: ReactNode
  /** Cover the chat within the inset, leaving the session sidebar accessible. */
  fullscreen?: boolean
  /** Panel width in px, owned by the workspace (it shares one budget with the
   * sidebar and the transcript, and persists what the user dragged). */
  width: number
  /** True while either panel edge is being dragged: the pair is then read
   * straight from `--panel-right` (the drag writes it to the DOM), so a drag
   * costs no React render at all and the panel tracks the pointer exactly —
   * including while the OTHER panel's strip is the one being pulled, which
   * shrinks this one live. */
  resizing?: boolean
  /** True while the resize strip is hovered or dragging: light up the panel's
   * own border line instead of drawing a second one. */
  edgeActive?: boolean
  tabs: SidebarTabId[]
  activeTab: WorkspaceTabId | null
  sessionTitle: string
  sessionActions: ReactNode
  scopeKey: string
  projectCwd: string | null
  pickerOpen: boolean
  onTogglePicker: () => void
  browserHosts: readonly BrowserStore[]
  onSelectTab: (kind: WorkspaceTabId) => void
  onOpenTab: (kind: SidebarTabKind) => void
  onCloseTab: (kind: SidebarTabId) => void
  onCloseOtherTabs: (keep: SidebarTabId) => void
  onCloseAllTabs: () => void
  /** Pane payloads, owned by the workspace (see SidebarPaneProps). */
  pane: SidebarPaneProps
}

function BrowserLayer({ store, onEmpty, current, active }: {
  store: BrowserStore
  onEmpty: (store: BrowserStore) => void
  current: boolean
  active: boolean
}) {
  const interactive = useIsPresent() && active
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (!interactive && focused instanceof HTMLElement && layer.current?.contains(focused)) focused.blur()
  }, [interactive])

  return (
    <div ref={layer} aria-hidden={!interactive || undefined}
      data-browser-workspace={store.sessionId ?? ''}
      className={cn('absolute inset-0', !interactive && 'pointer-events-none opacity-0')}>
      <BrowserPane store={store} current={current} active={interactive} onEmpty={() => onEmpty(store)} />
    </div>
  )
}

function PresentedContent({ children }: { children: ReactNode }) {
  return useIsPresent() ? children : null
}

const FilePreviewLayer = memo(function FilePreviewLayer({ active, files, path, store, debug }: {
  active: boolean
  files: FileBrowserStore
  path: string
  store: PiStore
  debug: DebugStore
}) {
  const present = useIsPresent()
  const layer = useRef<HTMLDivElement>(null)
  const size = useRef<{ width: number; height: number } | undefined>(undefined)
  useLayoutEffect(() => {
    const element = layer.current
    if (!element) return
    if (!active) {
      const focused = document.activeElement
      if (focused instanceof HTMLElement && element.contains(focused)) focused.blur()
      const selection = document.getSelection()
      if (selection?.anchorNode && element.contains(selection.anchorNode)) selection.removeAllRanges()
      return
    }
    const { width, height } = element.getBoundingClientRect()
    size.current = { width, height }
    const observer = new ResizeObserver(([box]) => {
      const { width, height } = box.contentRect
      size.current = { width, height }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [active, present])

  if (!present) return null

  // A collapsed rail or another conversation's layout must not resize hidden
  // scrollports and clamp their offsets or change the fit of a PDF.
  return <div ref={layer} data-sidebar-file-preview={active ? 'active' : 'retained'}
    inert={!active} aria-hidden={!active || undefined} style={active ? undefined : size.current}
    className={cn('absolute inset-0', !active && 'invisible pointer-events-none')}>
    <FilePreviewActivity.Provider value={active}>
      <FilesPane files={files} store={store} debug={debug} filePath={path} />
    </FilePreviewActivity.Provider>
  </div>
})

/**
 * Full-height rail with its own title row above the active pane or picker.
 * Fullscreen anchors to the workspace inset so it follows the session
 * sidebar during resizing without remounting the active pane.
 */
export function SidebarPanel({
  panelRef,
  open,
  titlebarActions,
  fullscreen = false,
  width,
  resizing = false,
  edgeActive = false,
  tabs,
  activeTab: selected,
  sessionTitle,
  sessionActions,
  scopeKey,
  projectCwd = null,
  pickerOpen,
  onTogglePicker,
  browserHosts = [],
  onSelectTab,
  onOpenTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  pane
}: SidebarPanelProps) {
  const { t } = useI18n()
  const reduce = useReducedMotion()
  const sessionActive = selected === 'session'
  const activeTab = sessionActive ? null : selected
  const hasTabs = tabs.length > 0
  const browserPaneLive = open && !pickerOpen && activeTab === 'browser'
  const filePath = open && !pickerOpen ? filePathForTab(activeTab) : null
  const [filePreviews] = useState(() => new FilePreviewRetention())
  const retainedFiles = useSyncExternalStore(filePreviews.subscribe, filePreviews.getSnapshot)
  // Keep DOM order stable independently of recency, especially for webviews.
  const fileLayers = [...retainedFiles].sort((a, b) => a.id - b.id)
  useLayoutEffect(() => { filePreviews.show(pane.files, filePath) }, [filePreviews, pane.files, filePath, retainedFiles])
  useEffect(() => filePreviews.clear, [filePreviews])

  return (
    <AnimatePresence initial={false}>
      {open || browserHosts.length > 0 || retainedFiles.length > 0 ? (
        <motion.aside
          ref={panelRef}
          key="sidebar-panel"
          aria-label={t('sidebar.title')}
          aria-hidden={!open || undefined}
          data-panel="right"
          data-panel-fullscreen={fullscreen || undefined}
          initial={{ width: 0, opacity: 0 }}
          animate={{
            width: open ? (fullscreen ? '100%' : resizing ? 'var(--panel-right)' : width) : 0,
            opacity: open ? 1 : 0
          }}
          exit={{ width: 0, opacity: 0 }}
          transition={
            reduce || resizing ? { duration: 0 } : { duration: DURATION.base, ease: EASE_OUT }
          }
          className={cn(
            'shrink-0 overflow-hidden bg-background',
            sessionActive ? 'col-start-1 row-start-1 row-span-2 grid grid-rows-subgrid' :
              fullscreen ? 'absolute inset-y-0 right-0 z-30' : 'relative',
            !open && 'pointer-events-none'
          )}
        >
          {/* The 1px left rule is drawn by this column, never by the aside:
              the aside's animated width is its BORDER box, so a border up
              there would shrink its content box by a pixel while this column —
              pinned to the rail's docked width so a fold clips instead of
              reflowing the pane — kept asking for the whole width. The column
              then spilt 1px past the rail's right edge (clipped by the aside),
              and every right-aligned control inside it sat 1px further right
              than the same control in fullscreen: switching the rail to
              fullscreen nudged the pane's whole right edge. On this box the
              column's border box IS the aside's content box, so both states
              resolve to identical pixels, and a fold (or the kept-alive fold at
              width 0) clips the rule away with the panel — no animated border
              width, and the theme token stays intact.

              FULLSCREEN is the one state where the rule goes invisible rather
              than gone: the rail then anchors to the workspace inset, whose
              left edge sits exactly on the session sidebar's right border (the
              drag strip's 3px straddle is pulled back by the inset), so a
              painted rule here stacked a second 1px line against that sidebar
              rule — a 2px seam. The boundary belongs to the session sidebar,
              exactly as it does against the chat when the rail is folded. The
              1px stays TRANSPARENT rather than removed so this box keeps the
              same border box in both states: dropping the width instead left
              the pane a pixel wider in fullscreen than when docked. */}
          <div
            className={cn(
              'border-l',
              sessionActive ? 'row-span-2 grid grid-rows-subgrid min-w-0' : 'flex h-full flex-col',
              fullscreen ? 'border-l-transparent' : 'app-rail-rule',
              edgeActive && 'app-edge-active'
            )}
            style={{ width: fullscreen ? '100%' : resizing ? 'var(--panel-right)' : width }}
          >
            {/* A narrow rail can share its top edge with native caption
                buttons. Wrap the tabs below the controls when necessary. */}
            <PresentedContent>
              <header data-sidebar-tabs inert={!open}
                className={cn('window-titlebar flex min-w-0 shrink-0 flex-wrap-reverse items-center gap-x-1 app-title-rule pl-1.5',
                  sessionActive && '@container/chat')}>
                {hasTabs || fullscreen ? (
                  <SidebarTabStrip
                    key={scopeKey}
                    tabs={tabs}
                    sessionTitle={fullscreen ? sessionTitle : undefined}
                    active={pickerOpen ? null : selected}
                    pickerOpen={pickerOpen || (!hasTabs && !sessionActive)}
                    agentRuns={pane.agentRuns}
                    onSelect={onSelectTab}
                    onClose={onCloseTab}
                    onCloseOthers={onCloseOtherTabs}
                    onCloseAll={onCloseAllTabs}
                    onTogglePicker={onTogglePicker}
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate pl-2 text-sm text-muted-foreground">{t('sidebar.newTab')}</span>
                )}
                <div className="ml-auto flex min-h-[calc(var(--app-titlebar-height)-1px)] shrink-0 items-center pr-(--rail-toggle-inset)">
                  {open && sessionActions}
                  {open && titlebarActions}
                </div>
              </header>
            </PresentedContent>

            <div className="sidebar-pane-container relative min-h-0 min-w-0 flex-1">
              {browserHosts.map(browser => (
                <BrowserLayer key={JSON.stringify([browser.sessionId, getOpenBrowserPagesRevision(browser.sessionId)])}
                  store={browser} onEmpty={pane.onBrowserEmpty}
                  current={browser === pane.browserStore} active={browser === pane.browserStore && browserPaneLive} />
              ))}
              {fileLayers.map(entry => (
                <FilePreviewLayer key={entry.id} files={entry.files} path={entry.path} store={pane.store} debug={pane.debug}
                  active={entry.deadline === null && entry.files === pane.files && entry.path === filePath} />
              ))}
              <PresentedContent key={scopeKey}>
                {open && !sessionActive && (!hasTabs || pickerOpen ? (
                  <SidebarTabPicker choices={PICKER_CHOICES} projectCwd={projectCwd} files={pane.files} onOpen={onOpenTab} />
                ) : activeTab && activeTab !== 'browser' && !filePath && (() => {
                  const agentPath = agentPathForTab(activeTab)
                  if (agentPath) {
                    return (
                      <SubagentSessionPane
                        key={agentPath}
                        sessionPath={agentPath}
                        run={pane.agentRuns.get(agentPath) ?? null}
                        models={pane.models}
                        draft={pane.draftForChild(agentPath)}
                        reviewWrapLines={pane.reviewWrapLines}
                        onReviewWrapLinesChange={pane.onReviewWrapLinesChange}
                        onOpenInChat={pane.onOpenSessionInChat}
                      />
                    )
                  }
                  const scheduledPath = scheduledPathForTab(activeTab)
                  if (scheduledPath) {
                    return <ScheduledSessionPane sessionPath={scheduledPath} />
                  }
                  return specFor(activeTab as SidebarTabKind).render(pane)
                })())}
              </PresentedContent>
            </div>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  )
}
