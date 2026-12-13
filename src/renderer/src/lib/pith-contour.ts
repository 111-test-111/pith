import type { PITH_SOFT, SoftGlyph } from './pith-soft'

// Pith Contour. The 24-unit canvas stays fixed. Broad shapes run to
// x=2/22, with longer tangents leading into the corners. Open marks can
// carry more weight than a frame with another symbol inside it.
type Mark = SoftGlyph['paths'][number]
type Drawing = SoftGlyph['paths']
type ContourSet = Partial<Record<keyof typeof PITH_SOFT, SoftGlyph>>

// Keep optical corrections proportional to the main stroke. On a 16px
// canvas the standard 2.25-unit stroke paints at 1.5px.
const weight = (width: number) => width * (2.25 / 2.4)
const line = (d: string, strokeWidth?: number): Mark =>
  ['path', strokeWidth === undefined ? { d } : { d, strokeWidth: weight(strokeWidth) }]
const circle = (cx: number, cy: number, r: number, solid = false): Mark =>
  ['circle', solid ? { cx, cy, r: r * .96, fill: 'currentColor', stroke: 'none' } : { cx, cy, r }]
const solid = (d: string): Mark => ['path', { d, fill: 'currentColor', stroke: 'none', fillRule: 'evenodd' }]
const transform = (drawing: Drawing, value: string): Drawing =>
  drawing.map(([tag, attrs]) => [tag, {
    ...attrs, transform: attrs.transform ? value + ' ' + attrs.transform : value
  }])
const rotate = (drawing: Drawing, angle: number) => transform(drawing, 'rotate(' + angle + ' 12 12)')
const flip = (drawing: Drawing) => transform(drawing, 'translate(24 0) scale(-1 1)')
const glyph = (paths: Drawing, strokeWidth = 2.4, compact?: Drawing): SoftGlyph =>
  ({ paths, strokeWidth: weight(strokeWidth), compact })
const outline = (d: string, strokeWidth = 2.4, compact?: string) =>
  glyph([line(d)], strokeWidth, compact ? [line(compact)] : undefined)
const opposite = (mark: Mark): Drawing => [mark, ...rotate([mark], 180)]
const mirror = (mark: Mark): Drawing => [mark, ...flip([mark])]
const dot = (x: number, y: number, r = 1.46) => circle(x, y, r, true)

const frame = 'M2.2 12c0-7.32 1.42-8.6 9.8-8.6s9.8 1.28 9.8 8.6-1.42 8.6-9.8 8.6S2.2 19.32 2.2 12Z'
const square = 'M2.62 12c0-8.02 1.36-9.38 9.38-9.38s9.38 1.36 9.38 9.38-1.36 9.38-9.38 9.38S2.62 20.02 2.62 12Z'
const tile = line('M2.25 6.03c0-3.17.61-3.78 3.78-3.78s3.78.61 3.78 3.78-.61 3.78-3.78 3.78-3.78-.61-3.78-3.78Z')
const searchBadge = [circle(16.29, 16.07, 4.54), line('m19.54 19.32 2.19 2.19', 2.53)]
const penTip = 'M10.76 17.9c.12-.72.36-1.12.9-1.66l5.49-5.49a2.63 2.63 0 0 1 3.72 3.72l-5.49 5.49c-.54.54-.94.78-1.66.9l-3.48.52Z'

// Single bubbles share the same shoulders and downward tip on x=12.
// The open cut leaves space for a badge without moving the tail.
const tail = 'c-.62.04-.93.2-1.32.69l-1.56 1.99q-.84 1.07-1.68 0L9.6 18.92c-.39-.49-.7-.65-1.32-.69'
const bubbleBottom = tail + 'C3.32 17.92 2.14 16.44 2.14 10.5'
const bubble = 'M2.14 10.5C2.14 4.15 3.74 2.65 12 2.65S21.86 4.15 21.86 10.5C21.86 16.44 20.68 17.92 15.72 18.23' + bubbleBottom + 'Z'
const slot = 'M21.8 12.43C21.56 16.71 20.07 17.96 15.72 18.23' + bubbleBottom + ' 2.14 4.39 3.43 2.76 10.41 2.66'
const chats = 'M5.58 3.09C6.9 2.47 8.95 2.26 12 2.26s5.1.21 6.42.83' +
  'M2.14 12.34C2.14 7.37 3.81 6.29 12 6.29s9.86 1.08 9.86 6.05' +
  'C21.86 16.55 20.68 17.92 15.72 18.23' + tail + 'C3.32 17.92 2.14 16.55 2.14 12.34Z'

// The rear bubble ends at the front outline so both interiors stay transparent.
const doubleBubble = 'M18.35 9.63C18.35 5.57 14.71 2.47 10.08 2.47S1.8 5.57 1.8 9.53c0 2.1 1.05 3.96 2.73 5.27l-.76 2.73q-.18.64.4.31l2.99-1.72q.75.22 1.57.33' +
  'M22.2 14.91c0-3.25-3.06-5.87-6.84-5.87s-6.84 2.62-6.84 5.87 3.06 5.87 6.84 5.87c.73 0 1.47-.1 2.15-.29l2.81 1.5q.51.28.37-.28l-.62-2.45q2.13-1.78 2.13-4.35Z'

// Both heads share a radius. Leave the shoulder open for the heart.
const discuss = glyph([
  circle(8.5, 6.5, 4),
  line('M15.5 2.63a4 4 0 0 1 0 7.74M2.5 20.5v-2a4 4 0 0 1 4-4h3.4'),
  line('M17.5 21.5 14.14 18.2a2.17 2.17 0 0 1 3.07-3.07l.29.29.29-.29a2.17 2.17 0 0 1 3.07 3.07Z')
], 2.12)

const flap = 'M1.74 10.84C1.74 4.68 2.76 3.22 7 3.22c2 0 2.78.32 4.03 1.54l.74.72C12.79 6.47 13.47 6.5 15.75 6.5'
const folder = flap + 'C21.32 6.5 22.26 7.82 22.26 13.3c0 6.43-1.33 7.48-7.8 7.48H9.54c-6.47 0-7.8-1.05-7.8-7.48Z'

function baseGlyphs(ink: boolean) {
  const face = (d: string): Mark => ink ? ['path', { d, fill: 'currentColor', fillRule: 'evenodd' }] : line(d)

  // The door is cut into the baseline so the same opening survives a solid fill.
  const house = 'M2.35 12.3c0-2.8.44-3.83 2.65-5.55l3.33-2.59C10 2.86 10.8 2.42 12 2.42s2 .44 3.67 1.74L19 6.75c2.21 1.72 2.65 2.75 2.65 5.55 0 7.6-1 8.95-6.65 8.95v-4.2c0-2.36-.72-3.15-3-3.15s-3 .79-3 3.15v4.2c-5.65 0-6.65-1.35-6.65-8.95Z'
  const date = 'M12 4.25c7.95 0 9.4 1.1 9.4 8.65s-1.45 8.65-9.4 8.65-9.4-1.1-9.4-8.65S4.05 4.25 12 4.25Z'
  const tick = ink
    ? solid(date + 'M6.86 14.04a1.37 1.37 0 0 1 1.94-1.94l1.95 1.95 4.46-4.67a1.37 1.37 0 0 1 1.98 1.9l-5.4 5.65q-.98 1.03-2 .02Z')
    : line('m7.9 13.25 2.25 2.2q.74.72 1.44-.02l4.65-4.86', 2.55)
  const gear = 'M12 1.98c2.09 0 2.44.3 3.09 1.76.51 1.16 1.35 1.64 2.6 1.49 1.62-.18 2.05 0 3.1 1.8 1.04 1.8.96 2.28 0 3.55-.76 1.02-.76 1.91 0 2.93.96 1.27 1.04 1.75 0 3.55-1.05 1.8-1.48 1.98-3.1 1.8-1.25-.15-2.09.33-2.6 1.49-.65 1.46-1 1.76-3.09 1.76s-2.44-.3-3.09-1.76c-.51-1.16-1.35-1.64-2.6-1.49-1.62.18-2.05 0-3.1-1.8-1.04-1.8-.96-2.28 0-3.55.76-1.02.76-1.91 0-2.93-.96-1.27-1.04-1.75 0-3.55 1.05-1.8 1.48-1.98 3.1-1.8 1.25.15 2.09-.33 2.6-1.49C9.56 2.28 9.91 1.98 12 1.98Z'
  const settings = ink
    ? [face(gear + 'M17.1 12a5.1 5.1 0 1 0-10.2 0 5.1 5.1 0 1 0 10.2 0Z')]
    : [line(gear), circle(12, 12, 3.55)]

  const add = line('M18.25 2v7.5m-3.75-3.75H22', 2.55)
  const tab = line('M2 16.31C1.75 14.97 1.74 12.97 1.74 10.15 1.74 4.57 2.82 3.22 7.08 3.22c2.05 0 2.75.36 4.03 1.9 1.11 1.32 1.6 1.32 3.46 1.32h4.36')
  const cover = 'M2.21 17.2l1.58-3.45c1.19-2.61 2.05-3.04 5.85-3.04h8.29c4.3 0 5.15.83 3.88 4.12l-.82 2.13c-1.27 3.27-2.32 3.82-7.06 3.82H8.17c-3.62 0-5.32-.82-5.96-3.58Z'
  const pin = 'M9.6 2.1h4.8c1.77 0 2.08.53 1.94 2.3l-.26 3.31c-.11 1.38.17 2 1.31 2.91 1.5 1.19 2.18 2.18 2.18 3.48 0 1.18-.63 1.57-2.39 1.57H6.82c-1.76 0-2.39-.39-2.39-1.57 0-1.3.68-2.29 2.18-3.48 1.14-.91 1.42-1.53 1.31-2.91L7.66 4.4c-.14-1.77.17-2.3 1.94-2.3Z'
  const pinned: Drawing = [face(pin), line('M12 15.67v6.5')]
  const chevron = (angle: number) => glyph(rotate([line('M5.78 14.82 10.86 9.78q1.14-1.13 2.28 0l5.08 5.04')], angle), 2.65)
  const pair = (d: string) => glyph([line(d), ...rotate([line(d)], 180)], 2.5)

  // The split and terminal share one continuous-corner frame. In compact
  // panels the divider sits further out to leave air around the chevron.
  const panel = (open: boolean, right: boolean, small: boolean): Drawing => {
    const split = small ? 7.5 : 8.15
    const drawing = [
      line(frame),
      ink ? solid('M' + split + ' 3.5v17C3 20 2 18.5 2 12S3 4 ' + split + ' 3.5Z') : line('M' + split + ' 3.6v16.8'),
      line(open ? 'm13.35 8.9 2.65 2.46q.69.64 0 1.28l-2.65 2.46' : 'm16.2 8.9-2.65 2.46q-.69.64 0 1.28l2.65 2.46')
    ]
    return right ? flip(drawing) : drawing
  }
  const pane = (open: boolean, right: boolean) =>
    glyph(panel(open, right, false), 2.25, panel(open, right, true))
  const prompt = line('m6.8 8.6 2.99 2.72q.75.68 0 1.36L6.8 15.4m6.85 0h3.7', 2.4)
  const terminal = ink
    ? [line(frame), solid(frame + 'M5.94 7.68q.85-.94 1.8-.08l3.55 3.23q1.26 1.17 0 2.34L7.74 16.4q-.95.86-1.8-.08-.85-.94.1-1.8L8.8 12 6.04 9.48q-.95-.86-.1-1.8ZM13.65 14.1h3.7a1.3 1.3 0 0 1 0 2.6h-3.7a1.3 1.3 0 0 1 0-2.6Z')]
    : [line(frame), prompt]
  const bot = line('M2 13.65C2 7.3 3.68 6 12 6s10 1.3 10 7.65-1.68 7.65-10 7.65-10-1.3-10-7.65ZM12 6V2.4')
  const linkHalf = line('M9.9 6.15 12.04 4a5.63 5.63 0 0 1 7.96 7.96l-2.15 2.14')
  const link = glyph([linkHalf, ...rotate([linkHalf], 180), line('M8.45 15.55 15.55 8.45', 2.7)], 2.48)

  // Open the corner around each badge, instead of painting over a frame.
  const book = line('M7.75 21.45C4.81 21 4 19.6 4 14.71V9.29C4 3.47 5.2 2.4 11.37 2.4h1.15c5.1 0 6.37.8 6.8 4.15M2 8.5h4.1M2 15.5h4.1')
  const pen = face(penTip)
  const picture = line('M10.4 2.75C3.31 2.83 2 4.1 2 12c0 8.08 1.36 9.25 10 9.25 8.33 0 9.85-1.05 10-8.25')
  const hills = 'M2.5 16.65 5.4 14q1.65-1.5 3.36 0l1.72 1.51 2.38-2.41q1.92-1.94 4.09-.16l4.57 3.74'
  const landscape: Drawing = ink
    ? [solid(hills + 'Q22 21.25 16 21.25H8Q3 21.25 2.5 16.65Z'), line(hills)]
    : [line(hills)]
  const plane = 'M17.8 2.9c3.95-1.29 4.6-.64 3.31 3.31l-4.6 14.07c-.72 2.2-2.15 2.29-3.22.17l-2.5-4.95c-.56-1.1-1.18-1.72-2.28-2.28l-4.95-2.5C1.44 9.65 1.53 8.22 3.73 7.5Z'
  const wing = 'M10.03 14 21.36 2.67l-.25 3.54-4.6 14.07c-.72 2.2-2.15 2.29-3.22.17l-2.5-4.95Z'

  const lens: Drawing = [circle(10.75, 10.75, 8.6), line('m16.83 16.83 4.42 4.42', ink ? 3.65 : 2.95)]
  const firstSet = {
    Home: glyph([face(house)]),
    Discuss: discuss,
    Chats: outline(chats, 2.28),
    CalendarCheck: glyph([line(date + 'M7.8 2.2v4.05M16.2 2.2v4.05'), tick], 2.35),
    Settings: glyph(settings, 2.3),
    Search: glyph(lens, 2.5),
    ListFilter: glyph([line('M2.75 5.6h18.5M5.75 12h12.5M9 18.4h6')], 2.65),
    Folder: glyph([line(folder), ink ? solid(flap + 'C20.32 6.5 22 7.4 22.2 10.96H1.74Z') : line('M1.74 10.96h20.4', 2.12)], 2.3),
    FolderOpen: glyph([tab, face(cover)], 2.25),
    Chat01: glyph([line(bubble), ...[7.1, 12, 16.9].map(x => dot(x, 10.55, 1.48))], 2.34),
    MessageSquarePlus: glyph([line(slot), add]),
    Pin: glyph(pinned),
    PinLocation: glyph(rotate(pinned, 45)),
    Plus: outline('M3.82 12h16.36M12 3.82v16.36', 2.7),
    ChevronUp: chevron(0),
    ChevronDown: chevron(180),
    ChevronLeft: chevron(-90),
    ChevronRight: chevron(90),
    ChevronsUpDown: pair('M6.6 8.1 11 3.8q1-.97 2 0l4.4 4.3'),
    ChevronsDownUp: pair('M6.6 3.4 11 7.7q1 .97 2 0l4.4-4.3'),
    ArrowsOutLineHorizontal: pair('M9.4 12H2.45M6.92 7.22l-4.06 4.06q-.72.72 0 1.44l4.06 4.06'),
    ArrowsInLineHorizontal: pair('M2.15 12h7.3M4.98 7.22l4.06 4.06q.72.72 0 1.44l-4.06 4.06'),
    PanelLeftOpen: pane(true, false),
    PanelLeftClose: pane(false, false),
    PanelRightOpen: pane(true, true),
    PanelRightClose: pane(false, true),
    SquareTerminal: glyph(terminal, 2.32),
    Globe: glyph([circle(12, 12, 9.94), line('M2.25 12h19.5M12 2.06c-5.61 4.45-5.61 15.43 0 19.88 5.61-4.45 5.61-15.43 0-19.88Z', 2.04)], 2.26),
    GitFork: glyph([circle(5.3, 5.25, 3.05), circle(18.7, 5.25, 3.05), circle(12, 18.75, ink ? 4.08 : 3.05, ink), line('M5.3 8.3c0 3 1.2 3.7 6.7 3.7s6.7-.7 6.7-3.7M12 12v3.7')], 2.28),
    Monitor: glyph([line('M2 10c0-5.98 1.22-7 10-7s10 1.02 10 7-1.22 7-10 7S2 15.98 2 10ZM12 17v4.2M7.5 21.2h9')]),
    Sun: glyph([circle(12, 12, ink ? 5.25 : 4.48, ink), line('M12 1.88V3.6M12 20.4v1.72M1.88 12H3.6m16.8 0h1.72M4.8 4.8l1.25 1.25m11.9 11.9L19.2 19.2M4.8 19.2l1.25-1.25m11.9-11.9L19.2 4.8')], 2.3),
    Moon: glyph([face('M10.1 3.62c-1.4 6.94 3.35 11.68 10.28 10.28q1.71-.34 1.07 1.3A9.96 9.96 0 1 1 8.8 2.55q1.64-.64 1.3 1.07Z')]),
    Bot: glyph([bot, line('M8.4 12v3.2m7.2 0V12', 2.82), circle(12, 2.65, 1.95, true)], 2.4, [bot, line('M8.35 12.15v3.1m7.3 0v-3.1', 3)]),
    NotebookPen: glyph([book, pen], 2.25),
    Target: glyph([line('M12 2.2a9.8 9.8 0 1 0 9.8 9.8M12 12l5.1-5.1'), circle(12, 12, 4.65, ink), solid('M15.96 7.8V5.27q0-.72.55-1.27l2.63-2.63q1.25-1.25 1.25.52v1.72h1.72q1.77 0 .52 1.25L20 7.49q-.55.55-1.27.55H16.2Z')], 2.32),
    ImagePlus: glyph([picture, ...landscape, add, circle(7.9, 7.72, 1.67, true)], 2.22, [picture, ...landscape, add]),
    LinkSimple: link,
    Link2: link,
    Send: glyph([line(plane), ink ? solid(wing) : line('m10.02 13.98 5.8-5.8')])
  } satisfies ContourSet

  return { firstSet, lens }
}

/** The optional Ink study covers the original subset only. */
export function createContourInkGlyphs() {
  return baseGlyphs(true).firstSet
}

export function createContourGlyphs() {
  const { firstSet, lens } = baseGlyphs(false)
  return {
    ...firstSet,
    LicensePin: firstSet.Pin,
    MessageMultiple: outline(doubleBubble, 2.12),
    ...conversationGlyphs(),
    ...settingsGlyphs(),
    ...toolGlyphs(),
    ...fileGlyphs(),
    ...restoreGlyphs(),
    ...browserGlyphs(lens),
    ...controlGlyphs(),
    ...statusGlyphs(),
    ...mediaGlyphs(),
    ...editorGlyphs(),
    ...workspaceGlyphs(),
    ...accountGlyphs()
  } satisfies Required<ContourSet>
}

function conversationGlyphs() {
  // Match Copy's vertical bounds while keeping the wider Markdown frame.
  const markdownFrame = line('M2.2 12c0-8.17 1.42-9.6 9.8-9.6s9.8 1.43 9.8 9.6-1.42 9.6-9.8 9.6S2.2 20.17 2.2 12Z')
  const rewind = outline('M3.17 8.27 9.7 2.95q1.73-1.41 1.73.89v3.01c6.5.18 10.42 3.88 10.42 13.38-2.5-3.87-5.12-6.47-10.42-6.47v3.03q0 2.26-1.73.85l-6.53-5.32q-2.46-2.03 0-4.05Z', 2.32)
  const note = outline(bubble + 'M7.45 8.42h9.1M9.33 12.68h5.34', 2.3)
  const add = outline(bubble + 'M8.15 10.55h7.7M12 6.7v7.7')
  const incoming = [line('M12 6.79v7.52M8.74 11.3l2.56 2.57q.7.7 1.4 0l2.56-2.57')]
  const clip = outline('M21.7 10.25 12.8 19.15a6.08 6.08 0 0 1-8.6-8.6L11.45 3.3a4 4 0 0 1 5.66 5.66l-7.26 7.26a1.92 1.92 0 0 1-2.72-2.72l6.13-6.13', 2.15)
  const pencil = 'M2.61 19.85 3.35 16c.15-.79.34-1.27 1.02-1.95L14.9 3.52c1.96-1.96 3.56-1.94 5.48-.02s1.94 3.52-.02 5.48L9.83 19.51c-.68.68-1.16.87-1.95 1.02l-3.85.74q-1.77.34-1.42-1.42Z'
  const cap = line('M12.7 5.72q1.51 3.94 5.46 5.46', 2.15)
  const bin = 'M2.85 6.2h18.3M8.6 6.2C8.6 3.02 9.18 2.1 12 2.1s3.4.92 3.4 4.1M4.5 6.2l.55 8.5c.4 6.07 1.39 6.95 6.95 6.95s6.55-.88 6.95-6.95l.55-8.5'
  const pinOff = 'M9.4 2.2q.6-.1 1.25-.1h3.75c1.77 0 2.08.53 1.94 2.3l-.26 3.31c-.11 1.38.17 2 1.31 2.91q1.56 1.24 1.96 2.5M7.9 8.12q0 1.42-1.29 2.5c-1.5 1.19-2.18 2.18-2.18 3.48 0 1.18.63 1.57 2.39 1.57h8.85M12 15.67v6.5M2.96 2.96l18.08 18.08'
  const refresh = line('M21.4 3.7v4.75q0 1.35-1.35 1.35H15.3M21.1 9.35A9.55 9.55 0 0 0 3.57 7.6')
  const undo = 'M8.35 3.6 3.18 8.52q-1.04.98 0 1.96l5.17 4.92M2.86 9.5h10.58'
  const back = [line(undo + 'c5.83 0 8.16 1.55 8.16 5.6s-2.33 5.6-8.16 5.6h-2')]
  const avatar = circle(12, 6.93, 4.68)
  return {
    Copy: outline('M7.6 14.6c0-6 1-7 7-7s7 1 7 7-1 7-7 7-7-1-7-7ZM3.27 14.65C2.58 13.64 2.4 12.14 2.4 9.4c0-6 1-7 7-7 2.74 0 4.24.18 5.25.87'),
    CopyMarkdown: glyph([markdownFrame, ...mirror(line('M9.76 8.76l-2.7 2.62q-.64.62 0 1.24l2.7 2.62', 2.34))], 2.37),
    Pencil: glyph([line(pencil), cap], 2.33),
    PencilLine: glyph([line(pencil), cap, line('M14.5 21.1h7')], 2.3, [line(pencil), line('M15 21.1h6.5')]),
    Trash2: outline(bin + 'M9.62 10.8l.24 5.89m4.52-5.89-.24 5.89', 2.27, bin + 'M12 10.98v5.71'),
    PinOff: outline(pinOff, 2.32),
    RefreshCw: glyph(opposite(refresh), 2.5),
    RotateCcw: outline('M2.47 3.82v4.74q0 1.34 1.34 1.34h4.74M2.85 9.46A9.51 9.51 0 1 1 4.42 17.8', 2.5),
    Rewind: rewind,
    RestoreFilesAndConversation: rewind,
    Undo2: outline(undo + 'q8.17 0 8.17 7.78v2.68', 2.55),
    LinkBackward: glyph(back),
    LinkForward: glyph(flip(back)),
    MessageSquare: outline(bubble),
    MessageSquareDashed: glyph([line(slot), dot(18.4, 5.58, 3.83)]),
    MessageIncoming: glyph([line(bubble), ...incoming], 2.29),
    MessageOutgoing: glyph([line(bubble), ...transform(incoming, 'translate(0 21.1) scale(1 -1)')], 2.29),
    SideChat: outline(slot + 'M18 1.95Q18.7 5.36 21.95 6 18.7 6.64 18 10.05 17.3 6.64 14.05 6 17.3 5.36 18 1.95Z', 2.23),
    MessageSquareText: note,
    TextAlignCenter: note,
    ChatAdd: add,
    MessageCirclePlus: add,
    AttachFile: clip,
    Paperclip: clip,
    User: glyph([avatar, line('M3.16 21c.47-4.62 3.05-6.35 8.84-6.35s8.37 1.73 8.84 6.35')]),
    UserEdit: glyph([circle(9.6, 6.45, 4.08), line('M2.08 20.92q.43-6.98 6.87-6.98'), line(penTip)], 2.25)
  } satisfies ContourSet
}

function settingsGlyphs() {
  const slider = [line('M2.05 6.95h3.94m6.6 0h9.36'), circle(9.29, 6.95, 3.3)]
  const bell = 'M12 2.21c-4.26 0-6.49 2.45-6.89 7.19-.36 4.3-1.98 4.55-1.98 6.32 0 1.39 1.99 1.83 8.87 1.83s8.87-.44 8.87-1.83c0-1.77-1.62-2.02-1.98-6.32-.4-4.74-2.63-7.19-6.89-7.19ZM9.82 21.04q2.18 1.57 4.36 0'
  const bellWaves = mirror(line('M2.08 7.18q.42-2.8 2.35-4.56', 2.1))
  const archive = 'M2.03 6.25c0-2.68.74-3.16 4-3.16h11.94c3.26 0 4 .48 4 3.16s-.74 3.16-4 3.16H6.03c-3.26 0-4-.48-4-3.16ZM3.82 9.34c0 10.6.73 11.73 8.18 11.73s8.18-1.13 8.18-11.73M9.78 13.97h4.44'
  const brush = 'M7.92 13.1c1.66-3.5 7.57-8.98 11.8-10.56 1.72-.64 2.34-.02 1.7 1.7-1.58 4.23-7.06 10.14-10.56 11.8M7.64 13.01c4.79 0 5.07 8.89-3.07 8.89-1.39 0-2.37-.25-2.37-.25 2.95-2.99.38-8.64 5.44-8.64Z'
  const palette = line('M12 2.1C6.3 2.1 2 6.33 2 12s4.38 9.9 9.87 9.9c1.8 0 2.48-.84 2.08-2.2l-.36-1.21c-.61-2.11.53-3.27 2.67-3.27h1.72c2.8 0 4.02-1.4 4.02-4.09C22 6.28 17.49 2.1 12 2.1Z')
  const half = 'M12 5.72c0-4.93-7.74-4.71-7.74 1.27a5.26 5.26 0 0 0 .29 9.14c-.61 6.4 7.45 7.75 7.45 2.14M4.55 16.13c1.51-.12 2.48-.9 2.95-2.34'
  const brain = (branch: boolean): Drawing => [
    ...mirror(line(half + (branch ? 'M4.26 6.99q.06 2.17 2.01 2.87' : ''))), line('M12 5.72v12.55')
  ]
  const tool = 'M9 9.6a6.7 6.7 0 0 1 8.2-7.33l-3.9 4.01.79 3.63 3.63.79 4.01-3.9A6.7 6.7 0 0 1 14.4 15l-5.82 5.82a3.82 3.82 0 0 1-5.4-5.4Z'
  const wrench = glyph([line(tool), dot(5.97, 18.03, 1.12)], 2.27, [line(tool)])
  const spark = line('M9.98 5.65c.32 0 .54.3.67.8 1.13 4.08 2.63 5.58 6.71 6.71 1.06.29 1.06 1.05 0 1.34-4.08 1.13-5.58 2.63-6.71 6.71-.29 1.06-1.05 1.06-1.34 0-1.13-4.08-2.63-5.58-6.71-6.71-1.06-.29-1.06-1.05 0-1.34 4.08-1.13 5.58-2.63 6.71-6.71.13-.5.35-.8.67-.8Z')
  const star = line('M18.54 1.95v6.36m-3.18-3.18h6.36', 2.48)
  const skill = glyph([spark, star], 2.3)
  const branch = [circle(12, 5.31, 3.1), circle(5.43, 18.69, 3.1), circle(18.57, 18.69, 3.1),
    line('M12 8.41v3.06M5.43 15.59c0-3.28 1.12-4.12 6.57-4.12s6.57.84 6.57 4.12')]
  const agent = glyph(branch, 2.27)
  const socket = 'M4.93 9.61q0-1.82 1.82-1.82h10.5q1.82 0 1.82 1.82v1.89c0 4.71-1.91 6.2-7.07 6.2s-7.07-1.49-7.07-6.2ZM8.2 2.61v5.18m7.6-5.18v5.18M12 17.7v4.11'
  const port = line('M12 1.59v3.12M5.78 12V9.86c0-4.26 1.31-5.15 6.22-5.15s6.22.89 6.22 5.15V12')
  const hammer = 'M5.8 6.3h12.4v7.72H5.8ZM5.8 4.95v10.42M18.2 4.95v10.42M12 14.02v9.65'
  const eye = line('M2 12c0-1.94 3.81-7.64 10-7.64S22 10.06 22 12s-3.81 7.64-10 7.64S2 13.94 2 12Z')
  return {
    Settings2: glyph([...slider, ...rotate(slider, 180)], 2.35),
    Appearance: outline(brush, 2.28),
    Palette: glyph([palette, dot(6.9, 13.1), dot(8.29, 8.13), dot(13.1, 6.72), dot(17.31, 9.49)], 2.25, [palette, dot(7.07, 12.59), dot(10.16, 7.51), dot(16.39, 8.94)]),
    Bell: outline(bell),
    Notifications: glyph([line(bell), ...bellWaves], 2.25),
    Archive: outline(archive, 2.33),
    ArchiveRestore: outline('M6 3.48h-.78q-3.09 0-3.09 3.05t2.12 3.05v4.6c0 5.96 1.1 6.98 7.75 6.98s7.75-1.02 7.75-6.98v-4.6q2.12 0 2.12-3.05t-3.09-3.05H18M12 14.74V3.28M8.51 6.42l2.83-2.95q.66-.68 1.32 0l2.83 2.95', 2.3),
    Brain: glyph(brain(true), 2.28, brain(false)),
    Keyboard: glyph([line(frame), ...[6.3, 10.1, 13.9, 17.7].map(x => dot(x, 9.32, 1.22)), dot(6.3, 14.1, 1.22), dot(17.7, 14.1, 1.22), line('M10 14.1h4')], 2.27,
      [line(frame), dot(7.06, 9.45), dot(12, 9.45), dot(16.94, 9.45), line('M8.56 14.65h6.88')]),
    Providers: glyph([line(square), circle(12, 10.19, 3.24), line('M12 13.43v3.9')], 2.35, [line(square), dot(12, 10.55, 3.04), line('M12 12.2v4.62', 2.77)]),
    Tools: wrench,
    Wrench: wrench,
    Subagent: agent,
    Network: agent,
    FlowSquare: agent,
    Puzzle: glyph([...opposite(tile), ...rotate([tile], -90), line('M14.23 6.03h7.48M17.97 2.29v7.48', 2.5)], 2.28),
    Plug: glyph(rotate([line(socket)], 42), 2.38),
    Mcp: glyph(rotate([...opposite(port), line('M4.27 12h15.46')], 42), 2.35),
    SkillsMark: skill,
    Skills: skill,
    Sparkles: glyph([spark, star, dot(20, 18.62, 1.59)], 2.3, [spark, star]),
    ChartAnalysis: outline('M2.59 12.42 8.2 6.84q1.14-1.13 2.32 0l3.02 2.94q1.12 1.09 2.19 0l5.68-5.79M3.52 20.5v-3.01M9.22 20.5v-8.22M14.92 20.5v-4.83M20.62 20.5v-9.1', 2.39,
      'M2.58 11.89 8.04 6.5q1.2-1.19 2.4 0l3.23 3.09q1.05 1.01 2.1-.04l5.65-5.65M4 20.18V16.8M12 20.18v-6.16M20 20.18v-8.79'),
    Chart: outline('M2.53 3.33v11.43c0 5.09 1.18 6.03 6.15 6.03H21.5M8.07 15V11.8M14.17 15V7.71M20.27 15V3.64', 2.52),
    Gavel: glyph([...transform([line(hammer)], 'rotate(39 12 10.16)'), line('M12.5 21.35h9.12')], 2.4),
    Eye: glyph([eye, circle(12, 12, 3.55)], 2.35, [eye, dot(12, 12, 3.25)]),
    EyeOff: glyph([line('M2.42 8.58c4 7.45 15.16 7.45 19.16 0'), ...mirror(line('m5.31 11.88-2.44 2.45m6.59-.25-1.07 3.53'))]),
    KeyRound: glyph([line('M9.39 10.27a6.27 6.27 0 1 1 4.34 4.34l-2.43 2.44H8.58v2.68l-1.93 1.93H2.34v-4.31Z'), dot(16.94, 7.06, 1.55)], 2.28)
  } satisfies ContourSet
}

// The manual, read and documentation marks share the folded text page.
const textPage: Drawing = [
  line('M3.56 12c0-8.26.98-9.8 7.44-9.8h.9q2.68 0 4.47 1.81l2.26 2.28q1.81 1.83 1.81 4.41V12c0 8.51-1.08 9.8-8.44 9.8S3.56 20.51 3.56 12Z'),
  line('M12.92 2.51v2.97c0 2.88.77 3.65 3.65 3.65h3.53', 2.07)
]
const fileText = glyph([...textPage, line('M7.96 12.88h7.82M7.96 17.08h4.63', 2.13)], 2.26,
  [...textPage, line('M8.08 14.89h7.84')])

function toolGlyphs() {
  const edit = 'M10.45 2.69C3.69 2.85 2.39 4.11 2.39 12.16c0 8.15 1.32 9.45 9.45 9.45 8.05 0 9.31-1.3 9.47-8.06M9.19 11.1l8.02-8.02a2.66 2.66 0 0 1 3.76 3.76l-8.02 8.02-4.63.87Z'
  const quill = 'M6.05 17.95C4.41 9.14 11.39 3.79 20.25 2.31q1.71-.28 1.44 1.44l-.89 5.04-4.95 2.82h3.63c-2.99 5.2-7.08 7.15-13.43 6.34ZM2.43 21.57l10.68-10.68'
  const feather = 'M6.05 17.95C4.41 9.14 11.39 3.79 20.25 2.31q1.71-.28 1.44 1.44C20.21 12.61 14.86 19.59 6.05 17.95ZM2.43 21.57l10.68-10.68'
  const code = mirror(line('M9.78 8.96 6.65 12l3.13 3.04', 2.15))
  const columns = line('M9.22 20.8C3.16 20.53 2 19.12 2 12c0-7.47 1.37-8.8 10-8.8 7.78 0 9.54.91 9.95 6.16M8.46 3.63v16.83M15.03 3.4v5.5')
  const cog = Array.from({ length: 6 }, (_, i) =>
    transform([line('M17.22 13.57v-1.42', 2.03)], 'rotate(' + i * 60 + ' 17.22 17.05)')[0])
  const cube = 'M9.73 2.95q2.27-1.26 4.54 0l5.06 2.81q2.03 1.13 2.03 3.5v5.48q0 2.37-2.03 3.5l-5.06 2.81q-2.27 1.26-4.54 0l-5.06-2.81q-2.03-1.13-2.03-3.5V9.26q0-2.37 2.03-3.5ZM3.18 7.28 12 12.22l8.82-4.94M12 12.22v9.31'
  const thorax = line('M5.74 13.68c0-5.26 1.55-6.63 6.26-6.63s6.26 1.37 6.26 6.63c0 5.49-1.71 7.82-6.26 7.82s-6.26-2.33-6.26-7.82Z')
  const legs = mirror(line('M5.92 10.12Q3.27 9.88 2.4 7.67M2.02 13.88h3.66M6.48 17.88q-2.91.14-3.9 2.61'))
  const hourglass = line('M6.86 2.29h10.28c2 0 2.59.81 2.05 2.74-.77 2.75-2.83 5.05-7.19 6.97-4.36-1.92-6.42-4.22-7.19-6.97-.54-1.93.05-2.74 2.05-2.74Z')
  const sand = opposite(hourglass)
  const stack = 'M9.94 3.13q2.06-1.02 4.12 0l6.65 3.3q2.66 1.32 0 2.64l-6.65 3.3q-2.06 1.02-4.12 0l-6.65-3.3q-2.66-1.32 0-2.64Z'
  const board = line('M2.17 9.19c0-5.53 1.42-6.41 9.83-6.41s9.83.88 9.83 6.41S20.41 15.6 12 15.6s-9.83-.88-9.83-6.41ZM12 15.6l-5.13 5.65M12 15.6l5.13 5.65')
  return {
    BookOpen: glyph(textPage, 2.26),
    BookOpenCheck: glyph([...textPage, line('M8.15 14.79l2.02 2.02q.73.73 1.45-.02l4.22-4.23', 2.42)], 2.26),
    BookOpenText: fileText,
    Edit02: outline(edit, 2.32),
    QuillWrite: outline(quill, 2.34, feather),
    Terminal: outline('M3.18 5.69 9.27 11q1.14 1 0 2l-6.09 5.31M13.25 18.31h7.68', 2.74),
    CommandLine: outline('M2.35 7.44 6.21 11q1.08 1 0 2l-3.86 3.56M9.39 5.73 14.88 11q1.04 1 0 2l-5.49 5.27M15.96 18.27h5.79', 2.43),
    SourceCodeCircle: glyph([circle(12, 12, 9.92), ...code], 2.29),
    SourceCode: glyph([...mirror(line('M6.76 7.38 2.8 11.13q-.92.87 0 1.74l3.96 3.75')), line('M14.28 3.28 9.72 20.72')], 2.5),
    Braces: glyph(mirror(line('M9.18 2.71q-3.78 0-3.78 4.17v1.06q0 3.28-3.26 4.06 3.26.78 3.26 4.06v1.06q0 4.17 3.78 4.17')), 2.52),
    Columns3Cog: glyph([columns, circle(17.22, 17.05, 3.47), ...cog], 2.18, [columns, circle(17.22, 17.05, 4.32), dot(17.22, 17.05, 1.26)]),
    Codesandbox: outline(cube + 'M8.07 3.89 12 6.1l3.93-2.21', 2.14, cube),
    Bug: glyph([thorax, ...legs, line('M8.44 7.39c0-4.57 7.12-4.57 7.12 0M7.98 2.15l1.83 1.96m4.38 0 1.83-1.96M12 12.68v8.52')], 2.19, [thorax, ...legs, line('M9 3.32q3-2.28 6 0M12 12.42v8.68')]),
    HourglassCog: glyph([hourglass, line('M8.64 21.71H6.86c-2 0-2.59-.81-2.05-2.74.77-2.75 2.83-5.05 7.19-6.97'), circle(17.22, 17.05, 3.47), ...cog], 2.19, sand),
    Layers: outline(stack + 'M2.64 12.7l7.4 3.63q1.96.96 3.92 0l7.4-3.63M2.64 17.24l7.4 3.64q1.96.96 3.92 0l7.4-3.64', 2.23,
      stack + 'M2.49 15.8l7.47 4.18q2.04 1.14 4.08 0l7.47-4.18'),
    ListChecks: outline('m2.27 6.58 1.97 2.03q.66.68 1.3-.01l3.58-3.91M13.15 6.71h8.53M2.27 16.58l1.97 2.03q.66.68 1.3-.01l3.58-3.91M13.15 16.71h8.53', 2.46),
    ListTodo: outline('M2.16 6.65c0-2.68.58-3.2 3.33-3.2s3.33.52 3.33 3.2-.58 3.2-3.33 3.2-3.33-.52-3.33-3.2ZM2.16 17.35c0-2.68.58-3.2 3.33-3.2s3.33.52 3.33 3.2-.58 3.2-3.33 3.2-3.33-.52-3.33-3.2ZM13.48 6.65h8.27M13.48 17.35h8.27', 2.31),
    CoPresent: glyph([board, line('M7.16 7.04h9.68M7.16 11.33h5.13', 2.06)], 2.25, [board, line('M7.71 9.19h8.58')]),
    Waypoints: glyph([circle(5.08, 4.76, 2.82), circle(18.92, 19.24, 2.82), line('M7.9 4.76h9.91a3.62 3.62 0 1 1 0 7.24H6.19a3.62 3.62 0 1 0 0 7.24h9.91')], 2.22)
  } satisfies ContourSet
}

// The two shoulders are reflected about x=12, including on open pages
// where the bottom right is left clear for a badge.
const shoulders = 'C3.56 3.21 5.44 2.2 12 2.2S20.44 3.21 20.44 8.05'
const page = line('M3.56 8.05' + shoulders + 'v7.9c0 4.84-1.88 5.85-8.44 5.85s-8.44-1.01-8.44-5.85Z')

function fileGlyphs() {
  const openBase = 'M1.74 10.84v2.46c0 6.25 1.2 7.48 7.32 7.48'
  const badgeFolder = line(flap + 'C20.23 6.5 21.62 7.52 22.11 11.2' + openBase)
  const wideBadgeFolder = line(flap + 'C19.8 6.5 21.05 7.22 21.73 9.14' + openBase)
  const tree = glyph([line('M2.02 5.95c0-2.75.67-3.36 3.98-3.36s3.98.61 3.98 3.36S9.31 9.31 6 9.31s-3.98-.61-3.98-3.36ZM13.85 18.05c0-2.75.67-3.36 4.06-3.36s4.07.61 4.07 3.36-.68 3.36-4.07 3.36-4.06-.61-4.06-3.36ZM6 9.31v3.77q0 4.97 5.35 4.97h2.5M14.52 5.95h7.07')], 2.27)
  const corner = line('M7.72 21.56C4.43 21.08 3.56 19.7 3.56 15.95v-7.9' + shoulders)
  const penPage = line('M6.58 21.31C4.24 20.62 3.56 19.26 3.56 15.95v-7.9' + shoulders)
  const search = glyph([corner, ...searchBadge], 2.29)
  const pane = 'M2.09 12c0-7.82.6-8.69 3.84-8.69s3.84.87 3.84 8.69-.6 8.69-3.84 8.69S2.09 19.82 2.09 12Z'
  // Rotating the pair keeps the original on the left/top and the revision
  // on the right/bottom. The outline still follows the button foreground.
  const pair: Drawing = [
    ['path', { d: pane, fill: 'var(--color-rose-400)' }],
    ['path', { d: pane, fill: 'var(--color-emerald-400)', transform: 'translate(12.14 0)' }]
  ]
  return {
    FolderPlus: glyph([badgeFolder, line('M17.42 12.84v8.71M13.07 17.19h8.71', 2.54)], 2.37),
    FolderX: glyph([wideBadgeFolder, line('M14.06 13.83l6.72 6.72m0-6.72-6.72 6.72', 2.54)], 2.37),
    FolderInput: glyph([badgeFolder, line('M21.89 17.25h-8.84M16.82 13.22l-3.23 3.24q-.77.79 0 1.58l3.23 3.24')]),
    FolderSearch: glyph([wideBadgeFolder, ...searchBadge], 2.26),
    FolderKanban: outline(folder + 'M7.45 11.3v5.07M12 11.3v2.41M16.55 11.3v3.89', 2.2),
    FolderTree: tree,
    ListTree: tree,
    FileText: fileText,
    ScrollText: fileText,
    FileCode2: glyph([page, ...mirror(line('M10.05 9.01 7.09 12l2.96 2.99', 2.13))], 2.29),
    FileDiff: glyph([page, line('M7.67 9.68h5.86M10.6 6.75v5.86M11.17 16.36h5.12', 2.17)], 2.29),
    FileHistory: glyph([corner, circle(16.74, 16.48, 5.21), line('M16.74 14.04v2.53l1.84 1.01', 1.87)], 2.18),
    FileSearch: search,
    FileSearch2: search,
    FileX: glyph([corner, line('M13.19 12.92l8.01 8.01m0-8.01-8.01 8.01')]),
    FilePlus2: glyph([corner, line('M16.97 12.2v9.51M12.21 16.96h9.51')]),
    FilePen: glyph([penPage, line('M10.82 18.39q.13-.81.81-1.49l4.93-4.93a2.8 2.8 0 0 1 3.96 3.96l-4.93 4.93q-.68.68-1.49.81l-3.72.44Z')], 2.23),
    FileShield: glyph([corner, line('M16.57 10.97c1.21.76 3.06 1.4 5.17 1.78.1 4.69-1.54 7.54-5.17 9.14-3.63-1.6-5.27-4.45-5.17-9.14 2.11-.38 3.96-1.02 5.17-1.78Z')], 2.23),
    Diff: glyph([line(frame), line('M12 3.4v17.2M5.12 12h3.63M15.03 12h3.88M16.97 10.06v3.88', 1.94)], 2.21,
      [line(frame), line('M5.28 12h4.05M13.87 12h4.83M16.29 9.58v4.84', 2.12)]),
    DiffSideBySide: glyph(pair, 2.06),
    DiffStacked: glyph(rotate(pair, 90), 2.06),
    DiffPlusMinus: outline('M2.13 7.12h8.13M6.2 3.06v8.13M16.87 3.04 7.13 20.96M13.74 16.88h8.13', 2.46),
    Square: outline(square),
    SquarePlus: outline(square + 'M7.8 12h8.4M12 7.8v8.4'),
    SquareDot: glyph([line(square), dot(12, 12, 3.11)]),
    XSquare: outline(square + 'M8.83 8.83l6.34 6.34m0-6.34-6.34 6.34'),
    CheckSquareOffset: outline('M12.6 2.54C3.91 2.54 2.48 3.51 2.48 12c0 8.04 1.39 9.52 9.52 9.52s9.52-1.48 9.52-9.52M7.47 11.12l3.32 3.32q.95.95 1.83-.04l8.97-10.03')
  } satisfies ContourSet
}

function restoreGlyphs() {
  const back = line('M8 11.45h4.57c2.55 0 3.68 1 3.68 3.54M10.68 8.55l-2.52 2.45q-.49.47 0 .94l2.52 2.45', 2.1)
  return {
    RestoreFiles: glyph([page, back], 2.29),
    RestoreConversation: glyph([line(bubble), ...transform([back], 'translate(-.94 -2.05) scale(1.08)')], 2.28)
  } satisfies ContourSet
}

function browserGlyphs(lens: Drawing) {
  const tray = line('M2.61 14.6c0 5.8 1.22 6.85 7.36 6.85h4.06c6.14 0 7.36-1.05 7.36-6.85')
  const transfer = line('M12 2.28v13.07M7.39 10.74l3.76 3.93q.85.89 1.7 0l3.76-3.93', 2.55)
  const up = transform([transfer], 'translate(0 17.63) scale(1 -1)')
  const download = glyph([tray, transfer])
  const corner = [line('M2.37 8.06c0-4.89.8-5.69 5.69-5.69')]
  const scan = [0, 90, 180, 270].flatMap(angle => rotate(corner, angle))
  const zoom = line('M7.04 10.75h7.42', 2.28)
  const image = glyph([line(frame), dot(7.91, 8.79, 1.82), line('M2.75 17.07l3.39-3.17q1.86-1.74 3.79-.04l1.63 1.44 3.42-3.7q1.94-2.1 4.1-.16l2.8 2.53')], 2.2,
    [line(frame), dot(7.8, 8.99, 1.76), line('M2.76 17.02l2.75-2.44q1.72-1.53 3.71-.18l1.65 1.12 3.6-3.75q1.91-1.99 4.02-.32l3.19 2.53')])
  const camera = line('M2 13.74c0-5.14.67-6.39 3.95-7.04 1.69-.33 1.64-1.23 2.44-2.64C8.93 3.11 9.77 2.8 12 2.8s3.07.31 3.61 1.26c.8 1.41.75 2.31 2.44 2.64 3.28.65 3.95 1.9 3.95 7.04 0 6.33-1.51 7.46-10 7.46S2 20.07 2 13.74Z')
  const cursor = 'M3.08 5.67q-1.47-4.1 2.59-2.59l14.51 5.54q3.03 1.15.08 2.5l-5.55 2.51q-.75.34-1.08 1.08l-2.51 5.55q-1.35 2.95-2.5-.08Z'
  const click = line('M9.14 10.99q-1-2.86 1.85-1.85l9.83 3.58q2.4.87.09 1.92l-4.21 1.91-2.06 4.36q-1.05 2.31-1.92-.09Z')
  const rays = line('M3.27 3.27 5.9 5.9M11.41 2.01v3.01M2.01 11.41h3.01')
  const outward = line('M14.08 9.92l6.93-6.93M14.39 2.88h4.77q1.96 0 1.96 1.96v4.77')
  const inward = line('m14.02 9.98 6.99-6.99M14 3.39v4.65q0 1.96 1.96 1.96h4.65')
  const popout = line('M10.46 3.1C3.46 3.1 2.71 4.79 2.71 12.39c0 7.51 1.31 8.9 8.9 8.9 7.6 0 9.29-.75 9.29-7.75M10 14 21.06 2.94M14.88 2.76h4.48q1.88 0 1.88 1.88v4.48')
  return {
    Download: download,
    InstallingUpdates: download,
    Upload: glyph([tray, ...up]),
    ArrowDownToLine: glyph([line('M3.75 21.06h16.5'), transfer]),
    ArrowUpFromLine: glyph([line('M3.75 21.06h16.5'), ...up]),
    CloudDownload: outline('M5.62 17.83a5.11 5.11 0 0 1-.41-9.72 6.97 6.97 0 0 1 13.58 0 5.11 5.11 0 0 1-.41 9.72M12 11.05v10.33M8.59 18.24l2.75 2.79q.66.67 1.32 0l2.75-2.79', 2.28),
    ZoomOut: glyph([...lens, zoom], 2.41),
    ZoomIn: glyph([...lens, zoom, line('M10.75 7.04v7.42', 2.28)], 2.41),
    SearchX: glyph([...lens, line('M7.97 7.97l5.56 5.56m0-5.56-5.56 5.56', 2.23)], 2.37),
    SearchCode: glyph([...lens, line('M8.98 8.16 6.34 10.75l2.64 2.59M12.52 8.16l2.64 2.59-2.64 2.59', 2.02)], 2.34,
      [...lens, line('M12.4 7.35 9.1 14.15')]),
    Maximize2: glyph(opposite(outward), 2.49),
    Minimize2: glyph(opposite(inward), 2.49),
    ExternalLink: glyph([popout]),
    SquareArrowOutUpRight: outline('M8.14 8.06c0-4.68.84-5.64 6.7-5.64 5.84 0 6.74 1.05 6.74 6.74 0 5.86-.96 6.7-5.64 6.7-6.84 0-7.8-.96-7.8-7.8ZM4.08 9.32c-1.32.98-1.66 2.34-1.66 5.4 0 5.68.82 6.86 6.86 6.86 3.06 0 4.42-.34 5.4-1.66', 2.35),
    WrapText: outline('M2.8 4.1h18.4M2.8 10.41h13.86c3.37 0 4.69 1.14 4.69 3.96s-1.32 3.96-4.69 3.96h-5.51m2.85-3.18-2.59 2.59q-.59.59 0 1.18L14 21.51M2.8 18.33h3.16', 2.25),
    Image: image,
    ImageIcon: image,
    Camera: glyph([camera, circle(12, 13.2, 3.91)], 2.29),
    Compass: outline('M19.75 2.86q2.53-1.08 1.44 1.44L14.31 20.5q-1.06 2.52-1.92-.07l-2.13-6.64-6.64-2.13q-2.59-.86-.07-1.92Z'),
    Safari: glyph([circle(12, 12, 9.91), line('M16.38 7.62 14.07 14.07 7.62 16.38 9.93 9.93Z', 2.14)]),
    ScanSearch: glyph([...scan, circle(11.16, 11.16, 4.45), line('m14.36 14.36 2.68 2.68')], 2.33),
    Focus: glyph([...scan, circle(12, 12, 4.67)], 2.36),
    ScanText: glyph([...scan, line('M7.21 7.62h9.58M7.21 12h9.58M7.21 16.38h5.67', 2.07)], 2.31,
      [...scan, line('M7.28 9.52h9.44M7.28 14.48h6.07')]),
    Selection: glyph([...scan, ...[0, 90, 180, 270].flatMap(angle => rotate([dot(12, 2.37, 1.29)], angle))], 2.52, scan),
    MousePointer2: outline(cursor, 2.42),
    MousePointerClick: glyph([click, rays, line('M17.71 4.2l-1.93 1.93M4.2 17.71l1.93-1.93')], 2.23, [click, rays]),
    Play: outline('M5.02 6.5c0-3.93 1.99-5.12 5.46-3.09l8.7 5.1c3.94 2.31 3.94 4.67 0 6.98l-8.7 5.1c-3.47 2.03-5.46.84-5.46-3.09Z'),
    Pause: outline('M7.64 4.02v15.96M16.36 4.02v15.96', 3.16)
  } satisfies ContourSet
}

function mediaGlyphs() {
  const speaker = line('M2 12c0-4.23.55-4.97 3.8-5.07.91-.03 1.38-.23 2.1-.82l2.81-2.33c1.94-1.61 2.95-1.07 2.95 1.39v13.66c0 2.46-1.01 3-2.95 1.39L7.9 17.89c-.72-.59-1.19-.79-2.1-.82C2.55 16.97 2 16.23 2 12Z')
  const notes = line('M9.05 17.76c0 2.24-1.53 3.69-3.88 3.69-2.09 0-3.11-1-3.11-2.77 0-2.41 2.4-3.68 6.99-3.68ZM21.52 14.46c0 2.24-1.53 3.69-3.88 3.69-2.09 0-3.11-1-3.11-2.77 0-2.41 2.4-3.68 6.99-3.68ZM9.05 15V7.79q0-2.67 2.51-3.32l7.2-1.85q2.76-.71 2.76 2.04V12')
  const printer = line('M6.09 7.44C6.09 2.96 6.88 2.2 12 2.2s5.91.76 5.91 5.24M6.14 17.48C2.71 17.34 2 16.56 2 12.48c0-4.4.87-5.04 5.35-5.04h9.3c4.48 0 5.35.64 5.35 5.04 0 4.08-.71 4.86-4.14 5M6.12 14.36h11.76v3.41c0 3.44-.63 3.99-5.88 3.99s-5.88-.55-5.88-3.99Z')
  const earth = circle(12, 12, 9.9)
  const coasts = line('M9.24 2.83l.86 2.83q.84 2.73-1.74 3.57L5.95 10l-3.48-.49M21.54 9.76l-3.61-.88q-2.01-.49-3.21 1.2l-1.77 2.5q-1.27 1.79.71 2.84l2.39 1.27.69 3.85')
  return {
    Globe2: glyph([earth, coasts, line('M2.56 14.71l3.79.9q2.67.64 2.67 3.35v2.13')], 2.18, [earth, coasts]),
    Navigation: outline('M10.19 4.12c1.21-2.92 2.41-2.92 3.62 0l6.58 15.31q1.22 2.83-1.52 1.41l-5.75-2.98q-1.12-.58-2.24 0l-5.75 2.98q-2.74 1.42-1.52-1.41Z'),
    StepForward: outline('M3 6.12c0-3.06 1.4-3.68 3.88-2.02l8.21 5.48q3.61 2.42 0 4.84L6.88 19.9C4.4 21.56 3 20.94 3 17.88ZM21.29 3.85v16.3', 2.42),
    Volume2: glyph([speaker, line('M17.16 8.99a5.1 5.1 0 0 1 0 6.02M19.96 6.08a9.61 9.61 0 0 1 0 11.84', 2.07)], 2.23,
      [speaker, line('M18.55 7.28q3.96 4.72 0 9.44', 2.48)]),
    VolumeX: glyph([speaker, line('M17.27 9.61l4.65 4.78m0-4.78-4.65 4.78')], 2.23),
    MusicNote: glyph([notes, line('M9.05 10.24l12.47-3.22', 2.04)], 2.26, [notes]),
    Printer: glyph([printer, dot(17.92, 10.89, 1.06)], 2.18, [printer]),
    Smartphone: outline('M5.1 12c0-8.61.73-9.97 6.9-9.97S18.9 3.39 18.9 12s-.73 9.97-6.9 9.97S5.1 20.61 5.1 12ZM10.35 17.77h3.3'),
    Subtitle: glyph([line(frame), line('M6.59 10.36h3.53m3.76 0h3.53M6.59 15.18h10.82')], 2.32)
  } satisfies ContourSet
}

function editorGlyphs() {
  const pen = line('M3 15.64c.16-.93.48-1.45 1.13-2.1L14.5 3.17a4.41 4.41 0 0 1 6.24 6.24L10.37 19.78c-.65.65-1.17.97-2.1 1.13l-5.94.96Z')
  const shine = line('M4.82 1.98v5.68M1.98 4.82h5.68', 2.3)
  const wand = line('M3.16 16.99 16.99 3.16a2.72 2.72 0 1 1 3.85 3.85L7.01 20.84a2.72 2.72 0 1 1-3.85-3.85ZM13.47 6.68l3.85 3.85')
  const nib = line('M2.53 21.47 5.48 9.13l7.94-3.48 4.93 4.93-3.48 7.94ZM13.42 5.65l2.09-2.09a3.49 3.49 0 0 1 4.93 4.93l-2.09 2.09')
  const upper = line('M1.95 19.26 6.36 5.92q.8-2.42 1.65 0l4.64 13.34M3.71 14.12h7.15')
  const replace = [tile, line('M14.04 4.9c4.25 0 5.2.79 5.2 5.13')]
  return {
    Hash: outline('M9.69 2.73 6.11 21.27M17.89 2.73l-3.58 18.54M3.73 8.12h17.86M2.41 15.88h17.86', 2.46),
    ListIndentIncrease: outline('M2.92 3.97h18.16M2.92 20.03h18.16M12.07 9.33h9.01M12.07 14.67h9.01M3.37 8.92l2.48 2.34q.79.74 0 1.48l-2.48 2.34'),
    Replace: glyph([...replace, ...rotate(replace, 180)], 2.32),
    PenNib: glyph([nib, line('M2.53 21.47l6.76-6.76'), circle(10.78, 13.22, 2.14)], 2.21,
      [nib, line('M2.53 21.47l8.25-8.25'), dot(10.78, 13.22, 2.04)]),
    PencilSparkles: glyph([pen, shine, line('M12.71 5.03l6.24 6.24')], 2.26, [pen, shine]),
    WandSparkles: glyph([wand, ...opposite(shine)], 2.22),
    Stamp: outline('M3.93 21.26h16.14M3.48 16.98c0-3.58 1.42-5.22 4.78-5.56q2.24-.22.76-2.27a4.12 4.12 0 1 1 5.96 0q-1.48 2.05.76 2.27c3.36.34 4.78 1.98 4.78 5.56Z', 2.29),
    StickyNotePlus: outline('M2.36 12c0-8.29 1.35-9.64 9.64-9.64s9.64 1.35 9.64 9.64q0 1.41-1.27 2.68l-5.69 5.69Q13.41 21.64 12 21.64c-8.29 0-9.64-1.35-9.64-9.64ZM13.16 21.4c0-6.82 1.42-8.24 8.24-8.24M6.55 9.48h5.86M9.48 6.55v5.86', 2.2),
    TextFont: glyph([upper, line('M15.83 10.72c3.69-1.35 5.9-.39 5.9 3.66v4.88m-.15-4.72c-4.32-.55-6.32.36-6.32 2.59 0 2.63 3.92 3.11 6.32.67', 1.99)], 2.17),
    TextSearch: glyph([line('M2.73 4.51h18.54M2.73 11.03H8.7M2.73 17.55h4.59'), ...searchBadge]),
    Type: outline('M3.09 8V6.77c0-2.41.65-3.01 3.12-3.01h11.58c2.47 0 3.12.6 3.12 3.01V8M12 3.76v16.48M7.8 20.24h8.4', 2.54),
    Article: glyph([line(square), line('M7.7 7.69h8.6M7.7 12h8.6m-8.6 4.31h4.94', 2.06)], 2.29,
      [line(square), line('M7.59 9.47h8.82M7.59 14.53h5.52')])
  } satisfies ContourSet
}

function workspaceGlyphs() {
  const book = line('M20.18 8.29c0-5.16-1.4-6.07-7.7-6.07-7.71 0-9.42 1.04-9.42 7.15v8.86c0 2.6 1.3 3.41 5.21 3.41M3.06 18.23q0-3.61 4.77-3.61')
  const branch = [circle(5.64, 5.06, 2.8), circle(5.64, 18.94, 2.8), line('M5.64 7.86v8.28')]
  const column = line('M2.33 8.01c0-4.94.62-5.68 3.76-5.68s3.76.74 3.76 5.68-.62 5.68-3.76 5.68-3.76-.74-3.76-5.68ZM2.33 19.75c0-1.58.56-1.92 3.76-1.92s3.76.34 3.76 1.92-.56 1.92-3.76 1.92-3.76-.34-3.76-1.92Z')
  const barrel = line('M3.32 6.11c0-5.19 17.36-5.19 17.36 0v11.78c0 5.19-17.36 5.19-17.36 0ZM3.32 6.11c0 4.98 17.36 4.98 17.36 0')
  const boxes = line('M10.55 2.78q1.45-.79 2.9 0l2.5 1.37q1.23.67 1.23 2.09v3.68l3.36 1.87q1.28.71 1.28 2.12v3.54q0 1.4-1.23 2.1l-2.49 1.42q-1.21.69-2.46.02L12 19.02l-3.64 1.97q-1.25.67-2.46-.02l-2.49-1.42q-1.23-.7-1.23-2.1v-3.54q0-1.41 1.28-2.12l3.36-1.87V6.24q0-1.42 1.23-2.09ZM6.82 9.92 12 12.76l5.18-2.84M12 12.76v6.26')
  return {
    BookDownload: glyph([book, line('M16.37 10.51v10.76M12.13 17.35l3.45 3.48q.79.8 1.58 0l3.45-3.48')], 2.33),
    BookSearch: glyph([book, ...searchBadge], 2.29),
    Boxes: glyph([boxes, line('M7.63 4.78 12 7.11l4.37-2.33M12 7.11v5.65', 1.91)], 2.13, [boxes]),
    Dashboard: glyph(opposite(column), 2.22),
    Database: glyph([barrel, line('M3.32 12c0 4.98 17.36 4.98 17.36 0')], 2.27),
    GitGraph: glyph([...branch, circle(18.3, 17.7, 2.91), line('M5.64 7.86c0 2.82 2.31 2.94 6.68 2.94 4.23 0 5.98.63 5.98 3.99')], 2.28),
    GitPullRequest: glyph([...branch, circle(18.36, 18.94, 2.8), line('M18.36 16.14v-5.83c0-3.93-1.19-4.64-5.85-4.64M15.48 2.38l-2.83 2.69q-.62.6 0 1.2l2.83 2.69')], 2.23),
    Inbox: outline('M2.24 13.47 4.5 6.8c.95-2.8 2.16-3.33 7.5-3.33s6.55.53 7.5 3.33l2.26 6.67c.94 6.12-.69 7.06-9.76 7.06s-10.7-.94-9.76-7.06Zm.36-.82h4.11c2.17 0 .94 3.1 5.29 3.1s3.12-3.1 5.29-3.1h4.11', 2.35),
    Shapes: glyph([circle(6.06, 17.7, 3.91), ...rotate([tile], 180), line('M10.54 3.34q1.46-2.54 2.92 0l2.77 4.53q1.25 2.11-1.17 2.11H8.94q-2.42 0-1.17-2.11Z')], 2.24),
    SquareFunction: outline(square + 'M15.68 7.07c-2.56-.67-3.36.42-3.67 2.82l-.55 4.13c-.31 2.4-1.16 3.57-3.58 2.82M8.86 11.78h5.89', 2.31),
    Flask: outline('M8.03 2.5h7.94M9.28 2.5v4.15c0 1.1-.13 1.49-.73 2.46l-5.09 8.27c-1.65 2.69-.56 4.03 3.06 4.03h10.96c3.62 0 4.71-1.34 3.06-4.03l-5.09-8.27c-.6-.97-.73-1.36-.73-2.46V2.5M6.39 12.83c4.34-1.93 6.89 2.12 11.22 0', 2.24)
  } satisfies ContourSet
}

function accountGlyphs() {
  const badge = line('M8.65 3.64q3.35-3.49 6.7 0 4.99-.04 5.01 5.01 3.49 3.35 0 6.7-.02 5.05-5.01 5.01-3.35 3.49-6.7 0-4.99.04-5.01-5.01-3.49-3.35 0-6.7.02-5.05 5.01-5.01Z')
  const fingers = line('M7.12 12.85V6.07a1.84 1.84 0 0 1 3.68 0V9.2 4.03a1.84 1.84 0 0 1 3.68 0V9.2 5.49a1.84 1.84 0 0 1 3.68 0v5.08-2.4a1.84 1.84 0 0 1 3.68 0v4.49c0 6.45-2.44 9.17-8.29 9.17-3.81 0-5.71-1.11-7.92-4.31l-3.08-4.46c-1.55-2.24.93-4.3 2.81-2.25Z')
  const kit = line('M2.07 13.82c0-6.67 1.35-7.57 9.93-7.57s9.93.9 9.93 7.57-1.35 7.57-9.93 7.57-9.93-.9-9.93-7.57ZM8.27 6.25c0-3.16.48-3.98 3.73-3.98s3.73.82 3.73 3.98M8.65 13.82h6.7M12 10.47v6.7')
  return {
    Bookmark: outline('M10.25 3.86q1.75-3.56 3.5 0l1.88 3.8 4.21.61q3.99.58 1.06 3.41l-3.05 2.96.72 4.18q.69 4.02-2.89 2.12L12 18.99l-3.68 1.95q-3.58 1.9-2.89-2.12l.72-4.18-3.05-2.96q-2.93-2.83 1.06-3.41l4.21-.61Z', 2.33),
    Hand: glyph([fingers], 2.04),
    Anonymous: glyph([line('M2.19 10.79h19.62M5.83 10.79l1.26-5.51c.53-2.31 1.47-2.72 3.43-2.08q1.48.48 2.96 0c1.96-.64 2.9-.23 3.43 2.08l1.26 5.51M10.32 17.78q1.68-1.16 3.36 0'), circle(6.68, 17.78, 3.56), circle(17.32, 17.78, 3.56)], 2.19),
    UserRoundArrowLeft: glyph([circle(10.07, 6.84, 4.48), line('M2.25 20.78q.52-6.49 6.92-6.49M21.93 17.62h-9.35M16.04 13.72l-3.26 3.22q-.69.68 0 1.36l3.26 3.22')], 2.35),
    LogOut: outline('M13.4 3.24C12.42 2.68 11.33 2.5 9.32 2.5c-6.14 0-7.2 1.52-7.2 9.5s1.06 9.5 7.2 9.5c2.01 0 3.1-.18 4.08-.74M9.96 12h11.47M16.8 6.91l4.43 4.27q.85.82 0 1.64l-4.43 4.27'),
    Power: outline('M12 2.12v9.68M6.26 5.08a9.22 9.22 0 1 0 11.48 0', 2.56),
    PlugZap: outline('M9.83 21.53v-3.62C4.77 17.91 3 16.02 3 10.44V8.96q0-1.56 1.56-1.56h11.71M6.38 2.4v5m7.06-5v5M18.81 11.06l-5.12 5.82h7.53l-4.19 4.8', 2.34),
    BadgeCheck: glyph([badge, line('M7.91 12.13l2.13 2.17q.8.81 1.57 0l4.56-4.76', 2.42)], 2.26),
    FirstAidKit: glyph([kit], 2.29),
    Stethoscope: glyph([line('M5.46 2.97H4.08q-1.78 0-1.78 1.78v2.87c0 4.26 1.82 6.05 5.69 6.05s5.69-1.79 5.69-6.05V4.75q0-1.78-1.78-1.78h-1.38M7.99 13.67v1.92c0 4.17 1.68 5.86 5.59 5.86s5.59-1.69 5.59-5.86v-1.86'), circle(19.17, 11, 2.73)], 2.24)
  } satisfies ContourSet
}

function controlGlyphs() {
  const arrow = (angle: number) => glyph(rotate([line('M3.16 12h17.4M13.21 4.54l6.54 6.3q1.2 1.16 0 2.32l-6.54 6.3')], angle), 2.64)
  const bars = line('M2.84 4.67h8.25M2.84 12h6.32M2.84 19.33h4.4')
  const sort = line('M17.33 4.24v15.13M13.24 15.58l3.32 3.42q.77.79 1.54 0l3.32-3.42')
  const more = [dot(4.74, 12, 1.95), dot(12, 12, 1.95), dot(19.26, 12, 1.95)]
  const hand = line('M7.05 10.17c2.49-1.76 3.74-3.8 4.42-6.55.63-2.58 4.58-1.96 4.54 1.41-.02 1.33-.46 2.62-.85 3.72h2.86c3.72 0 4.47 1.27 3.74 4.8l-.61 2.99c-.84 4.07-2.01 4.86-6.93 4.86H7.07c-4.26 0-4.92-.73-4.92-5.74 0-4.73.65-5.49 4.9-5.49v11.16')
  return {
    ArrowRight: arrow(0),
    ArrowDown: arrow(90),
    ArrowLeft: arrow(180),
    ArrowUp: arrow(270),
    ArrowUpRight: outline('M4.6 19.4 19.11 4.89M5.8 4.53h9.24c3.56 0 4.43.87 4.43 4.43v9.24', 2.63),
    ArrowDownUp: glyph(opposite(line('M6.62 3.08v17.67M2.47 16.83l3.35 3.46q.8.83 1.6 0l3.35-3.46')), 2.47),
    ArrowLeftFromLine: outline('M21 3.26v17.48M16.12 12H2.97M8.87 5.89l-5.16 5.06q-1.07 1.05 0 2.1l5.16 5.06', 2.53),
    ArrowBigRightDash: outline('M2.37 8.51v6.98M7.01 8.51h5.04V5.28q0-2.13 1.68-.8l7.15 5.91q1.95 1.61 0 3.22l-7.15 5.91q-1.68 1.33-1.68-.8v-3.23H7.01Z', 2.32,
      'M2.37 8.51v6.98M7.13 12h13.98M14.9 5.43l5.75 5.67q.91.9 0 1.8l-5.75 5.67'),
    ArrowDownWideNarrow: glyph([bars, sort]),
    ArrowUpNarrowWide: glyph(transform([bars, sort], 'translate(0 24) scale(1 -1)')),
    MoreHorizontal: glyph(more),
    MoreVertical: glyph(rotate(more, 90)),
    Minus: outline('M3.82 12h16.36', 2.7),
    Check: outline('M3.61 12.29l5.02 4.91q1.04 1.02 2.03-.07L20.55 6.17', 2.78),
    X: outline('M5.28 5.28l13.44 13.44m0-13.44L5.28 18.72', 2.68),
    ThumbsUp: glyph([hand], 2.29),
    ThumbsDown: glyph(transform([hand], 'translate(0 24) scale(1 -1)'), 2.29)
  } satisfies ContourSet
}

function statusGlyphs() {
  // The settled states and the waiting arc in status-ring.tsx share r=9.
  // Animated marks use the standard paths at every size.
  const ring = circle(12, 12, 9)
  const check = glyph([ring, line('M7.76 12.04l2.28 2.31q.77.78 1.51 0l4.8-5.03')], 2.43)
  const cancel = glyph([ring, line('M8.96 8.96l6.08 6.08m0-6.08-6.08 6.08')])
  const loader = outline('M21 12a9 9 0 1 1-9-9', 2.62)
  const dial = circle(12, 12, 9.84)
  const alert = glyph([dial, line('M12 6.83v5.57'), dot(12, 16.9)])
  const hands = line('M12 6.58v4.58c0 .87.2 1.23.98 1.69l3.19 1.9')
  const half = line('M12 2.22a9.78 9.78 0 0 1 0 19.56M12 6.9v10.2')
  const ticks = (count: number) => Array.from({ length: count }, (_, i) =>
    rotate([dot(12, 2.22, 1.31)], -180 * (i + 1) / (count + 1))).flat()
  const dashed = (count: number, arc: Mark) => Array.from({ length: count }, (_, i) =>
    rotate([arc], i * 360 / count)).flat()
  const bulb = line('M9.1 21.43q2.9.66 5.8 0M12 2.05c-5.03 0-7.88 2.92-7.88 7.04 0 2.74 1.11 4.14 2.82 5.88 1.63 1.66.48 2.45 5.06 2.45s3.43-.79 5.06-2.45c1.71-1.74 2.82-3.14 2.82-5.88 0-4.12-2.85-7.04-7.88-7.04Z')
  return {
    LoaderCircle: loader,
    Loader2: loader,
    CircleCheck: check,
    CheckCircle2: check,
    CircleX: cancel,
    XCircle: cancel,
    Ban: glyph([ring, line('M5.63 5.63l12.74 12.74')]),
    Circle: glyph([dial]),
    CircleOff: outline('M7.96 3.04a9.83 9.83 0 0 1 13 13M16.04 20.96a9.83 9.83 0 0 1-13-13M3.02 3.02l17.96 17.96'),
    CircleDashed: glyph(dashed(8, line('M10.38 3.15a9 9 0 0 1 3.24 0')), 2.34,
      dashed(6, line('M9.72 3.29a9 9 0 0 1 4.56 0'))),
    CircleHelp: glyph([dial, line('M8.98 9.09c.41-3.8 6.07-3.54 6.07-.16 0 2.28-3.05 2.24-3.05 4.15', 2.24), dot(12, 17.18, 1.42)], 2.34),
    CircleAlert: alert,
    AlertCircle: alert,
    Info: glyph([dial, line('M12 11.5v5.55', 2.58), dot(12, 7.04, 1.57)]),
    AlertTriangle: glyph([line('M8.51 5.54c2.23-4.11 4.75-4.11 6.98 0l5.47 10.09c1.99 3.67.83 5.39-3.25 5.39H6.29c-4.08 0-5.24-1.72-3.25-5.39ZM12 8.82v3.73'), dot(12, 16.66, 1.36)], 2.31),
    ShieldCheck: outline('M12 2.1c2.38 0 4.2 1.8 7.66 2.73 1.23.33 1.51.96 1.51 2.88 0 6.82-3.19 11.57-8.09 13.87q-1.08.51-2.16 0c-4.9-2.3-8.09-7.05-8.09-13.87 0-1.92.28-2.55 1.51-2.88C7.8 3.9 9.62 2.1 12 2.1ZM8.05 11.49l2.23 2.28q.69.7 1.4-.03l4.41-4.56'),
    Clock: glyph([dial, hands]),
    Clock3: glyph([dial, line('M12 6.61v3.93q0 1.62 1.62 1.62h3.45')]),
    History: glyph([line('M3.57 7.54a9.68 9.68 0 1 1 0 8.92'), dot(2.47, 12, 1.55), hands]),
    Timer: glyph([half, ...ticks(6), dot(12, 12, 2.17)], 2.36, [half, ...ticks(4), dot(12, 12, 2.17)]),
    Zap: outline('M13.33 2.66c1.17-1.31 1.97-.96 1.66.79l-1.17 6.54h5.17q3.21 0 1.07 2.41l-9.39 8.94c-1.17 1.31-1.97.96-1.66-.79l1.17-6.54H5.01q-3.21 0-1.07-2.41Z'),
    Lightbulb: glyph([bulb, line('M9.21 9.26l2.79 2.63 2.79-2.63M12 11.89v5.4', 2.15)], 2.29,
      [bulb, line('M9.21 9.26l2.1 2.01q.69.66 1.38 0l2.1-2.01')])
  } satisfies ContourSet
}
