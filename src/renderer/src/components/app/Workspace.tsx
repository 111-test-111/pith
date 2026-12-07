import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { isNothingToCompactError } from '../../../../shared/compaction-errors'
import { goalCanBeReplaced } from '../../../../shared/goal'
import type { MemorySourceLocation } from '../../../../shared/memory'
import { optimisticEchoText } from '@/lib/attachments'
import {
  ArrowsInLineHorizontal,
  ArrowsOutLineHorizontal,
  ChevronRight,
  Folder,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PinLocation,
  PictureInPicture2,
  Minimize2,
  RefreshCw,
  Settings as SettingsIcon,
} from '@/lib/icons'
import { ChatApp } from '@/components/agents/chat-app'
import { SessionsSidebar } from './SessionsSidebar'
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarInset,
  AnimatedSidebarTrigger
} from '@/components/motion/animated-sidebar'
import { ThemeButton } from './ThemeButton'
import { useToast } from './ToastProvider'
import { SandboxEscalationPanel } from './SandboxEscalationPanel'
import { AskUserPanel } from './AskUserPanel'
import { WindowTitlebar } from './WindowTitlebar'
import { TitlebarOverflow } from './TitlebarOverflow'
import { useOverflowFade } from '@/lib/hooks/use-overflow-fade'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { basename } from '@/lib/format'
import { cn } from '@/lib/utils'
import { extractUserParts } from '@/lib/user-message'
import { useI18n } from '@/i18n'
import type {
  AssistantMsg,
  ImageContent,
  ModelDTO,
  ModelRefDTO,
  RecalledItemDTO,
  RewindMode,
  SessionSnapshotDTO,
  SessionSummaryDTO,
  ThinkingLevel,
  UserMsg
} from '../../../../shared/types'
import { PiStore } from '@/state/pi-store'
import { useSidebarGlass } from '@/lib/sidebar-glass'
import { SidebarGlassWash, sidebarGlassPanelClassName } from './SidebarGlass'
import type { StreamingBehavior } from '@/lib/streaming-behavior'
import { ChatView, type ReviewPromptLocation } from './ChatView'
import { Composer } from './Composer'
import { SubagentAvatarProvider } from './SubagentAvatar'
import { SubagentComposer } from './SubagentComposer'
import { BROWSER_ANNOTATION_EVENT } from './BrowserAnnotate'
import type { NewSessionContext } from './NewSession'
import { EditMessageDialog, type EditMessagePayload } from './EditMessageDialog'
import { SettingsPage } from './settings/SettingsPage'
import { ScheduledTasksView } from './scheduled-tasks/ScheduledTasksView'
import { useScheduledTasks } from '@/state/scheduled-tasks-store'
import { SidebarPanel } from './SidebarPanel'
import { agentTabId, type SidebarTabKind, type SidebarTabId } from '@/lib/sidebar-tabs'
import { SessionSearch } from './SessionSearch'
import { AppCommandPalette } from './CommandPalette'
import {
  dispatchGuestIdentity,
  guestRelayIdentities
} from '@/lib/shortcuts/shortcut-dispatcher'
import {
  useShortcutBindings,
  useShortcutDispatcher,
  useShortcutHandlers,
  type ShortcutHandlers
} from '@/lib/shortcuts/use-shortcuts'
import {
  forgetSidebarSessions, loadSidebarPreferences, saveSidebarPreferences, setSessionUnread, type SessionSidebarPreferences
} from '@/lib/session-sidebar'
import { PanelResizeHandle } from './PanelResizeHandle'
import {
  CHAT_MIN,
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  clampPanelWidth,
  fitPanelLayout,
  loadPanelLayout,
  savePanelLayout,
  type PanelLayout
} from '@/lib/panel-layout'
import { watchSshTerminals } from '@/state/terminal-store'
import { DebugStore } from '@/state/debug-store'
import { WorkspacePanes, paneSessionKey } from '@/state/workspace-panes'
import { WebLinkViewContext } from '@/lib/browser/open-link'
import { useWorkspaceBrowsers } from '@/lib/browser/use-workspace-browsers'
import type { FileView } from '@/state/file-browser-store'
import { FileNavigationProvider, type FileTarget } from '@/lib/file-navigation'
import { AuthBridge } from './AuthBridge'
import { isInlineAuthClaimed } from '@/lib/inline-auth'
import { AlertTriangle, Rewind } from '@/lib/icons'
import { RewindDialog } from './RewindDialog'
import type { AuthNotifyDTO, AuthPromptDTO } from '../../../../shared/types'
import type { UiStyle } from '@/lib/ui-style'

interface WorkspaceProps {
  store: PiStore
  accent: string
  onAccentChange: (accent: string) => void
  uiStyle: UiStyle
  onUiStyleChange: (style: UiStyle) => void
}

interface DeleteTarget {
  kind: 'session' | 'folder'
  /** Session file path, or folder cwd for project deletion. */
  id: string
}

type SidebarSession = SessionSummaryDTO & {
  firstMessagePreview?: { requestId: string; committed: boolean }
}


/**
 * Whether a resend's snapshot already carries the re-prompted user message.
 * The rewind drops every entry at/after the target, so a user message newer
 * than the target can only be the fresh one the snapshot happened to catch.
 */
function snapshotHasResentUser(snapshot: SessionSnapshotDTO, targetTimestamp: number): boolean {
  for (let index = snapshot.messages.length - 1; index >= 0; index--) {
    const message = snapshot.messages[index]
    if (message.role === 'user') return message.timestamp > targetTimestamp
  }
  return false
}

export function Workspace({ store, accent, onAccentChange, uiStyle, onUiStyleChange }: WorkspaceProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [continuingPaths, setContinuingPaths] = useState<ReadonlySet<string>>(new Set())
  const continueRequests = useRef(new Set<string>())
  const titleFade = useOverflowFade()
  // One keyboard dispatcher owns every app shortcut (lib/shortcuts); the
  // workspace registers the shell-level commands further down, the composer
  // registers stopAgent, and the vendored ⌘B/⌘K listeners are disabled.
  useShortcutDispatcher()
  const shortcutBindings = useShortcutBindings()
  // A focused webview guest emits no DOM keydown: push the current binding
  // identities to main, which relays matching presses back for dispatch.
  useEffect(() => {
    window.pi.setBrowserAppShortcuts(guestRelayIdentities())
  }, [shortcutBindings])
  useEffect(
    () =>
      window.pi.onBrowserGuestAppShortcut(({ identity, repeat }) =>
        dispatchGuestIdentity(identity, repeat)
      ),
    []
  )
  const [sidebarPreferences, setSidebarPreferences] = useState(loadSidebarPreferences)
  const sidebarPreferencesRef = useRef(sidebarPreferences)
  const [sidebarSaveError, setSidebarSaveError] = useState(false)
  /** Shared title-row/sidebar glass (Settings → Appearance, default on).
   * WindowTitlebar subscribes separately; the setter lives in Settings. */
  const [sidebarGlass] = useSidebarGlass()
  const persistSidebarPreferences = useCallback((update: (current: SessionSidebarPreferences) => SessionSidebarPreferences): boolean => {
    try {
      const next = update(sidebarPreferencesRef.current)
      if (next === sidebarPreferencesRef.current) return true
      saveSidebarPreferences(next)
      sidebarPreferencesRef.current = next
      setSidebarPreferences(next)
      setSidebarSaveError(false)
      return true
    } catch {
      setSidebarSaveError(true)
      return false
    }
  }, [])
  // Shell slice only: its identity is stable across streaming deltas, so the
  // sidebar/header/composer don't re-render while ChatView streams.
  const shell = useSyncExternalStore(store.subscribe, store.getShell)
  // Subscribe to a boolean so transcript deltas never re-render the shell.
  // Errors/notices still belong to ChatView, even before the first message.
  const isNewSession = useSyncExternalStore(store.subscribe, () => {
    const state = store.getState()
    return state.ready && !state.subagentChild && state.messages.length === 0 && !state.isStreaming &&
      !state.streaming && !state.error && !state.notice
  })
  const [models, setModels] = useState<ModelDTO[]>([])
  const [sessions, setSessions] = useState<SidebarSession[]>([])
  const [sessionsLoaded, setSessionsLoaded] = useState(false)
  const sessionListRequest = useRef(0)
  const dockUnreadCount = useMemo(() => {
    if (!sessionsLoaded || window.pi.platform !== 'darwin') return null
    if (sidebarPreferences.unread.length === 0) return 0
    const unread = new Set(sidebarPreferences.unread)
    return sessions.reduce((count, session) => count + Number(unread.has(session.path)), 0)
  }, [sessionsLoaded, sessions, sidebarPreferences.unread])
  useEffect(() => {
    if (dockUnreadCount !== null) window.pi.setDockUnreadCount?.({ count: dockUnreadCount })
  }, [dockUnreadCount])
  const [folders, setFolders] = useState<string[]>([])
  /** Settings → General decides whether the composer's model/permission
   * pickers stay usable during a run; main reads the same persisted value. */
  const [allowMidRunChanges, setAllowMidRunChanges] = useState(false)
  const [composerPredictions, setComposerPredictions] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<string | null>(null)
  const [memoryLocation, setMemoryLocation] = useState<MemorySourceLocation | null>(null)
  const [reviewPrompt, setReviewPrompt] = useState<ReviewPromptLocation | null>(null)
  const clearReviewPrompt = useCallback(() => setReviewPrompt(null), [])
const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  /** ⌘K palette and ⌘⇧F session search: controlled here so the shortcut
   * dispatcher owns their toggle keys (each surface re-admits its own key
   * through data-shortcut-passthrough to toggle closed). */
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [sessionSearchOpen, setSessionSearchOpen] = useState(false)
  // The scheduled tasks surface opens over the chat like Settings does; the
  // badge count rides the push-fed store.
  const [scheduledOpen, setScheduledOpen] = useState(false)
  const showWorkspaceForBrowserLink = useCallback(() => {
    setSettingsOpen(false)
    setSettingsSection(null)
    setScheduledOpen(false)
  }, [])
  const { unreadCount: scheduledUnread } = useScheduledTasks()
  const [panes] = useState(() => new WorkspacePanes())
  const scope = panes.forSession(paneSessionKey(shell))
  const { cwd: scopeCwd, sessionId: scopeSessionId, projectless, subagentParentPath } = shell
  useLayoutEffect(() => {
    panes.identify(scope.key, { cwd: scopeCwd, sessionId: scopeSessionId, projectless, subagentParentPath })
  }, [panes, scope.key, scopeCwd, scopeSessionId, projectless, subagentParentPath])
  const { mode: sidePanelMode, tabs: sidePanelTabs, active: sidePanelTab, pickerOpen, reviewTurnId, reviewWrapLines } =
    useSyncExternalStore(scope.subscribe, scope.getSnapshot)
  const sidePanelOpen = sidePanelMode !== 'closed'
  const sidePanelFullscreen = sidePanelMode === 'fullscreen'
  const setSidePanelOpen = scope.setOpen
  const { files, git, terminals } = scope
  const { current: browserStore, hosts: browserHosts, open: openBrowser, close: closeBrowser, onEmpty: onBrowserEmpty, forget: forgetBrowser } =
    useWorkspaceBrowsers(store, panes, scope, sessions, sidePanelTabs.includes('browser'), sidePanelOpen, showWorkspaceForBrowserLink)
  const sideChat = sidePanelTab === 'chat' ? scope.chat(shell.sessionPath) : null
  const conversationVisible = !settingsOpen && !scheduledOpen && !sidePanelFullscreen
  const conversationVisibleRef = useRef(conversationVisible)
  // The embedded browser's CDP connection can emulate Chromium page focus.
  const observeWindowFocus = window.pi.platform === 'darwin' ? window.pi.observeWindowFocus : undefined
  const windowFocusedRef = useRef(false)
  const isViewingSession = useCallback((path: string) =>
    store.getShell().sessionPath === path && conversationVisibleRef.current &&
    document.visibilityState === 'visible' &&
    (observeWindowFocus ? windowFocusedRef.current : document.hasFocus()), [observeWindowFocus, store])
  const markFocusedSessionRead = useCallback(() => {
    const path = store.getShell().sessionPath
    if (!path || !isViewingSession(path)) return
    persistSidebarPreferences((current) => current.unread.includes(path) ? setSessionUnread(current, path, false) : current)
  }, [store, isViewingSession, persistSidebarPreferences])
  // A selected chat can still be unseen behind another page or an unfocused
  // window. Returning to its transcript acknowledges the completed response.
  useLayoutEffect(() => {
    conversationVisibleRef.current = conversationVisible
    markFocusedSessionRead()
  }, [conversationVisible, markFocusedSessionRead])
  useEffect(() => {
    const off = observeWindowFocus?.(({ focused }) => {
      if (windowFocusedRef.current === focused) return
      windowFocusedRef.current = focused
      if (focused) markFocusedSessionRead()
    })
    if (!observeWindowFocus) window.addEventListener('focus', markFocusedSessionRead)
    document.addEventListener('visibilitychange', markFocusedSessionRead)
    return () => {
      off?.()
      if (!observeWindowFocus) window.removeEventListener('focus', markFocusedSessionRead)
      document.removeEventListener('visibilitychange', markFocusedSessionRead)
    }
  }, [markFocusedSessionRead, observeWindowFocus])
  /** Left session sidebar open state — controlled so the shell knows how much
   * room the panels actually take, and so the resize strip can toggle it. */
  const [sidebarOpen, setSidebarOpen] = useState(true)
  /**
   * Panel widths the user has SET (dragged), persisted. Kept apart from what is
   * on screen: a narrow window fits the panels down, and widening it again must
   * bring back the widths the user chose rather than ratchet them narrower for
   * good.
   */
  const [panelPreference, setPanelPreference] = useState(loadPanelLayout)
  /** Shell width the fit is computed against (panel widths share its budget). */
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)
  /** Which panel edge is being dragged right now (widths are direct then). */
  const [resizing, setResizing] = useState<'left' | 'right' | null>(null)
  /** Resize strips that are hovered or dragging, so the panel border they sit
   * on can light up. */
  const [activeEdge, setActiveEdge] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false
  })
  /** Width captured when a drag starts, so each move is start + total travel. */
  const dragStartWidth = useRef(0)
  /** The pair a drag is currently showing — committed to state on release. */
  const dragPair = useRef<PanelLayout | null>(null)
  /** The two panel elements that carry their own width; written directly while
   * a drag runs (see `applyPanelWidth`), and from the layout effect otherwise. */
  const leftPanelRef = useRef<HTMLElement | null>(null)
  const rightPanelRef = useRef<HTMLElement | null>(null)
  const [debugStore] = useState(() => new DebugStore())
  useEffect(() => () => debugStore.dispose(), [debugStore])
  const paneMount = useRef(0)
  useEffect(() => {
    const mount = ++paneMount.current
    window.addEventListener('pagehide', panes.flush)
    return () => {
      window.removeEventListener('pagehide', panes.flush)
      // React may immediately reattach this effect to the same stores.
      queueMicrotask(() => { if (paneMount.current === mount) panes.dispose() })
    }
  }, [panes])
  useEffect(() => watchSshTerminals(path => panes.forSession(path).terminals, path => {
    const owner = panes.forSession(path)
    if (!owner.getSnapshot().tabs.includes('terminal')) {
      owner.open('terminal', paneSessionKey(store.getShell()) === path)
    }
  }), [panes, store])
  useEffect(() => {
    return window.pi.onDebugTerminalRequest((request) => {
      const owner = panes.forSession(request.sessionPath)
      void owner.terminals.spawnForDebug(request.cwd, request.title).then((result) => {
        if ('error' in result) {
          window.pi.debugTerminalResponse({ requestId: request.requestId, error: result.error })
          return
        }
        window.pi.debugTerminalResponse({ requestId: request.requestId, shellProcessId: result.pid, terminalId: result.id })
        owner.open('terminal', paneSessionKey(store.getShell()) === request.sessionPath)
      })
    })
  }, [panes, store])

  /** Each browser annotation gets a fresh append request. Composer inserts it
   * through the native editor so text, selection and undo stay in sync. */
  const [composerAppend, setComposerAppend] = useState<{ text: string; seq: number } | null>(null)
  const composerAppendSeqRef = useRef(0)
  useEffect(() => {
    const onAnnotation = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: unknown }>).detail
      if (typeof detail?.text !== 'string' || detail.text.length === 0) return
      composerAppendSeqRef.current += 1
      setComposerAppend({ text: detail.text, seq: composerAppendSeqRef.current })
    }
    window.addEventListener(BROWSER_ANNOTATION_EVENT, onAnnotation)
    return () => window.removeEventListener(BROWSER_ANNOTATION_EVENT, onAnnotation)
  }, [])
  const [authPrompt, setAuthPrompt] = useState<AuthPromptDTO | null>(null)
  const [authNotify, setAuthNotify] = useState<AuthNotifyDTO[]>([])
  const [rewindTarget, setRewindTarget] = useState<{ path: string; messageTimestamp?: number; messageEntryId?: string; mode?: RewindMode } | null>(null)
  const [rewindWarning, setRewindWarning] = useState(false)
  const closeRewind = useCallback(() => setRewindTarget(null), [])
  /** One anchored open shared by both entry points: the message names the
   * checkpoint, the mode is what the entry point stands for. */
  const openRewindAt = useCallback((message: UserMsg, mode: RewindMode) => {
    const path = store.getShell().sessionPath
    if (path) setRewindTarget({ path, messageTimestamp: message.timestamp, messageEntryId: message.sessionEntryId, mode })
  }, [store])
  const rewindMessage = useCallback((message: UserMsg) => openRewindAt(message, 'conversation'), [openRewindAt])
  /** The changed-files list's Undo: the same checkpoint, but the restore is
   * preselected to files-only — the workspace writes go, the chat stays. */
  const undoFilesTurn = useCallback((message: UserMsg) => openRewindAt(message, 'files'), [openRewindAt])
  useEffect(() => {
    const path = shell.sessionPath
    setRewindWarning(false)
    if (!path) return
    let cancelled = false, request = 0
    const refresh = async () => {
      const sequence = ++request
      try {
        const reply = await window.pi.rewindList(path)
        if (cancelled || sequence !== request) return
        setRewindWarning('error' in reply || !!reply.value.error)
        if ('value' in reply && reply.value.pending.length) setRewindTarget({ path })
      } catch { if (!cancelled && sequence === request) setRewindWarning(true) }
    }
    void refresh()
    const unsubscribe = window.pi.onRewind(event => { if (event.sessionPath === path) void refresh() })
    return () => { cancelled = true; unsubscribe() }
  }, [shell.sessionPath])
  /** Paths of sessions with a live agent run, tracked from pi events. The
   * event stream keeps a background turn's spinner after the user switches
   * to another session, when the session list itself is not re-read. */
  const [liveSessionPaths, setLiveSessionPaths] = useState<ReadonlySet<string>>(new Set())
  /** Only the latest navigation may reconcile the shell or re-arm predictions. */
  const navigationRequest = useRef(0)
  const [navigationPending, setNavigationPending] = useState(false)
  const beginNavigation = useCallback(() => {
    setNavigationPending(true)
    return ++navigationRequest.current
  }, [])
  const finishNavigation = useCallback((request: number) => {
    if (request === navigationRequest.current) setNavigationPending(false)
  }, [])
  /** Latest model/thinking change still in flight, so an immediate Resend from
   * the edit dialog waits for it instead of re-prompting on the old model. */
  const settingsPending = useRef<Promise<unknown>>(Promise.resolve())
  /** The user message open in the edit-and-resend dialog, if any. */
  const [editTarget, setEditTarget] = useState<UserMsg | null>(null)
  /** Model + thinking level captured when the dialog opens, restored on Cancel
   * so dismissing the editor leaves no session change behind. */
  const editBaseline = useRef<{ model: ModelRefDTO | null; thinkingLevel: ThinkingLevel } | null>(
    null
  )
  /** Bumped on resend/retry so the transcript jumps back to the live edge
   * (the retried user message) even if the user had scrolled up or the
   * rewind left the scroll position mid-history. */
  const [scrollResetKey, setScrollResetKey] = useState(0)

  const refreshModels = useCallback(async () => {
    try {
      setModels(await window.pi.models())
    } catch {
      /* provider discovery failures are non-fatal */
    }
  }, [])

  const refreshSessions = useCallback(async () => {
    const request = ++sessionListRequest.current
    try {
      const listed = await window.pi.listSessions()
      if (request !== sessionListRequest.current) return
      // An index read can finish before the SDK has persisted a new message.
      // Keep those rows until the listing supplies their authoritative data.
      setSessions((current) => {
        if (!current.some((session) => session.firstMessagePreview)) return listed
        const paths = new Set(listed.map((session) => session.path))
        return [...current.filter((session) => session.firstMessagePreview && !paths.has(session.path)), ...listed]
      })
      setSessionsLoaded(true)
    } catch {
      /* ignore */
    }
  }, [])

  const settleFirstMessagePreview = useCallback((path: string, committed: boolean, requestId?: string) => {
    setSessions((current) => {
      const preview = current.find((session) => session.path === path)?.firstMessagePreview
      if (!preview || preview.committed || (requestId && requestId !== preview.requestId)) return current
      if (!committed) return current.filter((session) => session.path !== path)
      return current.map((session) => session.path === path
        ? { ...session, firstMessagePreview: { ...preview, committed: true } }
        : session)
    })
  }, [])

  const refreshFolders = useCallback(async () => {
    try {
      setFolders((await window.pi.appInfo()).folders)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    void refreshSessions()
    void refreshFolders()
    const offEvent = window.pi.onEvent((event) => {
      // Track agent runs per session from the event stream: they are emitted for
      // background sessions too, so the sidebar spinner survives switching away
      // from a running session. `agent_settled` (not `agent_end`) ends the run:
      // auto-retry, compaction and queued messages continue after agent_end.
      const path = event.sessionPath
      const committedUser = event.type === 'message_end' && event.message?.role === 'user'
      const finished = (event.type === 'agent_settled' && !event.continuing) || event.type === 'pi_error'
      if (path) {
        if (event.type === 'agent_start') {
          setLiveSessionPaths((current) => (current.has(path) ? current : new Set(current).add(path)))
        } else if (finished) {
          setLiveSessionPaths((current) => {
            if (!current.has(path)) return current
            const next = new Set(current)
            next.delete(path)
            return next
          })
        }
        if (event.type === 'agent_settled' && !event.continuing && !event.userAborted &&
          !event.subagentChild && !isViewingSession(path)) {
          persistSidebarPreferences((current) => current.unread.includes(path) ? current : setSessionUnread(current, path, true))
        }
        if (committedUser || finished) settleFirstMessagePreview(path, committedUser)
        if (event.type === 'prompt_skipped' && event.promptRequestId) {
          settleFirstMessagePreview(path, false, event.promptRequestId)
        }
      }
      if (
        event.type === 'agent_start' ||
        event.type === 'agent_end' ||
        event.type === 'agent_settled' ||
        event.type === 'pi_error' ||
        event.type === 'session_info_changed' ||
        (event.type === 'subagents_update' && event.subagentListChanged) ||
        committedUser
      ) {
        void refreshSessions()
      }
    })
    const offPrompt = window.pi.onAuthPrompt((prompt) => {
      // A provider detail page driving its own OAuth flow renders the
      // interaction inline; the global overlay stays out of the way.
      if (isInlineAuthClaimed(prompt.providerId)) return
      setAuthPrompt(prompt)
    })
    const offDismiss = window.pi.onAuthDismiss(({ requestId, providerId }) => {
      // The SDK settled a prompt out of band (or it timed out) — drop its dialog.
      setAuthPrompt((current) =>
        current && (current.requestId === requestId || current.providerId === providerId)
          ? null
          : current
      )
      // A finished/cancelled login also closes its result UI (device code, links).
      if (providerId) setAuthNotify((current) => current.filter((n) => n.providerId !== providerId))
    })
    const offNotify = window.pi.onAuthNotify((notify) => {
      // Bring the provider's page up immediately. Device-code flows get no
      // prompt but still need the browser (their URI often carries the code).
      // This side effect also runs for flows rendered inline in a provider
      // detail page; only the overlay's own state skips them.
      const target =
        notify.kind === 'auth_url'
          ? notify.url
          : notify.kind === 'device_code'
            ? notify.verificationUri
            : undefined
      if (target) void window.pi.openExternal(target)
      if (isInlineAuthClaimed(notify.providerId)) return
      setAuthNotify((current) => [...current.slice(-8), notify])
    })
    return () => {
      offEvent()
      offPrompt()
      offDismiss()
      offNotify()
    }
  }, [refreshModels, refreshSessions, refreshFolders, isViewingSession, persistSidebarPreferences, settleFirstMessagePreview])

  useEffect(() => {
    if (settingsOpen) { setComposerPredictions(false); return }
    void refreshModels()
    // These preferences are main-owned. A read started before a Settings
    // visit must not re-enable predictions while a newer read is pending.
    let current = true
    void window.pi.appInfo().then(info => {
      if (!current) return
      setAllowMidRunChanges(info.allowMidRunChanges === true)
      setComposerPredictions(info.composerPredictions === true)
    }).catch(() => {})
    return () => { current = false }
  }, [settingsOpen, refreshModels])

  useEffect(() => {
    if (!authPrompt) setAuthNotify([])
  }, [authPrompt])

  const currentModel = useMemo(
    () =>
      models.find((m) => shell.model && m.providerId === shell.model.providerId && m.id === shell.model.id) ??
      null,
    [models, shell.model]
  )

  const handleSend = useCallback(
    ({ text, images, files }: { text: string; images: ImageContent[]; files: string[] }) => {
      const { goal, goalUI, messages, sessionPath, sessionId, cwd, projectless, subagentChild, scheduledTaskSession } = store.getState()
      const startsGoal = goalUI.enabled && goalCanBeReplaced(goal)
      const payload = { text, images, files }
      // Sending always returns to the live edge, even if the user was reading
      // history when they hit send.
      setScrollResetKey((value) => value + 1)
      if (!sessionPath || !sessionId || !cwd || messages.length || subagentChild || scheduledTaskSession) {
        return startsGoal ? store.startGoal(payload) : store.sendPrompt(payload)
      }

      const requestId = crypto.randomUUID()
      const now = new Date().toISOString()
      const preview: SidebarSession = {
        path: sessionPath, id: sessionId, cwd, projectless,
        label: text.trim().slice(0, 80) || null,
        messageCount: 1, created: now, modified: now, running: false,
        firstMessagePreview: { requestId, committed: false }
      }
      setSessions((current) => current.some((session) => session.path === sessionPath) ? current : [preview, ...current])
      const discard = () => settleFirstMessagePreview(sessionPath, false, requestId)
      const sent = startsGoal ? store.startGoal(payload, discard) : store.sendPrompt({ ...payload, promptRequestId: requestId })
      return sent.then((accepted) => {
        if (!accepted) discard()
        return accepted
      })
    },
    [store, settleFirstMessagePreview]
  )

  /**
   * Queue a draft against the running turn — main passes streamingBehavior to
   * AgentSession.prompt(), which decides atomically between queueing and a new
   * run. No optimistic transcript echo: the composer's queue panel (fed by the
   * SDK's queue_update) carries the state until the message is delivered.
   */
  const handleQueue = useCallback(
    (payload: {
      text: string
      images: ImageContent[]
      files: string[]
      streamingBehavior: StreamingBehavior
    }) => {
      return store.sendPrompt(payload)
    },
    [store]
  )

  /** Recall queued messages: main clears the SDK queues and returns them
   * with full payloads (images, file paths) for the composer to restore. */
  const handleRecallQueue = useCallback(async (stopping = false): Promise<RecalledItemDTO[]> => {
    try {
      const cleared = await window.pi.clearQueue(stopping)
      store.clearQueue()
      return [...cleared.steering, ...cleared.followUp]
    } catch (error) {
      console.error('recall queue failed', error)
      return []
    }
  }, [store])

  const handleModelChange = useCallback(
    async (model: ModelDTO) => {
      const targetPath = store.getShell().sessionPath
      const run = window.pi.setModel(model.providerId, model.id)
      settingsPending.current = run
      const snapshot: SessionSnapshotDTO = await run
      if (store.getShell().sessionPath === targetPath) store.applySnapshot(snapshot)
    },
    [store]
  )

  const handleThinkingChange = useCallback(
    async (level: ThinkingLevel) => {
      const targetPath = store.getShell().sessionPath
      const run = window.pi.setThinkingLevel(level)
      settingsPending.current = run
      const snapshot: SessionSnapshotDTO = await run
      if (store.getShell().sessionPath === targetPath) store.applySnapshot(snapshot)
    },
    [store]
  )

  /**
   * Resend/retry a user message: main rewinds the session to it and re-prompts.
   * The response snapshot replaces the transcript; the fresh run's events take
   * over from there. A message that never persisted (failed send) is re-sent
   * without rewinding — same IPC either way.
   */
  const handleResend = useCallback(
    async (message: UserMsg) => {
      const targetPath = store.getShell().sessionPath
      const { text, images } = extractUserParts(message.content)
      try {
        const snapshot = await window.pi.resendMessage({ timestamp: message.timestamp, text, images })
        if (store.getShell().sessionPath === targetPath) {
          store.applySnapshot(snapshot)
          // The rewind drops the retried row before the SDK persists its
          // replacement. Echo it now so the two land in the same paint; the
          // persisted message_end swaps the echo out. Nothing to echo when the
          // snapshot already carries the fresh message.
          if (!snapshotHasResentUser(snapshot, message.timestamp)) {
            store.appendOptimisticUser(text, images)
          }
          setScrollResetKey((value) => value + 1)
        }
      } catch (error) {
        console.error('resend failed', error)
      }
    },
    [store]
  )

  const handleContinue = useCallback(async (message: AssistantMsg) => {
    const sessionPath = store.getShell().sessionPath
    if (!sessionPath || continueRequests.current.has(sessionPath)) return
    continueRequests.current.add(sessionPath)
    setContinuingPaths(new Set(continueRequests.current))
    try {
      await window.pi.continueMessage({ sessionPath, timestamp: message.timestamp })
    } catch (error) {
      console.error('continue failed', error)
      toast.error({ title: t('chat.messageContinueFailed') })
    } finally {
      continueRequests.current.delete(sessionPath)
      setContinuingPaths(new Set(continueRequests.current))
    }
  }, [store, t, toast])

  /** Open the edit dialog for a user message; capture the session settings so
   * Cancel can restore them. Does not touch the session yet. */
  const handleEditMessage = useCallback(
    (message: UserMsg) => {
      const shell = store.getShell()
      editBaseline.current = { model: shell.model, thinkingLevel: shell.thinkingLevel }
      setEditTarget(message)
    },
    [store]
  )

  /**
   * Resend the edited message: main rewinds the session to it and re-prompts
   * with the dialog's text/images/files (`edited: true`, so the stored
   * text/images are not restored). The session model/thinking picked in the
   * dialog were already applied through the normal setters and stay. The
   * response snapshot replaces the transcript.
   */
  const handleEditResend = useCallback(
    async (payload: EditMessagePayload) => {
      const target = editTarget
      if (!target) return
      const targetPath = store.getShell().sessionPath
      try {
        await settingsPending.current.catch(() => {})
        const snapshot = await window.pi.resendMessage({
          timestamp: target.timestamp,
          text: payload.text,
          images: payload.images,
          files: payload.files,
          edited: true
        })
        if (store.getShell().sessionPath === targetPath) {
          store.applySnapshot(snapshot)
          // Seamless edit: the rewind removes the old row before the SDK
          // persists the edited one, so echo the edit now and let the row swap
          // read as the message changing in place. Nothing to echo when the
          // snapshot already carries the fresh message.
          if (!snapshotHasResentUser(snapshot, target.timestamp)) {
            store.appendOptimisticUser(optimisticEchoText(payload.text, payload.files), payload.images)
          }
          setScrollResetKey((value) => value + 1)
        }
      } catch (error) {
        console.error('edit resend failed', error)
      } finally {
        editBaseline.current = null
        setEditTarget(null)
      }
    },
    [store, editTarget]
  )

  /** Dismiss the editor without resending; restore any model/thinking change
   * the user made inside it so Cancel is truly a no-op. */
  const handleCancelEdit = useCallback(async () => {
    const before = editBaseline.current
    editBaseline.current = null
    setEditTarget(null)
    if (!before) return
    const shell = store.getShell()
    const modelChanged =
      (shell.model?.providerId ?? null) !== (before.model?.providerId ?? null) ||
      (shell.model?.id ?? null) !== (before.model?.id ?? null)
    try {
      if (modelChanged) {
        await settingsPending.current.catch(() => {})
        if (before.model) {
          const snapshot = await window.pi.setModel(before.model.providerId, before.model.id)
          store.applySnapshot(snapshot)
        }
      }
      if (store.getShell().thinkingLevel !== before.thinkingLevel) {
        const snapshot = await window.pi.setThinkingLevel(before.thinkingLevel)
        store.applySnapshot(snapshot)
      }
    } catch (error) {
      console.error('restore edit settings failed', error)
    }
  }, [store])

  /** Both title row and palette request main-owned compaction. Live requests
   * wait for the completed response/tool boundary without stopping the run. */
  const handleCompact = useCallback(async () => {
    const targetPath = store.getShell().sessionPath
    if (!targetPath) return
    try {
      const snapshot = await window.pi.compactSession(targetPath)
      if (store.getShell().sessionPath === targetPath) store.applySnapshot(snapshot)
    } catch (error) {
      if (store.getShell().sessionPath !== targetPath) return
      // A brand-new / just-started session has nothing to summarize. Keep it
      // out of the transcript and report it as a transient toast instead.
      if (isNothingToCompactError(error)) {
        toast.error({ title: t('palette.compactNothingToCompact') })
        return
      }
      // Other compaction failures still render as their own `SummaryRow` error
      // row in the transcript, where the reason can be read and kept.
    }
  }, [store, t, toast])

  /**
   * Manual resource reload — the app's `/reload`. Extensions, skills, prompts
   * and context files are re-read from disk and each live session's derived
   * system prompt is rebuilt, which is how an edit made OUTSIDE the app (an
   * extension's source, a SKILL.md, an AGENTS.md) reaches the next turn without
   * a restart. A live run is refused — reloading swaps the extension runner
   * under the request in flight — so the user stops the turn first, exactly as
   * with compaction.
   */
  const handleReload = useCallback(async () => {
    const targetPath = store.getShell().sessionPath
    if (store.getShell().isStreaming) { toast.info({ title: t('palette.reloadBusy') }); return }
    if (!targetPath) return
    try {
      const snapshot = await window.pi.reloadSession(targetPath)
      if (store.getShell().sessionPath === targetPath) store.applySnapshot(snapshot)
      toast.success({ title: t('palette.reloadDone') })
    } catch {
      toast.error({ title: t('palette.reloadFailed') })
    }
  }, [store, t, toast])

  /** Fork the session at an assistant message: the fork opens as the active
   * session, gets its localized "Fork of …" title, and joins the sidebar. */
  const handleFork = useCallback(
    async (message: AssistantMsg) => {
      const request = beginNavigation()
      try {
        const { snapshot, baseLabel } = await window.pi.forkFromMessage(message.timestamp)
        if (request !== navigationRequest.current) return
        store.applySnapshot(snapshot)
        if (snapshot.sessionPath && baseLabel) {
          void window.pi.renameSession(snapshot.sessionPath, t('chat.forkOf', { name: baseLabel }))
            .catch(() => {}).then(refreshSessions)
        } else void refreshSessions()
      } catch (error) {
        console.error('fork failed', error)
      } finally {
        finishNavigation(request)
      }
    },
    [store, refreshSessions, t, beginNavigation, finishNavigation]
  )

  /** A pane is opened in the conversation that created the action. */
  const newTerminal = useCallback(() => {
    terminals.create(shell.projectless ? null : shell.cwd)
  }, [shell.cwd, shell.projectless, terminals])

  const openSidePanelTab = useCallback((kind: SidebarTabKind) => {
    if (kind === 'browser') { openBrowser(); return }
    if (kind === 'terminal' && terminals.getSnapshot().tabs.length === 0) newTerminal()
    scope.open(kind)
  }, [scope, terminals, newTerminal, openBrowser])

  /** Stable during shell updates so the transcript keeps its own render cadence. */
  const dismissChatError = useCallback(() => store.clearError(), [store])

  const openAgentPane = useCallback((path: string) => {
    scope.open(agentTabId(path))
  }, [scope])
  const agentRuns = useMemo(
    () => new Map((shell.subagents ?? []).map((run) => [run.sessionPath, run])),
    [shell.subagents]
  )

  const openFile = useCallback((target: FileTarget, view?: FileView) => {
    files.open(shell.cwd ?? '', target, view, { expandTree: false })
  }, [files, shell.cwd])

  useEffect(() => files.subscribeOpenError(() => {
    toast.error({ title: t('files.error.unreadable') })
  }), [files, toast, t])

  const selectSidePanelTab = scope.select
  const closeSidePanelTabs = useCallback((tabs: SidebarTabId[]) => {
    if (tabs.includes('browser')) closeBrowser(browserStore)
    scope.close(tabs)
  }, [browserStore, closeBrowser, scope])
  const closeSidePanelTab = useCallback((id: SidebarTabId) => closeSidePanelTabs([id]), [closeSidePanelTabs])
  const closeOtherSidePanelTabs = useCallback((keep: SidebarTabId) => {
    closeSidePanelTabs(scope.getSnapshot().tabs.filter(id => id !== keep))
    scope.select(keep)
  }, [closeSidePanelTabs, scope])
  const closeAllSidePanelTabs = useCallback(() => {
    closeSidePanelTabs(scope.getSnapshot().tabs)
  }, [closeSidePanelTabs, scope])

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  /**
   * What is actually on screen: the three columns share one budget, so when the
   * window shrinks (or a panel opens) the shortfall comes out of the panels —
   * never out of the transcript, which keeps `CHAT_MIN` at every size.
   */
  const panelLayout = useMemo(
    () =>
      fitPanelLayout(panelPreference, viewportWidth, {
        left: sidebarOpen,
        right: sidePanelOpen
      }),
    [panelPreference, viewportWidth, sidebarOpen, sidePanelOpen]
  )

  // Only a drag changes the preference, so this is a per-gesture write, never a
  // per-pointermove one.
  useEffect(() => {
    savePanelLayout(panelPreference)
  }, [panelPreference])

  /** A panel's own element, re-queried whenever the cached one was unmounted
   * (the rail folds, a session switch rebuilds the sidebar). */
  const panelElement = useCallback((side: 'left' | 'right') => {
    const cached = side === 'left' ? leftPanelRef.current : rightPanelRef.current
    if (cached?.isConnected) return cached
    const found = document.querySelector<HTMLElement>(
      side === 'left' ? 'aside[data-slot="sidebar"]' : '[data-panel="right"]'
    )
    if (side === 'left') leftPanelRef.current = found
    else rightPanelRef.current = found
    return found
  }, [])

  /**
   * Publish one panel's width as a CSS variable ON THAT PANEL.
   *
   * Deliberately not on a shared ancestor: a custom property is inherited, so
   * writing it higher up invalidates the computed style of every element below —
   * ~25k of them in a long session, once per pointermove, which measured as 0.8s
   * of style recalc for a single drag. On the panel itself the invalidation stops
   * at that panel's own subtree, and the drag costs no React render at all: the
   * two panels, and only they, reflow.
   */
  const applyPanelWidth = useCallback(
    (side: 'left' | 'right', px: number) => {
      const element = panelElement(side)
      element?.style.setProperty(side === 'left' ? '--sidebar-width' : '--panel-right', `${px}px`)
    },
    [panelElement]
  )

  // Commit path: what is on screen is what the panels carry.
  useLayoutEffect(() => {
    applyPanelWidth('left', panelLayout.left)
    applyPanelWidth('right', panelLayout.right)
  }, [panelLayout, applyPanelWidth])


  /**
   * One panel's drag: the width it started at plus the pointer's total travel,
   * clamped by its own bounds — and, when the pair would no longer fit beside
   * the transcript, taken out of the OTHER panel (down to its minimum) rather
   * than out of the chat.
   *
   * Nothing here goes through React: the pair is written straight to the CSS
   * variables, so the two panels and the transcript reflow while the rest of the
   * shell is untouched. `dragPair` carries the result to the release, which
   * commits it as the user's new preference.
   */
  const resizePanels = useCallback(
    (side: 'left' | 'right', delta: number) => {
      const base = panelLayout
      const min = side === 'left' ? LEFT_PANEL_MIN : RIGHT_PANEL_MIN
      const max = side === 'left' ? LEFT_PANEL_MAX : RIGHT_PANEL_MAX
      // The other panel gives way only while both are on screen, and it can
      // always give way down to its own floor — so the dragged panel's ceiling
      // is what is left once that floor and the transcript's `CHAT_MIN` are
      // reserved. Without it a drag past the sibling's floor crushes the
      // transcript, which is the one column that must never be the one to give.
      const siblingVisible = side === 'left' ? sidePanelOpen : sidebarOpen
      const siblingMin = side === 'left' ? RIGHT_PANEL_MIN : LEFT_PANEL_MIN
      const value = clampPanelWidth(
        dragStartWidth.current + delta,
        min,
        max,
        siblingVisible ? siblingMin : 0,
        viewportWidth
      )
      const next: PanelLayout = { ...base, [side]: value }

      if (siblingVisible) {
        const room = Math.max(0, viewportWidth - CHAT_MIN) - value
        const sibling = side === 'left' ? 'right' : 'left'
        next[sibling] = Math.round(Math.max(siblingMin, Math.min(base[sibling], room)))
      }

      dragPair.current = next
      applyPanelWidth('left', next.left)
      applyPanelWidth('right', next.right)
    },
    [panelLayout, sidebarOpen, sidePanelOpen, viewportWidth, applyPanelWidth]
  )

  /** Light up the border line a resize strip sits on (nothing else is drawn). */
  const setEdgeActive = useCallback((edge: 'left' | 'right', active: boolean) => {
    setActiveEdge((current) => (current[edge] === active ? current : { ...current, [edge]: active }))
  }, [])
  const onLeftEdgeActive = useCallback(
    (active: boolean) => setEdgeActive('left', active),
    [setEdgeActive]
  )
  const onRightEdgeActive = useCallback(
    (active: boolean) => setEdgeActive('right', active),
    [setEdgeActive]
  )

  /** Release: make what the drag showed the user's preference, so the rendered
   * layout is exactly what is on screen (and nothing jumps). */
  const commitPanelDrag = useCallback(() => {
    setResizing(null)
    const pair = dragPair.current
    dragPair.current = null
    if (pair) setPanelPreference(pair)
  }, [])

  /**
   * Open the review tab on one turn: the transcript's changed-files card hands
   * over its turn's first assistant message, which is the identity the pane
   * groups its own turns by. Reviewing is something the user asked to see, so
   * the rail opens with it.
   */
  const openReview = useCallback(
    (turnId: number) => {
      scope.review(turnId)
      scope.open('review')
    },
    [scope]
  )

  const revealReviewPrompt = useCallback((id: string) => {
    const { sessionPath, sessionId } = store.getShell()
    if (paneSessionKey({ sessionPath, sessionId }) !== scope.key) return
    if (scope.getSnapshot().mode === 'fullscreen') scope.toggleFullscreen()
    setReviewPrompt({ sessionPath, sessionId, id })
  }, [scope, store])

  /** Top-level action starts a chat without a project; project + passes cwd. */
  const newSession = useCallback(
    async (cwd?: string) => {
      const request = beginNavigation()
      try {
        const snapshot = await window.pi.newSession(cwd)
        if (request !== navigationRequest.current) return
        store.applySnapshot(snapshot)
        void refreshSessions()
        void refreshFolders()
      } catch (error) {
        console.error('new session failed', error)
      } finally {
        finishNavigation(request)
      }
    },
    [store, refreshSessions, refreshFolders, beginNavigation, finishNavigation]
  )

  const openSession = useCallback(
    async (path: string, cwd?: string) => {
      const request = beginNavigation()
      const sourcePath = store.getShell().sessionPath
      try {
        // Queue main-process activation first, then paint an already-visited
        // session synchronously. Keep prediction disarmed until main confirms.
        const opening = window.pi.openSession(path, cwd)
        store.activateCachedSession(path)
        const snapshot = await opening
        if (request !== navigationRequest.current) return
        store.applySnapshot(snapshot)
        markFocusedSessionRead()
        void refreshFolders()
      } catch (error) {
        if (request !== navigationRequest.current) return
        if (sourcePath && store.getShell().sessionPath === path) store.activateCachedSession(sourcePath)
        throw error
      } finally {
        finishNavigation(request)
      }
    },
    [store, refreshFolders, markFocusedSessionRead, beginNavigation, finishNavigation]
  )

  const openMemorySource = useCallback(async (source: MemorySourceLocation) => {
    const opening = openSession(source.sessionPath)
    const request = navigationRequest.current
    await opening
    const live = store.getShell()
    if (request !== navigationRequest.current || live.sessionId !== source.sessionId || live.sessionPath !== source.sessionPath) throw new Error('Memory source is unavailable')
    const target = panes.forSession(paneSessionKey(live))
    if (target.getSnapshot().mode === 'fullscreen') target.toggleFullscreen()
    setSettingsOpen(false)
    setSettingsSection(null)
    setMemoryLocation({ ...source })
  }, [openSession, panes, store])

  const clearMemoryLocation = useCallback((source: MemorySourceLocation) => {
    setMemoryLocation(current => current === source ? null : current)
  }, [])

  /** History's View conversation navigates the main transcript. The task
   * page sits above the workspace, so close it only after activation succeeds. */
  const openScheduledConversation = useCallback(async (path: string) => {
    const opening = openSession(path)
    const request = navigationRequest.current
    await opening
    if (request === navigationRequest.current && store.getShell().sessionPath === path) setScheduledOpen(false)
  }, [openSession, store])

  /** Runs after the sidebar menu's own inline Delete press; trash is reversible. */
  const deleteTarget = useCallback(async (target: DeleteTarget) => {
    const request = beginNavigation()
    try {
      const snapshot =
        target.kind === 'session'
          ? await window.pi.deleteSession(target.id)
          : await window.pi.deleteFolder(target.id)
      const affected = sessions.filter(session => target.kind === 'session' ? session.path === target.id : session.cwd === target.id)
      const removed = new Set(affected.map(session => session.path))
      if (target.kind === 'session') removed.add(target.id)
      const browsers = new Set(affected.map(session => session.id))
      for (const [path, owner] of panes.ownedBy(target.kind, target.id)) {
        removed.add(path)
        if (owner.sessionId) browsers.add(owner.sessionId)
      }
      for (const path of removed) {
        panes.forget(path)
        store.forgetComposerDraft(path)
      }
      for (const id of browsers) forgetBrowser(id)
      setSessions((current) => current.filter((session) => !removed.has(session.path)))
      if (snapshot && request === navigationRequest.current) store.applySnapshot(snapshot)
      persistSidebarPreferences((current) => forgetSidebarSessions(current, removed))
    } catch (error) {
      console.error('delete failed', error)
    } finally {
      finishNavigation(request)
      void refreshSessions()
      void refreshFolders()
    }
  }, [store, refreshSessions, refreshFolders, sessions, persistSidebarPreferences, panes, forgetBrowser, beginNavigation, finishNavigation])

  const [directoryPickingFor, setDirectoryPickingFor] = useState<number | null>(null)
  const directoryPickerRequest = useRef(0)
  const pickNavigationDirectory = useCallback(async () => {
    const navAtOpen = navigationRequest.current
    const picker = ++directoryPickerRequest.current
    setDirectoryPickingFor(navAtOpen)
    try {
      const result = await window.pi.pickDirectory()
      if (picker === directoryPickerRequest.current && navAtOpen === navigationRequest.current && !('cancelled' in result)) {
        return result.cwd
      }
    } finally {
      if (picker === directoryPickerRequest.current) setDirectoryPickingFor(null)
    }
  }, [])

  const changeFolder = useCallback(async () => {
    try {
      const cwd = await pickNavigationDirectory()
      if (!cwd) return
      const request = beginNavigation()
      try {
        const snapshot = await window.pi.init(cwd)
        if (request !== navigationRequest.current) return
        store.applySnapshot(snapshot)
        void refreshSessions()
        void refreshModels()
        void refreshFolders()
      } finally {
        finishNavigation(request)
      }
    } catch (error) {
      console.error('open folder failed', error)
    }
  }, [store, refreshModels, refreshSessions, refreshFolders, pickNavigationDirectory, beginNavigation, finishNavigation])

  /**
   * Sidebar tree: one folder node per known folder (opened in the app or with
   * sessions on disk), each listing its sessions. Project rows keep the stored
   * folder order; only the sessions inside each project follow activity.
   * Discovered folders (never opened here) take a stable path order after the
   * known ones. A project drops out once it is neither known nor has sessions.
   */
  const folderGroups = useMemo(() => {
    const byFolder = new Map<string, SessionSummaryDTO[]>()
    for (const session of sessions) {
      if (session.projectless) continue
      const list = byFolder.get(session.cwd) ?? []
      list.push(session)
      byFolder.set(session.cwd, list)
    }
    const discovered = [...byFolder.keys()]
      .filter((folder) => !folders.includes(folder))
      .sort((a, b) => a.localeCompare(b))
    const seen = new Set<string>()
    return [...folders, ...discovered]
      .filter((folder) => !seen.has(folder) && seen.add(folder))
      .map((cwd) => ({ cwd, sessions: byFolder.get(cwd) ?? [] }))
  }, [sessions, folders])

  const sessionsByPath = useMemo(() => new Map(sessions.map((session) => [session.path, session])), [sessions])

  /** Sidebar row action: copy the session's own ID (the SDK header's id), not
   * its file path — that is the value other tools address the session by. */
  const copySessionId = useCallback((path: string) => {
    const sessionId = sessionsByPath.get(path)?.id
    if (!sessionId) {
      toast.error({ title: t('workspace.sessionIdCopyFailed') })
      return
    }
    navigator.clipboard
      .writeText(sessionId)
      .then(() => toast.success({ title: t('workspace.sessionIdCopied') }))
      .catch(() => toast.error({ title: t('workspace.sessionIdCopyFailed') }))
  }, [sessionsByPath, t, toast])

  /** Projects a new chat can be started in: the sidebar's own folder order,
   * with the active cwd kept in front even before the list catches up. The
   * projectless workspace is never offered as a path — only as "no project". */
  const newSessionProjects = useMemo(() => {
    const options = folderGroups.map((group) => ({ cwd: group.cwd, label: basename(group.cwd) }))
    if (shell.cwd && !shell.projectless && !options.some((option) => option.cwd === shell.cwd)) {
      options.unshift({ cwd: shell.cwd, label: basename(shell.cwd) })
    }
    return options
  }, [folderGroups, shell.cwd, shell.projectless])

  /** The picker opens the selected workspace's own landing chat. Drafts are
   * parked with their workspace, not moved to whatever project is selected. */
  const newSessionStart = useMemo<NewSessionContext | undefined>(() => {
    if (!isNewSession || shell.goalUI.submitted) return undefined
    const active = shell.cwd && !shell.projectless ? shell.cwd : null
    return {
      projectName: active ? basename(active) : null,
      cwd: active,
      projects: newSessionProjects,
      onProjectChange: (cwd) => newSession(cwd ?? undefined),
      // "New project…": ask for a folder that is not a known project yet and
      // start the chat there. `newSession` remembers it as a folder, so the
      // sidebar lists it (and its sessions) from that moment on.
      onCreateProject: async () => {
        try {
          const cwd = await pickNavigationDirectory()
          if (cwd) await newSession(cwd)
        } catch (error) {
          console.error('project pick failed', error)
        }
      }
    }
  }, [isNewSession, shell.goalUI.submitted, shell.cwd, shell.projectless, newSessionProjects, newSession, pickNavigationDirectory])

  /** Session paths whose live SDK session is currently streaming, so the
   * sidebar row shows the running spinner instead of the file glyph. The
   * visible session is included from the shell slice so the spinner appears
   * the instant its turn starts, without waiting for the list refresh. */
  const runningPaths = useMemo(() => {
    const paths = new Set(liveSessionPaths)
    for (const session of sessions) {
      if (session.running) paths.add(session.path)
    }
    if (shell.isStreaming && shell.sessionPath) paths.add(shell.sessionPath)
    return paths
  }, [liveSessionPaths, sessions, shell.isStreaming, shell.sessionPath])

  /**
   * A pane shortcut toggles: the pane's tab is already active in an open rail
   * → fold the rail; otherwise open/switch to it (openSidePanelTab also
   * births the side chat / first terminal their tabs need).
   */
  const toggleRailPane = useCallback(
    (kind: SidebarTabKind) => {
      if (sidePanelOpen && sidePanelTab === kind) setSidePanelOpen(false)
      else openSidePanelTab(kind)
    },
    [sidePanelOpen, sidePanelTab, openSidePanelTab, setSidePanelOpen]
  )

  /** ⌘⌥←/→ cycle the rail's tabs in strip order. */
  const cycleRailTab = useCallback(
    (direction: 1 | -1) => {
      if (sidePanelTabs.length < 2) return
      const index = sidePanelTab ? sidePanelTabs.indexOf(sidePanelTab) : -1
      const next =
        sidePanelTabs[(index + direction + sidePanelTabs.length) % sidePanelTabs.length]
      if (next) selectSidePanelTab(next)
    },
    [sidePanelTabs, sidePanelTab, selectSidePanelTab]
  )

  // The shell's shortcut commands. The record is memoized; registration is a
  // lease, so a re-render never leaves a stale closure behind.
  const shortcutHandlers = useMemo<ShortcutHandlers>(
    () => ({
      newSession: () => {
        void newSession()
      },
      commandPalette: () => setPaletteOpen((open) => !open),
      sessionSearch: () => setSessionSearchOpen((open) => !open),
      openSettings: () => setSettingsOpen((open) => !open),
      toggleSidebar: () => setSidebarOpen((open) => !open),
      toggleRail: () => setSidePanelOpen((open) => !open),
      openReview: () => toggleRailPane('review'),
      openGit: () => toggleRailPane('git'),
      openTrajectory: () => toggleRailPane('trajectory'),
      openContext: () => toggleRailPane('context'),
      openTerminal: () => toggleRailPane('terminal'),
      openDebug: () => toggleRailPane('debug'),
      openBrowser: () => toggleRailPane('browser'),
      openFiles: () => toggleRailPane('files'),
      openSideChat: () => toggleRailPane('chat'),
      closeRailTab: () => {
        if (sidePanelTab) closeSidePanelTab(sidePanelTab)
      },
      nextRailTab: () => cycleRailTab(1),
      prevRailTab: () => cycleRailTab(-1)
    }),
    [
      newSession,
      setSidePanelOpen,
      toggleRailPane,
      cycleRailTab,
      sidePanelTab,
      closeSidePanelTab
    ]
  )
  useShortcutHandlers(shortcutHandlers)

  return (
    <FileNavigationProvider cwd={shell.cwd ?? ''} openFile={openFile}>
    <SubagentAvatarProvider sessions={sessions}>
    <SessionSearch sessions={sessions} activePath={shell.sessionPath ?? null} runningPaths={runningPaths} onOpen={openSession} open={sessionSearchOpen} onOpenChange={setSessionSearchOpen}>
    <ChatApp
      // Let title-row/sidebar glass reach the native material through the
      // shell; other platforms keep the body's opaque fallback background.
      className="workspace-window relative h-full flex-col rounded-none border-0 bg-transparent"
      sidebarWidth={`${panelLayout.left}px`}
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      // The dispatcher owns the sidebar's ⌘B; the vendored listener stays off.
      keyboardShortcut={null}
    >
      <WebLinkViewContext.Provider value="conversation">
      {/* The title row owns the shell's top rule: it spans the whole window,
          sidebar included, so the line under the header reaches the app's left
          edge. The content pane therefore carries no top border of its own. */}
      <WindowTitlebar className="border-b border-border/50" inert={settingsOpen || scheduledOpen}>
        <Tooltip content={t('workspace.toggleSessions')}>
          <AnimatedSidebarTrigger aria-label={t('workspace.toggleSessions')} className="size-8 text-muted-foreground hover:bg-muted hover:text-foreground">
            {sidebarOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
          </AnimatedSidebarTrigger>
        </Tooltip>
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          {shell.cwd && !shell.projectless ? (
            <>
              <Tooltip content={shell.cwd}>
                <span data-window-interactive className="flex max-w-40 items-center gap-1.5 text-muted-foreground">
                  <Folder className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{basename(shell.cwd)}</span>
                </span>
              </Tooltip>
              <ChevronRight className="size-3 shrink-0 text-muted-foreground/50" aria-hidden="true" />
            </>
          ) : null}
          <span ref={titleFade.viewportRef} className="min-w-0 overflow-hidden whitespace-nowrap font-medium text-foreground data-[overflow]:[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]">
            <span ref={titleFade.textRef} className="inline-block">
              {shell.scheduledTaskSession
                ? t('scheduledTasks.run.conversationTitle')
                : isNewSession ? t('workspace.newChat') : sessionsByPath.get(shell.sessionPath ?? '')?.label ?? t('workspace.newChat')}
            </span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* Everything added to this row after its original toolbar lives in
              here, so the controls that follow keep their places. The
              checkpoint entry goes in last because the pocket unfolds
              leftward: that keeps it next to the chevron, where it sat when it
              led this group, instead of jumping a width to the left. */}
          <TitlebarOverflow
            actions={[
              {
                id: 'compact',
                label: t('palette.compact'),
                icon: <Minimize2 className="size-4" />,
                disabled: !shell.sessionPath || shell.scheduledTaskSession,
                onSelect: () => void handleCompact()
              },
              {
                id: 'reload',
                label: t('palette.reload'),
                icon: <RefreshCw className="size-4" />,
                disabled: !shell.sessionPath || shell.scheduledTaskSession,
                onSelect: () => void handleReload()
              },
              {
                id: 'picture-in-picture',
                label: t('pip.open'),
                icon: <PictureInPicture2 className="size-4" />,
                disabled: !shell.sessionPath,
                onSelect: () => {
                  if (!shell.sessionPath) return
                  const target = sidePanelFullscreen
                    ? document.querySelector<HTMLElement>('[data-panel="right"][data-panel-fullscreen]')
                    : document.querySelector<HTMLElement>('[data-pip-source="conversation"]')
                  if (!target) { toast.error({ title: t('pip.openError') }); return }
                  const bounds = target.getBoundingClientRect()
                  void window.pi.openPictureInPicture({
                    sessionPath: shell.sessionPath,
                    source: {
                      kind: sidePanelFullscreen ? 'sidebar' : 'conversation',
                      rect: {
                        x: Math.floor(bounds.left), y: Math.floor(bounds.top),
                        width: Math.ceil(bounds.right) - Math.floor(bounds.left),
                        height: Math.ceil(bounds.bottom) - Math.floor(bounds.top)
                      }
                    }
                  })
                    .then((opened) => { if (!opened) toast.error({ title: t('pip.openError') }) })
                    .catch(() => toast.error({ title: t('pip.openError') }))
                }
              },
              // A scheduled run owns its own conversation: it has no checkpoint
              // entry, exactly as it has no rewind affordances anywhere else.
              ...(shell.scheduledTaskSession ? [] : [{
                id: 'rewind',
                label: t(rewindWarning ? 'rewind.captureWarning' : 'rewind.title'),
                icon: rewindWarning ? <AlertTriangle className="size-4 text-destructive" /> : <Rewind className="size-4" />,
                disabled: !shell.sessionPath,
                onSelect: () => { if (shell.sessionPath) setRewindTarget({ path: shell.sessionPath }) }
              }])
            ]}
          />
          {/* Pin stays in the row rather than the pocket: a toggle whose only
              visible state sits behind a collapsed chevron can never be read at
              a glance, and whether the window is pinned is exactly the kind of
              state a user checks without thinking. */}
          <Tooltip content={t(alwaysOnTop ? 'workspace.unpinOnTop' : 'workspace.pinOnTop')}>
            <Button
              variant="ghost"
              size="icon"
              className={cn('size-8', alwaysOnTop && 'bg-muted text-foreground')}
              aria-label={t(alwaysOnTop ? 'workspace.unpinOnTop' : 'workspace.pinOnTop')}
              aria-pressed={alwaysOnTop}
              data-titlebar-action="always-on-top"
              onClick={() => void window.pi.setAlwaysOnTop(!alwaysOnTop).then(setAlwaysOnTop)}
            >
              {/* One glyph in both states: pinned reads from the accent-tinted
                  mark, so the toggle never swaps its silhouette under the
                  pointer. */}
              <PinLocation className={cn('size-4', alwaysOnTop && 'text-primary/70')} />
            </Button>
          </Tooltip>
          <Tooltip content={t('workspace.settings')} className={settingsOpen ? 'hidden' : undefined}>
            <Button variant="ghost" size="icon" className="size-8" aria-label={t('workspace.settings')} onClick={() => setSettingsOpen(true)}>
              <SettingsIcon className="size-4" />
            </Button>
          </Tooltip>
          <ThemeButton />
          {/* Fullscreen stays in the row, beside the rail toggle it belongs to,
              and wears one of the two horizontal arrow pairs rather than the
              diagonal `Minimize2` it used to share with the pocket's summarize
              action — two controls, two readings. */}
          <Tooltip content={t(sidePanelFullscreen ? 'workspace.exitSidebarFullscreen' : 'workspace.sidebarFullscreen')}>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t(sidePanelFullscreen ? 'workspace.exitSidebarFullscreen' : 'workspace.sidebarFullscreen')}
              aria-pressed={sidePanelFullscreen}
              data-titlebar-action="sidebar-fullscreen"
              disabled={!sidePanelOpen}
              onClick={scope.toggleFullscreen}
            >
              {sidePanelFullscreen ? <ArrowsInLineHorizontal className="size-4" /> : <ArrowsOutLineHorizontal className="size-4" />}
            </Button>
          </Tooltip>
          <Tooltip content={t('workspace.sidebar')}>
            <Button variant="ghost" size="icon" aria-label={t('workspace.sidebar')} aria-pressed={sidePanelOpen}
              onClick={() => setSidePanelOpen((open) => !open)} className={cn('size-8', sidePanelOpen && 'bg-muted text-foreground')}>
              {sidePanelOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
            </Button>
          </Tooltip>
        </div>
      </WindowTitlebar>
      <div className="flex min-h-0 flex-1">
      <AnimatedSidebar
        ariaLabel={t('workspace.sessions')}
        collapsible="offcanvas"
        // ANY panel drag writes both width variables straight to the DOM, so
        // both panels read them — not just the one whose own strip is pulled.
        resizing={resizing !== null}
        className="min-h-0 data-[mobile=true]:pt-[var(--app-titlebar-height)]"
        // Glass on: the panel surface goes translucent and the theme-gradient
        // wash behind it tints whatever the window itself shows through
        // (SidebarGlass.tsx builds both layers; on macOS the window is a real
        // vibrancy surface — see window-chrome.ts). Glass off is the plain
        // opaque column, with no wash mounted at all.
        backdrop={sidebarGlass ? <SidebarGlassWash /> : undefined}
        panelClassName={cn(sidebarGlassPanelClassName(sidebarGlass), activeEdge.left && 'border-primary')}
      >
        {/* pb-0 overrides the vendored content's own py-2: the session list's
            last row must reach the panel's bottom line, not stop 8px above it
            (the row's own leading keeps the text off the edge). */}
        <AnimatedSidebarContent className="gap-5 overflow-hidden px-2 pb-0 pt-2">
          <SessionsSidebar
            sessions={sessions}
            folders={folderGroups}
            activePath={shell.sessionPath ?? null}
            runningPaths={runningPaths}
            preferences={sidebarPreferences}
            onPreferencesChange={persistSidebarPreferences}
            saveError={sidebarSaveError}
            scheduledUnread={scheduledUnread}
            onOpenScheduled={() => setScheduledOpen(true)}
            onOpenSession={openSession}
            onNewSession={(cwd) => { void newSession(cwd) }}
            onOpenFolder={() => { void changeFolder() }}
            onRenameSession={async (path, label) => {
              await window.pi.renameSession(path, label)
              setSessions((current) => current.map((session) => session.path === path ? { ...session, label } : session))
            }}
            onCopySessionId={copySessionId}
            onRewindSession={(path, cwd) => {
              const opening = openSession(path, cwd)
              const request = navigationRequest.current
              void opening.then(() => {
                if (request === navigationRequest.current && store.getShell().sessionPath === path) setRewindTarget({ path })
              }).catch(() => { toast.error({ title: t('sessionSidebar.openFailed') }) })
            }}
            onDeleteSession={(session) => void deleteTarget({ kind: 'session', id: session.path })}
            onDeleteFolder={(cwd) => void deleteTarget({ kind: 'folder', id: cwd })}
          />
        </AnimatedSidebarContent>
      </AnimatedSidebar>

      {/* The resize strip replaces the vendored rail: it lives outside the
          sidebar (whose panel clips its own content), drags the width, and
          toggles the sidebar on a press that never dragged. */}
      {sidebarOpen ? (
        <PanelResizeHandle
          grow="right"
          label={t('workspace.resizeSessions')}
          onResizeStart={() => {
            dragStartWidth.current = panelLayout.left
            setResizing('left')
          }}
          onResize={(delta) => resizePanels('left', delta)}
          onResizeEnd={commitPanelDrag}
          onToggle={() => setSidebarOpen((open) => !open)}
          onActiveChange={onLeftEdgeActive}
        />
      ) : null}

      {/* Offset the mounted resize strip's half-width to keep the pane on the
          sidebar's right border. With the strip removed, it meets the window edge. */}
      <AnimatedSidebarInset className={cn('isolate min-h-0 overflow-hidden bg-background', sidebarOpen && 'md:-ml-[3px]')}>
        <div className="flex min-h-0 flex-1">
          <div data-pip-source="conversation" className="chat-layout flex min-h-0 min-w-0 flex-1 flex-col" inert={sidePanelFullscreen} aria-hidden={sidePanelFullscreen || undefined}>
            {!isNewSession || shell.goalUI.submitted ? (
              <ChatView
                reviewPrompt={reviewPrompt}
                onReviewPromptHandled={clearReviewPrompt}
                memoryLocation={memoryLocation}
                onMemoryLocationHandled={clearMemoryLocation}
                onRefinePlan={shell.scheduledTaskSession ? undefined : () => window.dispatchEvent(new CustomEvent('pith:refine-plan', { detail: { sessionPath: shell.sessionPath } }))}
                store={store}
                scrollResetKey={scrollResetKey}
                onDismissError={dismissChatError}
                onResend={shell.scheduledTaskSession ? undefined : handleResend}
                onContinue={shell.scheduledTaskSession ? undefined : handleContinue}
                continuing={shell.sessionPath !== null && continuingPaths.has(shell.sessionPath)}
                onEditMessage={shell.scheduledTaskSession ? undefined : handleEditMessage}
                onRewindMessage={shell.scheduledTaskSession ? undefined : rewindMessage}
                onUndoFiles={shell.scheduledTaskSession ? undefined : undoFilesTurn}
                onFork={shell.scheduledTaskSession ? undefined : handleFork}
                onReview={openReview}
                onOpenSession={openAgentPane}
              />
            ) : null}

            {/* A pending question set blocks the running turn on the user's
                answer, so it lives where the next action is — above the
                composer, after any escalation card. */}
            {shell.pendingAskUser[0] ? (
              <AskUserPanel
                request={shell.pendingAskUser[0]}
                onEngage={(requestId) => {
                  const request = shell.pendingAskUser[0]
                  if (request) void window.pi.askUserEngage(requestId, request.sessionPath)
                }}
                onRespond={(requestId, payload) => {
                  const request = shell.pendingAskUser[0]
                  if (request) void window.pi.respondAskUser(requestId, request.sessionPath, payload)
                }}
              />
            ) : null}

            <Composer
              start={newSessionStart}
              approval={shell.escalations[0] ? (
                <SandboxEscalationPanel
                  key={shell.escalations[0].requestId}
                  request={shell.escalations[0]}
                  onAnswer={(decision) => {
                    const request = shell.escalations[0]
                    if (request) void window.pi.respondEscalation(request.requestId, request.sessionPath, decision)
                  }}
                />
              ) : null}
              models={models}
              model={currentModel}
              thinkingLevel={shell.thinkingLevel}
              availableThinkingLevels={shell.availableThinkingLevels}
              busy={shell.isStreaming}
              initializing={shell.initializing}
              allowMidRunChanges={allowMidRunChanges}
              readOnly={shell.subagentChild || shell.scheduledTaskSession}
              childComposer={shell.subagentChild && !shell.scheduledTaskSession && shell.sessionPath ? (
                <SubagentComposer
                  key={shell.sessionPath}
                  store={store}
                  models={models}
                  draft={panes.draftForChild(shell.sessionPath, shell.subagentParentPath, store.composerDraftFor(shell.sessionPath))}
                  onOpenParent={(path) => void openSession(path)}
                  onSent={(path) => {
                    if (store.getShell().sessionPath === path) setScrollResetKey((value) => value + 1)
                  }}
                  escapeStopsRun={!settingsOpen && !scheduledOpen && !authPrompt}
                />
              ) : undefined}
              escapeStopsRun={!settingsOpen && !scheduledOpen && !authPrompt}
              plan={shell.plan}
              onPlanState={(path, plan) => store.dispatch({ type: 'plan_state_update', sessionPath: path, plan })}
              sandboxMode={shell.sandboxMode}
              sandbox={shell.sandbox}
              sessionPath={shell.sessionPath}
              sessionDraft={store.composerDraftFor(shell.sessionPath)}
              predictionText={shell.composerPredictionText}
              predictionTurn={composerPredictions && !navigationPending && directoryPickingFor !== navigationRequest.current &&
                conversationVisible && !authPrompt && !shell.awaitingRun && !shell.plan?.blockers.switch.length &&
                !shell.pendingAskUser.length && !shell.escalations.length && !shell.compactionQueue.queued &&
                !shell.queue.steering.length && !shell.queue.followUp.length ? shell.composerPredictionTurn : null}
              goalEnabled={shell.goalUI.enabled}
              goalPending={shell.goalUI.pending}
              goalError={shell.goalUI.error}
              onGoalModeChange={enabled => {
                if (!shell.sessionPath) return
                if (enabled) store.openGoalMode(shell.sessionPath)
                else void store.endGoalMode(shell.sessionPath)
              }}
              onSandboxSnapshot={(snapshot) => store.applySnapshot(snapshot)}
              contextUsage={shell.contextUsage}
              onOpenContext={() => openSidePanelTab('context')}
              queued={shell.queue}
              compactionQueued={shell.compactionQueue.queued}
              onSend={handleSend}
              onQueue={handleQueue}
              onRecallQueue={handleRecallQueue}
              onModelChange={(model) => void handleModelChange(model)}
              onThinkingLevelChange={(level) => void handleThinkingChange(level)}
              appendDraft={composerAppend}
            />
          </div>

          {sidePanelOpen && !sidePanelFullscreen ? (
            <PanelResizeHandle
              grow="left"
              label={t('workspace.resizePanel')}
              onResizeStart={() => {
                dragStartWidth.current = panelLayout.right
                setResizing('right')
              }}
              onResize={(delta) => resizePanels('right', delta)}
              onResizeEnd={commitPanelDrag}
              onActiveChange={onRightEdgeActive}
            />
          ) : null}

          <SidebarPanel
            open={sidePanelOpen}
            fullscreen={sidePanelFullscreen}
            width={panelLayout.right}
            // Any drag, not just this panel's own: a left-panel drag shrinks
            // this one live (the pair gives way immediately), and a panel that
            // kept reading its committed React width would only follow on
            // release — after the transcript had already been squeezed.
            resizing={resizing !== null}
            edgeActive={activeEdge.right}
            tabs={sidePanelTabs}
            activeTab={sidePanelTab}
            scopeKey={scope.key}
            projectCwd={projectless ? null : scopeCwd}
            pickerOpen={pickerOpen}
            onTogglePicker={scope.togglePicker}
            browserHosts={browserHosts}
            onSelectTab={selectSidePanelTab}
            onOpenTab={openSidePanelTab}
            onCloseTab={closeSidePanelTab}
            onCloseOtherTabs={closeOtherSidePanelTabs}
            onCloseAllTabs={closeAllSidePanelTabs}
            pane={{
              git,
              files,
              terminals,
              debug: debugStore,
              onNewTerminal: newTerminal,
              onTerminalsEmpty: () => closeSidePanelTab('terminal'),
              browserStore,
              onBrowserEmpty,
              store,
              reviewTurnId,
              onReviewTurnChange: scope.review,
              onRevealReviewPrompt: revealReviewPrompt,
              reviewWrapLines,
              onReviewWrapLinesChange: scope.setReviewWrapLines,
              reviewCollapsed: scope.reviewCollapsed,
              onReviewCollapsedChange: scope.setReviewCollapsed,
              sideChat,
              agentRuns,
              models,
              draftForChild: path => panes.draftForChild(path, shell.sessionPath, store.composerDraftFor(path)),
              onOpenSessionInChat: (path) => void openSession(path)
            }}
          />
        </div>
      </AnimatedSidebarInset>
      </div>
      </WebLinkViewContext.Provider>

      <SettingsPage
        open={settingsOpen}
        onBack={() => { setSettingsOpen(false); setSettingsSection(null) }}
        requestedSection={settingsSection}
        accent={accent}
        onAccentChange={onAccentChange}
        uiStyle={uiStyle}
        onUiStyleChange={onUiStyleChange}
        onOpenMemorySource={openMemorySource}
      />

      <ScheduledTasksView
        open={scheduledOpen}
        onBack={() => setScheduledOpen(false)}
        currentSessionId={shell.sessionId ?? null}
        currentCwd={shell.cwd ?? null}
        currentProjectless={shell.projectless}
        sessions={sessions}
        folders={folders}
        models={models}
        onOpenRunSession={openScheduledConversation}
      />

      <RewindDialog sessionPath={rewindTarget?.path ?? null} messageTimestamp={rewindTarget?.messageTimestamp} messageEntryId={rewindTarget?.messageEntryId} initialMode={rewindTarget?.mode} onClose={closeRewind} onCommitted={value => {
        const { operation, snapshot } = value
        if (snapshot?.sessionPath === store.getShell().sessionPath) store.applySnapshot(snapshot)
        setScrollResetKey(previous => previous + 1)
        // A conversation restore re-decides what the sidebar shows for this
        // session: restoring to before its first turn leaves the selected
        // branch empty, and an Undo brings the history back.
        const path = operation.sessionPath ?? snapshot?.sessionPath
        if (path && operation.mode !== 'files' && (snapshot?.sessionPath === path && snapshot.messages.length === 0 ||
          operation.status === 'committed' && operation.afterEntryId === null)) {
          setSessions((current) => current.filter((session) => session.path !== path))
        }
        void refreshSessions()
      }} />
      <EditMessageDialog
        open={editTarget !== null}
        message={editTarget}
        models={models}
        model={currentModel}
        thinkingLevel={shell.thinkingLevel}
        availableThinkingLevels={shell.availableThinkingLevels}
        onModelChange={(model) => void handleModelChange(model)}
        onThinkingLevelChange={(level) => void handleThinkingChange(level)}
        onResend={handleEditResend}
        onCancel={() => void handleCancelEdit()}
      />

      <AuthBridge
        prompt={authPrompt}
        notify={authNotify}
        onReply={(requestId, value) => {
          setAuthPrompt(null)
          window.pi.replyAuth(requestId, value)
        }}
        onCancel={(providerId) => void window.pi.cancelLogin(providerId)}
      />
    </ChatApp>
    </SessionSearch>
    </SubagentAvatarProvider>
    {/* ⌘K. The surface portals, so its place in this tree costs no layout. */}
    <AppCommandPalette
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      sessions={sessions}
      activePath={shell.sessionPath ?? null}
      folders={folders}
      sidebarOpen={sidebarOpen}
      sidePanelOpen={sidePanelOpen}
      onOpenSession={(path, cwd) => void openSession(path, cwd)}
      onNewSession={(cwd) => void newSession(cwd)}
      onOpenSettings={() => setSettingsOpen(true)}
      onNewTerminal={newTerminal}
      onCompact={() => void handleCompact()}
      onToggleSidebar={() => setSidebarOpen((open) => !open)}
      onToggleRail={() => setSidePanelOpen((open) => !open)}
    />
    </FileNavigationProvider>
  )
}
