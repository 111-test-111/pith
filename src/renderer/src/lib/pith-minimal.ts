import type { PithGlyphSet } from './icons'
import { dot, drawingTools, flip, ring, rotate, solid, transform, type Mark } from './pith-glyph'

// Pith Minimal. Interrupt the silhouette at the action or the trailing
// edge. A filled point acts as a node, an open circle as a container.
// Keep coordinates on the 24-unit grid even in the small-size cuts.
const { draw, cut } = /* @__PURE__ */ drawingTools(1.75)

function controls() {
  const arrow = draw('M3.5 12h17M14 5.5l6.5 6.5-6.5 6.5')
  const next = draw('M9 5.5 15.5 12 9 18.5')
  const into = draw('M2.5 12H10M6 8l4 4-4 4M21.5 12H14m4-4-4 4 4 4')
  const sort = draw('M6 20V4M2.5 7.5 6 4l3.5 3.5M14 6h7.5M14 12h7.5M14 18h7.5')
  const up = draw('M12 16V3M6.5 8.5 12 3l5.5 5.5M4 20.5h16')
  const forward = draw('M14 4.5 20 10l-6 5.5M20 10h-9a7 7 0 0 0-7 7v2')
  const external = draw('M10 4H5q-2 0-2 2v13q0 2 2 2h13q2 0 2-2v-5M10 14 21 3M14 3h7v7')
  const download = draw('M4 16v2q0 2.5 2.5 2.5h11q2.5 0 2.5-2.5v-2M12 3v12M7 10l5 5 5-5')
  const refresh = draw('M20.5 4v5h-5M20 8.5A8.6 8.6 0 0 0 4.25 8M3.5 20v-5h5M4 15.5a8.6 8.6 0 0 0 15.75.5')
  const pane = 'M6.5 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h1.5M10 4H19a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-9Z'
  const open = draw(pane, 'M14 9l3 3-3 3')
  const close = draw(pane, 'M17 9l-3 3 3 3')
  const pin = draw('M10.75 2.75 21.25 13.25M12.5 4.5l-4.25 5-4 1L13.5 19.75l1-4 5-4.25M8.9 15.1 3 21')
  const clip = draw('M17 6.75 10.2 13.5a2.3 2.3 0 0 0 3.25 3.25l6.4-6.4a4.4 4.4 0 0 0-6.25-6.2L5 12.75a5.25 5.25 0 0 0 7.45 7.45')
  const link = draw('M7.5 10 5 12.5a4.6 4.6 0 1 0 6.5 6.5l2.5-2.5M10 7.5 12.5 5a4.6 4.6 0 1 1 6.5 6.5L16.5 14M8.5 15.5l7-7')
  const more = draw(dot(4.5, 12, 1.85), dot(12, 12, 1.85), dot(19.5, 12, 1.85))
  const search = [ring(10, 10, 6.7), 'M16.6 16.6l4.15 4.15']
  return {
    Home: draw('M2.5 11 12 3l9.5 8M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13M12 20v-5'),
    ArrowRight: arrow,
    ArrowLeft: flip(arrow),
    ArrowDown: rotate(arrow, 90),
    ArrowUp: rotate(arrow, -90),
    ArrowUpRight: draw('M5 19 19 5M7.5 5H19v11.5'),
    ArrowUpFromLine: up,
    ArrowDownToLine: draw('M12 3v13M6.5 10.5 12 16l5.5-5.5M4 20.5h16'),
    ArrowLeftFromLine: draw('M20 4v16M15 12H3.5M9 6.5 3.5 12 9 17.5'),
    ArrowUpNarrowWide: sort,
    ArrowDownWideNarrow: transform(sort, 'translate(0 24) scale(1 -1)'),
    ArrowDownUp: draw('M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4'),
    ArrowBigRightDash: draw('M3 9v6M7 9h6V4.5l8 7.5-8 7.5V15H7'),
    ArrowsInLineHorizontal: into,
    ArrowsOutLineHorizontal: draw('M10 12H2.5m4-4-4 4 4 4M14 12h7.5m-4-4 4 4-4 4'),
    ChevronRight: next,
    ChevronLeft: flip(next),
    ChevronUp: rotate(next, -90),
    ChevronDown: rotate(next, 90),
    ChevronsUpDown: draw('m7 9 5-5 5 5M7 15l5 5 5-5'),
    ChevronsDownUp: draw('m7 4 5 5 5-5M7 20l5-5 5 5'),
    PanelLeftOpen: open,
    PanelLeftClose: close,
    PanelRightOpen: flip(open),
    PanelRightClose: flip(close),
    Minimize2: draw('M4 20l6-6m-6 0h6v6M20 4l-6 6m0-6v6h6'),
    Maximize2: draw('M10 14l-6 6m0-6v6h6M14 10l6-6m-6 0h6v6'),
    MoreHorizontal: more,
    MoreVertical: rotate(more, 90),
    Plus: draw('M4.5 12h15M12 4.5v15'),
    Minus: draw('M4.5 12h15'),
    Check: draw('M4 12.5 9.5 18 20.5 6'),
    X: draw('M5.5 5.5l13 13m0-13-13 13'),
    RefreshCw: refresh,
    RotateCcw: draw('M3 4.5V10h5.5M3.5 9.5a8.75 8.75 0 1 1 1.4 7.6'),
    Undo2: flip(forward),
    LinkBackward: draw('M10 5 3 12l7 7M4 12h11q6 0 6 6'),
    LinkForward: forward,
    Link2: link,
    LinkSimple: link,
    ExternalLink: external,
    SquareArrowOutUpRight: external,
    LogOut: draw('M11 3H6q-2 0-2 2v14q0 2 2 2h5M10 12h11m-4-4 4 4-4 4'),
    Download: download,
    InstallingUpdates: download,
    Upload: draw('M4 16v2q0 2.5 2.5 2.5h11q2.5 0 2.5-2.5v-2M12 15V3M7 8l5-5 5 5'),
    Pin: pin,
    LicensePin: pin,
    PinLocation: draw('M5.5 3.5h13M7.5 3.5l1 7-3.5 4h14l-3.5-4 1-7M12 14.5V21'),
    PinOff: draw('M3 3l18 18M11 3l10 10m-8-8-2 2m8 4-2 2M7 10l-3 1 9 9 1-3M8.5 15.5 3 21'),
    Paperclip: clip,
    AttachFile: clip,
    Search: draw(...search),
    ZoomIn: draw(...search, 'M7 10h6M10 7v6'),
    ZoomOut: draw(...search, 'M7 10h6'),
    SearchX: draw(...search, 'M8 8l4 4m0-4-4 4'),
    SearchCode: draw(ring(10.5, 10.5, 7.75), 'M17.5 17.5l4 4M9 8l-2.5 2.5L9 13m3-5 2.5 2.5L12 13'),
    Trash2: draw('M3.5 6h17M9.25 3h5.5M6 9.5l1 9.7Q7.2 21 9 21h6q1.8 0 2-1.8l1-9.7M12 11v5.5')
  }
}

function conversations() {
  const bubble = 'M9 19.15Q21 20.2 21 11.6C21 7.1 17.2 4 12 4s-9 3.1-9 7.6Q3 15 5.5 17l-1.25 4'
  const open = 'M11 4q-8 .8-8 7.6Q3 15 5.5 17l-1.25 4M9 19.15Q19.5 20 21 13'
  const add = draw(bubble, 'M8.5 11.5h7M12 8v7')
  const chat = draw(bubble, 'M8.5 11.6h7')
  const detail = cut([bubble, 'M8 9.5h8M10 13.5h4'], [bubble, 'M8.5 11.6h7'])
  const restore = 'M14.5 13 11 16.5l3.5 3.5M11.5 16.5H21'
  const branch = draw(ring(12, 6, 3), 'M12 9V13.75')
  const agent = draw(
    ...branch.paths,
    ...transform(branch, 'rotate(120 12 13.75)').paths,
    ...transform(branch, 'rotate(-120 12 13.75)').paths
  )
  return {
    Chat01: chat,
    MessageSquare: draw(bubble),
    MessageSquareText: detail,
    TextAlignCenter: draw('M3 5h18M6 12h12M3 19h18'),
    ChatAdd: add,
    MessageCirclePlus: add,
    MessageSquarePlus: draw(open, 'M17.5 3v7m-3.5-3.5h7'),
    MessageSquareDashed: draw(open, dot(18, 6, 2.8)),
    MessageIncoming: draw(bubble, 'M12 7.5v8m-3.5-3.4 3.5 3.4 3.5-3.4'),
    MessageOutgoing: draw(bubble, 'M12 15.5v-8m-3.5 3.4L12 7.5l3.5 3.4'),
    MessageMultiple: draw('M3 16l1.3-3Q2 10.8 2 8.5 2 3 9 3q5.5 0 6.5 3.5M15 19q-7.5 0-7.5-5.4T15 8q7 0 7 5.6 0 3-2.6 4.6l1 3'),
    Chats: draw('M5 5q7-4 14 0M5 21l1-3q-3-2-3-5 0-6 9-6t9 6-11 6'),
    Discuss: draw('M3.4 15.8 5 13.5a5.7 5.7 0 0 1-2.5-4.6C2.5 5.6 5.45 3 9.5 3s7 2.6 7 5.9-2.95 6-7 6H9M20 10.8a5.3 5.3 0 0 1-1.1 8l1.1 2.7-5-1.55a8 8 0 0 1-5-1.65'),
    SideChat: draw(open, 'M18 2q.5 4 4 4.5-3.5.5-4 4.5-.5-4-4-4.5 3.5-.5 4-4.5Z'),
    Bot: draw(
      ['rect', { x: 4.25, y: 6.5, width: 15.5, height: 14, rx: 3.25 }],
      'M12 6.5V2.75M1.25 11.5v4M22.75 11.5v4',
      ['path', { d: 'M9 12.25v2.5M15 12.25v2.5', strokeWidth: 2 }]
    ),
    Subagent: agent,
    Network: draw('M12 7v4M6.6 16.4 12 11l5.4 5.4', ring(12, 4.5, 2.25), ring(5, 18, 2.25), ring(19, 18, 2.25)),
    FlowSquare: draw('M9 3h6v6H9ZM12 9v3H5v4m7-4h7v4M2 16h6v5H2ZM16 16h6v5h-6Z'),
    Send: draw('M5.5 18.5 18.5 5.5M8.25 5.5H18.5v10.25'),
    Rewind: draw('M2.5 12 11 3.5v5h10.5v7H11v5Z'),
    RestoreFiles: draw('M9.5 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l6 6M13 3v6h6', restore),
    RestoreConversation: draw('M5.3 20.5 6.5 17Q3 15 3 11.5C3 7 6.8 4 12 4q7.5 0 9 6', restore),
    RestoreFilesAndConversation: draw('M3 13V4.5a2 2 0 0 1 2-2h6l2.6 2.6M6.75 20.5 8 17.3q-1.5-1.5-1.5-3.6Q6.5 8 14.5 8q4 0 6.3 2.5', restore),
    Archive: draw('M3 4.5h18M4.5 8.5V18q0 2 2 2h11q2 0 2-2V8.5M9.5 10h5'),
    ArchiveRestore: draw('M3 6h2.5m13 0H21M4.5 10v8q0 2 2 2h11q2 0 2-2v-8M12 14V3M8.5 6.5 12 3l3.5 3.5'),
    Inbox: draw('M3 14l3-9h12l3 9v5H3v-5h5l2 2h4l2-2h5')
  }
}

function documents() {
  const folder = 'M3 9V6q0-1.5 1.5-1.5h5L13 8h6.5Q21 8 21 9.5V18q0 1.5-1.5 1.5h-15Q3 19.5 3 18v-5.5'
  // A check or arrow leaves more space along the baseline than a lens or pen.
  // Fit the two open edges to the mark rather than reserving a square cutout.
  const flap = (base: number) => `M${base} 20H5q-2 0-2-2V6q0-2 2-2h4.5L13 7.5h6q2 0 2 2`
  const lens = [ring(15.5, 15.5, 4.25), 'M19 19l2.75 2.75']
  const page = 'M4 10V5q0-2 2-2h7l6.5 6.5V19q0 2-2 2H6q-2 0-2-2v-5'
  const fold = 'M13 3v6.5h6.5'
  const file = (base: number, turn = 6) => `M${base} 21H6q-2 0-2-2V5q0-2 2-2h7l${turn} ${turn}`
  const folded = (base: number, turn: number) => file(base, turn) + `h-${turn}v-${turn}`
  const corner = file(8.5)
  const plus = 'M16 12v9m-4.5-4.5h9'
  const text = cut([page, fold, 'M8 13h7m-7 4h4'], [page, 'M8 11h7m-7 4h5'])
  const fileSearch = cut([corner, 'M8 7h4', ...lens], [corner, ...lens])
  const treeFolder = (top: number) =>
    `M12.5 ${top}h2.75l1.75 1.75h3.25q1 0 1 1v3.25q0 1-1 1H12.5q-1 0-1-1v-5q0-1 1-1Z`
  const tree = draw('M3 3v13q0 2 2 2h3M3 5q0 2 2 2h3', treeFolder(3), treeFolder(14))
  const spread = 'M12 6Q8 3 2.5 4.5V19q5.5-1.5 9.5 1.5 4-3 9.5-1.5V4.5Q16 3 12 6v10'
  const book = (base: number, edge: number) =>
    `M${base} 21H6.5A2.5 2.5 0 0 1 4 18.5V6q0-3 3-3h12V${edge}M4 18.5A2.5 2.5 0 0 1 6.5 16H8`
  const notebook = [book(7.5, 7), 'M11 21l1-4 7-7 3 3-7 7Z']
  const copy = 'M4 14V5q0-2 2-2h9M8 10q0-2 2-2h8q2 0 2 2v9q0 2-2 2h-8q-2 0-2-2Z'
  const pair: Mark[] = [
    ['rect', { x: 3, y: 4, width: 7, height: 16, rx: 1.5, fill: 'var(--color-rose-400)' }],
    ['rect', { x: 14, y: 4, width: 7, height: 16, rx: 1.5, fill: 'var(--color-emerald-400)' }]
  ]
  return {
    Folder: draw(folder),
    FolderOpen: draw('M2.5 14V6q0-2 2-2h5L13 7.5h6M3 20l3-8.5h16L19 20Z'),
    FolderInput: draw(flap(9.5), 'M11 16h10m-6-4-4 4 4 4'),
    FolderPlus: draw(flap(11), 'M16.5 11.75v9.5M11.75 16.5h9.5'),
    FolderX: draw(flap(9), 'M13 13l7.5 7.5m0-7.5L13 20.5'),
    FolderSearch: draw(flap(9), ...lens),
    FolderKanban: cut([folder, 'M8 11.5V16m4-4.5v2m4-2v3.25'], [folder, 'M9.5 11.5v4m5-4v2']),
    FolderTree: tree,
    ListTree: tree,
    FileText: text,
    BookOpenText: text,
    ScrollText: text,
    FileSearch: fileSearch,
    FileSearch2: fileSearch,
    FileDiff: draw(page, 'M8 10h6m-3-3v6m-1 3h6'),
    FileCode2: draw(page, 'm10 10-3 3 3 3m4-6 3 3-3 3'),
    FileHistory: draw(corner, ring(16.5, 16.5, 5.25), 'M16.5 14v3l2 1'),
    FilePlus2: cut([folded(10.5, 5.5), plus], [file(10.5), plus]),
    FileX: cut([folded(8.5, 6), 'M12 13l8 8m0-8-8 8'], [corner, 'M12 13l8 8m0-8-8 8']),
    FilePen: draw(file(7.5), 'M11 21l1-4 6-6 3 3-6 6Z'),
    FileShield: cut([folded(8.5, 5), 'M11 13.5l5-2 5 2q0 5.6-5 8-5-2.4-5-8Z'], [corner, 'M10.5 13l5.5-2 5.5 2q0 6-5.5 8.5-5.5-2.5-5.5-8.5Z']),
    Copy: draw(copy),
    CopyMarkdown: cut(['M3 14V5q0-2 2-2h10M8 20V9l6.5 7L21 9v11'], ['M3 13V4h11M8 20V9l6.5 7L21 9v11']),
    BookOpen: draw(spread),
    BookOpenCheck: draw(book(10, 9), 'M11.5 16l3.75 4 6.5-8'),
    BookDownload: draw(book(10, 9), 'M16 11.5V21m-4.5-4.5L16 21l4.5-4.5'),
    BookSearch: draw(book(9, 8.5), ...lens),
    Bookmark: draw('M5.5 10V5q0-2 2-2h9q2 0 2 2v16L12 16.5 5.5 21v-7'),
    Article: draw('M7 4h14v14q0 2-2 2H5q-2 0-2-2V9m4-5v12M11 9h6m-6 5h4'),
    Diff: draw('M3 7.5h7M14 16.5h7M17.5 13v7M4 20 20 4'),
    DiffPlusMinus: draw('M3 7h8M7 3v8m8-8L9 21m4-4h8'),
    DiffSideBySide: draw(...pair),
    DiffStacked: rotate(draw(...pair), 90),
    NotebookPen: cut([...notebook, 'M8 7h6'], notebook),
    StickyNotePlus: draw('M11 3H5q-2 0-2 2v14q0 2 2 2h9l7-7v-2m-7 9v-7h7M18 2v7m-3.5-3.5h7')
  }
}

function states() {
  // Keep motion marks as untransformed paths on the waiting arc's r=9 canvas.
  const done = draw('M20.78 10A9 9 0 1 1 15 3.515M8 11.6l3.6 3.6L21 5.5')
  const error = draw(ring(), 'M9 9l6 6m0-6-6 6')
  const alert = draw(ring(), 'M12 7v5.5', dot(12, 16.75, 1.3))
  const loader = draw('M21 12a9 9 0 1 1-9-9')
  const open = 'M12 3a9 9 0 1 0 9 9'
  const tick = dot(18.5, 5.5, 1.7)
  const frame = 'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4M3 15v4q0 2 2 2h4m6 0h4q2 0 2-2v-4'
  const square = 'M3 9V5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2v-4'
  const check = 'M8 11.5l3.5 3.5L21 5'
  const badge = 'M15.5 4 12 2l-3 2-3.5.5-.75 3.75L2 12l2.75 3.5.75 4 3.5.5 3 2 3-2 3.5-.5.75-4L22 12'
  const steps = 'M3 6.2 4.6 8 8 4m3.5 2.5H21M3 13l1.6 1.75L8 11m3.5 2.25H21'
  const two = 'M3 7l2 2 3.5-4M12 7h9M3 16l2 2 3.5-4M12 16h9'
  const warningTriangle = draw('M7.5 20h-4q-2 0-1-2L11 3.75q1-1.7 2 0L21.5 18q1 2-1 2h-4M12 9v4', dot(12, 17, 1.3))
  const prohibited = draw(ring(), 'M5.64 5.64l12.72 12.72')
  return {
    Circle: draw(ring()),
    CircleX: error,
    XCircle: error,
    CircleCheck: done,
    CheckCircle2: done,
    CircleAlert: alert,
    AlertCircle: alert,
    CircleHelp: draw(ring(), 'M9.25 9q.2-2.6 2.85-2.6c3.8 0 4.1 4 1.2 5.3q-1.3.6-1.3 1.9', dot(12, 17, 1.25)),
    CircleOff: draw('M8 4a9 9 0 0 1 12 12M16 20A9 9 0 0 1 4 8M3 3l18 18'),
    CircleDashed: draw('M7.5 4.2a9 9 0 0 1 9 0M19.8 7.5a9 9 0 0 1 0 9M16.5 19.8a9 9 0 0 1-9 0M4.2 16.5a9 9 0 0 1 0-9'),
    Ban: prohibited,
    Stop: prohibited,
    LoaderCircle: loader,
    Loader2: loader,
    Info: draw(ring(), 'M12 11v6', dot(12, 7.25, 1.25)),
    AlertTriangle: warningTriangle,
    FullAccess: warningTriangle,
    ShieldCheck: draw('M16.5 4.75 12 2.8Q9 4.55 4 6q-1 10 8 15.5 8-4.75 8-11M9 10.75l3 3L21 4.5'),
    BadgeCheck: cut([badge, check], ['M16 4l-4-2-4 2-4 1-2 7 3 7 7 3 7-3 2-7', check]),
    Clock: draw(open, tick, 'M12 7v5l5 2.5'),
    Clock3: draw(ring(), 'M12 6.5V12h5'),
    Timer: draw('M9 2.5h6M12 6a7.75 7.75 0 1 0 7.75 7.75M12 13.75l6.75-7', dot(12, 13.75)),
    History: draw('M5 6a9 9 0 1 1 0 12M12 7v5l4 2', dot(3, 12, 1.75)),
    CalendarCheck: draw('M20.5 8V6q0-1-2-1h-13q-2 0-2 2v12q0 2 2 2h13q2 0 2-2v-3M8 2.5v5m8-5v5M8 14l3.5 3 6-6.5'),
    Target: draw(frame, dot(12, 12, 2.8)),
    Focus: draw(frame, ring(12, 12, 4.25)),
    Selection: draw(frame),
    ScanText: cut([frame, 'M8 9h8m-8 6h5'], [frame, 'M8 12h8']),
    ScanSearch: cut([frame, ring(11, 11, 3.75), 'M14 14l2.5 2.5'], [frame, ring(11, 11, 3.4), 'M14 14l2 2']),
    Square: draw(square),
    SquareDot: draw(square, dot(12, 12, 2.7)),
    SquarePlus: draw(square, 'M8 12h8M12 8v8'),
    XSquare: draw(square, 'M9 9l6 6m0-6-6 6'),
    CheckSquareOffset: draw('M15 3H5q-2 0-2 2v14q0 2 2 2h14q2 0 2-2v-7', check),
    FlatList: draw(dot(4, 5, 1.4), dot(4, 12, 1.4), dot(4, 19, 1.4), 'M9 5h12M9 12h12M9 19h9'),
    ListChecks: cut([steps, 'M11.5 19.75H17', dot(5, 19.75, 1.3)], [two]),
    ListTodo: cut(['M3 5l2 2 3.5-4M12 5h9M12 12h9M12 19h6', ring(5.5, 12, 1.7), ring(5.5, 19, 1.7)], ['M3 7l2 2 3.5-4M12 7h9M12 17h7', ring(5.5, 17, 2.2)]),
    ListIndentIncrease: draw('M3 5h18M3 19h18M12 12h9M4 9l3 3-3 3'),
    ListFilter: draw('M3 5h18M6.5 12h11M10 19h4'),
    Zap: draw('M14 2 4 14h7l-1 8 10-12h-7l1-8Z'),
    Lightbulb: cut(['M9 21h6M9 17c0-4-4-4-4-8a7 7 0 0 1 14 0c0 4-4 4-4 8M10 10l2 2 2-2'], ['M9 21h6M9 17c0-4-4-4-4-8a7 7 0 0 1 14 0c0 4-4 4-4 8'])
  }
}

function developerTools() {
  const tile = (x: number, y: number): Mark => ['rect', { x, y, width: 7, height: 7, rx: 1.5 }]
  const command = draw('M4 5.5 11 12l-7 6.5M12 18.5h8.5')
  const terminal = 'M3 10V6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2v-4'
  const nodes = [dot(6.25, 5, 2.45), dot(6.25, 19, 2.45), dot(17.75, 5, 2.45)]
  const layers = 'M2.5 8 12 3l9.5 5-9.5 5Z'
  const cube = 'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10'
  const wrench = draw('M11 8.5a6 6 0 0 1 7-5.4L14 7l3 3 4-4a6 6 0 0 1-7 7l-7.25 7.25a2.12 2.12 0 0 1-3-3L8.5 12.5')
  const bug = 'M8 6q4-4 8 0M6.5 10.5V15a5.5 5.5 0 0 0 11 0v-4.5ZM3 7l3.5 3.5M21 7l-3.5 3.5M3 15h3.5M21 15h-3.5'
  const db = 'M4 6c0-4.5 16-4.5 16 0s-16 4.5-16 0v12c0 4.5 16 4.5 16 0V6'
  const board = 'M3 4h18M5 4v12h14V4M12 16v5'
  const columns = 'M3 20V4h18v5M9 4v16'
  const dial = [ring(17.5, 16.5, 4.75), dot(17.5, 16.5, 1.35)]
  const slash = 'M14.5 3.5l-5 17'
  const chain = 'M6 13 3.75 10.75Q2 9 3.75 7.25l4-4Q9.5 1.5 11.25 3.25l2.25 2.25M18 11l2.25 2.25Q22 15 20.25 16.75l-4 4q-1.75 1.75-3.5 0l-2.25-2.25'
  return {
    Terminal: command,
    CommandLine: command,
    SquareTerminal: cut([terminal, 'M7 9l3.5 3L7 15M14 15h3'], [terminal, 'M9 9l4 3-4 3']),
    GitGraph: draw('M6.25 5v14M6.25 17c0-8.25 11.5-3.5 11.5-11', ...nodes),
    GitFork: draw('M5 5v1q0 3 3.5 4.5L12 12l3.5-1.5Q19 9 19 6V5M12 12v7', dot(5, 5, 2.55), dot(19, 5, 2.55), dot(12, 19, 2.55)),
    GitPullRequest: draw('M5 5v14M19 19v-8q0-5.5-5.5-5.5H11M14.25 2.5 11 5.5l3.25 3', dot(5, 5, 2.5), dot(5, 19, 2.5), dot(19, 19, 2.5)),
    Bug: cut([bug, 'M12 15v5.5'], [bug]),
    Wrench: wrench,
    Tools: wrench,
    SourceCode: draw('M7 7l-5 5 5 5M17 7l5 5-5 5', slash),
    SourceCodeCircle: draw(ring(), 'M10 9l-3 3 3 3M14 9l3 3-3 3'),
    SquareFunction: draw('M9 3H5q-2 0-2 2v14q0 2 2 2h4M15 3h4q2 0 2 2v14q0 2-2 2h-4M15 7q-3 0-3 3v4q0 3-3 3M9 11h6'),
    Braces: draw('M9 3Q5.5 3 5.5 6v3Q5.5 12 2 12q3.5 0 3.5 3v3q0 3 3.5 3M15 3q3.5 0 3.5 3v3q0 3 3.5 3-3.5 0-3.5 3v3q0 3-3.5 3'),
    Hash: draw('M9.5 3l-3 18m11-18-3 18M4 8h17M3 16h17'),
    Database: cut([db, 'M4 12c0 3 8 4 12 3'], [db]),
    Layers: cut([layers, 'M3 13l9 5 9-5M4 18l8 4 8-4'], [layers, 'M3 15l9 5 9-5']),
    Codesandbox: cut([cube, 'M8 4.25l9 5v4'], [cube]),
    Boxes: cut(['M12 2l5 3v6l-5 3-5-3V5ZM7 11l-5 3v5l5 3 5-3 5 3 5-3v-5l-5-3M12 14v5'], ['M12 2l5 3v6l-5 3-5-3V5ZM2 14v5l5 3 5-3 5 3 5-3v-5M12 14v5']),
    Columns3Cog: cut([columns, 'M15 4v4', ...dial], [columns, ...dial]),
    HourglassCog: cut(['M4 3h15M5 3q0 6 6 9-6 3-6 9M3 21h6M18 3q0 4-3 6', ...dial], ['M4 3h15M5 3q0 6 5 9-5 3-5 9h4M18 3q0 4-3 6', ring(17.5, 16.5, 4.5)]),
    CoPresent: cut([board, 'M9 8h6M9 12h3M8 21h8'], [board, 'M9 10h6M8 21h8']),
    Dashboard: draw('M3 15V5q0-2 2-2h4v12ZM15 3h6v6h-6ZM15 15h6v6h-6ZM3 21h6'),
    Chart: draw('M4 20v-7M12 20V4M20 20V9'),
    ChartAnalysis: draw('M3 20h18M3 14l6-6 4 4 8-8M15 4h6v6'),
    Shapes: draw('M3 10l5-8 5 8ZM3 15h7v6H3Z', ring(17.75, 17.5, 4)),
    Waypoints: draw('M7 7l10 10M7 17 17 7', ring(5, 5, 2.5), ring(19, 19, 2.5), dot(19, 5, 2.6), dot(5, 19, 2.6)),
    Mcp: draw(chain, 'M7 17 17 7'),
    Plug: draw('M8 3v5m8-5v5M4 8h16M6 12a6 6 0 0 0 12 0M12 18v3.5'),
    PlugZap: draw('M7 2.5v5m7-5v5M3 7.5h15M5 11q0 6 6 6v4M19 11l-4 5h6l-4 5'),
    Puzzle: draw(tile(3, 3), tile(3, 14), tile(14, 14), 'M14 6.5h7M17.5 3v7'),
    CloudDownload: draw('M6.5 17a4.5 4.5 0 0 1-.75-9 6.5 6.5 0 0 1 12.75.75 4.25 4.25 0 0 1-.75 8.25M12 11v10m-3.5-3.5L12 21l3.5-3.5')
  }
}

function editor() {
  const pen = ['M14 6 4.5 15.5l-1 5 5-1L18 10', solid('M15.35 3.95l1.6-1.6a1.6 1.6 0 0 1 2.26 0l2.45 2.45a1.6 1.6 0 0 1 0 2.26l-1.6 1.6Z')]
  const pencil = draw(...pen)
  const image = 'M3 13V6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2.25 0-.75-1.65L8 14.5l3 2.75 6-6.25 4 4'
  const photo = draw(image, dot(8, 9, 1.6))
  const add = 'M3 13V6q0-2 2-2h6M18 2v8m-4-4h8M21 13v5q0 2-2 2H5q-2.25 0-.75-1.65L8 14.5l3 2.75 5-5'
  const font = 'M3 7V4h18v3M12 4v16M8 20h8'
  const star = 'M10 4Q11 13 19 14 11 15 10 23 9 15 1 14 9 13 10 4Z'
  const sparkle = 'M18 2v7m-3.5-3.5h7'
  const speaker = 'M12 3 6.5 8H3v8h3.5l5.5 5V3Z'
  return {
    Edit02: pencil,
    Pencil: pencil,
    PencilLine: cut([...pen, 'M13 20.5h8'], pen),
    PencilSparkles: cut([...pen, 'M6 3v6M3 6h6'], ['M3 21l1-5L16 4l4 4L8 20ZM6 3v6M3 6h6']),
    PenNib: draw('M3 21l3-13 8-2 4 4-2 8ZM14 6l3-3 4 4-3 3M3 21l7-7', dot(11, 13, 1.9)),
    QuillWrite: draw('M3 21 16 8m-9 9Q6 5 20.5 3q1 5-2 9l-5 1m2 2q-3 3-8 2m6 4h8'),
    Stamp: draw('M3 21h18M4 17q1-5 5-5h1L8 7a4 4 0 1 1 8 0l-2 5h1q4 0 5 5Z'),
    Sparkles: cut([star, sparkle, dot(5, 4, 1.2)], [star, sparkle]),
    WandSparkles: draw('M3 18 14 7l3 3L6 21ZM11 10l3 3M6 3v5M3.5 5.5h5M19 14v6m-3-3h6'),
    TextFont: draw('M2.5 19 9 4l6.5 15M5 14h8M18 11v8m0-8h3M18 15h2'),
    Type: draw(font),
    TextSearch: draw('M3 7V4h15v3M9 4v16M6 20h5', ring(16.5, 14, 3.8), 'M19 17l3 3.5'),
    Replace: draw('M3 8q0-3 3-3h14m-4-3 4 3-4 3M21 16q0 3-3 3H4m4-3-4 3 4 3'),
    WrapText: draw('M3 5h16M3 12h14a3.5 3.5 0 0 1 0 7h-6m3-3-3 3 3 3M3 19h3'),
    Image: photo,
    ImageIcon: photo,
    ImagePlus: cut([add, dot(8, 9, 1.5)], [add]),
    Camera: draw('M3 11V8q0-1 1-1h4l2-3h4l2 3h4q1 0 1 1v10q0 2-2 2H5q-2 0-2-2v-3', ring(12, 13, 3.75)),
    MusicNote: draw('M9 17V6l11-3v12', dot(6, 17.5, 3.15), dot(17, 15.5, 3.15)),
    Subtitle: cut(['M3 11V5h18v14H3M3 15h5m4 0h5M8 10h9'], ['M3 11V5h18v14H3M3 15h5m4 0h5']),
    Play: draw('M6 9V3l15 9-15 9v-7'),
    Pause: draw('M7.5 4v16m9-16v16'),
    StepForward: draw('M4 4l12 8-12 8ZM20 4v16'),
    Volume2: cut([speaker, 'M16 8q4 4 0 8M19 5q7 7 0 14'], [speaker, 'M17 6q6 6 0 12']),
    VolumeX: draw(speaker, 'M16 9l6 6m0-6-6 6')
  }
}

function workspace() {
  const key = draw(ring(15.8, 8.2, 5.2), 'M12 12 3.25 20.75M6 18l2.75 2.75M9 15l1.8 1.8')
  const head = ring(12, 7, 4)
  const shoulder = 'M3.5 21q.5-7 8.5-7'
  const bell = 'M4 17q2-2.5 2-7a6 6 0 1 1 12 0q0 4.5 2 7ZM10 20.5q2 1.5 4 0'
  const controls = 'M3 8h9M17 8h4M3 16h4M12 16h9'
  const like = draw('M3 11v9M7 10q4-3 5-7 4 0 2 6h5q3 0 2 3l-2.5 7q-.5 1-2 1H7')
  const globe = 'M12 3c-5 3.5-5 14.5 0 18 5-3.5 5-14.5 0-18Z'
  const compass = 'M16.5 7.5 14 14l-6.5 2.5L10 10Z'
  const cursor = 'M4 4l16 7-7 2-2 7Z'
  const keyboard = 'M3 10V6h18v13H3v-5M8 15h8'
  const rays = 'M12 2v2m0 16v2M2 12h2m16 0h2'
  const sun = ring(12, 12, 4.6)
  const skill = draw('M3 7l9-4 9 4-9 4ZM3 11v6l9 4 9-4v-6M12 11v5')
  const paint = 'M7 21c5 0 0-6 6-6h3a5 5 0 0 0 5-5c0-4-4-7-9-7a9 9 0 0 0-8.5 12'
  const brain = 'M12 6a4 4 0 0 0-8 1Q0 12 4 16a4 4 0 0 0 8 1V6a4 4 0 0 1 8 1q4 5 0 9a4 4 0 0 1-8 1'
  return {
    Settings: draw(controls, dot(14.5, 8, 2.55), dot(9.5, 16, 2.55)),
    Settings2: draw('M8 3v7m0 5v6M16 3v3m0 5v10', ring(8, 12.5, 2.5), ring(16, 8.5, 2.5)),
    KeyRound: key,
    Providers: draw('M7 3H5q-2 0-2 2v14q0 2 2 2h14q2 0 2-2V5q0-2-2-2h-6M12 12v4', ring(12, 9, 2.8)),
    Eye: draw('M2 12q10-13.5 20 0M4.2 14.7q7.8 8.2 15.6 0', dot(12, 12, 3.45)),
    EyeOff: draw('M2.5 10q9.5 11.5 19 0M5 12.5l-2 2.75M12 16v3.5M19 12.5l2 2.75'),
    User: draw(head, shoulder + 'q8 0 8.5 7'),
    UserEdit: draw(head, shoulder + 'M12 21l1-3 6-6 2.5 2.5-6 6Z'),
    UserRoundArrowLeft: draw(head, shoulder + 'M15 14l-3.5 3.5L15 21m-3-3.5h10'),
    Anonymous: draw('M2 10h20M6 10l2-6h8l2 6M10 16h4', ring(6.5, 16.5, 3.25), ring(17.5, 16.5, 3.25)),
    ThumbsUp: like,
    ThumbsDown: rotate(like, 180),
    Bell: draw(bell),
    Notifications: draw('M11 4q-5 .5-5 6 0 4.5-2 7h16q-2-2.5-2-6M10 20.5q2 1.5 4 0', dot(18, 5.5, 2.9)),
    Globe: cut([ring(), globe, 'M3 12h18'], [ring(), 'M12 3c-5 3.5-5 14.5 0 18M3 12h18']),
    Globe2: cut([ring(), 'M6 5l3 5 4 1 1 4-3 2v4M18 6l-2 3 5 3'], [ring(), 'M6 5l3 5 5 2-3 5v4']),
    Compass: draw(ring(), compass),
    Safari: draw('M9 3.5a9 9 0 1 0 11.5 11.5M21 9a9 9 0 0 0-6-6', solid('M17 7 14 14 7 17 10 10Z')),
    Navigation: draw('M3 11 21 3l-8 18-2-8Z'),
    Monitor: draw('M3 10V4h18v13H3v-3M12 17v4M8 21h8'),
    Smartphone: draw('M6 9V4q0-2 2-2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2v-7M11 18h2'),
    Keyboard: cut([keyboard, ...[7, 12, 17].map(x => dot(x, 10, 1.25))], [keyboard, 'M7 10h10']),
    MousePointer2: draw(cursor),
    MousePointerClick: draw('M8 8l13 5-6 2-2 6ZM3 3l2 2M2 10h2M10 2v2'),
    Printer: draw('M7 8V3h10v5M3 17V8h18v9M7 13h10v8H7Z'),
    Power: draw('M12 2.5v9M6.5 5.5a8.75 8.75 0 1 0 11 0'),
    Moon: draw('M10 3A9 9 0 1 0 21 14Q9 16 10 3Z'),
    Sun: cut([sun, rays, 'M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'], [sun, rays]),
    Palette: cut([paint, dot(7, 10), dot(11.5, 7.5), dot(16.5, 9)], [paint, dot(8, 9), dot(15, 8)]),
    Appearance: draw('M9 14 17 3a2.5 2.5 0 0 1 4 3L10 16M10 17q-1 5-8 4 2-1 2-4a3 3 0 0 1 6 0Z'),
    Skills: skill,
    SkillsMark: skill,
    Brain: cut([brain, 'M7 8q0 4 5 4m0 3q4 0 4-4'], [brain]),
    FirstAidKit: draw('M3 11V6h18v14H3v-5M9 6V3h6v3M9 13h6m-3-3v6'),
    Stethoscope: draw('M4 3H2.5v5a5.5 5.5 0 0 0 11 0V3H12M8 14v1.5a5.5 5.5 0 0 0 11 0v-3', ring(19, 9.5, 2.75)),
    Flask: draw('M8 3h8M10 3v7l-6 9q-1 2 1 2h14q2 0 1-2l-6-9V3M8 14h8'),
    Hand: cut(['M7 13V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v3a2 2 0 0 1 4 0v7q0 7-7 7-3 0-5-2l-4-6q-1-3 2-2l2 2M11 6v4m4-3v3'], ['M7 13V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v3a2 2 0 0 1 4 0v7q0 7-7 7-3 0-5-2l-4-6q-1-3 2-2l2 2']),
    Gavel: draw('M8 8l6-6 8 8-6 6ZM12 12 3 21M13 21h8')
  }
}

export function createMinimalGlyphs() {
  return {
    ...controls(),
    ...conversations(),
    ...documents(),
    ...states(),
    ...developerTools(),
    ...editor(),
    ...workspace()
  } satisfies PithGlyphSet
}
