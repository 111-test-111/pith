import type { PithGlyphSet } from './icons'
import { dshPaperclip } from './dsh-icons'
import { dot, drawingTools, flip, ring, rotate, solid, transform, type Mark, type Part } from './pith-glyph'

// Flat terminals, round joins and a 1px outline on a 16px canvas.
// Isolated arrows and short bars carry a little more ink than frames.
const stroke = 1.5
const { draw, cut } = /* @__PURE__ */ drawingTools(stroke)
const { draw: bold } = /* @__PURE__ */ drawingTools(1.75)
const bar = (d: string, strokeWidth = 1.875): Mark => ['path', { d, strokeWidth }]
const rect = (x: number, y: number, width: number, height: number): Mark =>
  ['rect', { x, y, width, height, rx: 1.5 }]
// Keep outlined tiles open at compact sizes.
const tile = (x: number, y: number, width: number, height = width): Mark =>
  ['rect', { x, y, width, height, rx: Math.min(1, width / 4, height / 4), strokeWidth: Math.min(stroke, width / 2, height / 2) }]
const diamondTile = (cx: number, cy: number, side: number): Mark => {
  const [, attrs] = tile(cx - side / 2, cy - side / 2, side)
  return ['rect', { ...attrs, transform: `rotate(45 ${cx} ${cy})` }]
}
const frame = /* @__PURE__ */ rect(2.5, 4, 19, 16)
const square = /* @__PURE__ */ rect(3, 3, 18, 18)
const add = 'M18 1.75v8.5M13.75 6h8.5'
const diamond = 'M18 1l1.5 3.5L23 6l-3.5 1.5L18 11l-1.5-3.5L13 6l3.5-1.5Z'
const lens = (x: number, y: number, r: number, end: number): Part[] => {
  const start = r * Math.SQRT1_2
  return [ring(x, y, r), bar(`M${x + start} ${y + start}L${end} ${end}`, r > 6 ? 2 : 1.75)]
}

function navigation() {
  const arrow = bold('M2.75 12h17.5M13 4.75 20.25 12 13 19.25')
  const chevron = bold('M8.75 5.25 15.5 12l-6.75 6.75')
  const sort = draw('M6 21V3.5M2 7.5l4-4 4 4M13 5h9M13 12h9M13 19h9')
  const inward = bold('M1.5 12h8M5 7.5 9.5 12 5 16.5M22.5 12h-8m4.5 4.5L14.5 12 19 7.5')
  const rail = (open: boolean) => draw(frame, 'M8 4v16',
    open ? 'M13 8.5l3.5 3.5-3.5 3.5' : 'M16.5 8.5 13 12l3.5 3.5')
  const open = rail(true)
  const close = rail(false)
  const more = draw(dot(5, 12, 1.3), dot(12, 12, 1.3), dot(19, 12, 1.3))
  const fromLine = bold('M3 21h18M12 16.5V3m-6 6 6-6 6 6')
  const download = draw('M2.75 14v6.25h18.5V14', bar('M12 2v13M6.5 9.5 12 15l5.5-5.5', 1.75))
  const launch = draw('M10.5 4H5q-1.5 0-1.5 1.5V19q0 1.5 1.5 1.5h13.5Q20 20.5 20 19v-5.5M13 3.5h7.5V11', bar('M9 15 20.5 3.5', 1.75))
  const forward = bold('M3 20v-4a6 6 0 0 1 6-6h11.5M14 3.5l6.5 6.5-6.5 6.5')
  const chain = bold('M8 10l-3.75 3.75a4.25 4.25 0 0 0 6 6L14 16M10 8l3.75-3.75a4.25 4.25 0 0 1 6 6L16 14M8.25 15.75l7.5-7.5')
  const clip = draw('M18.5 12.5 11 20A5.3 5.3 0 0 1 3.5 12.5L13 3a3.9 3.9 0 0 1 5.5 5.5l-9 9a1.6 1.6 0 0 1-2.25-2.25L15 7.5')
  const pin = draw('M10.75 2.25l11 11M12.25 3.75 8.85 9.85 5 10.5l8.5 8.5.65-3.85 6.1-3.4M9.25 14.75 3.5 20.5')
  const search = lens(10.25, 10.25, 7.5, 21.5)
  return {
    Home: draw('M1.75 11.75 12 3l10.25 8.75M4.5 9.5V21H10v-7h4v7h5.5V9.5'),
    ArrowRight: arrow,
    ArrowLeft: flip(arrow),
    ArrowDown: rotate(arrow, 90),
    ArrowUp: rotate(arrow, -90),
    ArrowUpRight: bold('M4.75 19.25 19.25 4.75M6 4.75h13.25V18'),
    ArrowUpFromLine: fromLine,
    ArrowDownToLine: bold('M3 21h18M12 2v13.5m-6-6 6 6 6-6'),
    ArrowLeftFromLine: rotate(fromLine, -90),
    ArrowUpNarrowWide: sort,
    ArrowDownWideNarrow: transform(sort, 'translate(0 24) scale(1 -1)'),
    ArrowDownUp: draw('M7 3v17.5M2.5 16 7 20.5l4.5-4.5M17 21V3.5M12.5 8 17 3.5 21.5 8'),
    ArrowBigRightDash: draw('M2.5 8v8M7 8.5h6V4l8.5 8-8.5 8v-4.5H7Z'),
    ArrowsInLineHorizontal: inward,
    ArrowsOutLineHorizontal: bold('M11 12H2.75m4.5-4.5L2.75 12l4.5 4.5M13 12h8.25m-4.5-4.5 4.5 4.5-4.5 4.5'),
    ChevronRight: chevron,
    ChevronLeft: flip(chevron),
    ChevronUp: rotate(chevron, -90),
    ChevronDown: rotate(chevron, 90),
    ChevronsUpDown: bold('M6.5 9 12 3.5 17.5 9M6.5 15l5.5 5.5 5.5-5.5'),
    ChevronsDownUp: bold('M6.5 3.5 12 9l5.5-5.5M6.5 20.5 12 15l5.5 5.5'),
    PanelLeftOpen: open,
    PanelLeftClose: close,
    PanelRightOpen: flip(open),
    PanelRightClose: flip(close),
    Minimize2: draw('M3 21l6.5-6.5M2 14.5h7.5V22M21 3l-6.5 6.5M22 9.5h-7.5V2'),
    Maximize2: draw('M10 14l-7 7m0-8v8h8M14 10l7-7m-8 0h8v8'),
    MoreHorizontal: more,
    MoreVertical: rotate(more, 90),
    Plus: bold('M12 3.5v17M3.5 12h17'),
    Minus: bold('M3.5 12h17'),
    Check: bold('M2.75 12.25 9 18.5 21 5.75'),
    X: bold('M4.75 4.75l14.5 14.5m0-14.5-14.5 14.5'),
    RefreshCw: draw('M21 2.75v6.5h-6.5M21 9.25A9.4 9.4 0 0 0 3.5 8M3 21.25v-6.5h6.5M3 14.75A9.4 9.4 0 0 0 20.5 16'),
    RotateCcw: bold('M3 3v7h7M3 10a9 9 0 1 1 1.75 7.5'),
    Undo2: flip(forward),
    LinkBackward: bold('M9 5l-6 6 6 6M3 11h11a7 7 0 0 1 7 7v1'),
    LinkForward: forward,
    Link2: chain,
    LinkSimple: chain,
    ExternalLink: launch,
    SquareArrowOutUpRight: launch,
    LogOut: draw('M12 3H3.5v18H12M9 12h12m-5-5 5 5-5 5'),
    Download: download,
    InstallingUpdates: download,
    Upload: draw('M2.75 14v6.25h18.5V14', bar('M12 16V3M6.5 8.5 12 3l5.5 5.5', 1.75)),
    Pin: pin,
    LicensePin: pin,
    PinLocation: draw('M4.5 3h15M6.5 3l1.5 8-2.75 4.5h13.5L16 11l1.5-8M12 15.5V22'),
    PinOff: draw('M2.5 2.5l19 19M10.75 2.25l11 11M12.25 3.75 10.21 7.41M20.25 11.75 16.59 13.79M8.85 9.85 5 10.5l8.5 8.5.65-3.85M9.25 14.75 3.5 20.5'),
    Paperclip: clip,
    AttachFile: dshPaperclip,
    Search: draw(...search),
    ZoomIn: draw(...search, 'M6.25 10.25h8m-4-4v8'),
    ZoomOut: draw(...search, 'M6.25 10.25h8'),
    SearchX: draw(...search, 'M7.5 7.5 13 13m0-5.5L7.5 13'),
    SearchCode: draw(...lens(10.5, 10.5, 8.25, 21.75), 'M9 7.5l-3 3 3 3M12 7.5l3 3-3 3'),
    Trash2: cut(['M2.5 6h19M9 6V2.75h6V6M5 6l1.25 15h11.5L19 6M10 9.5V18m4-8.5V18'],
      ['M2.5 6h19M9 2.5h6M5 6l1.25 15h11.5L19 6M12 10v7'])
  }
}

function conversations() {
  // Leave a quadrant of the oval open for a badge or restore arrow.
  const tail = 'L4 21.5 5.25 16.75'
  const bubble = 'M9 18.6' + tail + 'A9.75 8 0 1 1 9 18.6Z'
  const corner = 'M21.75 11A9.75 8 0 0 1 9 18.6' + tail + 'A9.75 8 0 0 1 12 3'
  const reply = 'M9 18.6' + tail + 'A9.75 8 0 1 1 21.75 11'
  const chat = draw(bubble)
  const newChat = draw(bubble, 'M8 11h8m-4-4v8')
  const front = 'M7.25 14.4 3.25 16.75 4.5 13A7.25 6 0 1 1 7.25 14.4Z'
  const restoreChat = 'M16.5 13l-4 4 4 4M12.5 17H22'
  const lid = 'M2.5 3.5h19v5h-19Z'
  const box = 'V19q0 1.5 1.5 1.5h13Q20 20.5 20 19'
  return {
    Chat01: chat,
    MessageSquare: chat,
    MessageSquareText: cut([bubble, 'M7 9h10M7 13h7'], [bubble, 'M7 11h10']),
    TextAlignCenter: draw('M2 4.5h20M6 9.5h12M2 14.5h20M7 19.5h10'),
    ChatAdd: newChat,
    MessageCirclePlus: newChat,
    MessageSquarePlus: draw(corner, add),
    // The longer first dash keeps the whole tail connected.
    MessageSquareDashed: draw(['path', { d: bubble, strokeDasharray: '13.5 3.5 7 3.5 7 3.5 7 3.5 7 3.5' }]),
    MessageIncoming: draw(bubble, 'M12 7v8m-4-4 4 4 4-4'),
    MessageOutgoing: draw(bubble, 'M12 15V7m-4 4 4-4 4 4'),
    MessageMultiple: draw(front, 'M19.5 9.5a7.5 6.25 0 0 1 .25 9L21 22l-4.25-2.25A7.5 6.25 0 0 1 9 17.5'),
    Chats: draw(front, 'M19.5 10A7.5 6 0 0 1 9.75 18.5'),
    Discuss: draw('M2 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2', ring(8.5, 7, 3.5),
      'M15 4a3.5 3.5 0 0 1 0 7m1 3h1a5 5 0 0 1 5 5v1'),
    SideChat: draw(corner, diamond),
    Bot: draw(rect(4.5, 6.5, 15, 14), 'M12 6.5V2M1.5 11v5m21-5v5',
      bar('M9.25 11v5m5.5-5v5', 2)),
    Subagent: draw('M12 7.5V12l-3.9 2.25M12 12l3.9 2.25', ring(12, 4.5, 3), ring(5.5, 15.75, 3), ring(18.5, 15.75, 3)),
    Network: draw('M12 8v4H5v3.5M12 12h7v3.5', ring(12, 5, 2.75), ring(5, 18.5, 2.75), ring(19, 18.5, 2.75)),
    FlowSquare: draw('M9 2.5h6v6H9ZM12 8.5V12H5.5v3.5M12 12h6.5v3.5M2.5 15.5h6v6h-6ZM15.5 15.5h6v6h-6Z'),
    Send: draw('M2.5 9.5 21 3l-6.5 18.5-5-7ZM9.5 14.5 21 3'),
    Rewind: draw('M3 12l8-8v5H21v6H11v5Z'),
    RestoreFiles: draw('M8 21H4V3h10l6 6h-6V3', 'M15.5 12.5 11 17l4.5 4.5M11 17h11'),
    RestoreConversation: draw(reply, restoreChat),
    RestoreFilesAndConversation: draw('M2.5 15V2.5H12l2.25 2.25M9.75 20.5 7 22l1.25-4.25A7.5 6.25 0 1 1 20.75 11', restoreChat),
    Archive: draw(lid, 'M4 8.5' + box + 'V8.5M9 13h6'),
    ArchiveRestore: draw('M6 5H2.5v4.5h19V5H18M4 9.5' + box + 'V9.5M9 14h6M12 9V2.5M8.5 6 12 2.5 15.5 6'),
    Inbox: draw('M2.5 13 6 4h12l3.5 9v7h-19ZM2.5 13h6l2 2.5h3l2-2.5h6')
  }
}

function documents() {
  // Keep the tab and baseline fixed when the front cover opens.
  const tab = 'V5.5Q2.5 4 4 4h4.25q.9 0 1.5.65l1.6 1.7Q12 7 12.9 7'
  const base = 'H4Q2.5 20 2.5 18.5' + tab
  const rim = 'H20q1.5 0 1.5 1.5V10'
  const flap = 'M9 20' + base + rim
  const folder = flap + 'V18.5Q21.5 20 20 20Z'
  const cover = 'M6.25 15.5l1.35-3.35Q8 11 9.25 11H20q1.8 0 1.4 1.75l-1.45 6Q19.65 20 18.3 20'
  const open = draw(cover + base + 'H18q1.5 0 1.5 1.5V11')
  const find = lens(15.5, 15.5, 4.5, 22)
  const plusBadge = 'M16.5 11.5v10m-5-5h10'
  const xBadge = 'M12.5 12.5l8.5 8.5m0-8.5L12.5 21'
  const sheet = 'M8.5 21.5H6q-1.5 0-1.5-1.5V4q0-1.5 1.5-1.5h7.5'
  const page = sheet + 'l6 6V20q0 1.5-1.5 1.5Z'
  const fold = 'M13.5 2.5v6h6'
  const file = sheet + 'l5.5 5.5'
  const text = cut([page, fold, 'M8 12.5h8M8 17h5.5'], [page, fold, 'M8 15h8'])
  const search = draw(file, ...find)
  const tree = 'M3 2.5V18h7M3 6.5h7'
  const branches = 'M10 3h5l2 2h4.5v5H10ZM10 14h5l2 2h4.5v5H10Z'
  const book = 'M9 21H6.5a2.5 2.5 0 0 1-2.5-2.5V3h15v5M4 18.5A2.5 2.5 0 0 1 6.5 16H9'
  const pen = 'M11.5 21l.75-4.25L18 11l3.5 3.5-5.75 5.75Z'
  const copy = 'M3 16V4.5Q3 3 4.5 3H16'
  const pane = { y: 4, width: 7.5, height: 16, rx: 1.5 }
  const pair = draw(
    ['rect', { ...pane, x: 2.5, fill: 'var(--color-rose-400)' }],
    ['rect', { ...pane, x: 14, fill: 'var(--color-emerald-400)' }]
  )
  return {
    Folder: draw(folder, 'M2.5 10h19'),
    FolderOpen: open,
    FolderInput: draw(flap, 'M22 16.5H11.5m4.5-4.5-4.5 4.5L16 21'),
    FolderPlus: draw(flap, plusBadge),
    FolderX: draw(flap, xBadge),
    FolderSearch: draw(flap, ...find),
    FolderKanban: cut([folder, 'M7.5 11v5.5M12 11v3m4.5-3v4.5'], [folder, 'M9 11v6m6-6v3.5']),
    FolderTree: draw(tree, branches),
    ListTree: draw('M3 3v15h5M3 6h5M11 6h11M11 18h11'),
    FileText: text,
    BookOpenText: text,
    ScrollText: text,
    FileSearch: search,
    FileSearch2: search,
    FileDiff: draw(page, 'M8 10h7m-3.5-3.5v7M9 17h7'),
    FileCode2: draw(page, 'M10.5 10l-3 3.5 3 3.5m3-7 3 3.5-3 3.5'),
    FileHistory: draw(file, ring(16.5, 16.5, 5.25), 'M16.5 13.25v3.5l2.5 1.5'),
    FilePlus2: cut([file, fold, plusBadge], [file, plusBadge]),
    FileX: cut([file, fold, xBadge], [file, xBadge]),
    FilePen: draw(file, pen),
    FileShield: draw(file, 'M11 12.75l5.25-1.75 5.25 1.75V17l-5.25 4.75L11 17Z'),
    Copy: draw(copy, rect(8, 8, 13, 13)),
    CopyMarkdown: draw(copy, bar('M8 21V9l6.5 7L21 9v12', 1.75)),
    BookOpen: draw('M12 6 8 4H2.5v14H8l4 2 4-2h5.5V4H16ZM12 6v14'),
    BookOpenCheck: draw(book, bar('M11.5 15.5l4 4 6.5-8', 1.75)),
    BookDownload: draw(book, 'M16.5 10v11M12 16.5l4.5 4.5 4.5-4.5'),
    BookSearch: draw(book, ...find),
    Bookmark: draw('M5.5 3h13v18L12 17l-6.5 4Z'),
    Article: draw('M2.5 8V18a2 2 0 0 0 4 0V4h15v14a2 2 0 0 1-2 2h-15M10 9h8M10 14h6'),
    Diff: draw('M3 6.5h8M13 17.5h8M17 13.5v8M3.5 20.5l17-17'),
    DiffPlusMinus: draw('M2 7h9M6.5 2.5v9M13 17h9M4 20l16-16'),
    DiffSideBySide: pair,
    DiffStacked: rotate(pair, 90),
    NotebookPen: cut([book, pen, 'M8 7.5h7'], [book, pen]),
    StickyNotePlus: draw('M11 3H4.5Q3 3 3 4.5v15Q3 21 4.5 21H14l7-7v-2M14 21v-7h7', add)
  }
}

function states() {
  // Settled rings match the waiting arc. The loader, tick and cross are
  // also drawn as motion paths, without fills or local transforms.
  const done = draw(ring(), 'M7 12l3.5 3.5L17.25 8.75')
  const error = draw(ring(), 'M8.5 8.5l7 7m0-7-7 7')
  const loader = bold('M12 3a9 9 0 1 1-9 9')
  const alert = draw(ring(12, 12, 9.5), bar('M12 6.5v7'), dot(12, 16.75, 1.35))
  const hands = 'M12 6v6l4.5 3'
  const check = 'M7.5 11.75 11 15.25 17 9'
  const scan = 'M2.75 9V3h6.5M15 3h6.25v6m0 6v6H15M9.25 21h-6.5v-6'
  const tasks = 'M2 5.5l2.25 2.25 4-4M11 6h11M11 12.5h11M11 19h8'
  const simple = 'M2 6.5 4.5 9 9 4.5M12 7h10M12 17h10'
  const calendar = rect(3, 5, 18, 16)
  const bulb = 'M8.5 21h7M8 17v-2L5 11V9.5a7 7 0 0 1 14 0V11l-3 4v2Z'
  const warningTriangle = draw('M2.5 20.5 12 3l9.5 17.5Z', 'M12 9v5', dot(12, 17.25, 1.2))
  const prohibited = draw(ring(), 'M5.64 5.64 18.36 18.36')
  return {
    Circle: draw(ring(12, 12, 9.5)),
    CircleX: error,
    XCircle: error,
    CircleCheck: done,
    CheckCircle2: done,
    CircleAlert: alert,
    AlertCircle: alert,
    CircleHelp: draw(ring(12, 12, 9.5), 'M8.75 9.5a3.25 3 0 1 1 5 2.5L12 13v1', dot(12, 17, 1.35)),
    CircleOff: draw('M7.5 3.75A9.4 9.4 0 0 1 20.25 16.5M16.5 20.25A9.4 9.4 0 0 1 3.75 7.5M2.5 2.5l19 19'),
    CircleDashed: draw('M9.5 3.1a9.25 9.25 0 0 1 5 0M18 5a9.25 9.25 0 0 1 3.1 5m0 4a9.25 9.25 0 0 1-3.1 5m-3.5 1.9a9.25 9.25 0 0 1-5 0M6 19a9.25 9.25 0 0 1-3.1-5m0-4A9.25 9.25 0 0 1 6 5'),
    Ban: prohibited,
    Stop: prohibited,
    LoaderCircle: loader,
    Loader2: loader,
    Info: draw(ring(12, 12, 9.5), 'M9 11h3v6m-3 0h6', dot(12, 7, 1.4)),
    AlertTriangle: warningTriangle,
    FullAccess: warningTriangle,
    ShieldCheck: draw('M12 2.5l8.5 3L19 16.5l-7 5-7-5-1.5-11Z', check),
    BadgeCheck: draw('M12 2l3 2 4 .5.5 4 2.5 3.5-2.5 3.5-.5 4-4 .5-3 2-3-2-4-.5-.5-4L2 12l2.5-3.5.5-4L9 4Z', check),
    Clock: draw(ring(12, 12, 9.5), hands),
    Clock3: draw(ring(12, 12, 9.5), 'M12 5.75V12h5.5'),
    Timer: draw(ring(12, 13.75, 7.75), 'M8 2.25h8M18 8.5l3-3', 'M12 13.75V9a4.75 4.75 0 0 1 4.75 4.75Z'),
    History: draw('M2.5 3v6h6m-6 0A9.5 9.5 0 1 1 3 16', hands),
    CalendarCheck: cut([calendar, 'M8 1.5v6m8-6v6M3 10h18M8.25 15l2.75 2.75 5-5'],
      [calendar, 'M8 1.5v6m8-6v6M7.5 13l3.25 3.25 5.75-5.75']),
    Target: draw('M12 2.25a9.75 9.75 0 1 0 9.75 9.75', ring(12, 12, 4.5),
      'M12 12l4-4M16 8V5l3.5-3.5v3h3L19 8Z'),
    Focus: draw(scan, ring(12, 12, 4.5)),
    Selection: draw(scan),
    ScanText: cut([scan, 'M7 9.5h10M7 14.5h7'], [scan, 'M7 12h10']),
    ScanSearch: draw(scan, ring(11, 11, 4), 'M14 14l3 3'),
    Square: draw(square),
    SquareDot: draw(rect(4, 4, 16, 16), dot(12, 12, 2.6)),
    SquarePlus: draw(rect(4, 4, 16, 16), 'M7.5 12h9M12 7.5v9'),
    XSquare: draw(square, 'M8.5 8.5l7 7m0-7-7 7'),
    CheckSquareOffset: draw('M15 3H4.5Q3 3 3 4.5v15Q3 21 4.5 21h15q1.5 0 1.5-1.5V11', bar('M7.5 11.5 11 15 21.5 4.5', 1.75)),
    FlatList: draw(dot(4, 5, 1.35), dot(4, 12, 1.35), dot(4, 19, 1.35), 'M9 5h13M9 12h13M9 19h13'),
    ListChecks: cut([tasks, 'M2 12l2.25 2.25 4-4M2 18.5l2.25 2.25 4-4'], [simple, 'M2 16.5 4.5 19 9 14.5']),
    ListTodo: cut([tasks, tile(3, 11, 4, 3), tile(3, 17.5, 4, 3)], [simple, 'M3 14.5h5v5H3Z']),
    ListIndentIncrease: draw('M2 4h20M2 20h20M12 12h10', 'M3 7l6 5-6 5Z'),
    ListFilter: bold('M2 5.5h20M5.5 12h13M9 18.5h6'),
    Zap: draw('M14.75 1.5 3.25 14h7L9 22.5 20.75 9.75h-7.25Z'),
    Lightbulb: cut([bulb, 'M12 17v-5L9.25 9.25M12 12l2.75-2.75'], [bulb])
  }
}

function developerTools() {
  const prompt = 'M6.5 8l4 4-4 4M13 16h5'
  const command = bold('M3 5l7 7-7 7M12 19h9')
  const gitTop = ring(5.5, 5, 2.75)
  const gitBase = ring(5.5, 18.75, 2.75)
  const tool = draw('M10 9.25a6.25 6.25 0 0 1 7.5-6.5L13.75 6.5l3.75 3.75 3.75-3.75a6.25 6.25 0 0 1-6.5 7.5L7 21.75 2.25 17Z')
  const code = 'M7.25 6.5 2 12l5.25 5.5M16.75 6.5 22 12l-5.25 5.5'
  const cube = 'M12 2 21 7v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10'
  const layer = 'M2 8l10-5 10 5-10 5Z'
  const bug = 'M6 11a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v4a6 6 0 0 1-12 0ZM8.5 8a3.5 3.5 0 0 1 7 0M12 12v9'
  const antennae = 'M9.5 5.5 7 2.5m7.5 3 2.5-3'
  const legs = 'M6.5 9.5Q3 9 3 5.5M1.5 13H6M6.5 17Q3 17.5 3 21M17.5 9.5Q21 9 21 5.5M18 13h4.5M17.5 17Q21 17.5 21 21'
  const database = 'M3.5 6a8.5 3.5 0 1 0 17 0 8.5 3.5 0 1 0-17 0v12a8.5 3.5 0 0 0 17 0V6'
  const cog = ['M14 12h5l3 4.5-3 4.5h-5l-3-4.5Z', dot(16.5, 16.5, 1.5)]
  const grid = 'M8 20H3V3h18v6M9 3v9'
  const board = 'M1.5 3.5h21M4 3.5v13h16v-13M12 16.5V21M7 21h10'
  const steps = 'M2.5 15 9 8.5l4 4L21 4.5M14.5 4.5H21V11'
  return {
    Terminal: command,
    CommandLine: draw('M2.5 6l6 6-6 6M10.5 6l6 6-6 6', bar('M16 19h6')),
    SquareTerminal: draw(frame, prompt),
    GitGraph: draw('M5.5 7.75V16L18.5 10V7.75', gitTop, ring(18.5, 5, 2.75), gitBase),
    GitFork: draw('M5 7.75C5 11.5 8 13 12 13S19 11.5 19 7.75M12 13V16',
      ring(5, 5, 2.75), ring(19, 5, 2.75), ring(12, 18.75, 2.75)),
    GitPullRequest: draw('M5.5 7.75V16M18.5 16v-6a4 4 0 0 0-4-4H11m4-4-4 4 4 4', gitTop, gitBase, ring(18.5, 19, 2.75)),
    Bug: draw(bug, antennae, legs),
    Wrench: tool,
    Tools: tool,
    SourceCode: draw(code, 'M14.5 3l-5 18'),
    SourceCodeCircle: draw(ring(12, 12, 9.75), 'M10.25 8.5 6.75 12l3.5 3.5m3.5-7 3.5 3.5-3.5 3.5'),
    SquareFunction: draw('M8 3H3v18h5M16 3h5v18h-5M16 6h-2.5l-3 12H8M8 11h8'),
    Braces: draw('M10 3H8q-2 0-2 2v4l-3 3 3 3v4q0 2 2 2h2M14 3h2q2 0 2 2v4l3 3-3 3v4q0 2-2 2h-2'),
    Hash: bold('M10 2 6 22M18 2l-4 20M4 8h18M2 16h18'),
    Database: cut([database, 'M3.5 12a8.5 3.5 0 0 0 17 0'], [database]),
    Layers: cut([layer, 'M2 12.5l10 5 10-5M2 17l10 5 10-5'], [layer, 'M2 15l10 5 10-5']),
    Codesandbox: cut([cube, 'M7.5 4.5l9 5v5'], [cube]),
    Boxes: draw('M12 2l5 3v5.5l-5 3-5-3V5ZM7 10.5l-5 3V19l5 3 5-3 5 3 5-3v-5.5l-5-3M12 13.5V19'),
    Columns3Cog: cut([grid, 'M15 3v6', ...cog], ['M7 20H3V3h18v6M9 3v8', ...cog]),
    HourglassCog: draw('M3 3h17M5 3v4l5 5-5 5v4M3 21h6M18 3v4l-3 2.5', ...cog),
    CoPresent: cut([board, 'M7 12l3-3 3 2 4-4'], [board, 'M8 10h8']),
    Dashboard: draw('M3 3h7v10H3ZM14 11h7v10h-7Z', rect(3, 17, 7, 4), rect(14, 3, 7, 4)),
    Chart: draw(tile(2.5, 11, 4, 10), tile(10, 3, 4, 18), tile(17.5, 7, 4, 14)),
    ChartAnalysis: draw(steps, 'M2 20.5h20'),
    Shapes: draw('M2 10l5-7.5 5 7.5ZM3 14h7v7H3Z', ring(17.75, 17.5, 4), diamondTile(18, 7, 4.5)),
    Waypoints: draw('M7 7l10 10M7 17 17 7', ring(5, 5, 2.75), ring(19, 19, 2.75), dot(5, 19, 3), dot(19, 5, 3)),
    Mcp: draw('M6 14 2 10l8-8 4 4M10 18l4 4 8-8-4-4M6.5 17.5l11-11'),
    Plug: draw('M8 2v6m8-6v6M3 8h18M5 8v5a5 5 0 0 0 5 5h4a5 5 0 0 0 5-5V8M12 18v4'),
    PlugZap: draw('M7 2v6m7-6v6M2 8h17M4 8v5a5 5 0 0 0 5 5h2M10 18v4', 'M19 10l-6 7h4l-1 5 6-7h-4Z'),
    Puzzle: draw('M3 3h7v7H3ZM3 14h7v7H3ZM14 14h7v7h-7ZM17.5 2v9M13 6.5h9'),
    CloudDownload: draw('M7 17H6a4.25 4.25 0 0 1-.75-8.5 6.75 6.75 0 0 1 13.5 0A4.25 4.25 0 0 1 18 17h-1M12 10v11m-4-4 4 4 4-4')
  }
}

function editor() {
  const pencil = 'M3 21l1.25-5.5L17 2.75 21.25 7 8.5 19.75Z'
  const cap = 'M12.75 7 17 11.25'
  const edit = draw(pencil, cap)
  const sketch = 'M3 21l1-5 10-10 4 4L8 20ZM15 21h7'
  const gleam = 'M9.75 6.5l2.5 5.25 5.25 2.5-5.25 2.5L9.75 22l-2.5-5.25L2 14.25l5.25-2.5Z'
  const star = 'M6 1.5 7.5 5 11 6.5 7.5 8 6 11.5 4.5 8 1 6.5 4.5 5Z'
  const hills = 'M2.5 17.5 8 12l3.5 3.5L17 10l4.5 4.5'
  const image = draw(frame, hills, dot(8, 8.25, 1.6))
  const picture = 'M11 4H4q-1.5 0-1.5 1.5v13Q2.5 20 4 20h16q1.5 0 1.5-1.5V12M3 18l5-5 3.5 3.5 5.5-5.5 4.5 4.5'
  const speaker = 'M3 8h4l5-4.5v17L7 16H3Z'
  const header = 'M2 8V4h20v4M12 4v16M7.5 20h9'
  const subtitle = rect(2.5, 5, 19, 14)
  return {
    Edit02: edit,
    Pencil: edit,
    PencilLine: draw(sketch, 'M11 9l4 4'),
    PencilSparkles: draw(pencil, cap, star),
    PenNib: draw('M3 21 6 8l8-2 4 4-2 8ZM14 6l3-3 4 4-3 3M3 21l6.6-6.6', dot(11, 13, 2)),
    QuillWrite: draw('M2.5 21.5 16 8M6 18v-5l6-8 9-2-2 9-5 1.5 2.5 1.5-4 3H6M14 21.5h8'),
    Stamp: draw('M2 21h20M4 17l1.5-4H10L8 7a4 4 0 1 1 8 0l-2 6h4.5l1.5 4Z'),
    Sparkles: cut([gleam, diamond, dot(4, 4, 1.5)],
      [gleam, diamond]),
    WandSparkles: draw('M3 18 16 5l3 3L6 21ZM12 9l3 3M18 14v7m-3.5-3.5h7', star),
    TextFont: draw('M2 20 8.5 4 15 20M4.5 14h8M15 10h6v9h-6v-4.5h6'),
    Type: bold(header),
    TextSearch: draw('M2.5 8V4h15v4M9 4v16M5 20h7', ring(16.5, 14.5, 3.75), 'M19 17.5l3 3.5'),
    Replace: draw('M3 11V6h17.5m-4-4 4 4-4 4M21 13v5H3.5m4 4-4-4 4-4'),
    WrapText: draw('M2 4.5h20M2 11.5h15.5a3.5 3.5 0 0 1 0 7H11m3.5-3.5L11 18.5l3.5 3.5M2 18.5h5'),
    Image: image,
    ImageIcon: image,
    ImagePlus: cut([picture, add, dot(8, 8.5, 1.5)], [picture, add]),
    Camera: draw('M2.5 7h5l2-3h5l2 3h5v13h-19Z', ring(12, 13, 4)),
    MusicNote: draw('M9 17V6l11-3v12', bar('M9 9l11-3'), dot(6, 17.5, 3.5), dot(17, 15.5, 3.5)),
    Subtitle: cut([subtitle, 'M6 10h5m2 0h5M6 14h12'], [subtitle, 'M6 14h5m2 0h5']),
    Play: draw('M5.5 3.5 20 12 5.5 20.5Z'),
    Pause: draw(tile(5, 3.5, 4, 17), tile(15, 3.5, 4, 17)),
    StepForward: draw('M3.5 4l12 8-12 8Z', bar('M20 3v18')),
    Volume2: cut([speaker, 'M15.5 8a5.5 5.5 0 0 1 0 8m3-11a9.75 9.75 0 0 1 0 14'], [speaker, 'M17 6a8 8 0 0 1 0 12']),
    VolumeX: draw(speaker, 'M15.5 8.5l7 7m0-7-7 7')
  }
}

function workspace() {
  const head = ring(12, 7, 4.25)
  const shoulder = 'M3 21.5V20a5 5 0 0 1 5-5h3'
  const favor = draw('M2.5 10v10M6.5 10l5-7h2.75L14 9h7.5v3l-3 8H6.5Z')
  const bell = 'M3 17l2.5-4v-3a6.5 6.5 0 0 1 13 0v3l2.5 4Z'
  const handle = bar('M9.5 21h5')
  const world = ring(12, 12, 9.75)
  const needle = 'M17 7l-3 7-7 3 3-7Z'
  const keys = rect(2, 5, 20, 14)
  const moon = 'M10 3A9.25 9.25 0 1 0 21 14 10 10 0 0 1 10 3Z'
  const rays = 'M12 1.5V5m0 14v3.5M1.5 12H5m14 0h3.5M4.5 4.5 7 7m10 10 2.5 2.5m0-15L17 7M7 17l-2.5 2.5'
  const palette = 'M12 2.5a9.5 9.5 0 0 0 0 19h1a2.5 2.5 0 0 0 2-4l-.5-.75A1.75 1.75 0 0 1 16 14h1a4.75 4.75 0 0 0 4.5-5C20.75 5 16.5 2.5 12 2.5Z'
  const brain = 'M12 6a3.75 3.75 0 0 0-7.5 0v2a5.25 5.25 0 0 0 0 9v1a3.75 3.75 0 0 0 7.5 0V6a3.75 3.75 0 0 1 7.5 0v2a5.25 5.25 0 0 1 0 9v1a3.75 3.75 0 0 1-7.5 0'
  const skill = draw('M3 6.5 12 2l9 4.5-9 4.5ZM12 11l4 5.5-4 5.5-4-5.5ZM3 11v6l9 5 9-5v-6')
  const hand = 'M7 13V5a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v9l-3 6H9l-6.5-8a1.8 1.8 0 0 1 2.5-2.5Z'
  return {
    Settings: draw('M9.5 2h5l.75 2.5L18 6h2l2 4-2 2 2 2-2 4h-2l-2.75 1.5L14.5 22h-5l-.75-2.5L6 18H4l-2-4 2-2-2-2 2-4h2l2.75-1.5Z', ring(12, 12, 3.75)),
    Settings2: draw('M2 7h10m6 0h4M2 17h4m6 0h10M12 4h6v6h-6ZM6 14h6v6H6Z'),
    KeyRound: draw(ring(15.5, 8.5, 6), 'M11.5 12.5 3 21M5.5 18.5 8.5 21.5M8.5 15.5l2.25 2.25', dot(17, 7, 1.5)),
    Providers: draw(square, ring(12, 10, 3), bar('M12 13v4')),
    Eye: draw('M1.75 12Q12-2.5 22.25 12 12 26.5 1.75 12Z', dot(12, 12, 3.75)),
    EyeOff: draw('M2 2l20 20M8 5.5q8-3 14 6.5l-3 3.5M5 8.5 2 12q6 9.5 14 6.5', solid('M9.35 9.35a3.75 3.75 0 0 0 5.3 5.3Z')),
    User: draw(head, shoulder + 'h5a5 5 0 0 1 5 5v1.5'),
    UserEdit: draw(head, shoulder + 'M12 21l1-3.5 6-6 3 3-6 6Z'),
    UserRoundArrowLeft: draw(head, shoulder + 'M16 13.5l-4 4 4 4M12 17.5h10'),
    Anonymous: draw('M2 10h20M6 10l2-6h8l2 6M10 16.5h4', ring(6.5, 16.5, 3.5), ring(17.5, 16.5, 3.5)),
    ThumbsUp: favor,
    ThumbsDown: rotate(favor, 180),
    Bell: draw(bell, handle),
    Notifications: draw('M12 3.5A6.5 6.5 0 0 0 5.5 10v3L3 17h18l-2.5-4v-2', handle, dot(18.5, 5.5, 3.5)),
    Globe: cut([world, 'M2.25 12h19.5M12 2.25a6 10 0 0 0 0 19.5 6 10 0 0 0 0-19.5Z'],
      [world, 'M2.25 12h19.5M12 2.25a5 10 0 0 0 0 19.5 5 10 0 0 0 0-19.5Z']),
    Globe2: draw(world, 'M4.5 6h5l2 4 4 1.5v3l-4 3v4M17 4l-1 3 5 3'),
    Compass: draw(world, needle),
    Safari: draw(world, 'M18 6 14 14 6 18 10 10Z'),
    Navigation: draw('M2.5 11.5 21 3l-8.5 18.5L10 14Z'),
    Monitor: draw(rect(2.5, 3.5, 19, 13.5), 'M12 17v4m-5.5 0h11'),
    Smartphone: draw(rect(6, 2.25, 12, 19.5), 'M10 18h4'),
    Keyboard: cut([keys, 'M5 8.5h2m2 0h2m2 0h2m2 0h2M5 11.75h2m2 0h2m2 0h2m2 0h2M7 15h10'],
      [keys, 'M5 10h3m2.5 0h3m2.5 0h3M7 15h10']),
    MousePointer2: draw('M4 3.5 20 11l-7 2-2 7Z', bar('M13 13l7.5 7.5')),
    MousePointerClick: draw('M8 8l13 5-6.5 1.5L13 21ZM14.5 14.5l7 7M2.5 2.5 5 5M1.5 11H5M11 1.5V5'),
    Printer: draw('M6 8V3h12v5M6 17H2.5V8h19v9H18M6 13h12v8H6Z'),
    Power: bold('M12 1.5v10M6.5 5.5a8.75 8.75 0 1 0 11 0'),
    Moon: draw(moon),
    Sun: draw(ring(12, 12, 4.5), rays),
    Palette: cut([palette, dot(7, 12.5), dot(10, 7.5), dot(16, 8.5)], [palette, dot(7.5, 12), dot(13.5, 7.5)]),
    Appearance: draw('M7.5 13 17 2.5 21.5 7 11 16.5ZM11 16.5Q11 21 3 21l1.5-5a4 4 0 0 1 3-3'),
    Skills: skill,
    SkillsMark: skill,
    Brain: cut([brain, 'M4.5 8H8m11.5 0H16M4.5 17a3.5 3.5 0 0 1 3.5-3.5M19.5 17a3.5 3.5 0 0 0-3.5-3.5'],
      [brain, 'M4.5 8H8m11.5 0H16']),
    FirstAidKit: draw(rect(2.5, 6.5, 19, 14), 'M8 6.5v-4h8v4', bar('M8 13.5h8M12 9.5v8')),
    Stethoscope: draw('M6 3H2.5v6a5.5 5.5 0 0 0 11 0V3H10M8 14.5v1a5.5 5.5 0 0 0 11 0V13', ring(19, 10, 3)),
    Flask: draw('M7 3h10M10 3v7L3.5 21h17L14 10V3M7 15h10'),
    Hand: cut([hand, 'M11 5v6m4-5v5'], [hand]),
    Gavel: draw('M8 8l6-6 8 8-6 6ZM12 12l-9.5 9.5M13 21h9')
  }
}

export function createFacetGlyphs() {
  return {
    ...navigation(),
    ...conversations(),
    ...documents(),
    ...states(),
    ...developerTools(),
    ...editor(),
    ...workspace()
  } satisfies PithGlyphSet
}
