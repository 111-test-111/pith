// Pith Soft. Original 24-unit drawings shared by the static and motion adapters.
// Keep the compact cut separate only where small details or counters need space.
type Mark = readonly [tag: 'path' | 'circle' | 'rect', attrs: Record<string, string | number>]
type Drawing = readonly Mark[]
export type SoftGlyph = { paths: Drawing, compact?: Drawing, strokeWidth: number }

function glyph(paths: Drawing, compact?: Drawing, strokeWidth = 2.1): SoftGlyph {
  return { paths, compact, strokeWidth }
}

const path = (d: string): Drawing => [['path', { d }]]
const dot = (cx: number, cy: number, r = 1.35): Drawing =>
  [['circle', { cx, cy, r, stroke: 'none', fill: 'currentColor' }]]
const ring = (cx = 12, cy = 12, r = 9): Drawing => [['circle', { cx, cy, r }]]
const rect = (x: number, y: number, width: number, height: number, rx: number): Drawing =>
  [['rect', { x, y, width, height, rx }]]
const layers = (...parts: Drawing[]): Drawing => parts.flat()

function transform(drawing: Drawing, value: string, strokeWidth?: number): Drawing {
  return drawing.map(([tag, attrs]) => [tag, {
    ...attrs,
    transform: attrs.transform ? value + ' ' + attrs.transform : value,
    ...(strokeWidth === undefined ? {} : { strokeWidth })
  }])
}

const flip = (drawing: Drawing) => transform(drawing, 'translate(24 0) scale(-1 1)')
const turn = (drawing: Drawing, angle: number) => transform(drawing, 'rotate(' + angle + ' 12 12)')
const pair = (drawing: Drawing) => layers(drawing, flip(drawing))
const opposite = (drawing: Drawing) => layers(drawing, turn(drawing, 180))
// Badges keep a consistent optical weight even when their outline is scaled.
const badge = (drawing: Drawing, x: number, y: number, scale: number, weight: number) =>
  transform(drawing, 'translate(' + x + ' ' + y + ') scale(' + scale + ')', weight / scale)
const shine = (x: number, y: number, scale: number) =>
  badge(path('M0-5Q.85-.85 5 0 .85.85 0 5-.85.85-5 0-0.85-.85 0-5Z'), x, y, scale, 1.9)
const back = (x: number, y: number, scale = 1) =>
  badge(path('M-1.1-3.3-3.75-.65q-.65.65 0 1.3L-1.1 3.3M-3.85 0h4.9q3.1 0 3.1 3.1v.25'), x, y, scale, 1.96)

// Keep the legacy drawings out of builds that use Contour.
export const PITH_SOFT = /* @__PURE__ */ createSoftGlyphs()

function createSoftGlyphs() {
  const home = path('M3.25 12.5Q2.9 9.6 5.2 7.6L9 4.25Q12 1.65 15 4.25L18.8 7.6Q21.1 9.6 20.75 12.5L20.2 16.65Q19.7 20.65 15.6 20.65H8.4Q4.3 20.65 3.8 16.65Z')
  const lens = layers(ring(10.5, 10.5, 7.25), path('M15.9 15.9 20.6 20.6'))
  const stack = path('M4.15 7.15 10.2 4q1.8-1 3.6 0l6.05 3.15q2.4 1.25 0 2.5L13.8 12.8q-1.8 1-3.6 0L4.15 9.65q-2.4-1.25 0-2.5Z')
  const folder = path('M2.75 10C2.75 5.3 3.8 4 8 4c1.9 0 2.45.4 3.85 2.15C12.7 7.25 13.5 7.3 16 7.3c4.2 0 5.25 1.2 5.25 5.8 0 5.75-1.2 7-6.55 7H9.3c-5.25 0-6.55-1.4-6.55-7.4Z')
  const folderBack = path('M3.6 17.25Q2.85 15.7 2.85 10C2.85 5.45 3.8 4 7.75 4q2.2 0 3.7 1.95Q12.2 7 14.4 7h3.35')
  const folderCut = path('M9.8 20.2c-5.75 0-7.05-.95-7.05-7V10C2.75 5.3 3.8 4 8 4q2.2 0 3.6 2Q12.6 7.3 15 7.3q5.15 0 5.75 2.8')
  const ovalTail = 'c0 4.8-3.65 8.15-9.3 8.15q-1.55 0-3.1-.4l-4.1 1.1q-1.1.3-.8-.9l.75-3.15A8.4 8.4 0 0 1 3 11.6'
  const chat = path('M3 11.6C3 6.6 6.7 3.5 12.1 3.5c5.7 0 9.1 3.3 9.1 8.1' + ovalTail + 'Z')
  const slot = path('M21.13 12.8C20.54 16.94 17.05 19.75 11.9 19.75q-1.55 0-3.1-.4l-4.1 1.1q-1.1.3-.8-.9l.75-3.15A8.4 8.4 0 0 1 3 11.6C3 7 6.18 3.97 10.85 3.55')
  const mini = badge(chat, .32, .95, .766, 1.96)
  const double = layers(mini, path('M20.15 10.65c.9 1.1 1.28 2.35 1.28 3.9 0 3.45-2.85 5.95-7.05 5.95q-1.1 0-2.35-.3l-2.85.8q-.7.2-.55-.6l.27-1.25'))
  const talk = layers(dot(8, 11.6, 1.15), dot(12, 11.6, 1.15), dot(16, 11.6, 1.15))
  const panel = path('M2.5 12C2.5 5.3 3.8 4 10.5 4h3C20.2 4 21.5 5.3 21.5 12s-1.3 8-8 8h-3c-6.7 0-8-1.3-8-8ZM8.6 4.3v15.4')
  const miniPanel = layers(rect(2.5, 4, 19, 16, 4.6), path('M8 4.4v15.2'))
  const miniOpen = layers(miniPanel, path('M13.5 9 16.5 12 13.5 15'))
  const miniClose = layers(miniPanel, path('M16.25 9 13.25 12 16.25 15'))
  const open = layers(panel, path('m13.85 9.25 2.15 2q.8.75 0 1.5l-2.15 2'))
  const close = layers(panel, path('M16.2 9.25 14.05 11.25q-.8.75 0 1.5l2.15 2'))
  const arrow = path('M12 20.45V5.1M5.4 11.15l5.1-5.35q1.5-1.6 3 0l5.1 5.35')
  const chev = path('m6.35 14.35 4.45-4.4q1.2-1.2 2.4 0l4.45 4.4')
  const sortLines = path('M3 5.5h7M3 12h7M3 18.5h7')
  const sortDown = path('M18 5.5v13M14.8 15.3l3.2 3.2 3.2-3.2')
  const dots = [5, 12, 19].map(x => dot(x, 12, 1.68)).flat()
  const minus = path('M4.8 12h14.4')
  const pin = path('M8.5 4.4q.1-1.65 1.9-1.65h3.2q1.8 0 1.9 1.65l.4 4.45q.1 1.25 1.25 2.1 2 1.45 2 3.1 0 1.5-2.1 1.5H6.95q-2.1 0-2.1-1.5 0-1.65 2-3.1Q8 10.1 8.1 8.85ZM12 15.7V21')
  const bin = path('M3.4 6.75q8.6-1 17.2 0M9 6Q9 2.75 12 2.75T15 6M5.5 10l.6 6q.4 5 5.9 5t5.9-5l.6-6')
  const photo = layers(rect(2.25, 3, 19.5, 18, 5.5), path('M3 17q4-5 6.8-2.5l1.1.9q4.4-6.95 10.1-1.55'), dot(8.25, 8.5, 1.75))
  const picCut = path('M11 3H8.25q-6 0-6 6v6q0 6 6 6h7.5q6 0 6-6v-2M3 17q3.8-4.85 7-2.3l.9.7Q15.6 9 21.45 15')
  const inArrow = path('M12 7.8V15.4M8.6 12.25l2.7 2.7q.7.7 1.4 0l2.7-2.7')
  const like = path('M7.25 10.4c2.45-1.25 3.75-3.9 4.5-6.4.95-3.15 4.35-1.2 3.7 2.55L15 9h2.85q4.15 0 3.35 3.85l-.95 4.25q-.75 3.45-4.55 3.45h-4.1q-1.8 0-4.35-.95h-2Q3 19.6 3 17.4v-4.9q0-2.1 2.25-2.1ZM7.25 10.4v9.2')
  const person = ring(12, 7.35, 4.3)
  const writeMark = path('M13.05 17.8 18.15 12.7a2.15 2.15 0 0 1 3.05 3.05l-5.1 5.1-3.6.6Z')
  const pageEdit = path('M11 3.7H9.3q-6 0-6 6v5q0 6 6 6h5q6 0 6-6V13')
  const editPen = path('M10 10.4 17 3.4a2.6 2.6 0 0 1 3.7 3.7l-7 7-4.3.6Z')
  const book = path('M8.8 20.9q-4.5-.25-4.5-5.2V8.45q0-5.45 5.35-5.45h4.4q5.15 0 5.15 5.45v.35M2.6 8.55h3.7M2.6 14.55h3.7')
  const head = path('M3 13.6C3 8.25 5.7 6 12 6s9 2.25 9 7.6c0 5.1-2.15 6.65-9 6.65S3 18.7 3 13.6ZM12 6V3.3M8.5 12.1v2.3M15.5 12.1v2.3')
  const hemi = path('M12 6c0-4.1-6.9-4.1-6.9.95a4.8 4.8 0 0 0-.25 8.15c-.5 6.9 7.15 7.6 7.15 2.7M5.1 6.95q.1 1.65 1.6 2.35M4.85 15.1q2.45.15 3.35-1.9')
  const hemi16 = path('M12 6c0-4.1-6.9-4.1-6.9.95a4.8 4.8 0 0 0-.25 8.15c-.5 6.9 7.15 7.6 7.15 2.7M4.85 15.1q2.45.15 3.35-1.9')
  const columns = path('M9 20.2Q2.75 20.2 2.75 14.1V9.9q0-6.1 6.25-6.1h6q6.25 0 6.25 6.1M8.65 4v15.85M14.8 4.15v5.1')
  const cog = layers(ring(17.1, 16.8, 3.2), Array.from({ length: 6 }, (_, i) => transform(path('M17.1 13.6v-1.35'), 'rotate(' + i * 60 + ' 17.1 16.8)')).flat())
  const cube = path('M10.15 3.2Q12 2.15 13.85 3.2l5.55 3.15Q21 7.25 21 9.15v5.7q0 1.9-1.6 2.8l-5.55 3.15q-1.85 1.05-3.7 0L4.6 17.65Q3 16.75 3 14.85v-5.7q0-1.9 1.6-2.8ZM3.65 7.65 12 12.35l8.35-4.7M12 12.35v8.9')
  const tool = path('M14.2 14.5a6.25 6.25 0 0 0 7-8.1l-4 3.85-3.45-.75L13 6.05l3.65-3.5A6.25 6.25 0 0 0 9.1 10L3.5 15.6a3.42 3.42 0 0 0 4.85 4.85Z')
  const bulb = path('M9.2 17c0-2.6-4.2-3.85-4.2-8a7 7 0 0 1 14 0c0 4.15-4.2 5.4-4.2 8ZM9.9 20.65q2.1.85 4.2 0')
  const hammer = transform(layers(rect(6, 6, 12, 8, 1.9), path('M6 5v10M18 5v10M12 14v9.1')), 'rotate(40 12 10)')
  const halfDial = layers(path('M12 2.6a9.4 9.4 0 0 1 0 18.8M12 6.75v3.4M12 13.85v2.8'), ring(12, 12, 1.85))
  const glass = opposite(path('M7.7 3h8.6q3.25 0 2.35 3.3Q17.6 10 12 12 6.4 10 5.35 6.3 4.45 3 7.7 3Z'))
  const waitBody = path('M8.25 21H6.8q-2.6 0-2.4-2.5Q4.65 14.25 11 11.35 17.25 8.5 17.5 5.5 17.7 3 15.1 3H6.8Q4.2 3 4.4 5.5 4.7 8.85 11 11.35')
  const dashed = (n: number) => Array.from({ length: n }, (_, i) => turn(path('M12 3A9 9 0 0 1 ' + (12 + 9 * Math.sin(3.02 / n)).toFixed(3) + ' ' + (12 - 9 * Math.cos(3.02 / n)).toFixed(3)), i * 360 / n)).flat()
  const softSquare = rect(3.35, 3.35, 17.3, 17.3, 5)
  const promptMark = path('M4.1 6.4 9.25 11q1.1 1 0 2L4.1 17.6M12.7 17.6h7.55')
  const consoleFrame = path('M2.75 12C2.75 5.1 4.2 4 12 4s9.25 1.1 9.25 8-1.45 8-9.25 8-9.25-1.1-9.25-8Z')
  const smallPrompt = path('M7.2 9.15l2.35 2q1 .85 0 1.7l-2.35 2M13.8 15h3')
  const fork = layers(ring(5.4, 5.35, 2.7), ring(18.6, 5.35, 2.7), ring(12, 18.65, 2.7), path('M5.4 8q0 4 4 4h5.2q4 0 4-4M12 12v4'))
  const beetle = rect(6.1, 7.5, 11.8, 13.5, 5.8)
  const legs = path('M6.7 10q-2.7 0-3.5-2.5M17.3 10q2.7 0 3.5-2.5M2.8 14H6m12 0h3.2M6.7 18q-2.7 0-3.5 2.2M17.3 18q2.7 0 3.5 2.2M12 13v7.5')
  const trail = layers(ring(5.25, 5.1, 2.3), ring(18.75, 18.9, 2.3), path('M7.75 5.1h8.95a3.45 3.45 0 1 1 0 6.9H7.3a3.45 3.45 0 0 0 0 6.9h8.95'))
  const docBody = path('M4 9q0-6 5.5-6H12q2.4 0 4 1.6l2.4 2.4Q20 8.6 20 11v4.2q0 5.8-5.6 5.8H9.6Q4 21 4 15.2Z')
  const fold = path('M13 3.35V6q0 3.5 3.5 3.5h3')
  const paperCut = path('M8.2 20.95Q4 20.5 4 15V9q0-6 5.5-6H12q2.45 0 4 1.6L18.4 7Q19.65 8.25 19.9 10')
  const paperTop = path('M7.85 20.9Q4 20.4 4 15V9q0-6 5.5-6H12q2.45 0 4 1.6L19.2 8')
  const foldMini = path('M13 3.2V6q0 2.65 2.65 2.65h3.7')
  const note = path('M8.3 12.65h7.4M8.3 16.5h4.25')
  const codeMark = path('M11 12.2 8.35 14.7 11 17.2M14.4 12.2l2.65 2.5-2.65 2.5')
  const timeBadge = layers(ring(16.3, 16.65, 5.05), path('M16.3 14.3v2.4l1.65.9'))
  const removeMark = path('M13 13.35l7 7M20 13.35l-7 7')
  const compare = path('M2.6 12q0-8.15 6.45-8.15h5.9q6.45 0 6.45 8.15t-6.45 8.15h-5.9Q2.6 20.15 2.6 12Z')
  const signPair = path('M5.6 12h3.5M14.9 12h3.5M16.65 10.25v3.5')
  const twinPane = layers(rect(2.75, 4.1, 7.1, 15.8, 2.6), rect(14.15, 4.1, 7.1, 15.8, 2.6))
  const badgeChat = badge(chat, .85, .65, .53, 1.88)
  const restorePage = path('M6 14.25v2.2q0 4.75 4.8 4.75h5.45q4.8 0 4.8-4.75v-6.2q0-1.65-1.45-3.1L16.9 4.4q-1.05-1.05-2.3-1.05')
  const undoPath = path('M8.1 4.65 3.65 9q-.8.8 0 1.6l4.45 4.35M3.6 9.8h11.3q5.95 0 5.95 5.15t-5.95 5.15H12')
  const world = layers(ring(), path('M3.3 12h17.4'))
  const meridian = path('M12 3c-5.1 3.7-5.1 14.3 0 18 5.1-3.7 5.1-14.3 0-18Z')
  const needle = path('M15.95 8.05 14 14l-5.95 1.95L10 10Z')
  const outLink = path('M10.6 4H9Q3.5 4 3.5 9.5v5.75q0 5.25 5.25 5.25h5.75q5.5 0 5.5-5.5v-1.6M10.4 13.6 20.6 3.4M14.3 3.25h4.8q1.65 0 1.65 1.65v4.8')
  const focusPane = layers(rect(9.45, 2.95, 11.65, 11.65, 3.5), path('M5.75 9.5q-2.85.45-2.85 4.1v3.25q0 4.2 4.2 4.2h3.25q3.65 0 4.1-2.85'))
  const corner = path('M3 8.5V7q0-4 4-4h1.5')
  const viewFinder = layers(corner, flip(corner), turn(corner, 180), turn(corner, 270))
  const cursor = path('M4 5.95Q3.1 3 6.05 4l13.9 5.3q2.5 1 .05 2.1l-5.35 2.25q-.8.3-1.1 1.1l-2.2 5.25q-1.15 2.55-2.15 0Z')
  const press = path('M10 11.65Q9 9 11.65 10l9.1 3.35q1.65.65-.05 1.45l-3.85 1.75-.35.35-1.75 3.85q-.8 1.65-1.45-.05Z')
  const lensMinus = layers(lens, path('M7.45 10.5h6.1'))
  const play = path('M5.8 6.35c0-3 1.85-3.95 4.4-2.55l9.05 5.4q4.4 2.8 0 5.6l-9.05 5.4c-2.55 1.4-4.4.45-4.4-2.55Z')
  const speaker = path('M2.75 12q0-4.15 2.6-4.15h1.3q1 0 1.85-.85l2.9-2.7q2.1-1.9 2.1 1.15v13.1q0 3.05-2.1 1.15L8.5 17q-.85-.85-1.85-.85h-1.3Q2.75 16.15 2.75 12Z')
  const notes = layers(ring(6.3, 18.1, 3.05), ring(17.1, 16.2, 3.05), path('M9.35 18V7.9q0-2.4 2.4-2.95l6.05-1.4q2.35-.6 2.35 1.9V16.2'))
  const cam = path('M2.65 12.5q0-5.2 3.75-5.7 1.15-.15 1.65-1.5Q8.75 3.5 11 3.5h2q2.25 0 2.95 1.8.5 1.35 1.65 1.5 3.75.5 3.75 5.7v2.3q0 5.7-5.65 5.7H8.3q-5.65 0-5.65-5.7Z')
  const printer = layers(path('M6.5 8V5.35q0-2.35 2.35-2.35h6.3q2.35 0 2.35 2.35V8M6.25 17.35q-3.6-.15-3.6-3.6v-2.1q0-3.45 3.9-3.45h10.9q3.9 0 3.9 3.45v2.1q0 3.45-3.6 3.6'), rect(6.6, 14.6, 10.8, 6.4, 1.8))
  const tray = path('M3.4 13.7v1.85q0 4.35 4.5 4.35h8.2q4.5 0 4.5-4.35V13.7')
  const transfer = path('M12 2.95v11.1M7.9 10.15l3.4 3.5q.7.7 1.4 0l3.4-3.5')
  const cloud = path('M6.4 18.25a4.85 4.85 0 0 1-.8-9.45 6.65 6.65 0 0 1 12.9-.1 4.85 4.85 0 0 1-.9 9.55')
  const bar = path('M5 19.85h14')
  const brush = path('M8.45 13.1C10 10 15.35 4.75 18.7 3.15q3.25-1.55 2 1.9c-1.35 3.65-6.6 9.1-9.7 10.7')
  const bristle = path('M3 20.15C5.2 18.6 3.55 13 8 13a3.3 3.3 0 0 1 3.35 3.35c0 4.15-4.35 5.2-8.35 3.8Z')
  const paint = path('M12 3C6.6 3 2.75 6.9 2.75 12.2 2.75 17.3 6.8 21 11.35 21c2.1 0 2.9-1.2 2.15-2.9-1.2-2.75.55-4.2 3-4.2h.9c2.6 0 3.85-1.3 3.85-3.35C21.25 6.6 17.3 3 12 3Z')
  const slider = layers(ring(8.5, 7.6, 2.8), path('M3 7.6h2.65M11.4 7.6H21'))
  const rays = Array.from({ length: 8 }, (_, i) => turn(path('M12 2.35v2'), 45 * i)).flat()
  const keys = rect(2.5, 4.8, 19, 14.4, 4.5)
  const palm = path('M7.55 12.45V6.3a1.72 1.72 0 0 1 3.44 0v3.35-5.3a1.72 1.72 0 0 1 3.44 0v5.3-4a1.72 1.72 0 0 1 3.44 0v5.3-2.5a1.62 1.62 0 0 1 3.24 0v4.8q0 8-7.45 8c-3.25 0-5.25-1.35-7-3.65l-3.4-4.5c-1.55-2.2.75-4.15 2.55-2.4Z')
  const palm16 = path('M7.55 12.5V6.7q0-2.1 1.75-2.1t1.75 2.1v2.8-5q0-2 1.7-2t1.7 2v5-3.85q0-1.95 1.75-1.95t1.75 1.95V11 8.6q0-1.8 1.65-1.8t1.65 1.8v4.65q0 8-7.45 8c-3.25 0-5.25-1.35-7-3.65l-3.4-4.5c-1.55-2.2.75-4.15 2.55-2.4Z')
  const dome = path('M12 3c-3.9 0-6.2 2.55-6.35 6.65-.15 4.05-2.1 4.1-2.1 6.1q0 1.7 8.45 1.7t8.45-1.7c0-2-1.95-2.05-2.1-6.1C18.2 5.55 15.9 3 12 3Z')
  const bell = layers(dome, path('M10.05 20.5q1.95 1.4 3.9 0'))
  const keyShape = path('M9.9 10.6a5.75 5.75 0 1 1 3.5 3.5L11 16.5H8.5V19L6.7 20.8H3.2v-3.5Z')
  const lockBox = rect(3.25, 3.25, 17.5, 17.5, 5.75)
  const lid = path('M2.5 12C2.5 10 6.25 4.8 12 4.8S21.5 10 21.5 12 17.75 19.2 12 19.2 2.5 14 2.5 12Z')
  const closedEye = path('M3.25 8.7q8.75 10 17.5 0')
  const shield = path('M12 3c2.5 0 3.7 1.7 7.1 2.55q1.4.35 1.4 2.8c0 6.65-3.2 10.5-7.45 12.45q-1.05.5-2.1 0C6.7 18.85 3.5 15 3.5 8.35q0-2.45 1.4-2.8C8.3 4.7 9.5 3 12 3ZM8.65 11.55l2 2.05q.65.65 1.3 0l3.85-4')
  const tinyShield = path('M16 11.6q2.25 1.15 4.55 1.65c.5 4.25-1.6 6.75-4.55 8.1-2.95-1.35-5.05-3.85-4.55-8.1Q13.75 12.75 16 11.6Z')
  const largeStar = path('M9.6 6.6Q10.95 12.65 17 14 10.95 15.35 9.6 21.4 8.25 15.35 2.2 14 8.25 12.65 9.6 6.6Z')
  const socket = path('M5.35 9.3q0-1.3 1.45-1.3h10.4q1.45 0 1.45 1.3v1.5q0 6.7-6.65 6.7t-6.65-6.7ZM8.8 3v4.85M15.2 3v4.85M12 17.55V21')
  const spark = path('M18.65 11.8l-4.8 5.65h6.8l-3.6 4.05')
  const halves = layers(opposite(layers(path('M12 .65v4'), path('M6 12V9.8Q6 4.65 11 4.65h2q5 0 5 5.15V12'))), path('M4.45 12h15.1'))
  const tile = path('M5.25 10.15V8.5q0-3.1 3.1-3.1H10a2.95 2.95 0 1 1 5.9 0h1.6q3.1 0 3.1 3.1v1.65a2.95 2.95 0 0 0 0 5.9v1.5q0 3.1-3.1 3.1H8.35q-3.1 0-3.1-3.1v-1.5a2.95 2.95 0 1 1 0-5.9Z')
  const nodes = layers(ring(12, 5.65, 2.85), ring(5.55, 18.05, 2.85), ring(18.45, 18.05, 2.85))
  const trend = path('M3.3 12.2 8.75 7q1-.95 1.95 0l2.85 2.9q.95.95 1.9 0L20.8 4.5')
  const board = layers(rect(3, 3.65, 18, 12.6, 3.8), path('M12 16.25 7 21M12 16.25 17 21'))
  const searchBadge = layers(ring(15.75, 15.5, 4.1), path('M19 18.75l2.5 2.5'))
  const sharedImage = glyph(photo, layers(rect(2.25, 3, 19.5, 18, 5), path('M3 16.75 6.6 14q1.8-1.45 3.85.75l1.05.95Q15.85 9.15 21.45 14'), dot(8.3, 8.62, 1.65)), 1.95)
  const sharedCircleAlert = glyph(layers(ring(), path('M12 7.35v5.25'), dot(12, 16.35, 1.26)))
  const sharedCircleCheck = glyph(layers(ring(), path('m8 12.3 2.1 2.1q.7.7 1.4 0l4.7-4.8')))
  const sharedLoaderCircle = glyph(path('M21 12a9 9 0 1 1-9-9'), undefined, 2.25)
  const sharedPin = glyph(pin)
  const sharedSkills = glyph(layers(largeStar, shine(18.1, 5.95, .7)), layers(largeStar, shine(18.1, 5.95, .61)), 2.04)
  const sharedTools = glyph(layers(tool, dot(6.05, 18.05, 1.05)), tool, 1.96)
  const sharedDiscuss = glyph(double, undefined, 1.97)
  const sharedFileSearch = glyph(layers(paperCut, foldMini, searchBadge), layers(paperTop, searchBadge), 1.88)
  const sharedNetwork = glyph(layers(nodes, path('M12 8.5V12M5.55 15.15q0-3.15 3.2-3.15h6.5q3.2 0 3.2 3.15')), layers(nodes, path('M12 8.5v2.1M6.4 15.1q0-4.05 5.6-4.05t5.6 4.05')), 1.95)
  const sharedDownload = glyph(layers(tray, transfer))
  const sharedLinkSimple = glyph(opposite(path('M12.85 5.8 14.1 4.55a4.3 4.3 0 0 1 6.08 6.08l-3.6 3.6a4.3 4.3 0 0 1-6.08 0')), undefined, 2.1)
  const sharedFolderTree = glyph(layers(rect(3, 3.2, 7, 5.9, 2), rect(13, 14.9, 8, 5.9, 2), path('M6.5 9.25v4.6q0 4 4 4h2.4M14.5 6.2H21')), layers(rect(3, 3.2, 7, 5.9, 2), rect(13, 14.9, 8, 5.9, 2), path('M6.5 9.25v4.6q0 4 4 4h2.4')), 2)
  const sharedChatAdd = glyph(layers(chat, path('M8.4 11.6h7.2M12 8v7.2')))
  const sharedTextAlignCenter = glyph(layers(chat, path('M7.8 9.5h8.4M9.7 13.75h4.6')))
  const sharedAttachFile = glyph(path('M20.6 11.25 13 18.85a6 6 0 0 1-8.5-8.5l6.7-6.7a4.05 4.05 0 0 1 5.75 5.75l-6.85 6.85a2 2 0 0 1-2.85-2.85l6-6'), path('M20.65 11.75 13 19.4a6.15 6.15 0 0 1-8.7-8.7l6.8-6.8a3.95 3.95 0 0 1 5.6 5.6L10 16.2a1.8 1.8 0 0 1-2.55-2.55L13 8.1'), 1.9)
  const textPage = layers(docBody, foldMini)
  const compactTextPage = layers(docBody, fold)
  const readCheck = path('M8.55 14.75l1.8 1.8q.63.63 1.26-.02l3.84-3.89')
  const sharedFileText = glyph(layers(textPage, note), layers(compactTextPage, path('M8.5 14.8h6.7')), 1.93)
  const sharedCircleX = glyph(layers(ring(), path('M9.15 9.15 14.85 14.85M14.85 9.15 9.15 14.85')))

  return {

    // 主导航与搜索
    Home: glyph(layers(home, path('M9.85 15.9Q12 17 14.15 15.9')), layers(home, path('M10 15.75h4'))),
    Discuss: sharedDiscuss,
    CalendarCheck: glyph(layers(rect(3.5, 4.5, 17, 16.5, 4.5), path('M8.5 3v3M15.5 3v3M8.4 13.2l1.9 1.9q.7.7 1.4 0l4-4.1'))),
    Settings: glyph(layers(path('M9.4 4.4c.95-2.8 4.25-2.8 5.2 0q.65 1.85 2.6 1.5c2.95-.55 4.6 2.3 2.6 4.5q-1.35 1.6 0 3.2c2 2.2.35 5.05-2.6 4.5q-1.95-.35-2.6 1.5c-.95 2.8-4.25 2.8-5.2 0q-.65-1.85-2.6-1.5c-2.95.55-4.6-2.3-2.6-4.5q1.35-1.6 0-3.2c-2-2.2-.35-5.05 2.6-4.5q1.95.35 2.6-1.5Z'), ring(12, 12, 3.1)), undefined, 1.98),
    Search: glyph(layers(lens, path('M7 10.25Q7.35 8 9.35 7.25')), lens),
    SearchX: glyph(layers(lens, path('M8.4 8.4l4.2 4.2M12.6 8.4l-4.2 4.2')), undefined, 2),
    ListFilter: glyph(path('M3.35 6.7h17.3M6.4 12.45h11.2M9.7 18.2h4.6'), undefined, 2.25),
    Layers: glyph(layers(stack, path('M3.5 13.7l6.7 3.4q1.8.9 3.6 0l6.7-3.4M3.5 17.7l6.7 3.4q1.8.9 3.6 0l6.7-3.4')), layers(stack, path('M3.5 15.6l6.7 3.55q1.8 1 3.6 0l6.7-3.55')), 1.95),

    // 项目与归档
    Folder: glyph(layers(folder, path('M14.75 11.7h2.4')), folder),
    FolderOpen: glyph(layers(folderBack, path('M3.6 17.25 5.5 13q1-2.2 4.1-2.2H18q4.7 0 3.1 4.5l-.65 1.85q-1.05 3-5.15 3H8q-3.5 0-4.4-2.9Z')), undefined, 2),
    FolderPlus: glyph(layers(folderCut, path('M17.4 13.2v7.5M13.65 16.95h7.5'))),
    FolderX: glyph(layers(folderCut, removeMark)),
    FolderInput: glyph(layers(folderCut, path('M21.5 16.9H13m3.3-3.5-2.85 2.8q-.7.7 0 1.4l2.85 2.8'))),
    FolderSearch: glyph(layers(folderCut, ring(16.4, 16, 3.5), path('m19 18.6 2.6 2.6')), undefined, 1.98),
    FolderTree: sharedFolderTree,
    Archive: glyph(layers(rect(2.75, 3.75, 18.5, 5.75, 2.6), path('M4.6 9.5C4.6 19.5 5.3 20.6 12 20.6s7.4-1.1 7.4-11.1M10 13.8q2 .9 4 0'))),
    ArchiveRestore: glyph(path('M4.5 13.25c0 6 1.65 7.5 7.5 7.5s7.5-1.5 7.5-7.5M6 5H5a2.4 2.4 0 0 0 0 4.8h1.5M18 5h1a2.4 2.4 0 0 1 0 4.8h-1.5M12 15V3.5M8.8 6.3l2.3-2.4q.9-.95 1.8 0l2.3 2.4'), path('M5.5 5.5h-1q-2 0-2 2.25T4.5 10v5q0 5.5 5.5 5.5h4q5.5 0 5.5-5.5v-5q2 0 2-2.25t-2-2.25h-1M12 15V3.5M8.65 7 12 3.5 15.35 7')),

    // 会话与讨论
    Chat01: glyph(layers(chat, talk)),
    ChatAdd: sharedChatAdd,
    MessageSquare: glyph(chat),
    MessageSquarePlus: glyph(layers(slot, path('M17.8 2.45v7.3M14.15 6.1h7.3'))),
    MessageSquareDashed: glyph(layers(slot, dot(17.9, 5.9, 3.3))),
    MessageMultiple: glyph(layers(double, path('M7.25 9.85h4.6')), undefined, 1.95),
    SideChat: glyph(layers(slot, shine(17.6, 6.45, .87)), undefined, 2),
    Bookmark: glyph(path('M10.55 4.05q1.45-2.95 2.9 0l1.75 3.6 4.05.6q3.2.5.95 2.8l-2.95 2.85.7 4.05q.55 3.2-2.3 1.7L12 17.75l-3.65 1.9q-2.85 1.5-2.3-1.7l.7-4.05-2.95-2.85q-2.25-2.3.95-2.8l4.05-.6Z')),

    // 面板与窗口
    PanelLeftOpen: glyph(open, miniOpen, 1.95),
    PanelLeftClose: glyph(close, miniClose, 1.95),
    PanelRightOpen: glyph(flip(open), flip(miniOpen), 1.95),
    PanelRightClose: glyph(flip(close), flip(miniClose), 1.95),
    ArrowsOutLineHorizontal: glyph(pair(path('M9 12H3M6.75 7.8l-3.5 3.5q-.7.7 0 1.4l3.5 3.5'))),
    ArrowsInLineHorizontal: glyph(pair(path('M2.65 12h6.7M5.5 7.8 9 11.3q.7.7 0 1.4l-3.5 3.5'))),
    Maximize2: glyph(opposite(path('m14 10 6.2-6.2M13.9 3.7h4.6q1.8 0 1.8 1.8v4.6'))),
    Minimize2: glyph(opposite(path('m20.4 3.6-6.5 6.5M13.8 3.8v4.6q0 1.8 1.8 1.8h4.6'))),

    // 方向与层级
    ArrowLeft: glyph(turn(arrow, -90)),
    ArrowRight: glyph(turn(arrow, 90)),
    ArrowUp: glyph(turn(arrow, 0)),
    ArrowDown: glyph(turn(arrow, 180)),
    ChevronLeft: glyph(turn(chev, -90), undefined, 2.3),
    ChevronRight: glyph(turn(chev, 90), undefined, 2.3),
    ChevronUp: glyph(turn(chev, 0), undefined, 2.3),
    ChevronDown: glyph(turn(chev, 180), undefined, 2.3),

    // 排序与菜单
    ArrowDownWideNarrow: glyph(layers(sortLines, sortDown)),
    ArrowUpNarrowWide: glyph(layers(sortLines, transform(sortDown, 'translate(0 24) scale(1 -1)'))),
    ChevronsDownUp: glyph(opposite(path('M7.3 4.6 11 8.2q1 1 2 0l3.7-3.6'))),
    ChevronsUpDown: glyph(opposite(path('M7.3 8.4 11 4.8q1-1 2 0l3.7 3.6'))),
    MoreHorizontal: glyph(dots),
    MoreVertical: glyph(turn(dots, 90)),
    Plus: glyph(path('M4.8 12h14.4M12 4.8v14.4'), undefined, 2.25),
    Minus: glyph(minus, undefined, 2.25),

    // 会话操作
    Pin: sharedPin,
    PinOff: glyph(path('M9.75 3q.35-.25 1.15-.25h2.7q1.8 0 1.9 1.65l.4 4.45q.1 1.25 1.25 2.1 1.4 1.1 1.9 2.25M7.7 9.7q-.1.6-1.25 1.55Q4.85 12.4 4.85 14q0 1.55 2.1 1.55h6.65M12 15.7V21M3.3 3.3l17.4 17.4'), undefined, 2),
    PinLocation: glyph(turn(pin, 42)),
    Copy: glyph(layers(rect(7.75, 7.75, 13.25, 13.25, 4.3), path('M4.25 15.2Q3 14.15 3 11.6V8q0-5 5-5h3.6q2.55 0 3.6 1.25'))),
    CopyMarkdown: glyph(layers(rect(2.8, 3, 18.4, 18, 4.5), pair(path('M9.95 9 7 12l2.95 3')))),
    Pencil: glyph(path('M4 15.6q.15-1 1.15-2L15 3.75A3.71 3.71 0 0 1 20.25 9L10.4 18.85q-1 1-2 1.15l-4.25.8q-1.2.2-1-1ZM13.15 5.6q1.4 3.8 5.25 5.25')),
    Trash2: glyph(layers(bin, path('M10 11.5l.2 4.35M14 11.5l-.2 4.35')), layers(bin, path('M12 11.5v4.35'))),
    Rewind: glyph(path('M3 8.8 9.75 3.25q1.45-1.2 1.45.7V7c7.5 0 10 5.1 10 13.55-1.95-4.6-5.05-7.95-10-7.95v3.05q0 1.9-1.45.7L3 10.8q-1.2-1 0-2Z'), undefined, 2),
    RefreshCw: glyph(opposite(path('M20.5 4.6v3.2q0 1.8-1.8 1.8h-3.2M20 9A8.5 8.5 0 0 0 4 9'))),

    // 反馈与状态
    Check: glyph(path('M4.2 12.25 9 16.9q.8.8 1.6-.05l9.2-10.5'), undefined, 2.3),
    X: glyph(path('M5.9 5.9 18.1 18.1M18.1 5.9 5.9 18.1'), undefined, 2.25),
    Info: glyph(layers(ring(), path('M12 11.6v4.8'), dot(12, 7.7, 1.3))),
    LoaderCircle: sharedLoaderCircle,
    CircleCheck: sharedCircleCheck,
    CircleX: sharedCircleX,
    Ban: glyph(layers(ring(), path('m5.8 5.8 12.4 12.4'))),
    AlertTriangle: glyph(layers(path('M9.3 4.85q2.7-4.85 5.4 0l6.05 10.7Q23.05 20 18.35 20H5.65q-4.7 0-2.4-4.1ZM12 8.65v3.2'), dot(12, 15.6, 1.18)), undefined, 2),

    // 对话与附件
    AttachFile: sharedAttachFile,
    LinkSimple: sharedLinkSimple,
    Image: sharedImage,
    ImageIcon: sharedImage,
    ImagePlus: glyph(layers(picCut, dot(8.3, 8.4, 1.55), path('M18.4 2.5v6.7M15.05 5.85h6.7')), layers(picCut, path('M18.4 2.5v6.7M15.05 5.85h6.7')), 1.98),
    Send: glyph(path('M17.85 3.45C21 2.3 21.7 3 20.55 6.15L15.6 19.3q-1.4 3.85-3.15.1l-2.7-5.15-5.15-2.7q-3.75-1.75.1-3.15ZM9.85 14.15l5.25-5.25')),
    MessageIncoming: glyph(layers(chat, inArrow)),
    MessageOutgoing: glyph(layers(chat, transform(inArrow, 'translate(0 23.2) scale(1 -1)'))),
    ThumbsUp: glyph(like, undefined, 1.96),
    ThumbsDown: glyph(transform(like, 'translate(0 24) scale(1 -1)'), undefined, 1.96),
    TextAlignCenter: sharedTextAlignCenter,

    // 写作与编辑
    User: glyph(layers(person, path('M3.9 20.5q.75-5.25 8.1-5.25t8.1 5.25'))),
    UserEdit: glyph(layers(person, path('M3.75 20.45q.65-5.55 7.95-5.55'), writeMark), undefined, 1.95),
    PencilLine: glyph(path('M4.3 15.1 15.7 3.7a3.2 3.2 0 0 1 4.55 4.55L8.85 19.65l-4.65.95q-1 .2-.8-.8ZM13.7 5.7l4.55 4.55M13.5 20.6H21'), path('M4.3 15.1 15.7 3.7a3.2 3.2 0 0 1 4.55 4.55L8.85 19.65l-4.65.95q-1 .2-.8-.8ZM14 20.6H21')),
    Edit02: glyph(layers(pageEdit, editPen), undefined, 1.98),
    QuillWrite: glyph(path('M6.15 17.85Q4.5 6.35 19.45 3q2-.4 1.55 1.65l-1.15 5.2-5.25 2.85h3.55q-2.85 6.35-12 5.15ZM3 21l9-9'), path('M6.25 17.75Q4.3 6.5 19.55 3q1.95-.4 1.5 1.55Q17.85 19.4 6.25 17.75ZM3 21l9.5-9.5'), 1.98),
    NotebookPen: glyph(layers(book, path('M10.3 8.55h4.1'), writeMark), layers(book, writeMark), 1.92),
    Sparkles: glyph(layers(shine(10.1, 13.35, 1.55), path('M18.7 2.6v5.8M15.8 5.5h5.8'), dot(19.1, 17.9, 1.35)), layers(shine(10.1, 13.35, 1.55), path('M18.7 2.6v5.8M15.8 5.5h5.8'))),
    Undo2: glyph(path('M8.1 4.45 3.7 8.8q-.85.85 0 1.7l4.4 4.35M3.6 9.65H14q6.75 0 6.75 5.8v3.95')),

    // 工具与智能体
    Bot: glyph(layers(head, dot(12, 3, 1.65)), head),
    Subagent: glyph(layers(ring(12, 5.5, 2.9), ring(5.5, 18, 2.9), ring(18.5, 18, 2.9), path('M12 8.4v3.35M5.5 15.1q0-3.35 3.4-3.35h6.2q3.4 0 3.4 3.35')), undefined, 1.96),
    Brain: glyph(layers(hemi, flip(hemi), path('M12 6v12')), layers(hemi16, flip(hemi16), path('M12 6v12')), 1.95),
    Columns3Cog: glyph(layers(columns, cog), layers(columns, ring(17.1, 16.8, 3.7), dot(17.1, 16.8, 1.1)), 1.88),
    Codesandbox: glyph(layers(cube, path('M8.3 4.45 12 6.5l3.7-2.05')), cube, 1.92),
    Tools: sharedTools,
    SearchCode: glyph(layers(ring(10.6, 10.6, 7.8), path('M16.35 16.35 21 21M9.15 8.2 6.8 10.6 9.15 13M12.05 8.2l2.35 2.4-2.35 2.4')), layers(ring(10.6, 10.6, 7.8), path('M16.35 16.35 21 21M12 7.5l-2.8 6.2')), 1.91),
    BookOpenCheck: glyph(layers(textPage, readCheck), layers(compactTextPage, readCheck), 1.93),
    Lightbulb: glyph(layers(bulb, path('M9.35 9.1 12 11.5l2.65-2.4M12 11.5v5.25')), layers(bulb, path('M9.35 9.1 12 11.5l2.65-2.4')), 2),
    Gavel: glyph(layers(hammer, path('M12.5 20.75H21')), undefined, 2.05),

    // 计划与执行
    Target: glyph(layers(ring(), ring(12, 12, 4.85), dot(12, 12, 1.36)), layers(ring(), dot(12, 12, 3.35)), 1.95),
    ListChecks: glyph(path('M3 6.4l1.65 1.7q.55.55 1.1 0l3.1-3.35M3 15.9l1.65 1.7q.55.55 1.1 0l3.1-3.35M12.6 6.45H21M12.6 15.95H21')),
    ListTodo: glyph(layers(rect(3, 4, 6, 6, 1.8), rect(3, 14, 6, 6, 1.8), path('M12.75 7h8.5M12.75 17h8.5')), undefined, 1.93),
    CheckSquareOffset: glyph(path('M12.65 3H9q-6 0-6 6v6q0 6 6 6h6q6 0 6-6v-3M8.1 10.95l3.1 3.05q.8.8 1.6 0l8-9.05')),
    Clock: glyph(layers(ring(), path('M12 7v4.4q0 1 .9 1.5l2.55 1.45'))),
    Timer: glyph(layers(halfDial, path('M8.5 3.28l-.72.32M5.65 5.07l-.6.62M3.6 7.8l-.35.83M2.61 11.55v.9M3.25 15.37l.35.83M5.05 18.31l.6.62M7.78 20.4l.72.32')), layers(path('M12 2.6a9.4 9.4 0 0 1 0 18.8M12 6.9v9.6M7.8 3.6l-.95.54M4.25 6.7l-.6 1M2.62 11.4v1.2M3.65 16.3l.6 1M6.85 19.86l.95.54'), dot(12, 12, 1.95)), 1.98),
    HourglassCog: glyph(layers(waitBody, cog), glass, 1.9),
    History: glyph(layers(path('M4.4 7.6A8.8 8.8 0 1 1 4.4 16.4M12 7.2V12l3.25 2.4'), dot(3.2, 12, 1.4))),

    // 操作与状态
    Circle: glyph(ring()),
    CircleAlert: sharedCircleAlert,
    AlertCircle: sharedCircleAlert,
    CheckCircle2: sharedCircleCheck,
    Loader2: sharedLoaderCircle,
    CircleDashed: glyph(dashed(8), dashed(6)),
    CircleHelp: glyph(layers(ring(), path('M9.4 9.25c.45-3.35 5.3-3.1 5.3-.15 0 2-2.7 2.05-2.7 4.05'), dot(12, 16.75, 1.2)), undefined, 1.98),
    Square: glyph(softSquare),
    SquareDot: glyph(layers(softSquare, dot(12, 12, 2.65))),
    SquarePlus: glyph(layers(softSquare, path('M8.4 12h7.2M12 8.4v7.2'))),
    XSquare: glyph(layers(softSquare, path('m9 9 6 6m0-6-6 6'))),
    ArrowUpRight: glyph(path('M5.45 18.55 18.3 5.7M7.8 5.5h8.55q2.15 0 2.15 2.15v8.55')),
    ArrowBigRightDash: glyph(path('M7.2 9.05h5V5.8q0-1.8 1.45-.6l6.85 5.65q1.4 1.15 0 2.3l-6.85 5.65q-1.45 1.2-1.45-.6v-3.25h-5ZM2.7 9.05v5.9'), path('M7 12h14M14.7 5.7l5.6 5.6q.7.7 0 1.4l-5.6 5.6M2.8 9v6'), 2),

    // 工作区工具
    Terminal: glyph(promptMark, undefined, 2.2),
    SquareTerminal: glyph(layers(consoleFrame, smallPrompt), undefined, 1.99),
    CommandLine: glyph(path('M3.3 7.5l3.9 3.75q.8.75 0 1.5L3.3 16.5M10.1 6.3l5 4.95q.8.75 0 1.5l-5 4.95M15.2 18.2h6'), path('M3 8.65 6.35 12 3 15.35M9 6.8l4.6 4.45q.8.75 0 1.5L9 17.2M15.2 17.2H21'), 2.06),
    GitFork: glyph(fork, undefined, 2),
    Bug: glyph(layers(beetle, path('M9 7.8C9 3 15 3 15 7.8M8.2 3l1.75 2M15.8 3l-1.75 2'), legs), layers(beetle, path('M9 4q3-2.3 6 0'), legs), 1.93),
    Waypoints: glyph(trail, layers(dot(5.2, 5.1, 2.6), dot(18.8, 18.9, 2.6), path('M5.2 5.1h11.5a3.45 3.45 0 1 1 0 6.9H7.3a3.45 3.45 0 0 0 0 6.9h11.5')), 1.97),
    FileText: sharedFileText,
    FileCode2: glyph(layers(docBody, foldMini, codeMark), layers(docBody, path('M10 10.15 7 13.1l3 3M14 10.15l3 2.95-3 3')), 1.84),
    FileDiff: glyph(layers(docBody, foldMini, path('M9.6 10.9v4.4M7.4 13.1h4.4M12.55 17.2h4.1')), layers(docBody, path('M10 7.8v5.4M7.3 10.5h5.4M11.5 16.25h5.1')), 1.88),
    FileHistory: glyph(layers(paperCut, foldMini, timeBadge), layers(paperTop, timeBadge), 1.86),
    FileX: glyph(layers(paperCut, foldMini, removeMark), layers(paperTop, removeMark), 2),

    // 回溯与差异
    Diff: glyph(layers(compare, path('M12 4v16'), signPair), layers(compare, path('M5.35 12h4.05M14.15 12h4.55M16.45 9.7v4.6')), 1.87),
    DiffPlusMinus: glyph(path('M2.6 7.3h7.6M6.4 3.5v7.6M16.6 3.75 7.4 20.25M14 16.7h7.4'), undefined, 2.15),
    DiffSideBySide: glyph(twinPane, undefined, 2),
    DiffStacked: glyph(turn(twinPane, 90), undefined, 2),
    RestoreFiles: glyph(layers(docBody, foldMini, back(12.05, 13.65, .87)), layers(docBody, back(12, 12.65, 1.04)), 1.91),
    RestoreConversation: glyph(layers(chat, back(12, 11.1)), undefined, 2.03),
    RestoreFilesAndConversation: glyph(layers(badgeChat, restorePage, path('M15 3.55V6.6q0 2.25 2.25 2.25h3.35'), back(13.55, 14.8, .81)), layers(badgeChat, restorePage, back(13.55, 14.35, .86)), 1.9),
    LinkBackward: glyph(undoPath),
    LinkForward: glyph(flip(undoPath)),

    // 浏览与预览
    Globe: glyph(layers(world, meridian), layers(world, path('M12 3c-4.8 4-4.8 14 0 18 4.8-4 4.8-14 0-18Z')), 1.84),
    Globe2: glyph(layers(ring(), path('M10.3 3.25 11 6.1q.5 2.3-1.85 2.95L6 9.9l-2.95-.5M20.7 10.25l-3.2-.8q-2.05-.55-3.2 1.2l-1.6 2.5q-.8 1.35.65 2.1l2.3 1.1.6 3.45M3.4 14.2l3.7.85q2.15.55 2.15 2.7v2.7')), layers(ring(), path('M10 3.35l.85 3.1q.45 1.85-1.45 2.5l-3.3 1.1L3.45 10M20.7 10.5l-4.2-.85q-1.65-.25-2.5 1.15l-1.25 2.25q-.75 1.5.85 2.4l2.55 1.3.25 3')), 1.85),
    Compass: glyph(path('M19.1 3.9q1.75-.8 1 1.05L13.75 20q-.85 2-1.5-.1l-1.85-6.25L4 11.8q-2-.65-.1-1.5Z'), undefined, 2.05),
    Safari: glyph(layers(ring(), needle), undefined, 2),
    SquareArrowOutUpRight: glyph(layers(focusPane, dot(15.3, 8.8, 1.75)), focusPane, 1.98),
    ScanSearch: glyph(layers(viewFinder, ring(11.2, 11.2, 3.55), path('M13.9 13.9l2.8 2.8')), layers(viewFinder, ring(12, 12, 3.5)), 1.98),
    ScanText: glyph(layers(viewFinder, path('M8 8.25h8M8 12h8M8 15.75h4.8')), layers(viewFinder, path('M8 10h8M8 14h5.2')), 1.98),
    Selection: glyph(layers(viewFinder, path('M12 3h.05M12 21h.05M3 12v.05M21 12v.05')), viewFinder, 2.15),
    MousePointer2: glyph(cursor),
    MousePointerClick: glyph(layers(press, path('M3.85 3.85 6.2 6.2M10.8 2.4v3M2.4 10.8h3M17.65 4.15l-2 2M4.15 17.65l2-2')), layers(press, path('M3.65 3.65 6.05 6.05M11.3 2.5v3M2.5 11.3h3')), 2),
    ExternalLink: glyph(outLink),
    ZoomIn: glyph(layers(lensMinus, path('M10.5 7.45v6.1'))),
    ZoomOut: glyph(lensMinus),
    WrapText: glyph(path('M3.5 5.25h17M3.5 10.8h13.25q4.1 0 4.1 3.65t-4.1 3.65H12m2.4-2.75-2.35 2.25q-.5.5 0 1l2.35 2.25M3.5 18.1H7'), path('M3.5 5h17M3.5 10.8h13q4.2 0 4.2 3.65t-4.2 3.65H9m2.7-2.8L8.9 18.1l2.8 2.8'), 2),

    // 媒体与调试
    Play: glyph(play),
    Pause: glyph(path('M8.1 4.75v14.5M15.9 4.75v14.5'), undefined, 2.7),
    StepForward: glyph(path('M3.65 6.4q0-3.4 2.8-1.6l8.15 5.55q2.35 1.65 0 3.3L6.45 19.2q-2.8 1.8-2.8-1.6ZM20.5 4.7v14.6')),
    RotateCcw: glyph(path('M3.2 4.75v3.1q0 2 2 2h3.4M3.65 9.25A8.65 8.65 0 1 1 5 17.4')),
    Volume2: glyph(layers(speaker, path('M17.1 9.2q1.9 2.8 0 5.6M20 6.35q3.8 5.65 0 11.3')), layers(speaker, path('M18 7.6q3.55 4.4 0 8.8')), 1.86),
    VolumeX: glyph(layers(speaker, path('M17.4 9.8 21.65 14.2M21.65 9.8 17.4 14.2')), undefined, 1.9),
    MusicNote: glyph(layers(notes, path('M9.35 10.2l10.8-2.5')), notes, 1.94),
    Camera: glyph(layers(cam, ring(12, 13, 3.5), dot(17.75, 10, 1)), layers(cam, ring(12, 13, 3.6)), 2),
    Printer: glyph(layers(printer, dot(17.5, 11.4, 1)), printer, 1.94),
    Monitor: glyph(layers(rect(2.7, 3.65, 18.6, 13, 3.85), path('M12 16.75v3.7M8 20.5h8'))),
    Smartphone: glyph(layers(rect(6, 2.6, 12, 18.8, 3.9), path('M10.65 17.75h2.7'))),

    // 传输与排序
    Download: sharedDownload,
    Upload: glyph(layers(tray, transform(transfer, 'translate(0 17.35) scale(1 -1)'))),
    CloudDownload: glyph(layers(cloud, path('M12 11v10m-3.05-3.2 2.5 2.55q.55.6 1.1 0l2.5-2.55')), layers(cloud, path('M12 12v8.55M9 18l3 3 3-3')), 1.95),
    ArrowDownToLine: glyph(layers(bar, transfer)),
    ArrowUpFromLine: glyph(layers(bar, transform(transfer, 'translate(0 17.35) scale(1 -1)'))),
    ArrowDownUp: glyph(opposite(path('M7.25 4v16M3.5 16.25l3.05 3.05q.7.7 1.4 0L11 16.25'))),

    // 样式与偏好
    Appearance: glyph(layers(brush, bristle), undefined, 2.04),
    Palette: glyph(layers(paint, dot(7.1, 13.6), dot(8.45, 8.85), dot(13, 7.2), dot(17.1, 9.6)), layers(paint, dot(7, 12.65, 1.5), dot(10.1, 7.9, 1.5), dot(16, 8.65, 1.5)), 2.02),
    Settings2: glyph(opposite(slider)),
    Sun: glyph(layers(ring(12, 12, 4.45), rays), layers(ring(12, 12, 4.15), rays)),
    Moon: glyph(path('M10.1 4.25c-1.55 6.2 3.55 11.2 9.55 9.6q2-.5 1.2 1.4A9.15 9.15 0 1 1 8.75 3.1Q10.6 2.25 10.1 4.25Z')),
    Keyboard: glyph(layers(keys, [6.7, 10.25, 13.8, 17.35].map(x => dot(x, 9.2, 1.12)).flat(), dot(6.7, 13.1, 1.12), dot(17.35, 13.1, 1.12), path('M9.8 14.35h4.4')), layers(keys, dot(7.2, 10), dot(12, 10), dot(16.8, 10), path('M9 14.4h6')), 1.98),
    LicensePin: sharedPin,
    Hand: glyph(palm, palm16, 1.87),
    Bell: glyph(bell),
    Notifications: glyph(layers(bell, pair(path('M2.35 7.85Q2.6 5.3 4.4 3.5'))), layers(bell, pair(path('M2.3 7.3Q2.65 5 4.1 3.6'))), 1.92),

    // 访问与安全
    KeyRound: glyph(layers(keyShape, dot(16.7, 7.3, 1.45))),
    Providers: glyph(layers(lockBox, ring(12, 10.6, 2.95), path('M12 13.6v3.15')), layers(lockBox, dot(12, 10.4, 2.7), path('M12 12.4v3.85'))),
    Eye: glyph(layers(lid, ring(12, 12, 3.3)), layers(lid, dot(12, 12, 2.85))),
    EyeOff: glyph(layers(closedEye, pair(path('M5.7 11l-2.05 2.8M9.75 13.45l-.6 3.4'))), layers(closedEye, pair(path('M6.15 11.45l-2.05 2.9')), path('M12 13.7v3.5'))),
    ShieldCheck: glyph(shield),
    FileShield: glyph(layers(paperCut, foldMini, tinyShield), path('M7 21q-3-.5-3-6V9q0-6 5-6h3.5q2 0 3.5 1.5L19 8M16 11q2.25 1.15 5 1.75c.5 4.3-2 7.25-5 8.75-3-1.5-5.5-4.45-5-8.75Q13.75 12.15 16 11Z'), 1.92),
    LogOut: glyph(path('M13 4Q11.7 3.3 9 3.3q-6 0-6 6V14.7q0 6 6 6 2.7 0 4-.7M10.1 12h10.2M16.8 7.75l3.6 3.45q.85.8 0 1.6l-3.6 3.45')),
    ArrowLeftFromLine: glyph(path('M20 4v16M15.6 12H3.75M8.8 6.65l-4.65 4.5q-.9.85 0 1.7l4.65 4.5')),

    // 集成与分析
    Skills: sharedSkills,
    SkillsMark: sharedSkills,
    Plug: glyph(turn(socket, 42)),
    PlugZap: glyph(layers(path('M11 17.9q-6.95 0-6.95-6.7v-2q0-1.3 1.4-1.3H16q1.5 0 1.5 1.3M7.55 3v4.8M14 3v4.8M10.6 18v3'), spark), path('M9.25 21v-3q-5.5 0-5.5-6.7V8h11M6.45 3v5M12.6 3v5M18 11l-5 6h7.5L17 21.5'), 1.98),
    Mcp: glyph(turn(layers(halves, path('M9.9 8.45h4.2')), 42), turn(halves, 42), 1.98),
    Puzzle: glyph(tile, undefined, 2.02),
    Network: sharedNetwork,
    Chart: glyph(path('M3.5 4v11.8q0 4.2 4.2 4.2h13M8.4 14.75v-3.4M13.7 14.75V7.9M19 14.75V4.2')),
    ChartAnalysis: glyph(layers(trend, path('M4 20v-2.85M9.3 20v-7.2M14.65 20v-4.25M20 20v-8.25')), layers(trend, path('M5.1 20v-3.35M12 20v-5.6M18.9 20v-7.65'))),
    CoPresent: glyph(layers(board, path('M7.65 8.2h8.7M7.65 11.95h4.65')), layers(board, path('M8.5 10h7')), 1.95),
    Wrench: sharedTools,
    Zap: glyph(path('M13.75 4.3 13 10h5.7q2.4 0 .85 1.9l-8.1 8.65q-1.55 1.65-1.25-.65l.75-5.9H5.3q-2.4 0-.85-1.9l8.1-8.65q1.55-1.65 1.2.85Z')),
    Braces: glyph(pair(path('M9 3.5q-3.4 0-3.4 3.6v1.15Q5.6 11.5 3 12q2.6.5 2.6 3.75v1.15q0 3.6 3.4 3.6'))),
    SourceCodeCircle: glyph(layers(ring(), pair(path('M10.25 9.25 7.55 12l2.7 2.75'))), layers(ring(), pair(path('M10 9.35 7.6 12l2.4 2.65'))), 1.92),
    BookOpenText: sharedFileText,

    // Additional semantic names exposed by the adapter.
    Anonymous: glyph(layers(path('M3 11.2h18M6.2 11l1.15-5.2q.6-2.75 3.05-1.95 1.6.5 3.2 0 2.45-.8 3.05 1.95L17.8 11M10.3 17h3.4'), ring(7, 17, 3.25), ring(17, 17, 3.25)), undefined, 1.96),
    Article: glyph(layers(softSquare, path('M8 8h8M8 12h8M8 16h4')), undefined, 1.92),
    Hash: glyph(path('M9.8 3 6.4 21M17.6 3l-3.4 18M3.9 8.5h17M3.1 15.5h17')),
    BadgeCheck: glyph(path('M9 4.3q3-3.65 6 0 5-.35 4.7 4.7 3.65 3 0 6 .3 5.05-4.7 4.7-3 3.65-6 0-5 .35-4.7-4.7-3.65-3 0-6Q4 4 9 4.3ZM8.55 12l2.4 2.4 4.6-4.8'), undefined, 1.98),
    BookDownload: glyph(layers(book, path('M16 10.8v10M12 17l4 4 4-4')), undefined, 2),
    BookOpen: glyph(textPage, compactTextPage, 1.93),
    BookSearch: glyph(layers(book, searchBadge), undefined, 1.94),
    Boxes: glyph(path('M12 2.35 17 5v5.5l4 2.25v5.5l-4.5 2.8-4.5-2.6-4.5 2.6-4.5-2.8v-5.5l4-2.25V5ZM7 5l5 2.75L17 5M7 10.5l5 2.8 5-2.8M12 7.75v10.7'), undefined, 1.85),
    Chats: sharedDiscuss,
    CircleOff: glyph(path('M8.3 3.8A9 9 0 0 1 20.2 15.7M15.7 20.2A9 9 0 0 1 3.8 8.3M3.25 3.25l17.5 17.5')),
    Clock3: glyph(layers(ring(), path('M12 7v5h4.65'))),
    Dashboard: glyph(layers(rect(3, 3, 7.1, 10.5, 2.6), rect(13.9, 10.5, 7.1, 10.5, 2.6), rect(13.9, 3, 7.1, 4, 1.9), rect(3, 17, 7.1, 4, 1.9)), undefined, 1.9),
    Database: glyph(path('M4 6.65q0-3.65 8-3.65t8 3.65v10.7Q20 21 12 21t-8-3.65ZM4 6.65q0 3.6 8 3.6t8-3.6M4 12q0 3.6 8 3.6t8-3.6'), undefined, 1.97),
    FilePen: glyph(layers(paperCut, foldMini, writeMark), layers(paperTop, writeMark), 1.9),
    FilePlus2: glyph(layers(paperCut, foldMini, path('M16 12.8v8.4M11.8 17h8.4')), undefined, 1.98),
    FileSearch: sharedFileSearch,
    FileSearch2: sharedFileSearch,
    FirstAidKit: glyph(layers(rect(3, 6.5, 18, 14, 4.25), path('M8.6 6.5V5q0-2.25 3.4-2.25T15.4 5v1.5M12 10.6v5.8M9.1 13.5h5.8'))),
    Flask: glyph(path('M8.6 3h6.8M9.7 3v5L4.5 17q-2.1 3.8 2.65 3.8h9.7q4.75 0 2.65-3.8l-5.2-9V3M7.4 12.35q2.1-1 4.6.1t4.6.1')),
    FlowSquare: sharedNetwork,
    Focus: glyph(layers(viewFinder, ring(12, 12, 3.5))),
    FolderKanban: glyph(layers(folderCut, cog), undefined, 1.92),
    GitGraph: glyph(layers(ring(6.5, 5.15, 2.5), ring(6.5, 18.85, 2.5), ring(18, 17, 2.5), path('M6.5 7.65v8.7M6.5 7.65q0 3 4.6 3h2.5q4.4 0 4.4 3.85')), undefined, 2),
    GitPullRequest: glyph(layers(ring(5.75, 5.15, 2.5), ring(5.75, 18.85, 2.5), ring(18.25, 18.85, 2.5), path('M5.75 7.65v8.7M18.25 16.35V10q0-4-4-4H12M15 3l-3 3 3 3')), undefined, 1.94),
    Inbox: glyph(path('M3 13.6 5.25 6.9Q6 4.25 9 4.25h6q3 0 3.75 2.65L21 13.6q.8 6.15-4.5 6.15h-9Q2.2 19.75 3 13.6ZM3.35 13h4.8q.85 2.8 3.85 2.8t3.85-2.8h4.8')),
    InstallingUpdates: sharedDownload,
    Link2: sharedLinkSimple,
    ListIndentIncrease: glyph(path('M3.5 4.5h17M3.5 19.5h17M12 9.6h8.5M12 14.4h8.5M4 9.35 6.7 12 4 14.65')),
    ListTree: sharedFolderTree,
    MessageCirclePlus: sharedChatAdd,
    MessageSquareText: sharedTextAlignCenter,
    Navigation: glyph(path('M11 4q1-2.55 2 0l7 15.45q.9 2.1-1.2 1.05L12 16.8l-6.8 3.7q-2.1 1.05-1.2-1.05Z')),
    Paperclip: sharedAttachFile,
    PenNib: glyph(layers(path('M3.25 20.75 6 9.5l7.15-3.1 4.45 4.45L14.5 18ZM13.15 6.4l2-2q2.2-2.2 4.45 0t0 4.45l-2 2M3.25 20.75 9 15'), ring(10.65, 13.35, 2.2)), undefined, 1.9),
    PencilSparkles: glyph(layers(editPen, shine(6, 6.75, .7), path('M4 15.7 3 21l5.35-1'))),
    Power: glyph(path('M12 2.75V12M6.9 5.75a8.6 8.6 0 1 0 10.2 0')),
    Replace: glyph(opposite(layers(rect(3, 3, 7, 7, 2.4), path('M14 5h2q3 0 3 3v2')))),
    ScrollText: sharedFileText,
    Shapes: glyph(layers(ring(6.8, 17.25, 3.65), rect(13.6, 13.6, 7.3, 7.3, 2), path('M11 3.2q1-1.5 2 0l3.1 5q.9 1.65-1 1.65H8.9q-1.9 0-1-1.65Z')), undefined, 1.88),
    SourceCode: glyph(layers(pair(path('M7.3 7.75 3 12l4.3 4.25')), path('M13.75 4 10.25 20'))),
    SquareFunction: glyph(layers(softSquare, path('M15.4 7.5q-2.8-.95-3.25 2.45l-.55 4.25q-.35 2.8-3 2.3M9.75 11.75h4.75')), undefined, 1.91),
    Stamp: glyph(path('M4 20.7h16M4 16.65q0-5 4.95-5 1.4 0 .3-2.3a3.75 3.75 0 1 1 5.5 0q-1.1 2.3.3 2.3Q20 11.65 20 16.65Z')),
    Stethoscope: glyph(layers(path('M6 3H4v5q0 5.5 5 5.5T14 8V3h-2M9 13.5V16q0 5 5 5t5-5v-2'), ring(19, 11.5, 2.5))),
    StickyNotePlus: glyph(path('M3 9q0-6 6-6h6q6 0 6 6v4l-8 8H9q-6 0-6-6ZM13 21v-4q0-4 4-4h4M10 7v6M7 10h6')),
    Subtitle: glyph(layers(rect(2.5, 4.5, 19, 15, 4.5), path('M6.5 10.5H10M14 10.5h3.5M6.5 14.6h11')), undefined, 1.96),
    TextFont: glyph(path('M2.4 18 7 5.5q.65-1.8 1.3 0L13 18M4.3 13.25h6.8M15 11q5.7-2 5.7 2.7V18M20.7 14q-5.3-.6-5.3 2.2 0 3.4 5.3.75'), undefined, 1.89),
    TextSearch: glyph(layers(path('M3.4 5h17.2M3.4 11h5.2M3.4 17h3.4'), searchBadge)),
    Type: glyph(path('M4 8V5.6q0-1.2 1.2-1.2h13.6Q20 4.4 20 5.6V8M12 4.4v15.2M8.5 19.6h7')),
    UserRoundArrowLeft: glyph(layers(person, path('M3.9 20.5q.75-5.25 7.6-5.25M21.3 17.45h-7.8M16.85 14l-3.45 3.45 3.45 3.45')), undefined, 1.96),
    WandSparkles: glyph(path('M3.7 17.35 16 5.05a1.95 1.95 0 0 1 2.8 2.7L6.5 20.1a1.95 1.95 0 0 1-2.8-2.75ZM12.95 8.1l2.8 2.7M6.1 2.9v5.6M3.3 5.7h5.6M18.1 14.4v5.7M15.25 17.25h5.7'), undefined, 1.9),
    XCircle: sharedCircleX,
  }
}
