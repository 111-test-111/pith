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
  Minimize2,
  RefreshCw
} from '@/lib/icons'
import { ChatApp } from '@/components/agents/chat-app'
import { SessionsSidebar } from './SessionsSidebar'
import {
  AnimatedSidebar,
  AnimatedSidebarClose,
  AnimatedSidebarContent,
  AnimatedSidebarHeader,
  AnimatedSidebarInset,
  AnimatedSidebarTrigger
} from '@/components/motion/animated-sidebar'
import { useToast } from './ToastProvider'
import { SandboxEscalationPanel } from './SandboxEscalationPanel'
import { AskUserPanel } from './AskUserPanel'
import { WindowTitlebar } from './WindowTitlebar'
import { WorkspaceNavigation, type WorkspaceDestination } from './WorkspaceNavigation'
import { useSessionSidebarPreview } from './use-session-sidebar-preview'
import { TitlebarOverflow } from './TitlebarOverflow'
import { SessionPanel } from './SessionPanel'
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
  StartupSidebarDTO,
  ThinkingLevel,
  UserMsg
} from '../../../../shared/types'
import { PiStore } from '@/state/pi-store'
import { useSidebarTintMode } from '@/lib/sidebar-tint'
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
import { RoomsView } from './rooms/RoomsView'
import { SidebarPanel } from './SidebarPanel'
import { agentTabId, type SidebarTabKind, type SidebarTabId, type WorkspaceTabId } from '@/lib/sidebar-tabs'
import { SessionSearch } from './SessionSearch'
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
  forgetSidebarSessions, loadSidebarPreferences, saveSidebarPreferences, setSessionArchived, setSessionUnread, type SessionSidebarPreferences
} from '@/lib/session-sidebar'
import { PanelResizeHandle } from './PanelResizeHandle'
import { CHAT_MIN } from '@/lib/panel-layout'
import { useWorkspacePanels } from './use-workspace-panels'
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

interface WorkspaceProps {
  store: PiStore
  startupSidebar?: StartupSidebarDTO
  accent: string
  onAccentChange: (accent: string) => void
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

export function Workspace({ store, startupSidebar, accent, onAccentChange }: WorkspaceProps) {
  const { t } = useI18n()
  const toast = useToast()
  const [continuingPaths, setContinuingPaths] = useState<ReadonlySet<string>>(new Set())
  const continueRequests = useRef(new Set<string>())
  const titleFade = useOverflowFade()
  // One keyboard dispatcher owns every app shortcut (lib/shortcuts); the
  // workspace registers the shell-level commands further down, the composer
  // registers stopAgent, and the vendored ⌘B listener is disabled.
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
  const sidebarTint = useSidebarTintMode()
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
  const roomModels = useMemo(() => models.filter(model => model.availableInRooms !== false), [models])
  // Seed only on mount: a later render must never reapply stale startup rows.
  const [listedSessions, setSessions] = useState<SidebarSession[]>(startupSidebar?.sessions ?? [])
  const [listedFolders, setFolders] = useState<string[]>(startupSidebar?.folders ?? [])
  // Keep authoritative rows until Trash succeeds. An event-driven refresh can
  // still see files that are being closed, and a failed deletion needs them back.
  const [deleting, setDeleting] = useState<DeleteTarget[]>([])
  const sessions = useMemo(() => deleting.length === 0 ? listedSessions : listedSessions.filter(session =>
    !deleting.some(target => target.id === (target.kind === 'folder' ? session.cwd : session.path))
  ), [listedSessions, deleting])
  const folders = useMemo(() => listedFolders.filter(cwd =>
    !deleting.some(target => target.kind === 'folder' && target.id === cwd)
  ), [listedFolders, deleting])
  const [sessionsLoaded, setSessionsLoaded] = useState(!!startupSidebar?.sessions.length)
  const sessionListRequest = useRef(0)
  // Count only indexed conversations for the macOS Dock badge.
  const unreadSessionCount = useMemo(() => {
    if (!sessionsLoaded || sidebarPreferences.unread.length === 0) return 0
    const unread = new Set(sidebarPreferences.unread)
    return sessions.reduce((count, session) => count + Number(unread.has(session.path)), 0)
  }, [sessionsLoaded, sessions, sidebarPreferences.unread])
  const dockUnreadCount = window.pi.platform === 'darwin' ? unreadSessionCount : null
  useEffect(() => {
    if (dockUnreadCount !== null) window.pi.setDockUnreadCount?.({ count: dockUnreadCount })
  }, [dockUnreadCount])
  const folderListRequest = useRef(0)
  /** Settings → General decides whether the composer's model/permission
   * pickers stay usable during a run; main reads the same persisted value. */
  const [allowMidRunChanges, setAllowMidRunChanges] = useState(false)
  const [composerPredictions, setComposerPredictions] = useState(false)
  const [destination, setDestination] = useState<WorkspaceDestination>('home')
  const [settingsFromRooms, setSettingsFromRooms] = useState(false)
  const homeOpen = destination === 'home'
  const settingsOpen = destination === 'settings'
  const scheduledOpen = destination === 'scheduled'
  const navigate = useCallback((next: WorkspaceDestination) => {
    setSettingsFromRooms(false)
    setDestination(next)
  }, [])
  const showHome = useCallback(() => navigate('home'), [navigate])
  const openRoomBotSettings = useCallback(() => {
    setSettingsFromRooms(true)
    setDestination('settings')
  }, [])
  const [memoryLocation, setMemoryLocation] = useState<MemorySourceLocation | null>(null)
  const [reviewPrompt, setReviewPrompt] = useState<ReviewPromptLocation | null>(null)
  const clearReviewPrompt = useCallback(() => setReviewPrompt(null), [])
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  // Session search admits its own shortcut through the modal to toggle closed.
  const [sessionSearchOpen, setSessionSearchOpen] = useState(false)
  const [panes] = useState(() => new WorkspacePanes())
  const scope = panes.forSession(paneSessionKey(shell))
  const { cwd: scopeCwd, sessionId: scopeSessionId, projectless, subagentParentPath } = shell
  useLayoutEffect(() => {
    panes.identify(scope.key, { cwd: scopeCwd, sessionId: scopeSessionId, projectless, subagentParentPath })
  }, [panes, scope.key, scopeCwd, scopeSessionId, projectless, subagentParentPath])
  const { mode: sidePanelMode, tabs: sidePanelTabs, active: lastPane, sessionSelected, pickerOpen, reviewTurnId, reviewWrapLines } =
    useSyncExternalStore(scope.subscribe, scope.getSnapshot)
  const sidePanelOpen = sidePanelMode !== 'closed'
  const sidePanelFullscreen = sidePanelMode === 'fullscreen'
  const sessionActive = sessionSelected && !pickerOpen
  const sidePanelTab = sessionSelected ? null : lastPane
  const chatCovered = sidePanelFullscreen && !sessionActive
  const setSidePanelOpen = scope.setOpen
  const { files, git, terminals } = scope
  const { current: browserStore, hosts: browserHosts, open: openBrowser, close: closeBrowser, onEmpty: onBrowserEmpty, forget: forgetBrowser } =
    useWorkspaceBrowsers(store, panes, scope, sessions, sidePanelTabs.includes('browser'), sidePanelOpen, showHome)
  const sideChat = sidePanelTab === 'chat' ? scope.chat(shell.sessionPath) : null
  const conversationVisible = homeOpen && !chatCovered
  const [panelSlot, setPanelSlot] = useState<HTMLDivElement | null>(null)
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
  const panels = useWorkspacePanels(scope, sidePanelMode, homeOpen)
  const railWidth = panels.dockedRightWidth
  const sessionPanelTarget = useMemo(() => conversationVisible && panelSlot ? { element: panelSlot, scope, railWidth } : null,
    [conversationVisible, panelSlot, scope, railWidth])
  const { sidebarOpen, toggleSidebar } = panels
  /** Resize strips that are hovered or dragging, so the panel border they sit
   * on can light up. */
  const [activeEdge, setActiveEdge] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false
  })
  const canPreviewSidebar = homeOpen && !sidebarOpen && !panels.mobile
  const [sidebarInteracting, setSidebarInteracting] = useState(false)
  const sidebarPreview = useSessionSidebarPreview(canPreviewSidebar, sidebarInteracting || sessionSearchOpen, panels.leftRef)
  const sidebarFloating = sidebarPreview.previewOpen !== undefined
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
  const openingSession = useRef<{ path: string; cwd?: string } | null>(null)
  const beginNavigation = useCallback((opening?: { path: string; cwd?: string }) => {
    openingSession.current = opening ?? null
    setNavigationPending(true)
    return ++navigationRequest.current
  }, [])
  const finishNavigation = useCallback((request: number) => {
    if (request === navigationRequest.current) {
      openingSession.current = null
      setNavigationPending(false)
    }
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
      const request = ++folderListRequest.current
      const info = await window.pi.appInfo()
      if (request === folderListRequest.current) setFolders(info.folders)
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

  /** The title row requests main-owned compaction. Live requests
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

  /** Omit cwd to start a projectless chat. */
  const newSession = useCallback(
    async (cwd?: string, afterProjectRemoval = false) => {
      const request = beginNavigation()
      try {
        const snapshot = await window.pi.newSession(cwd, afterProjectRemoval)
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
      if (deleting.some(target => target.id === (target.kind === 'folder' ? cwd : path))) throw new Error('Session is being deleted')
      const request = beginNavigation({ path, cwd })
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
    [store, refreshFolders, markFocusedSessionRead, beginNavigation, finishNavigation, deleting]
  )

  const openSidebarSession = useCallback((path: string, cwd?: string) => {
    showHome()
    return openSession(path, cwd)
  }, [openSession, showHome])

  const openMemorySource = useCallback(async (source: MemorySourceLocation) => {
    const opening = openSession(source.sessionPath)
    const request = navigationRequest.current
    await opening
    const live = store.getShell()
    if (request !== navigationRequest.current || live.sessionId !== source.sessionId || live.sessionPath !== source.sessionPath) throw new Error('Memory source is unavailable')
    const target = panes.forSession(paneSessionKey(live))
    if (target.getSnapshot().mode === 'fullscreen') target.toggleFullscreen()
    setDestination(current => current === 'settings' ? 'home' : current)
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
    if (request === navigationRequest.current && store.getShell().sessionPath === path) {
      setDestination(current => current === 'scheduled' ? 'home' : current)
    }
  }, [openSession, store])

  /** The deletion promise owns cleanup, never navigation. Start a replacement
   * immediately, using the same navigation guards as an ordinary row click. */
  const deleteTarget = useCallback(async (target: DeleteTarget) => {
    const folder = target.kind === 'folder'
    const affected = sessions.filter(session => (folder ? session.cwd : session.path) === target.id)
    const removed = new Set(affected.map(session => session.path))
    if (!folder) removed.add(target.id)
    const browsers = new Set(affected.map(session => session.id))
    for (const [path, owner] of panes.ownedBy(target.kind, target.id)) {
      removed.add(path)
      if (owner.sessionId) browsers.add(owner.sessionId)
    }
    const active = store.getShell()
    const leaving = folder ? active.cwd === target.id :
      active.sessionPath === target.id || active.subagentParentPath === target.id
    const opening = openingSession.current
    const cancellingOpen = opening && (removed.has(opening.path) || (folder && opening.cwd === target.id))
    setDeleting(current => [...current, target])
    try {
      const cleanup = folder ? window.pi.deleteFolder(target.id) : window.pi.deleteSession(target.id)
      if (leaving || (cancellingOpen && !active.sessionPath)) {
        store.clearForNavigation()
        if (!opening || cancellingOpen) {
          // listSessions is newest first within a project. An independent chat
          // has its own private workspace and must not inherit another's cwd.
          const cwd = active.projectless ? undefined : active.cwd ?? opening?.cwd
          const next = !folder && cwd && sessions.find(session =>
            session.cwd === cwd && !removed.has(session.path) && !sidebarPreferencesRef.current.archived.includes(session.path))
          if (next) void openSession(next.path, next.cwd).catch(() => newSession(cwd))
          else void newSession(cwd, folder)
        }
      } else if (cancellingOpen && active.sessionPath) {
        // A cold open has not painted yet. Keep the visible conversation and
        // supersede its pending replacement in both processes.
        void openSession(active.sessionPath, active.cwd ?? undefined).catch(() => newSession())
      }
      await cleanup
      for (const path of removed) {
        panes.forget(path)
        store.forgetSession(path)
      }
      for (const id of browsers) forgetBrowser(id)
      setSessions(current => current.filter(session => !removed.has(session.path) && (!folder || session.cwd !== target.id)))
      if (folder) setFolders(current => current.filter(cwd => cwd !== target.id))
      persistSidebarPreferences(current => forgetSidebarSessions(current, removed))
    } catch (error) {
      console.error('delete failed', error)
      toast.error({ title: t(folder ? 'workspace.deleteProjectFailed' : 'workspace.deleteSessionFailed') })
    } finally {
      setDeleting(current => current.filter(item => item !== target))
      void refreshSessions()
      void refreshFolders()
    }
  }, [store, refreshSessions, refreshFolders, sessions, persistSidebarPreferences, panes, forgetBrowser, openSession, newSession, t, toast])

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
      showHome()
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
  }, [store, refreshModels, refreshSessions, refreshFolders, pickNavigationDirectory, showHome, beginNavigation, finishNavigation])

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
      const tabs: WorkspaceTabId[] = sidePanelFullscreen ? ['session', ...sidePanelTabs] : sidePanelTabs
      if (tabs.length < 2) return
      const active = sessionSelected ? 'session' : sidePanelTab
      const index = active ? tabs.indexOf(active) : -1
      const next = tabs[(index + direction + tabs.length) % tabs.length]
      if (next) selectSidePanelTab(next)
    },
    [sidePanelFullscreen, sidePanelTabs, sessionSelected, sidePanelTab, selectSidePanelTab]
  )

  // The shell's shortcut commands. The record is memoized; registration is a
  // lease, so a re-render never leaves a stale closure behind.
  const shortcutHandlers = useMemo<ShortcutHandlers>(
    () => ({
      newSession: () => {
        void newSession()
      },
      sessionSearch: () => setSessionSearchOpen((open) => !open),
      openSettings: () => navigate(settingsOpen ? (settingsFromRooms ? 'rooms' : 'home') : 'settings'),
      toggleSidebar,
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
      navigate,
      settingsOpen,
      settingsFromRooms,
      setSidePanelOpen,
      toggleSidebar,
      toggleRailPane,
      cycleRailTab,
      sidePanelTab,
      closeSidePanelTab
    ]
  )
  useShortcutHandlers(shortcutHandlers)

  const conversationTitle = shell.scheduledTaskSession
    ? t('scheduledTasks.run.conversationTitle')
    : isNewSession ? t('workspace.newChat') : sessionsByPath.get(shell.sessionPath ?? '')?.label ?? t('workspace.newChat')
  const conversationActions = (
    <div className="flex shrink-0 items-center gap-1">
      {/* The overflow expands to the left. Keep Rewind beside its chevron. */}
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
          // Scheduled runs have no rewind checkpoints.
          ...(shell.scheduledTaskSession ? [] : [{
            id: 'rewind',
            label: t(rewindWarning ? 'rewind.captureWarning' : 'rewind.title'),
            icon: rewindWarning ? <AlertTriangle className="size-4 text-destructive" /> : <Rewind className="size-4" />,
            disabled: !shell.sessionPath,
            onSelect: () => { if (shell.sessionPath) setRewindTarget({ path: shell.sessionPath }) }
          }])
        ]}
      />
      {/* The main conversation owns the activity data, even for the title button. */}
      <div ref={setPanelSlot} className="contents" />
      {/* Keep the window pin state visible when the overflow is closed. */}
      <Tooltip content={t(alwaysOnTop ? 'workspace.unpinOnTop' : 'workspace.pinOnTop')}>
        <Button
          variant="ghost"
          size="icon"
          className={cn('size-8', alwaysOnTop && 'bg-interactive-hover text-text-primary')}
          aria-label={t(alwaysOnTop ? 'workspace.unpinOnTop' : 'workspace.pinOnTop')}
          aria-pressed={alwaysOnTop}
          data-titlebar-action="always-on-top"
          onClick={() => void window.pi.setAlwaysOnTop(!alwaysOnTop).then(setAlwaysOnTop)}
        >
          {/* One glyph in both states: pinned reads from the accent-tinted
              mark, so the toggle never swaps its silhouette under the
              pointer. */}
          <PinLocation className="size-4" />
        </Button>
      </Tooltip>
    </div>
  )
  const conversationTitlebar = (
    <WindowTitlebar className={cn(
      newSessionStart ? 'border-b border-transparent' : 'app-title-rule',
      sessionActive && 'hidden',
      sidebarOpen && 'pl-3',
      sidePanelOpen ? 'pr-3' : 'pr-(--rail-toggle-inset)'
    )}>
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        {shell.cwd && !shell.projectless ? (
          <>
            {/* Breadcrumb icons, directory name and both gaps never shrink:
             * when the bar runs short the session title alone gives up width. */}
            <Tooltip content={shell.cwd} wrapperClassName="shrink-0">
              <span data-window-interactive className="flex max-w-40 shrink-0 items-center gap-1.5 text-muted-foreground">
                <Folder className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{basename(shell.cwd)}</span>
              </span>
            </Tooltip>
            <ChevronRight className="size-3 shrink-0 text-muted-foreground/50" aria-hidden="true" />
          </>
        ) : null}
        <span ref={titleFade.viewportRef} className="min-w-0 shrink overflow-hidden whitespace-nowrap text-foreground data-[overflow]:[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]">
          <span ref={titleFade.textRef} className="inline-block">
            {conversationTitle}
          </span>
        </span>
      </div>
      {!sessionActive && conversationActions}
    </WindowTitlebar>
  )

  return (
    <FileNavigationProvider cwd={shell.cwd ?? ''} openFile={openFile}>
    <SubagentAvatarProvider sessions={sessions}>
    <SessionSearch sessions={sessions} activePath={shell.sessionPath ?? null} runningPaths={runningPaths} onOpen={openSidebarSession} open={sessionSearchOpen} onOpenChange={setSessionSearchOpen}>
    <ChatApp
      className="workspace-window relative h-full flex-1 flex-col rounded-none border-0"
      data-sidebar-material={(homeOpen && sidebarOpen && !panels.mobile && sidebarTint !== 'off') || undefined}
      open={sidebarOpen}
      onOpenChange={panels.setSidebarOpen}
      openMobile={panels.mobileOpen}
      onOpenMobileChange={panels.setMobileOpen}
      // The dispatcher owns the sidebar's ⌘B; the vendored listener stays off.
      keyboardShortcut={null}
    >
      <WebLinkViewContext.Provider value="conversation">
      <div ref={panels.contentRef} className="workspace-columns relative flex min-h-0 flex-1" inert={!homeOpen}>
      <AnimatedSidebar
        ref={panels.leftRef}
        ariaLabel={t('workspace.sessions')}
        collapsible="offcanvas"
        inert={!sidebarOpen && !sidebarPreview.open}
        previewOpen={sidebarPreview.previewOpen}
        onPointerEnter={sidebarPreview.open ? sidebarPreview.enterPanel : undefined}
        onPointerLeave={sidebarPreview.open ? sidebarPreview.leave : undefined}
        onPointerCancel={sidebarPreview.open ? sidebarPreview.leave : undefined}
        onBlur={sidebarPreview.open ? sidebarPreview.scheduleClose : undefined}
        // ANY panel drag writes both width variables straight to the DOM, so
        // both panels read them — not just the one whose own strip is pulled.
        resizing={panels.resizing}
        // Keep the panel above the conversation as the underlying split grows
        // to meet it. The resize handle still owns the shared edge.
        className="min-h-0 data-[mobile=true]:bg-surface-sidebar data-[slot=sidebar]:block data-[slot=sidebar]:z-1"
        panelClassName={cn(
          'absolute inset-y-0 left-0 h-full bg-transparent motion-safe:transition-shadow',
          sidebarFloating ? 'border-transparent shadow-floating' : 'app-sidebar-rule',
          activeEdge.left && 'app-edge-active'
        )}
      >
        {/* pb-0 overrides the vendored content's own py-2: the session list's
            last row must reach the panel's bottom line, not stop 8px above it
            (the row's own leading keeps the text off the edge). */}
        <AnimatedSidebarContent
          data-sidebar-tint={sidebarTint}
          className="workspace-sidebar relative gap-3 overflow-hidden px-0.5 pb-0 pt-[calc(var(--app-titlebar-height)+0.5rem)]"
        >
          <AnimatedSidebarHeader className="window-titlebar absolute inset-x-0 top-0 justify-center py-0 pl-(--window-titlebar-start)">
            {panels.mobile && (
              <AnimatedSidebarClose aria-label={t('workspace.toggleSessions')} className="size-8 text-muted-foreground">
                <PanelLeftClose className="size-4" />
              </AnimatedSidebarClose>
            )}
          </AnimatedSidebarHeader>
          <WorkspaceNavigation
            destination={destination}
            onNavigate={next => {
              if (sidebarPreview.open) sidebarPreview.close()
              panels.setMobileOpen(false)
              navigate(next)
            }}
          />
          <SessionsSidebar
            sessions={sessions}
            folders={folderGroups}
            activePath={shell.sessionPath ?? null}
            runningPaths={runningPaths}
            preferences={sidebarPreferences}
            onPreferencesChange={persistSidebarPreferences}
            onInteractionChange={setSidebarInteracting}
            saveError={sidebarSaveError}
            onOpenSession={openSidebarSession}
            onNewSession={(cwd) => { showHome(); void newSession(cwd) }}
            onOpenFolder={() => { void changeFolder() }}
            onRenameSession={async (path, label) => {
              await window.pi.renameSession(path, label)
              setSessions((current) => current.map((session) => session.path === path ? { ...session, label } : session))
            }}
            onCopySessionId={copySessionId}
            onRewindSession={(path, cwd) => {
              const opening = openSidebarSession(path, cwd)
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
          className="block"
          label={t('workspace.resizeSessions')}
          {...panels.handle('left')}
          onToggle={toggleSidebar}
          onActiveChange={onLeftEdgeActive}
        />
      ) : null}

      {/* Offset the mounted resize strip's half-width to keep the pane on the
          sidebar's right border. When the sidebar folds, the pane meets the window edge. */}
      <AnimatedSidebarInset className={cn('isolate min-h-0 overflow-hidden bg-surface-base', sidebarOpen && '-ml-[3px]')}>
        {/* Share the rail's actual header height, including wrapped native controls.
            The transcript and editable draft stay in their original DOM nodes. */}
        <div className={cn('min-h-0 flex-1', sessionActive ? 'grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)]' : 'flex')}>
          <div data-main-chat className={cn('chat-layout relative flex min-h-0 flex-1 flex-col bg-surface-base',
            sessionActive && 'col-start-1 row-start-2 z-10')}
            style={{ minWidth: CHAT_MIN }} inert={chatCovered} aria-hidden={chatCovered || undefined}>
            {conversationTitlebar}
            <div className={cn('session-stage grid min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)]',
              newSessionStart ? 'pointer-events-none absolute inset-x-0 bottom-0' : 'relative flex-1',
              newSessionStart && (sessionActive ? 'top-0' : 'top-(--app-titlebar-height)'))}>
              {newSessionStart ? (
                sessionPanelTarget && <SessionPanel key={shell.sessionPath} target={sessionPanelTarget} cwd={shell.projectless ? null : shell.cwd} />
              ) : (
                <ChatView
                  sessionPanelTarget={sessionPanelTarget}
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
              )}
            </div>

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
              onOpenContext={() => openSidePanelTab('context')}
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
                  escapeStopsRun={homeOpen && !authPrompt}
                />
              ) : undefined}
              escapeStopsRun={homeOpen && !authPrompt}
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
              goalSetup={shell.goalUI.setup}
              onGoalSetup={shell.canConfigureGoal && shell.sessionPath ? setup => store.configureGoal(shell.sessionPath!, setup) : undefined}
              goalPending={shell.goalUI.pending}
              goalError={shell.goalUI.error}
              onGoalModeChange={enabled => {
                if (!shell.sessionPath) return
                if (enabled) store.openGoalMode(shell.sessionPath)
                else void store.endGoalMode(shell.sessionPath)
              }}
              onSandboxSnapshot={(snapshot) => store.applySnapshot(snapshot)}
              contextUsage={shell.contextUsage}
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
              {...panels.handle('right')}
              onActiveChange={onRightEdgeActive}
            />
          ) : null}

          <SidebarPanel
            open={sidePanelOpen}
            fullscreen={sidePanelFullscreen}
            sessionTitle={conversationTitle}
            sessionActions={sessionActive && conversationActions}
            titlebarActions={
              <Tooltip content={t(sidePanelFullscreen ? 'workspace.exitSidebarFullscreen' : 'workspace.sidebarFullscreen')}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t(sidePanelFullscreen ? 'workspace.exitSidebarFullscreen' : 'workspace.sidebarFullscreen')}
                  aria-pressed={sidePanelFullscreen}
                  data-titlebar-action="sidebar-fullscreen"
                  onClick={scope.toggleFullscreen}
                >
                  {sidePanelFullscreen ? <ArrowsInLineHorizontal className="size-4" /> : <ArrowsOutLineHorizontal className="size-4" />}
                </Button>
              </Tooltip>
            }
            panelRef={panels.rightRef}
            width={panels.rightWidth}
            // Any drag, not just this panel's own: a left-panel drag shrinks
            // this one live (the pair gives way immediately), and a panel that
            // kept reading its committed React width would only follow on
            // release — after the transcript had already been squeezed.
            resizing={panels.resizing}
            edgeActive={activeEdge.right}
            tabs={sidePanelTabs}
            activeTab={sessionActive ? 'session' : sidePanelTab}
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

      {/* Electron applies drag regions in document order. Keep both exclusions
          after every draggable header and outside the animated panels. */}
      <div className="workspace-sidebar-toggles pointer-events-none absolute inset-x-0 top-0 z-20 flex h-(--app-titlebar-height) items-center justify-between pl-(--window-titlebar-start)">
        <Tooltip content={t('workspace.toggleSessions')} openOnHover={!canPreviewSidebar} wrapperClassName="pointer-events-auto">
          <AnimatedSidebarTrigger
            ref={sidebarPreview.triggerRef}
            aria-label={t('workspace.toggleSessions')}
            onPointerEnter={canPreviewSidebar ? sidebarPreview.enterTrigger : undefined}
            onPointerLeave={canPreviewSidebar ? sidebarPreview.leave : undefined}
            onPointerCancel={canPreviewSidebar ? sidebarPreview.leave : undefined}
            className="size-8 text-muted-foreground hover:bg-interactive-hover hover:text-text-primary"
          >
            {sidebarOpen || panels.mobileOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
          </AnimatedSidebarTrigger>
        </Tooltip>
        <div className="workspace-caption-end mb-px flex w-(--rail-toggle-inset) items-center self-stretch bg-surface-base pl-1">
          <Tooltip content={t('workspace.sidebar')} wrapperClassName="pointer-events-auto">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('workspace.sidebar')}
              aria-pressed={sidePanelOpen}
              onClick={() => setSidePanelOpen((open) => !open)}
              className={cn('size-8', sidePanelOpen && 'bg-interactive-hover text-text-primary')}
            >
              {sidePanelOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
            </Button>
          </Tooltip>
        </div>
      </div>
      </div>
      </WebLinkViewContext.Provider>

      <SettingsPage
        open={settingsOpen}
        onBack={() => navigate(settingsFromRooms ? 'rooms' : 'home')}
        requestedSection={settingsFromRooms ? 'bots' : null}
        accent={accent}
        onAccentChange={onAccentChange}
        archive={{
          paths: sidebarPreferences.archived,
          sessionsByPath,
          onOpen: async (path, cwd) => {
            try {
              const opening = openSession(path, cwd)
              const request = navigationRequest.current
              await opening
              if (request === navigationRequest.current) setDestination(current => current === 'settings' ? 'home' : current)
            } catch {
              toast.error({ title: t('sessionSidebar.openFailed') })
            }
          },
          onDelete: (path) => void deleteTarget({ kind: 'session', id: path }),
          onRestore: (path) => {
            if (!persistSidebarPreferences(current => setSessionArchived(current, path, false))) {
              toast.error({ title: t('workspace.sidebarSaveError') })
            }
          }
        }}
        onOpenMemorySource={openMemorySource}
      />

      <ScheduledTasksView
        open={scheduledOpen}
        onBack={showHome}
        currentSessionId={shell.sessionId ?? null}
        currentCwd={shell.cwd ?? null}
        currentProjectless={shell.projectless}
        sessions={sessions}
        folders={folders}
        models={models}
        onOpenRunSession={openScheduledConversation}
      />

      <RoomsView open={destination === 'rooms'} models={roomModels} onBack={showHome} onOpenBots={openRoomBotSettings} />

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
    </FileNavigationProvider>
  )
}
