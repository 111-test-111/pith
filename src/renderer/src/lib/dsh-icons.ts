import type { PithGlyphSet } from './icons'
import { UI_ICON_SIZE } from './icon-metrics'
import { DSH_ARTWORK, DSH_MEDIUM, DSH_PAPERCLIP, DSH_REGULAR } from './dsh-artwork'
import { dot, flip, ring, rotate, transform, type Mark, type Part, type PithGlyph } from './pith-glyph'

// Keep native coordinates for the artwork and additions. The adapter uses a
// 24-unit canvas, while DSH measures most strokes in CSS pixels.
function fit(parts: readonly Part[], viewBox = '0 0 16 16', width = DSH_REGULAR): PithGlyph {
  const [x, y, w, h] = viewBox.split(' ').map(Number)
  const scale = 24 / Math.max(w, h)
  const matrix = `matrix(${scale} 0 0 ${scale} ${12 - (x + w / 2) * scale} ${12 - (y + h / 2) * scale})`
  const paths = parts.map((part): Mark => {
    const [tag, attrs]: Mark = typeof part === 'string' ? ['path', { d: part, strokeLinejoin: 'round' }] : part
    return [tag, { vectorEffect: 'non-scaling-stroke', strokeWidth: width, transform: matrix, ...attrs }]
  })
  return { paths, strokeWidth: width * 24 / UI_ICON_SIZE.compact }
}

type Catalog = typeof DSH_ARTWORK
type FlatGlyph = { [K in keyof Catalog]: Catalog[K]['paths'] extends readonly Mark[] ? K : never }[keyof Catalog]

function fitNative(source: Catalog[FlatGlyph], weight = DSH_REGULAR) {
  const marks = weight === DSH_MEDIUM && 'medium' in source ? source.medium : source.paths
  const paths = marks.map(([tag, props]): Mark => {
    // A filled point or outlined-to-path detail must not inherit the host stroke.
    const { stroke, vectorEffect, strokeWidth, ...attrs }: Mark[1] = props
    const paint: Mark[1] = { ...attrs }
    if (stroke !== 'currentColor') paint.stroke = 'none'
    if (!vectorEffect) paint.vectorEffect = 'none'
    if (strokeWidth) paint.strokeWidth = Number(strokeWidth)
    return [tag, paint]
  })
  return fit(paths, source.viewBox, weight)
}

const native = (key: FlatGlyph, weight = DSH_REGULAR) => fitNative(DSH_ARTWORK[key], weight)
export const dshPaperclip = /* @__PURE__ */ fitNative(DSH_PAPERCLIP)
const draw = (...parts: Part[]) => fit(parts)
const add = (base: PithGlyph, ...parts: Part[]): PithGlyph => ({
  ...base, paths: [...base.paths, ...draw(...parts).paths]
})
const rect = (x = 1.5, y = 1.5, width = 13, height = 13, rx = 1): Mark =>
  ['rect', { x, y, width, height, rx }]
const circle = ring(8, 8, 6.5)
const check = 'M4.5 8 7 10.5 11.5 6'
const cross = 'M5.5 5.5l5 5m0-5-5 5'
const plus = 'M8 4.5v7M4.5 8h7'

function navigation() {
  const arrow = native('send-outline')
  const sort = draw('M4 14V2M1 5l2.65-2.65q.35-.35.7 0L7 5M8.5 3.5h3M8.5 8H13m-4.5 4.5h6.5')
  const panel = native('panel-left-outline')
  const opened = add(panel, 'M8.75 5.5l2.15 2.15q.35.35 0 .7L8.75 10.5')
  const more = native('ellipsis-outline')
  const search = native('search-outline')
  const link = native('link-outline')
  const external = draw('M7.5 2.5h-5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5M6 10l8.5-8.5M9 1.5h4.5a1 1 0 0 1 1 1V7')
  const forward = draw('M9.5 2.5 14 7a.7.7 0 0 1 0 1l-4.5 4.5M14 7.5H6a4.5 4.5 0 0 0-4.5 4.5v1.5')
  const pin = native('pin-outline')
  return {
    Home: draw('M1.5 7.25a1 1 0 0 1 .35-.76l5.5-4.72a1 1 0 0 1 1.3 0l5.5 4.72a1 1 0 0 1 .35.76v6.25a1 1 0 0 1-1 1h-4v-5h-3v5h-4a1 1 0 0 1-1-1Z'),
    ArrowUp: arrow, ArrowDown: rotate(arrow, 180), ArrowLeft: rotate(arrow, -90), ArrowRight: rotate(arrow, 90),
    ArrowUpRight: native('right-up-outline'),
    ArrowBigRightDash: rotate(native('arrow-big-up-outline'), 90),
    ArrowDownToLine: draw('M8 1v10M3.5 6.5l4 4q.5.5 1 0l4-4M1.5 14.5h13'),
    ArrowUpFromLine: draw('M8 11V1.5M3.5 6l4-4q.5-.5 1 0l4 4M1.5 14.5h13'),
    ArrowLeftFromLine: draw('M14.5 1.5v13M1.5 8h10M6 3.5l-4 4q-.5.5 0 1l4 4'),
    ArrowDownUp: draw('M4.5 2v12m-3-3 3 3 3-3M11.5 14V2m-3 3 3-3 3 3'),
    ArrowUpNarrowWide: sort, ArrowDownWideNarrow: transform(sort, 'translate(0 24) scale(1 -1)'),
    ArrowsInLineHorizontal: draw('M.75 8H6M3 5l3 3-3 3M15.25 8H10m3-3-3 3 3 3'),
    ArrowsOutLineHorizontal: draw('M6.5 8h-5m3-3-3 3 3 3M9.5 8h5m-3-3 3 3-3 3'),
    ChevronDown: native('chevron-down-outline'), ChevronLeft: native('chevron-left-outline'),
    ChevronRight: native('chevron-right-outline'), ChevronUp: native('chevron-up-outline'),
    ChevronsUpDown: native('chevrons-up-down-outline'),
    ChevronsDownUp: draw('M4 1.5 7.3 4.8q.7.7 1.4 0L12 1.5M4 14.5l3.3-3.3q.7-.7 1.4 0l3.3 3.3'),
    PanelLeftOpen: opened, PanelLeftClose: panel, PanelRightOpen: flip(opened), PanelRightClose: flip(panel),
    Maximize2: native('fullscreen-outline'),
    Minimize2: draw('M1.5 14.5 6 10M1 9.5h4.5a1 1 0 0 1 1 1V15M14.5 1.5 10 6M15 6.5h-4.5a1 1 0 0 1-1-1V1'),
    MoreHorizontal: more, MoreVertical: rotate(more, 90),
    Plus: native('plus-outline'), Minus: draw('M2 8H14'), Check: native('check-outline'), X: native('close-outline'),
    RefreshCw: native('refresh-outline'),
    RotateCcw: draw('M1.5 1.5v4h4M1.75 5.5a6.5 6.5 0 1 1-.1 4.75'),
    LinkBackward: flip(forward), LinkForward: forward, Undo2: flip(forward),
    Link2: link, LinkSimple: link, ExternalLink: external, SquareArrowOutUpRight: external,
    LogOut: draw('M8 1.5H3a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h5M6 8h8.5m-3.75-3.75 3.5 3.5q.25.25 0 .5l-3.5 3.5'),
    Download: native('download-outline'), Upload: native('upload-outline'),
    InstallingUpdates: draw(circle, 'M8 4v7m-3-3 3 3 3-3'),
    Pin: pin, PinLocation: pin, LicensePin: native('pin-fill'),
    PinOff: draw('M1 1l14 14M7 4.8l3-3.1 3.2 2.25-2.3 4.2.55 2.55M4.9 5.7l-1.6.45-.8 1.1 8.2 5.75.7-.95M6.5 10l-3.1 4.25'),
    Paperclip: dshPaperclip, AttachFile: dshPaperclip, Search: search,
    ZoomIn: add(search, 'M4 6.5h5M6.5 4V9'), ZoomOut: add(search, 'M4 6.5h5'),
    SearchX: add(search, 'M4.5 4.5l4 4m0-4-4 4'), SearchCode: add(search, 'M5.5 4.5l-2 2 2 2m2.25-4 2 2-2 2'),
    Trash2: native('trash-outline')
  }
}

function conversations() {
  const chat = native('queue-outline')
  const bubble = { ...chat, paths: chat.paths.slice(-1) }
  const create = native('new-chat-outline')
  const pair = draw('M2 12l.6-2.1A5.25 5.25 0 1 1 5 11.4ZM6.5 12.5a5 5 0 0 0 5.5 1.25l2.5.75-.75-2.5a5 5 0 0 0-1.25-5.5')
  const restore = 'M5.25 7.5H2.5a1 1 0 0 1-1-1V3.75M1.75 7.25A6.5 6.5 0 1 1 2 11'
  const smallChat = 'M6 6h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H8l-2 1Z'
  const smallPage = 'M6 5.25h4v6H6ZM7 7.5h2'
  return {
    Chat01: bubble, MessageSquare: bubble, MessageSquareText: chat, ChatAdd: create, MessageCirclePlus: create,
    MessageSquarePlus: draw(rect(1.5, 1.5, 13, 11, 2), 'M4 12.5v2l3-2M8 4v6M5 7h6'),
    MessageSquareDashed: draw(['path', { ...bubble.paths[0][1], strokeDasharray: '2 1.5' }]),
    MessageIncoming: add(bubble, 'M8 4.5v7m-3-3 3 3 3-3'),
    MessageOutgoing: add(bubble, 'M8 11.5v-7m-3 3 3-3 3 3'),
    MessageMultiple: pair, Chats: chat, Discuss: native('users-outline'),
    SideChat: add(bubble, 'M8 5q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3Z'),
    Bot: native('agents-outline'), Subagent: native('agent-preset-outline'),
    Send: native('send-outline', DSH_MEDIUM),
    Network: native('hub-outline'), FlowSquare: draw(rect(5.5, 1.5, 5, 4), rect(1, 10.5, 5, 4), rect(10, 10.5, 5, 4), 'M8 5.5v2.75m-4.5 2.25V8.25h9v2.25'),
    RestoreConversation: draw(restore, smallChat), RestoreFiles: draw(restore, smallPage),
    RestoreFilesAndConversation: draw(restore, 'M5 9V5h4M7 7h4v3H9l-2 1Z'),
    Rewind: draw('M7.5 3 1.5 8l6 5ZM14.5 3l-6 5 6 5Z'),
    History: draw(restore, 'M8 4.5v4l3 1.5')
  }
}

function documents() {
  const text = native('browse-outline')
  const paper = { ...text, paths: text.paths.slice(-1) }
  const openPage = 'M13.5 7V2.8a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1H8M5 6h6M5 9h2.5'
  const magnifier: Part[] = [ring(11.25, 10.75, 2.5), 'M13 12.5l2 2']
  const search = draw(openPage, ...magnifier)
  const folder = native('folder-close')
  const tab = { ...folder, paths: folder.paths.slice(0, 1) }
  const split = native('compare-split-outline')
  const diff = native('files-diff-outline')
  const file = native('list-pen-outline')
  const focus = native('screenshot-outline')
  const frame = { ...focus, paths: focus.paths.slice(0, 4) }
  return {
    Article: native('deliver-doc'), Archive: native('archive-outline'), ArchiveRestore: native('unarchive-outline'),
    BookOpen: paper, BookOpenText: text, FileText: text, BookOpenCheck: add(paper, check),
    BookDownload: add(paper, 'M8 4v7.5m-3-3 3 3 3-3'), BookSearch: search,
    Bookmark: draw('M3 14V2.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1V14l-5-3Z'),
    Copy: native('copy-outline'), CopyMarkdown: add(native('copy-outline'), 'M3.75 11.75V7l2.5 3L8.75 7v4.75'),
    CoPresent: native('deliver-doc'),
    Diff: diff, DiffPlusMinus: draw('M4.5 1v7M1 4.5h7M8 11.5h7'), DiffSideBySide: split, DiffStacked: rotate(split, 90),
    FileCode2: add(paper, 'M6.5 5.5 4.25 8l2.25 2.5m3-5L11.75 8 9.5 10.5'),
    FileDiff: add(paper, 'M8 3.75v5.5M5.25 6.5h5.5M5.25 11h5.5'),
    FileHistory: draw(openPage, ring(11.75, 11.5, 3), 'M11.75 9.5v2l1.5 1'),
    FilePen: file, FilePlus2: add(paper, plus), FileSearch: search, FileSearch2: add(paper, ring(7.5, 7, 2.75), 'M9.5 9l2 2'),
    FileX: add(paper, cross), FileShield: draw(openPage, 'M11.75 8 15 9.25v1.5q0 2.75-3.25 4.25-3.25-1.5-3.25-4.25v-1.5Z'),
    Folder: folder, FolderOpen: native('folder-open-outline'), FolderPlus: native('project-add-outline'),
    FolderTree: native('workspace-tree-outline'), FolderInput: add(tab, 'M5 9h6M8.5 6.5 11 9l-2.5 2.5'),
    FolderKanban: add(tab, 'M5 6.5V11M8 6.5v3m3-3v5.25'),
    FolderSearch: draw('M7 14H2.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h3L8 4h5.5a1 1 0 0 1 1 1v2', ...magnifier),
    FolderX: add(tab, 'M5.5 6.5l5 5m0-5-5 5'),
    Inbox: draw('M1.5 9.5 4 2.5h8l2.5 7v3a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1ZM1.5 9.5H5l1 2h4l1-2h3.5'),
    FlatList: native('flat-list-outline'),
    ListChecks: native('checklist-outline'), ListTodo: native('checklist-outline'),
    ListFilter: draw('M1.5 3.5h13m-11 4.5h9M6 12.5h4'), ListTree: native('workspace-tree-outline'),
    ListIndentIncrease: draw('M1.5 2.5h13M7 6h7.5M7 10h7.5M1.5 13.5h13M2 5.5 4.5 8 2 10.5'),
    NotebookPen: native('plan-outline'), QuillWrite: file,
    ScrollText: draw('M3 1.5h9a1 1 0 0 1 1 1v9H6v1a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2v-1h-2M8 14.5H4a1 1 0 0 1-1-1v-11a1 1 0 0 0-2 0V5h2M5.5 5h5M5.5 8H9'),
    ScanSearch: add(frame, ring(7.25, 7.25, 3), 'M9.5 9.5l2.25 2.25'),
    ScanText: add(frame, 'M4 6.5h8M4 9.5h6'), Focus: focus,
    Selection: draw(['rect', { ...rect()[1], strokeDasharray: '2.4 1.8' }]),
    StickyNotePlus: draw('M1.5 2.5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v7l-5 5h-7a1 1 0 0 1-1-1ZM9.5 14.5v-5h5M7 4v6M4 7h6')
  }
}

function states() {
  const warning = native('warning-outline')
  const ok = native('check-circle-outline')
  const clock = native('clock-outline')
  const loading = native('loading-outline')
  const ban = draw(circle, 'M3.4 3.4l9.2 9.2')
  const cancel = draw(circle, cross)
  const stop = native('stop-fill')
  const speaker = native('speaker-outline')
  return {
    AlertCircle: warning, CircleAlert: warning, AlertTriangle: native('warning-triangle-outline'),
    BadgeCheck: draw('M8 1l2.5 1.5h3V5L15 8l-1.5 2.5v3h-3L8 15l-2.5-1.5h-3v-3L1 8l1.5-3V2.5h3Z', check),
    Ban: ban, CircleOff: ban, Circle: draw(circle), CircleCheck: ok, CheckCircle2: ok,
    CircleDashed: draw(['circle', { ...circle[1], strokeDasharray: '3.1 2.005' }]),
    CircleHelp: native('question-outline'), CircleX: cancel, XCircle: cancel, Info: native('info-outline'),
    Clock: clock, Clock3: add(draw(circle), 'M8 4v4h4'), LoaderCircle: loading, Loader2: loading,
    CheckSquareOffset: draw(rect(), check), XSquare: draw(rect(), cross), SquarePlus: draw(rect(), plus),
    SquareDot: draw(rect(), dot(8, 8, 1.75)), Square: stop, Stop: stop,
    HourglassCog: draw('M2 1.5h12m-11 0v2q0 2 4.5 4.5Q3 10.5 3 12.5v2m-1 0h6M13 1.5v2q0 2-3.75 4', ring(11.75, 11.75, 2.4), 'M11.75 8v1.5m0 4.5v1.5M8 11.75h1.5m4.5 0h1.5M9 9l1 1m3.5 3.5 1 1M9 14.5l1-1m3.5-3.5 1-1'),
    CalendarCheck: draw(rect(1.5, 2.5, 13, 12), 'M5 1v3m6-3v3M1.5 6h13M5 10l2 2 4-4'),
    Timer: native('alarm-clock-outline'), Target: native('goal-outline'),
    Play: native('play-outline'), Pause: native('pause-outline'), Volume2: speaker,
    VolumeX: add({ ...speaker, paths: speaker.paths.slice(0, 1) }, 'M10.5 5.75 15 10.25M15 5.75l-4.5 4.5'),
    StepForward: draw('M2.5 2.5 11 8l-8.5 5.5ZM13.5 2v12'),
    MusicNote: draw('M6.5 11.5v-8l7.5-2v9', ring(4, 11.5, 2.5), ring(11.5, 10.5, 2.5)),
    Zap: draw('M9.5 1 2 9h5l-.5 6L14 7H9Z')
  }
}

function developerTools() {
  const terminal = native('terminal-outline')
  const bolt = 'M12.5 8.25 9 12h2.75l-.5 3 3.75-4h-2.75Z'
  const wrench = draw('M9.25 1.85a4.25 4.25 0 0 0-2.6 5.3l-5 5a1.55 1.55 0 0 0 2.2 2.2l5-5a4.25 4.25 0 0 0 5.3-2.6l.35-2.1-2.75 2.6-2.9-2.9L11.5 1.5Z')
  return {
    Terminal: native('api-outline'), CommandLine: terminal, SquareTerminal: terminal,
    Hash: native('code-outline'), SourceCode: native('inspect-outline'),
    SourceCodeCircle: draw(circle, 'M6.5 5.75 4.5 8l2 2.25m3-4.5L11.5 8l-2 2.25'),
    SquareFunction: draw(rect(), 'M11.5 4C7 2 9.25 14.25 4.5 12M5.5 7.5h5'),
    Braces: draw('M6 1.5q-2.5 0-2.5 2.5v2q0 2-2.5 2 2.5 0 2.5 2v2q0 2.5 2.5 2.5M10 1.5q2.5 0 2.5 2.5v2q0 2 2.5 2-2.5 0-2.5 2v2q0 2.5-2.5 2.5'),
    Bug: draw(rect(4, 4.5, 8, 10, 4), 'M6 5 4 1.5M10 5l2-3.5M4 7 1.5 5M4 9.5H1M4 12l-2.5 2M12 7l2.5-2M12 9.5h3M12 12l2.5 2M8 9v5.5'),
    Boxes: draw(rect(1.5, 1.5, 5, 5), rect(9.5, 1.5, 5, 5), rect(1.5, 9.5, 5, 5), rect(9.5, 9.5, 5, 5)),
    Chart: draw('M1.5 1.5v12a1 1 0 0 0 1 1h12M5 11V7m4 4V4m4 7V1'),
    ChartAnalysis: draw('M1 12l4.5-5 3 2.5 6-7M10 2.5h4.5V7'),
    CloudDownload: draw('M5 12H4a3 3 0 0 1-.5-6 4.5 4.5 0 0 1 9 0A3 3 0 0 1 12 12h-1M8 7v8m-2.75-2.75L8 15l2.75-2.75'),
    Codesandbox: draw('M8 1 14.5 4.5v7L8 15l-6.5-3.5v-7ZM1.5 4.5 8 8l6.5-3.5M8 8v7M5 2.5l3 1.75 3-1.75M1.5 8l3 1.75V13m10-5-3 1.75V13'),
    Columns3Cog: native('data-outline'), Database: native('database-outline'), Dashboard: native('gauge-outline'),
    GitFork: native('branch-outline'),
    GitGraph: draw(ring(4, 3, 1.75), ring(4, 13, 1.75), ring(12, 5, 1.75), 'M4 4.75v6.5m0-1H8.5A3.5 3.5 0 0 0 12 6.75'),
    GitPullRequest: draw(ring(3, 3, 1.75), ring(3, 13, 1.75), ring(13, 13, 1.75), 'M3 4.75v6.5M13 11.25V6a3 3 0 0 0-3-3H7M9.5.75 7 3l2.5 2.5'),
    Layers: native('layers-outline'), Mcp: native('plugin-pinwheel-outline'),
    Plug: draw('M5 1v4m6-4v4M2 5h12M3.5 5v2.5a4.5 4.5 0 0 0 9 0V5M8 12v3'),
    PlugZap: draw('M4 1v3.5M10 1v3.5M1 4.5h12m-10.5 0V7A4.5 4.5 0 0 0 7 11.5V15M11.5 4.5v2', bolt),
    Providers: native('remote-connection-outline'), Puzzle: native('cordis-plugin-outline'),
    Tools: draw('M1.5 14.5 12 4M9.5 1.5l5 5M9.5 10.5l3.75 3.75a.7.7 0 0 0 1-1L10.5 9.5M4.75 7a3.5 3.5 0 0 1-3-4.75L4 4.5 5.5 3 3.75 1.25A3.5 3.5 0 0 1 7 4.75'),
    Waypoints: native('hub-outline'), Wrench: wrench
  }
}

function editor() {
  const picture = draw(rect(1.5, 2.5, 13, 11), ring(10.75, 6, 1.25), 'M1.5 12l4.25-4.25q.75-.75 1.5 0L13 13.5')
  const pen = draw('M1.5 14.5l1-4 8.75-8.75a1 1 0 0 1 1.4 0l1.6 1.6a1 1 0 0 1 0 1.4L5.5 13.5ZM9.5 3.5l3 3')
  const type = draw('M2 5V2.5h12V5M8 2.5v11M5 13.5h6')
  return {
    Appearance: native('personalization-outline'), Palette: native('personalization-outline'),
    Camera: draw('M2.5 4.5H5l1.25-2h3.5l1.25 2h2.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z', ring(8, 9, 3)),
    Image: picture, ImageIcon: picture,
    ImagePlus: draw('M8.5 2.5h-6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V8M1.5 12l4-4q1-1 2 0l5.5 5.5M12.5 1v5M10 3.5h5', dot(5, 5.5, .85)),
    Edit02: native('edit-outline'), Pencil: pen, PencilLine: add(pen, 'M8 14.5h7'),
    PencilSparkles: add(pen, 'M4 1q0 3 3 3-3 0-3 3 0-3-3-3 3 0 3-3Z'),
    PenNib: draw('M2 14 4 5l7-3 3 3-3 7ZM2 14l4.75-4.75M8 3.5l4.5 4.5', ring(7.75, 8.25, 1.5)),
    Replace: draw(rect(1.5, 1.5, 5, 5), rect(9.5, 9.5, 5, 5), 'M9 2h2a3 3 0 0 1 3 3v2m-2.5-2.5L14 7l1.5-2.5M7 14H5a3 3 0 0 1-3-3V9m2.5 2.5L2 9 .5 11.5'),
    Shapes: draw('M8 1l3.5 6h-7Z', rect(9.5, 9.5, 5, 5), ring(4, 12, 2.75)),
    Sparkles: native('sparkle'), WandSparkles: native('enhance-outline'),
    Stamp: draw('M2 14.5h12M6.5 8V6a2.5 2.5 0 1 1 3 0v2h2a2 2 0 0 1 2 2v1.5h-11V10a2 2 0 0 1 2-2Z'),
    Subtitle: draw(rect(1.5, 2.5, 13, 11), 'M4 8h5m1.5 0H12M4 10.5h2m1.5 0H12'),
    TextAlignCenter: draw('M1.5 3h13M4 6.5h8M1.5 10h13M4 13.5h8'),
    TextFont: draw('M1 14 6 2l5 12M3 10h6M10.5 9Q14 7 14 10v4m0-3q-5 0-3 2.5 1.5 1 3-.5'),
    TextSearch: draw('M1 2.5h14M1 6.5h6M1 10.5h4M12.5 12.5l2.5 2.5', ring(10.25, 10.25, 3.25)),
    Type: type, WrapText: native('wrap-lines-outline')
  }
}

function workspace() {
  const skills = native('skill-outline')
  const world = native('globe-outline')
  const compass = draw(circle, 'M5 11l1.75-4.25L11 5l-1.75 4.25Z')
  const bell = draw('M2 11.5 3.5 9V6a4.5 4.5 0 0 1 9 0v3l1.5 2.5ZM6 13.5a2.25 2.25 0 0 0 4 0')
  return {
    Anonymous: draw('M1 7.5h14M4 7.5l1.25-5h5.5l1.25 5M6.5 11.5h3', ring(4, 11.5, 2.5), ring(12, 11.5, 2.5)),
    Hand: native('permission-ReadOnly'), UserEdit: native('permission-WorkspaceWrite'),
    FullAccess: native('permission-FullAccess'), ShieldCheck: native('permission-ReadOnly'),
    Bell: bell, Notifications: native('mail-unread-outline'), Brain: native('think-outline'),
    Compass: compass, Safari: add(compass, 'M8 1.5V3m0 10v1.5M1.5 8H3m10 0h1.5'),
    Navigation: native('paper-plane-outline'), Eye: native('eye-outline'), EyeOff: native('eye-off-outline'),
    FirstAidKit: draw(rect(1.5, 4.5, 13, 9.5), 'M5.5 4.5V2h5v2.5M8 6.5V12M5.25 9.25h5.5'),
    Flask: draw('M4.5 1.5h7m-5.5 0V6l-4 7a1 1 0 0 0 1 1.5h10a1 1 0 0 0 1-1.5l-4-7V1.5M4 9.5h8'),
    Gavel: draw('M5 5.5 9.5 1l5.5 5.5-4.5 4.5ZM2 14l6-6M8 14h7M6.5 4l5.5 5.5'),
    Globe: world, Globe2: world, Skills: skills, SkillsMark: skills, Keyboard: native('keyboard-outline'),
    KeyRound: draw(ring(10.5, 5.5, 4), 'M7.5 8.5l-6 6M3 13l1.75 1.75M5.5 10.5l1.75 1.75', dot(11.5, 4.5, .8)),
    Lightbulb: draw('M6 11.5v-1a4.75 4.75 0 1 1 4 0v1ZM6 14h4'),
    Monitor: native('followsystem-outline'), Moon: native('dark-outline'), Sun: native('light-outline'),
    MousePointer2: native('cursor-outline'),
    MousePointerClick: draw('M5 5l9 4-4 1-1 4ZM10 10l4.5 4.5M1.5 1.5 3 3M1 6h2M6 1v2M9 4l1.5-1.5M2.5 10.5 4 9'),
    Printer: draw(rect(4, 9, 8, 5.5), 'M4 6V1.5h8V6M4 11H1.5V6h13v5H12'),
    Power: draw('M8 1V8M4.5 3.5a6 6 0 1 0 7 0'),
    Settings: native('settings-outline'), Settings2: native('sliders-two-outline'),
    Smartphone: draw(rect(3.5, 1, 9, 14, 1.5), 'M6.5 12.5h3'),
    Stethoscope: draw('M4 2H1.5v4a3.5 3.5 0 0 0 7 0V2H6M5 9.5v1.25a3.75 3.75 0 0 0 7.5 0v-3', ring(12.5, 5.5, 2.25)),
    ThumbsDown: native('dislike-outline'), ThumbsUp: native('like-outline'),
    User: native('user-outline'), UserRoundArrowLeft: draw(ring(6, 5, 3), 'M1 14a5 5 0 0 1 7-4.5M15 12H9l2.5-2.5M9 12l2.5 2.5')
  }
}

export function createDshGlyphs() {
  return {
    ...navigation(), ...conversations(), ...documents(), ...states(), ...developerTools(), ...editor(), ...workspace()
  } satisfies PithGlyphSet
}
