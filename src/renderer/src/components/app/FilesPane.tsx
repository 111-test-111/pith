import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { DebugBreakpointDTO } from '../../../../shared/types'
import type { GitChange } from '../../../../shared/git'
import { escapeFileWildcards } from '../../../../shared/file-search'
import { AgentCode } from '@/components/agents/agent-code'
import { Button } from '@/components/motion/button'
import { PaneMenu, PaneViewPicker, useCompactToolbar, type PaneAction } from './PaneToolbar'
import { Tooltip } from '@/components/motion/tooltip'
import { AttachFile, ChevronDown, ChevronUp, ChevronsUpDown, Copy, Download, ExternalLink, FileDiff, FileText, Folder, FolderOpen, Globe2, LoaderCircle, RefreshCw, Search, WrapText, type IconComponent } from '@/lib/icons'
import { nextAttachmentId, readAttachmentTarget } from '@/lib/attachments'
import { basename, formatBytes } from '@/lib/format'
import { fileDirname, FileBaseDirectory, FileNavigationProvider } from '@/lib/file-navigation'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import { type FileBrowserStore, type FileTab, type FileView } from '@/state/file-browser-store'
import type { PiShellState, PiStore } from '@/state/pi-store'
import type { DebugStore } from '@/state/debug-store'
import type { FileDocumentDTO, FileGitDiffDTO } from '../../../../shared/types'
import { hasPreviewView, isInlineOnly, isMediaKind, previewKindOf, readsAsText, subtitleFormatOf, textReadLimit, type PreviewKind } from '../../../../shared/preview'
import { FileDiffPreview } from './FileDiffPreview'
import { DiffChangeButtons, DiffLayoutButton, useDiffControls } from './DiffControls'
import type { DiffLayout } from '@/lib/diff-layout'
import { useDiffLayout } from '@/lib/diff-style'
import { FileFont } from './FileFont'
import { FileHtml } from './FileHtml'
import { FileMarkdown, type FileMarkdownFind } from './FileMarkdown'
import { requestBrowserOpenLink } from '@/lib/browser/open-link'
import { FileNotebook } from './FileNotebook'
import { FileJson } from './FileJson'
import { FileStructured } from './FileStructured'
import { FileArchive } from './FileArchive'
import { FileData } from './FileData'
import { structuredFormatOf } from '../../../../shared/file-preview'
import { FileSubtitle } from './FileSubtitle'
import { useToast } from './ToastProvider'
import { FileMedia } from './FileMedia'
import { FilePdf } from './FilePdf'
import { FileOffice } from './FileOffice'
import { FileTex, useTexPreview } from './FileTex'
import { FileTable } from './FileTable'
import { FileTree } from './FileTree'
import { FileSource } from './FileSource'
import { LabelTooltip } from './LabelTooltip'
import { ReviewDiffBody } from './ReviewDiff'
import { MiddleEllipsis } from './MiddleEllipsis'
import { PanelResizeHandle } from './PanelResizeHandle'
import { FileFindBar } from './FileFindBar'
import { FileSearchRow } from './FileSearchRow'
import { useFileSearch } from '@/lib/hooks/use-file-search'
import { useFileTreeSearch } from '@/lib/hooks/use-file-tree-search'
import { EMPTY_FILE_SEARCH, type FileSearchOptions, type FileSearchResult } from '@/lib/file-search'
import { useDebugTargets } from '@/lib/hooks/use-debug-targets'
import { useWheelScroll } from '@/lib/hooks/use-wheel-scroll'
import { useFilePreviewActive } from '@/lib/file-preview-activity'

const TREE_MIN = 144
const TREE_MAX = 480
// Keep at least 100px for the field beside the counter and navigation buttons.
const PREVIEW_MIN = 222
const TREE_COLUMN_WIDTH = `clamp(${TREE_MIN}px, var(--file-tree-width), min(${TREE_MAX}px, calc(100% - ${PREVIEW_MIN}px)))`

const DEFAULT_SEARCH_OPTIONS: FileSearchOptions = { matchCase: false, wholeWord: false, regex: false }

function ToolButton({ label, icon: Icon, iconImage, onClick, active, disabled, buttonRef, expanded, controls }: {
  label: string; icon: IconComponent; iconImage?: string; onClick: () => void; active?: boolean; disabled?: boolean
  buttonRef?: RefObject<HTMLButtonElement | null>; expanded?: boolean; controls?: string
}) {
  return <Tooltip content={label}><Button ref={buttonRef} variant="ghost" size="icon" className={cn('size-7 shrink-0', (active || expanded) && 'bg-action-soft text-action-selected')} aria-label={label} aria-pressed={active} aria-expanded={expanded} aria-controls={controls} disabled={disabled} onClick={onClick}>{iconImage ? <img src={iconImage} alt="" aria-hidden draggable={false} className="size-4 object-contain" /> : <Icon aria-hidden className="size-3.5" />}</Button></Tooltip>
}

function Notice({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  return <div role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center text-xs leading-ui text-muted-foreground">
    {loading ? <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" /> : <FileText aria-hidden className="size-5 text-muted-foreground/60" />}{children}
  </div>
}

function WorkingFileDiff({ tab, store, refresh, wrap, layout, controls }: {
  tab: FileTab; store: FileBrowserStore; refresh: number; wrap: boolean; layout: DiffLayout
  controls: ReturnType<typeof useDiffControls>['body']
}) {
  const { t } = useI18n()
  const active = useFilePreviewActive()
  const scroll = useRef<HTMLDivElement>(null)
  const [diff, setDiff] = useState<FileGitDiffDTO | null>(() => store.cache.gitDiff(tab) ?? null)
  const [diffRoot, setDiffRoot] = useState<HTMLDivElement | null>(null)
  // Child layout effects run before this scrollport's ref attaches. Publishing
  // the root remeasures virtual rows before paint, after restoring its scroll.
  const attachDiffRoot = useCallback((root: HTMLDivElement | null) => { scroll.current = root; setDiffRoot(root) }, [])
  const hasDiffBody = !!diff?.patch && !diff.error && !diff.binary
  useEffect(() => {
    if (!active) return
    let cancelled = false
    // Revalidate in the background without replacing a warm diff with a loader.
    // The store cache also supplies the first frame after a rail/pane remount.
    void store.cache.readGitDiff(tab).then(value => { if (!cancelled) setDiff(value) })
    return () => { cancelled = true }
  }, [active, tab.path, tab.cwd, tab.visit, refresh, store])
  useLayoutEffect(() => {
    if (!scroll.current) return
    const saved = store.getScroll(tab.path, 'diff')
    scroll.current.scrollTop = saved?.top ?? 0
    scroll.current.scrollLeft = saved?.left ?? 0
  }, [tab.path, store, hasDiffBody])
  const onScroll = () => { if (scroll.current) store.saveScroll(tab.path, 'diff', scroll.current.scrollTop, scroll.current.scrollLeft) }
  if (!diff) return <Notice loading>{t('files.loading')}</Notice>
  if (diff.error) return <Notice>{t(`files.error.${diff.error}`)}</Notice>
  if (diff.binary) return <Notice>{t('files.error.binary')}</Notice>
  if (!diff.patch) return <Notice>{t('files.noChanges')}</Notice>
  return <div ref={attachDiffRoot} data-file-diff onScroll={onScroll} className="min-h-0 flex-1 overflow-auto">
    {diff.patch.includes('@@')
      ? <ReviewDiffBody patch={diff.patch} displayPath={tab.path} scrollRootRef={scroll} layoutKey={diffRoot} wrap={wrap} layout={layout} {...controls} />
      : <AgentCode code={diff.patch} language="diff" className={cn('p-3', wrap && 'whitespace-break-spaces [overflow-wrap:anywhere]')} />}
  </div>
}

function FileContent({ tab, kind, document, store, search, markdownFind, view, wrap, debugBreakpoints, onToggleBreakpoint }: { tab: FileTab; kind: PreviewKind; document: FileDocumentDTO; store: FileBrowserStore; search?: { result: FileSearchResult; current: number }; markdownFind?: FileMarkdownFind; view: FileView; wrap: boolean; debugBreakpoints?: DebugBreakpointDTO[]; onToggleBreakpoint?: (line: number) => void }) {
  const { t } = useI18n()
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!scroll.current) return
    const saved = store.getScroll(tab.path, view)
    scroll.current.scrollTop = saved?.top ?? 0
    scroll.current.scrollLeft = saved?.left ?? 0
  }, [tab.path, view, store])
  const onScroll = () => { if (scroll.current) store.saveScroll(tab.path, view, scroll.current.scrollTop, scroll.current.scrollLeft) }
  if (document.error) return <Notice>{t(`files.error.${document.error}`)}</Notice>
  if (document.text === '') return <Notice>{t('files.emptyFile')}</Notice>
  if (view === 'preview') {
    // Each previewable family owns its body; only Markdown renders in the
    // document's own scroll container (see shared/preview.ts).
    if (kind === 'diff') return <FileDiffPreview text={document.text ?? ''} displayPath={tab.path} wrap={wrap} />
    if (kind === 'notebook') return <FileNotebook text={document.text ?? ''} truncated={document.truncated} tab={tab} store={store} />
    if (kind === 'json') return <FileJson text={document.text ?? ''} truncated={document.truncated} />
    if (kind === 'structured') return <FileStructured text={document.text ?? ''} format={structuredFormatOf(tab.path)!} truncated={document.truncated} />
    if (kind === 'subtitle') return <FileSubtitle text={document.text ?? ''} format={subtitleFormatOf(tab.path) ?? 'srt'} />
    return <div ref={scroll} data-file-markdown onScroll={onScroll} className="min-h-0 flex-1 overflow-auto p-5">
      <FileNavigationProvider cwd={tab.cwd} openFile={(target, view) => store.open(tab.cwd, target, view, { expandTree: tab.treeOpen })}>
        <div className="pane-readable"><FileBaseDirectory.Provider value={fileDirname(tab.path)}><FileMarkdown text={document.text ?? ''} find={markdownFind} /></FileBaseDirectory.Provider></div>
      </FileNavigationProvider>
    </div>
  }
  return <FileSource key={tab.path} text={document.text ?? ''} tab={tab} store={store} search={search} wrap={wrap} debugBreakpoints={debugBreakpoints} onToggleBreakpoint={onToggleBreakpoint} />
}

/** Breakpoint data and the toggle action for the gutter, while a debug
 * session is live; undefined for both means a read-only gutter. */
const noDebugTargets = { sessionPath: null, subagents: [] }

function useDebugGutter(debug: DebugStore, shell: Pick<PiShellState, 'sessionPath' | 'subagents'>, file: string | undefined): {
  debugBreakpoints?: DebugBreakpointDTO[]
  onToggleBreakpoint?: (line: number) => void
} {
  const { session: selected, revision } = useDebugTargets(debug, shell)
  const sessionPath = selected?.sessionPath
  const debugId = selected?.id
  const live = selected?.kind !== 'core' && (selected?.status === 'running' || selected?.status === 'stopped')
  useEffect(() => {
    if (sessionPath && live && debugId) void debug.refreshBreakpoints(sessionPath, debugId)
  }, [sessionPath, live, debugId, debug, revision])
  if (!sessionPath || !live || !file || !debugId) return {}
  return {
    debugBreakpoints: debug.breakpointsFor(debugId, file),
    onToggleBreakpoint: (line) => {
      void window.pi.debugAction({ sessionPath, debugId, action: 'breakpoint-toggle', file, line })
        .then(() => debug.refreshBreakpoints(sessionPath, debugId))
        .catch(() => {})
    }
  }
}

export function FilesPane({ files, store, filePath, debug }: { files: FileBrowserStore; store: PiStore; filePath: string | null; debug: DebugStore }) {
  const { t } = useI18n()
  const toast = useToast()
  const active = useFilePreviewActive()
  const currentShell = useSyncExternalStore(store.subscribe, store.getShell)
  const lastShell = useRef(currentShell)
  useLayoutEffect(() => { if (active) lastShell.current = currentShell }, [active, currentShell])
  const shell = active ? currentShell : lastShell.current
  const gutter = useDebugGutter(debug, active ? shell : noDebugTargets, filePath ?? undefined)
  const { sessionId, sessionPath } = shell
  const referenceFile = useCallback((path: string) => {
    const isCurrent = () => {
      const current = store.getShell()
      return current.ready && !current.scheduledTaskSession && current.sessionId === sessionId && current.sessionPath === sessionPath
    }
    if (!active || !isCurrent()) return
    // A metadata read may outlive the visible pane or session. Keep the draft
    // that accepted the action, just as picker and drag/drop intake do.
    const draft = store.composerDraftFor(sessionPath)
    void draft.trackAttachmentIntake(async () => {
      try {
        const file = await readAttachmentTarget(path)
        draft.applyAttachments({ files: [{ ...file, id: nextAttachmentId() }], images: [] }, true)
        if (isCurrent()) toast.success({ title: t('files.referencedInDraft', { name: basename(file.path) }) })
      } catch {
        if (isCurrent()) toast.error({ title: t('files.actionError') })
      }
    })
  }, [active, store, sessionId, sessionPath, t, toast])
  return <FilePreviewPane files={files} filePath={filePath} cwd={shell.cwd ?? ''} projectTree projectless={shell.projectless} streaming={shell.isStreaming}
    onReferenceFile={shell.ready && !shell.scheduledTaskSession ? referenceFile : undefined} {...gutter} />
}

/** The same read-only engines and controls can live in a standalone toolbar
 * without mounting the conversation or acquiring its debug/session state. */
export function FilePreviewPane({ files, filePath, cwd: fallbackCwd = '', projectTree = false, projectless = false, streaming = false, displayName, toolbarActions, saveCopyAction, onReferenceFile, debugBreakpoints, onToggleBreakpoint }: {
  files: FileBrowserStore
  filePath: string | null
  cwd?: string
  projectTree?: boolean
  projectless?: boolean
  streaming?: boolean
  displayName?: string
  toolbarActions?: ReactNode
  saveCopyAction?: { label: string; onClick: () => void }
  onReferenceFile?: (path: string) => void
  debugBreakpoints?: DebugBreakpointDTO[]
  onToggleBreakpoint?: (line: number) => void
}) {
  const { t } = useI18n()
  const active = useFilePreviewActive()
  const state = useSyncExternalStore(files.subscribe, files.getSnapshot)
  const currentTab = state.tabs.find(item => item.path === filePath)
  const lastTab = useRef<FileTab | undefined>(currentTab)
  if (currentTab) lastTab.current = currentTab
  // Closing removes store metadata before the rail's exit animation finishes.
  // Keep its last file frame until unmount, instead of mounting a fresh chooser
  // (and new tree animations) inside an already-exiting presence boundary.
  const tab = currentTab ?? (lastTab.current?.path === filePath ? lastTab.current : undefined)
  const toolbar = useCompactToolbar(TREE_MIN + PREVIEW_MIN)
  // A narrow pane shows one column at a time without changing the tab's
  // saved split layout. Selecting a file returns to its preview.
  const [browseTree, setBrowseTree] = useState(false)
  useLayoutEffect(() => setBrowseTree(false), [toolbar.singleColumn, active, tab?.path, tab?.visit])
  const treePreferred = tab?.treeOpen ?? state.treeOpen
  const treeOpen = toolbar.singleColumn && tab ? browseTree : treePreferred
  const toggleTree = () => {
    if (toolbar.singleColumn && tab) setBrowseTree(!treeOpen)
    if (treePreferred === treeOpen) files.toggleTree(tab?.path)
  }
  const windows = window.pi.platform === 'win32'
  const workspace = windows ? fallbackCwd.replaceAll('\\', '/') : fallbackCwd
  const cwd = tab?.cwd ?? workspace
  const cwdPrefix = `${cwd.replace(/\/+$/, '')}/`
  const tabPath = tab?.path ?? ''
  const inWorkspace = !!cwd && (windows
    ? tabPath.toLowerCase().startsWith(cwdPrefix.toLowerCase())
    : tabPath.startsWith(cwdPrefix))
  const root = tab && !inWorkspace && tab.path !== cwd ? fileDirname(tab.path) : cwd
  const treeSearch = projectTree && treeOpen && state.treeSearch?.root === root ? state.treeSearch : undefined
  const treeSearchId = useId()
  const treeSearchInput = useRef<HTMLInputElement>(null)
  const treeSearchButton = useRef<HTMLButtonElement>(null)
  const closeTreeSearch = () => {
    files.setTreeSearch(undefined)
    treeSearchButton.current?.focus({ preventScroll: true })
  }
  const toggleTreeSearch = () => {
    if (treeSearch) { closeTreeSearch(); return }
    files.setTreeSearch({ root, query: '', options: DEFAULT_SEARCH_OPTIONS })
    requestAnimationFrame(() => treeSearchInput.current?.focus({ preventScroll: true }))
  }
  const gitCwd = projectTree && !projectless && treeOpen && root === workspace ? root : ''
  const [gitSnapshot, setGitSnapshot] = useState<{ cwd: string; changes: GitChange[] | null }>()
  const gitChanges = gitCwd ? gitSnapshot?.cwd === gitCwd ? gitSnapshot.changes : files.cache.treeGit(gitCwd) : null
  const showGitChanges = state.showGitChanges !== false
  // One routing table decides what this path is, and therefore which reader and
  // which body own it (see shared/preview.ts). The old per-family predicates —
  // mediaKindOf / isPdfPath / tableFormatOf / isUnsupportedMedia — are composed
  // inside it, so a new previewable type is one branch there and nothing here.
  const kind: PreviewKind = tab ? previewKindOf(displayName ?? tab.path) : 'text'
  const mediaKind = isMediaKind(kind) ? kind : null
  const table = kind === 'table' ? 'delimited' as const : kind === 'spreadsheet' ? 'xlsx' as const : null
  const spreadsheet = kind === 'spreadsheet'
  // A medium, a PDF, a spreadsheet and a font take the pane whole: no
  // source/preview/diff picker, and never a document read (a 2 GiB video would
  // come back as its first 512 KiB of "binary").
  const inlineOnly = !!tab && isInlineOnly(kind)
  const [document, setDocument] = useState<{ key: string; value: FileDocumentDTO } | null>(() => {
    const value = tab ? files.cache.document(tab) : undefined
    return value && tab ? { key: `${tab.cwd}\0${tab.path}\0${tab.encoding ?? 'auto'}`, value } : null
  })
  const [refresh, setRefresh] = useState(0)
  // Focus (including a guest returning focus to the shell) and turn settlement
  // revalidate files without replacing the live HTML or Office document.
  const [manualRefresh, setManualRefresh] = useState(0)
  const treeSearchQuery = treeSearch ? (treeSearch.options.regex ? treeSearch.query : treeSearch.query.trim()) : ''
  const treeSearchResult = useFileTreeSearch(root, treeSearchQuery, treeSearch?.options, refresh, active)
  const [diffLayout, setDiffLayout] = useDiffLayout()
  const diffControls = useDiffControls(tab ? `${tab.path}:${tab.visit}:${refresh}` : undefined)
  const [defaultApp, setDefaultApp] = useState<{ path: string; icon: string } | null>(null)
  const [find, setFind] = useState(false)
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [findOptions, setFindOptions] = useState(DEFAULT_SEARCH_OPTIONS)
  const [markdownSearch, setMarkdownSearch] = useState<Parameters<FileMarkdownFind['onResult']>[0] | null>(null)
  const toast = useToast()
  // One action error at a time: retrying replaces the previous failure instead
  // of stacking stale ones, which is what the inline notice used to do by
  // clearing on every new attempt.
  const actionError = useRef<string | null>(null)
  const clearActionError = () => {
    if (actionError.current) {
      toast.dismiss(actionError.current)
      actionError.current = null
    }
  }
  const reportActionError = () => {
    clearActionError()
    actionError.current = toast.error({ title: t('files.actionError') })
  }
  const findRef = useRef<HTMLInputElement>(null)
  const findButton = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null), tree = useRef<HTMLDivElement>(null)
  useWheelScroll(body, tab?.path)
  const treeDrag = useRef({ start: 0, width: 0, maximum: TREE_MAX })
  const startTreeResize = () => {
    const width = tree.current?.getBoundingClientRect().width ?? 0
    treeDrag.current = { start: width, width, maximum: Math.max(TREE_MIN, Math.min(TREE_MAX, (body.current?.clientWidth ?? 0) - PREVIEW_MIN)) }
  }
  const resizeTree = (delta: number) => {
    const width = Math.max(TREE_MIN, Math.min(treeDrag.current.maximum, treeDrag.current.start + delta))
    treeDrag.current.width = width
    // Write only to the tree column: no inherited style invalidation across
    // preview DOM, React render, transition, unmount or IO during pointer moves.
    tree.current?.style.setProperty('--file-tree-width', `${width}px`)
  }
  const endTreeResize = () => files.setTreeWidth(treeDrag.current.width)
  const refreshFiles = () => {
    files.cache.invalidateTree(root)
    setRefresh(value => value + 1)
    setManualRefresh(value => value + 1)
  }
  useEffect(() => {
    if (!active || !gitCwd) return
    let cancelled = false
    void files.cache.readTreeGit(gitCwd).then(changes => {
      if (!cancelled) setGitSnapshot({ cwd: gitCwd, changes })
    })
    return () => { cancelled = true }
  }, [active, files, gitCwd, refresh])
  useEffect(() => {
    if (!active) return
    const focus = () => { files.cache.invalidateTree(root); setRefresh(value => value + 1) }
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [active, files, root])
  useEffect(() => {
    if (!active || !tab || tab.gitDeletion) return
    let cancelled = false
    const { cwd, path } = tab
    void window.pi.fileDefaultApp({ cwd, path }).then(application => {
      if (!cancelled) setDefaultApp(application ? { path, icon: application.icon } : null)
    }).catch(() => { if (!cancelled) setDefaultApp(null) })
    return () => { cancelled = true }
  }, [active, tab?.cwd, tab?.path, tab?.visit, tab?.gitDeletion, refresh])
  const wasStreaming = useRef(streaming)
  useEffect(() => {
    if (!active) return
    if (wasStreaming.current && !streaming) { files.cache.invalidateTree(root); setRefresh(value => value + 1) }
    wasStreaming.current = streaming
  }, [active, streaming, files, root])
  useEffect(() => {
    if (!active) return
    // Only a text-family path is read; the main process enforces the same rule.
    if (!tab || !readsAsText(kind)) { setDocument(null); return }
    let cancelled = false
    const key = `${tab.cwd}\0${tab.path}\0${tab.encoding ?? 'auto'}`
    void files.cache.readDocument(tab).then(value => { if (!cancelled) setDocument({ key, value }) })
    return () => { cancelled = true }
  }, [active, tab?.path, tab?.cwd, tab?.visit, tab?.encoding, kind, refresh, files])
  useEffect(() => { setMatchIndex(0) }, [tab?.path, tab?.visit, tab?.encoding, refresh, files])
  const resetFind = () => { setFind(false); setQuery(''); setMatchIndex(0); setMarkdownSearch(null) }
  useEffect(resetFind, [tab?.path])
  const ready = document?.key === `${tab?.cwd}\0${tab?.path}\0${tab?.encoding ?? 'auto'}` ? document.value : tab ? files.cache.document(tab) ?? null : null
  // Deleted entries can show Diff even for a format with a dedicated reader.
  const canDiff = !!tab?.gitDeletion || (!!ready?.gitRoot && !inlineOnly && !spreadsheet)
  const view = tab?.view === 'diff' && canDiff ? 'diff' : spreadsheet || (tab?.view === 'preview' && hasPreviewView(kind)) ? 'preview' : 'source'
  const texPreview = kind === 'tex' && view === 'preview'
  const tex = useTexPreview(texPreview ? tab ?? undefined : undefined, active, refresh)
  const markdownPreview = kind === 'markdown' && view === 'preview'
  const canFind = !!tab && !inlineOnly && !spreadsheet && !texPreview && !tab.gitDeletion && !!ready?.text
  const sourceSearch = useFileSearch(ready?.text ?? '', query, findOptions, active && find && canFind && view === 'source', { wildcards: true })
  const { result: searchResult, searching } = markdownPreview
    ? markdownSearch ?? { result: EMPTY_FILE_SEARCH, searching: !!query }
    : sourceSearch
  const matchCount = searchResult.matches.length
  const selectedMatch = matchCount ? matchIndex % matchCount : 0
  const moveMatch = (direction: number) => {
    if (matchCount) setMatchIndex(index => ((index + direction) % matchCount + matchCount) % matchCount)
  }
  const changeQuery = (value: string) => {
    if (value === query) return
    setQuery(value); setMatchIndex(0); setMarkdownSearch(null)
  }
  const showFind = () => {
    if (!tab || !canFind || !active) return
    setBrowseTree(false)
    // Markdown searches the words it rendered; other text previews still use
    // their source (and PDF owns its own search).
    if (!markdownPreview && view !== 'source') files.setView(tab.path, 'source')
    const selection = window.getSelection()
    const selectedText = selection?.toString()
    const selector = markdownPreview ? '[data-file-markdown-content]' : '[data-file-source]'
    const pane = body.current
    if (selectedText && selectedText.length <= 500 && !selectedText.includes('\n') && pane &&
      [selection?.anchorNode, selection?.focusNode].every(node => {
        const root = node?.parentElement?.closest(selector)
        return root && pane.contains(root)
      })) changeQuery(findOptions.regex ? selectedText : escapeFileWildcards(selectedText))
    setFind(true)
    requestAnimationFrame(() => { findRef.current?.focus({ preventScroll: true }); findRef.current?.select() })
  }
  const closeFind = () => { resetFind(); findButton.current?.focus({ preventScroll: true }) }
  const copy = async () => {
    clearActionError()
    try { await navigator.clipboard.writeText(ready?.text ?? ''); toast.success({ title: t('files.copied') }) } catch { reportActionError() }
  }
  // openPath resolves with the OS error message ('' on success); the other two
  // report only whether the action failed, never prose from the main process.
  const openDefault = async () => {
    if (!tab) return
    clearActionError()
    try { if (await window.pi.openPath(tab.path)) reportActionError() } catch { reportActionError() }
  }
  const openLinkedFile = (path: string) => {
    if (tab) files.open(tab.cwd, { path }, undefined, { expandTree: tab.treeOpen })
  }
  const openInBrowser = async () => {
    if (!tab) return
    clearActionError()
    try {
      const preview = await window.pi.htmlPreview({ cwd: tab.cwd, path: tab.path })
      if (preview.url) requestBrowserOpenLink(preview.url)
      else reportActionError()
    } catch { reportActionError() }
  }
  const showInFolder = () => { if (tab) void window.pi.showInFolder(tab.path) }
  const saveCopy = async () => {
    if (!tab) return
    clearActionError()
    try {
      const { status } = await window.pi.saveFileCopy(tab.path)
      // A cancelled dialog is a normal outcome, not a failure to report.
      if (status === 'error') reportActionError()
      else if (status === 'ok') toast.success({ title: t('files.savedCopy', { name: basename(tab.path) }) })
    } catch { reportActionError() }
  }
  const diffView = view === 'diff' || (view === 'preview' && kind === 'diff')
  const wrap = diffView ? state.diffWrapLines !== false : state.wrapLines
  const textViews = !!tab && !inlineOnly && !spreadsheet
  const views: { value: FileView; label: string }[] = [{ value: 'source', label: t('files.source') }]
  if (hasPreviewView(kind)) views.push({ value: 'preview', label: t('files.preview') })
  if (canDiff) views.push({ value: 'diff', label: t('files.diff') })

  const shortcuts: PaneAction[] = []
  const more: PaneAction[] = []
  const fileActions = toolbar.compact && tab ? more : shortcuts
  if (view === 'diff' && toolbar.compact) {
    more.push(
      { label: t('diff.previousChange'), icon: ChevronUp, disabled: !diffControls.available.hasChanges, onClick: () => diffControls.step(-1) },
      { label: t('diff.nextChange'), icon: ChevronDown, disabled: !diffControls.available.hasChanges, onClick: () => diffControls.step(1) },
      { label: t('diff.foldUnchanged'), icon: ChevronsUpDown, active: diffControls.folded && diffControls.available.canFold, disabled: !diffControls.available.canFold, onClick: diffControls.toggleFold }
    )
  }
  if (textViews && (view === 'source' || diffView)) {
    fileActions.push({ label: t('files.wrap'), icon: WrapText, active: wrap,
      onClick: () => diffView ? files.setDiffWrapLines(!wrap) : files.setWrapLines(!wrap) })
  }
  fileActions.push({ label: t('files.refresh'), icon: RefreshCw, onClick: refreshFiles })
  if (tab && !tab.gitDeletion) {
    const openActions = view === 'diff' ? more : fileActions
    openActions.push({ label: t('files.openDefault'), icon: ExternalLink, iconImage: defaultApp?.path === tab.path ? defaultApp.icon : undefined, onClick: openDefault })
    if (kind === 'html') more.push({ label: t('files.html.openBrowser'), icon: Globe2, onClick: openInBrowser })
    more.push(
      { label: t('files.showInFolder'), icon: FolderOpen, onClick: showInFolder },
      { label: saveCopyAction?.label ?? t('files.saveAs'), icon: Download, onClick: saveCopyAction?.onClick ?? saveCopy }
    )
    if (onReferenceFile) more.push({ label: t('files.referenceInDraft'), icon: AttachFile, onClick: () => onReferenceFile(tab.path) })
    if (textViews && !texPreview) more.push({ label: t('files.copy'), icon: Copy, disabled: ready?.text === undefined, onClick: copy })
  }
  if (gitChanges) (tab ? more : shortcuts).push({ label: t('files.gitChanges'), icon: FileDiff, active: showGitChanges, onClick: () => files.toggleGitChanges() })
  // Base the breadcrumb on the tab so it stays the same as the preview loads.
  const shownPath = inWorkspace ? tabPath.slice(cwdPrefix.length) : tabPath
  const rootSlashes = shownPath.match(/^\/+/)?.[0] ?? ''
  const pathParts = shownPath.slice(rootSlashes.length).split('/')
  const shownDirectory = rootSlashes + pathParts.slice(0, -1).join(' / ')
  const treeSearchControl = projectTree && treeOpen && root ? <ToolButton label={t('files.treeSearch')} icon={Search} expanded={!!treeSearch} controls={treeSearch ? treeSearchId : undefined} buttonRef={treeSearchButton} onClick={toggleTreeSearch} /> : null
  return <div data-files-pane className="sidebar-pane-container flex h-full min-w-0 flex-col bg-background" onKeyDown={event => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f' && canFind) { event.preventDefault(); event.stopPropagation(); showFind() }
    if (event.key === 'Escape' && browseTree && !treeSearch) {
      event.preventDefault(); event.stopPropagation(); toggleTree(); return
    }
    if (event.key === 'Escape' && (find || treeSearch)) {
      event.preventDefault(); event.stopPropagation()
      if (treeSearch && (!find || event.target === treeSearchButton.current)) closeTreeSearch()
      else closeFind()
    }
  }}>
    <div ref={toolbar.ref} data-file-toolbar className="flex h-10 shrink-0 items-center gap-0.5 border-b app-divider px-2">
      <ToolButton label={t(treeOpen ? 'files.hideTree' : 'files.showTree')} icon={Folder} active={treeOpen} onClick={() => {
        if (treeSearch) files.setTreeSearch(undefined)
        toggleTree()
      }} />
      {tab ? treeSearchControl : null}
      <LabelTooltip content={tab?.path ?? (projectless ? t('files.workspace') : root)} wrap wrapperClassName="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap px-1 text-xs" data-file-breadcrumb>
          {tab ? displayName ? <MiddleEllipsis name={displayName} /> : <>{pathParts.length > 1 ? <span className="flex min-w-0 items-center gap-1 text-muted-foreground @max-[23rem]/sidebar-pane:hidden"><span className="truncate">{shownDirectory}</span><span className="text-muted-foreground/40">/</span></span> : null}<MiddleEllipsis name={basename(tab.path)} className="shrink-[0.3]" /></> : <span className="truncate text-muted-foreground">{projectless ? t('files.workspace') : basename(root)}</span>}
        </div>
      </LabelTooltip>
      {textViews ? <PaneViewPicker value={view} options={views} onChange={next => { files.setView(tab.path, next); resetFind() }} /> : null}
      {view === 'diff' ? <>
        {!toolbar.compact ? <DiffChangeButtons controls={diffControls} /> : null}
        <DiffLayoutButton layout={diffLayout} onChange={setDiffLayout} />
      </> : null}
      {texPreview ? <ToolButton label={t('files.tex.recompile')} icon={RefreshCw} disabled={tex.preview.state === 'loading'} onClick={tex.recompile} />
        : textViews && !tab.gitDeletion ? <ToolButton buttonRef={findButton} label={t('files.find')} icon={Search} active={find} disabled={!canFind} onClick={showFind} /> : null}
      {shortcuts.map(action => <ToolButton key={action.label} {...action} />)}
      {!tab ? treeSearchControl : null}
      {toolbarActions}
      {more.length ? <PaneMenu actions={more} /> : null}
    </div>
    {treeSearch ? <FileSearchRow id={treeSearchId} data-file-tree-search inputRef={treeSearchInput} query={treeSearch.query} options={treeSearch.options}
      label={t('files.treeSearch')} placeholder={t('files.treeSearchPlaceholder')} error={!!treeSearchResult?.error}
      onQuery={query => files.setTreeSearch({ ...treeSearch, query })} onOptions={options => files.setTreeSearch({ ...treeSearch, options })} onClose={closeTreeSearch} /> : null}
    <div ref={body} className="relative flex min-h-0 flex-1">
      {treeOpen && root ? <><div ref={tree} className={cn('flex min-w-0 shrink-0 flex-col', toolbar.singleColumn ? 'absolute inset-0' : 'border-r border-border/30')} style={toolbar.singleColumn ? undefined : { '--file-tree-width': state.treeWidth === undefined ? 'min(36%, 208px)' : `${state.treeWidth}px`, width: TREE_COLUMN_WIDTH } as CSSProperties} data-file-tree-column>
        <FileTree root={root} projectless={projectless && root === workspace} expanded={state.expanded} selected={tab?.path ?? null} store={files} refresh={refresh} changes={showGitChanges ? gitChanges ?? undefined : undefined} query={treeSearchQuery} searchResult={treeSearchResult} onReferenceFile={onReferenceFile} />
      </div>{!toolbar.singleColumn && <PanelResizeHandle grow="right" minValue={TREE_MIN} label={t('files.resizeTree')} className="-mx-[3px] block focus-visible:bg-primary/20" value={state.treeWidth} onStep={delta => { startTreeResize(); resizeTree(delta); endTreeResize() }} onResizeStart={startTreeResize} onResize={resizeTree} onResizeEnd={endTreeResize} onActiveChange={active => tree.current?.style.setProperty('border-right-color', active ? 'var(--color-primary)' : '')} />}</> : null}
      <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', toolbar.singleColumn && treeOpen && root && 'invisible')} data-file-preview>
        {tab ? <>
          {canFind && find ? <FileFindBar inputRef={findRef} query={query} options={findOptions} result={searchResult} current={selectedMatch} searching={searching} onQuery={changeQuery} onOptions={value => { setFindOptions(value); setMatchIndex(0); setMarkdownSearch(null) }} onMove={moveMatch} onClose={closeFind} /> : null}
          {view === 'diff' ? <WorkingFileDiff key={tab.path} tab={tab} store={files} refresh={refresh} wrap={wrap} layout={diffLayout} controls={diffControls.body} />
            : kind === 'archive' ? <FileArchive key={tab.path} tab={tab} store={files} generation={refresh} />
            : kind === 'data' ? <FileData key={tab.path} tab={tab} store={files} generation={refresh} />
            : mediaKind ? <FileMedia tab={tab} kind={mediaKind} refresh={refresh} />
            : kind === 'pdf' ? <FilePdf key={tab.path} tab={tab} onOpenFile={openLinkedFile} />
            : kind === 'office' ? <FileOffice key={tab.path} tab={tab} manualRefresh={manualRefresh} onOpenFile={openLinkedFile} />
            : kind === 'font' ? <FileFont key={`${tab.path}:${refresh}`} tab={tab} />
            : kind === 'unplayable' ? <Notice>{t('files.media.unsupported')}</Notice>
            : kind === 'html' && view === 'preview' ? <FileHtml key={tab.path} tab={tab} manualRefresh={manualRefresh} onFind={showFind} />
            : texPreview ? <FileTex key={tab.path} tab={tab} preview={tex.preview} onOpenFile={openLinkedFile} />
            : table && view === 'preview' ? <FileTable key={tab.path} tab={tab} format={table} store={files} generation={refresh} />
            : ready ? <FileContent key={tab.path} tab={tab} kind={kind} document={ready} store={files} search={active && find && view === 'source' ? { result: sourceSearch.result, current: selectedMatch } : undefined} markdownFind={active && find && markdownPreview ? { query, options: findOptions, current: matchIndex, onResult: setMarkdownSearch } : undefined} view={view} wrap={wrap} debugBreakpoints={debugBreakpoints} onToggleBreakpoint={onToggleBreakpoint} />
            : <Notice loading>{t('files.loading')}</Notice>}
          {/* A table's preview is not the truncated source text, so the source
              notice belongs to the source view only. */}
          {ready?.truncated && !texPreview && !((table || kind === 'html') && view === 'preview') ? <p role="status" className="shrink-0 border-t app-divider px-3 py-2 text-xs text-muted-foreground">{t('files.truncated', { size: formatBytes(textReadLimit(kind)) })}</p> : null}
          {view === 'diff' ? <p className="shrink-0 border-t app-divider px-3 py-1.5 text-micro text-muted-foreground">{t('files.diffBase')}</p> : null}
        </> : <Notice>{t('files.chooseFile')}</Notice>}
      </div>
    </div>
  </div>
}
