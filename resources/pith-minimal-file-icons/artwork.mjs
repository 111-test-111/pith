// Pith Minimal file glyphs. Draw at the UI pack's compact optical size on a
// 24-unit grid. Facet and DSH share the 1.5-unit cut with flat ends and rounded joins.
const ink = (light, dark) => ({ light, dark })
const slate = ink('#667889', '#afc0d1')
const graphite = ink('#505965', '#c6d0da')
const blue = ink('#326fc1', '#89bdff')
const indigo = ink('#5265b2', '#a5b7ff')
const violet = ink('#7057bc', '#bfaeff')
const pink = ink('#b3447c', '#f795c6')
const red = ink('#ce5057', '#ff9899')
const orange = ink('#bf592e', '#ffac82')
const amber = ink('#a26b0b', '#ffd477')
const green = ink('#20805f', '#77dcb5')
const teal = ink('#127f7b', '#70d9d0')
const cyan = ink('#167f9a', '#74d3e9')

// Interpolate dot radii between the light (85%) and standard (100%) cuts.
const dot = (cx, cy, r = 1.6) => width =>
  `<circle cx="${cx}" cy="${cy}" r="${Math.max(1.1, r * (1 - (2 - width) * .3))}" stroke="none" fill="currentColor"/>`
const ring = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`
const oval = (cx, cy, rx, ry) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`
const shade = d => `<path d="${d}" stroke="none" fill="currentColor" opacity=".16"/>`
const tile = '<rect x="2" y="2" width="20" height="20" rx="2.5" stroke="none" fill="currentColor" opacity=".16"/>'
const screen = '<rect x="2" y="3.5" width="20" height="17" rx="2" stroke="none" fill="currentColor" opacity=".16"/>'
function draw(color, path, ...details) {
  return {
    color,
    svg(width) {
      const body = details.map(detail => typeof detail === 'function' ? detail(width) : detail).join('')
        + (path ? `<path d="${path}"/>` : '')
      return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="butt" stroke-linejoin="round">${body}</svg>\n`
    }
  }
}

// Keep Pith's existing brand artwork intact, including the embedded palettes.
// Every other key needs its own compact drawing. No implicit theme fallback.
export const sharedMarks = new Set([
  'angular', 'apk', 'astro', 'blend', 'bun', 'cmake', 'dart', 'docker',
  'eslint', 'fig', 'git', 'go', 'gql', 'gradle', 'java', 'jl', 'jsx',
  'kt', 'lua', 'mdx', 'nginx', 'npm', 'nuxt', 'pdf', 'perl', 'php', 'pnpm',
  'prettier', 'prisma', 'py', 'r', 'ruby', 'rust', 'sass', 'sketch',
  'sql', 'svelte', 'swift', 'tailwind', 'tf', 'tsx', 'vite', 'vitest', 'vscode',
  'vue', 'wasm', 'webpack', 'yarn'
])

// Closed outlines. On stacked sheets the front edge completes the back one.
const page = (fold, inset = 4.5, top = 2.5) => `M${inset} ${top + 1.5}q0-1.5 1.5-1.5H${24 - inset - fold}l${fold} ${fold}V${22.5 - top}q0 1.5-1.5 1.5H${inset + 1.5}q-1.5 0-1.5-1.5Z`
const frame = 'M3 6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2Z'
const sheets = 'M8 16H3V3h13v5M8 8h13v13H8Z'
const cube = 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5ZM3.5 7.5 12 12l8.5-4.5M12 12v9'
const archive = 'M3 3.5h18v4H3ZM4 7.5v11q0 2 2 2h12q2 0 2-2v-11'
const brackets = 'M6.5 4H3v16h3.5M17.5 4H21v16h-3.5'
const s = 'M18.5 7.75C16.25 6 12.75 7 12.75 9.25c0 3.5 6.25 1.75 6.25 5.25 0 2.75-4.25 3.5-6.75 1.5'
const spokes = 'M12 2.5V5m0 14v2.5M2.5 12H5m14 0h2.5M5.25 5.25 7 7m10 10 1.75 1.75M5.25 18.75 7 17M17 7l1.75-1.75'
const gear = (color, mark) => draw(color, spokes + mark, ring(12, 12, 7))
const deletion = `<style>@media(prefers-color-scheme:dark){:root{--deletion:${red.dark}}}</style><path d="M7 17.5h10" stroke="var(--deletion,${red.light})"/>`
const play = 'M9.5 8v8l6.5-4Z'

// Keep the paper and fold outside the letter band. White monograms inherit
// the compact stroke, while the band retains enough contrast in both themes.
function foldedPage(color, band, letter) {
  return draw(color, '',
    '<g fill="currentColor" stroke="none">',
    '<path d="M3 4q0-2.5 2.5-2.5H15l6 6v12.5q0 2.5-2.5 2.5h-13Q3 22.5 3 20Z" opacity=".3"/>',
    '<path d="M15 1.5v4.5q0 1.5 1.5 1.5H21Z" opacity=".8"/>',
    `<rect x="1.75" y="8.25" width="20.5" height="11.25" rx="2.25" fill="${band}"/>`,
    '</g>',
    width => `<path d="${letter}" stroke="#fff" stroke-width="${Math.max(1.8, width)}"/>`)
}

export const minimalFileIcons = {
  // Source, markup and shells
  ts: draw(blue, 'M3.75 7h7M7.25 7v11' + s, tile),
  js: draw(amber, 'M9.5 7v7.25c0 3.25-4 3.75-5.25 1.25' + s, tile),
  dts: draw(blue, 'M10 6v8a2.75 2.75 0 1 1-2.75-2.75H10M12.5 7H20m-3.75 0v11', tile),
  c: draw(blue, 'M18.5 6a8 8 0 1 0 0 12'),
  h: draw(slate, 'M8 6.5v11M16 6.5v11M8 12h8', tile),
  cpp: draw(indigo, 'M12 6a7 7 0 1 0 0 12M8 12h6m-3-3v6M16 12h6m-3-3v6'),
  cs: draw(violet, 'M11 6a7 7 0 1 0 0 12M15 6.5l-2 11M20 6.5l-2 11M11 10h11M10 14h11'),
  code: draw(indigo, 'M10 7.5 5.5 12l4.5 4.5M14 7.5l4.5 4.5-4.5 4.5', tile),
  test: draw(green, 'M8 3h8M10 3v6L3.5 19q-1 2 1.5 2h14q2.5 0 1.5-2L14 9V3M7 14h10', shade('M7 14h10l4 7H3Z')),
  sh: draw(teal, 'M5 7.5l5 4.5-5 4.5M12 16H19', screen),
  bat: draw(slate, 'M4.5 7.5 9 12l-4.5 4.5m7-9L16 12l-4.5 4.5M16 16h4', screen),
  ps: draw(blue, 'M8 7.5l4.5 4.5-5.5 4.5M12 16h5', shade('M5 3.5h17l-3 17H2Z')),
  html: draw(orange, 'M7 7l-4.5 5L7 17M17 7l4.5 5-4.5 5M14 3.5l-4 17'),
  css: draw(violet, 'M10 3 6.5 21M17.5 3 14 21M4 8.5h17M3 15.5h17'),
  less: draw(indigo, brackets + 'M8.5 12h7'),
  xml: draw(orange, 'M8 5l-5.5 7L8 19M16 5l5.5 7-5.5 7M13 9l-2 6'),
  md: draw(indigo, 'M3 18V6l4.25 6L11.5 6v12M18 6v12m-3.5-4 3.5 4 3.5-4'),
  tex: draw(teal, 'M17 5H7l6 7-6 7h10', shade('M3 3h18v18H3Z')),

  // Developer settings, packages and build tools
  json: draw(amber, 'M8 3.5Q5 3.5 5 7v2q0 3-2.5 3Q5 12 5 15v2q0 3.5 3 3.5M16 3.5q3 0 3 3.5v2q0 3 2.5 3Q19 12 19 15v2q0 3.5-3 3.5', dot(12, 9), dot(12, 15)),
  jsonl: draw(amber, 'M9 6H6v12h3M15 6h3v12h-3', tile, dot(12, 10, 1.3), dot(12, 14, 1.3)),
  toml: draw(orange, brackets + 'M8.5 8h7M12 8v9'),
  yaml: draw(red, 'M3 5l6 8 6-8M9 13v7', dot(19, 9), dot(19, 16)),
  ini: draw(slate, spokes, ring(12, 12, 7), ring(12, 12, 2.5)),
  tsconfig: gear(indigo, 'M9.5 9.5h5M12 9.5V15'),
  make: gear(slate, 'M9 15V9l3 4 3-4v6'),
  editor: draw(slate, 'M17 6.5H7v11h10M7 12h7', tile),
  env: draw(green, 'M3 7.5h18M3 16.5h18', dot(7, 7.5, 3), dot(17, 16.5, 3)),
  lock: draw(violet, 'M7 10V7.5a5 5 0 0 1 10 0V10M5 10h14q1 0 1 1v9q0 1-1 1H5q-1 0-1-1v-9q0-1 1-1ZM12 15v2.5', dot(12, 14.75)),
  pkg: draw(red, cube + 'M8 5.25l8.5 4.5v4', shade('M12 12l8.5-4.5v9L12 21Z')),
  pip: draw(indigo, 'M9 17V7h4.5a3 3 0 0 1 0 6H9', shade('M12 2 21 7v10l-9 5-9-5V7Z')),
  node: draw(green, 'M20.5 7 12 2.5 3.5 7v10l8.5 4.5 8.5-4.5ZM9 16V8l6 8V8'),
  next: draw(graphite, 'M8.5 16.5V8l9 11M15.5 7.5V13', ring(12, 12, 9)),
  babel: draw(amber, 'M5.5 18.5 8 5.5h6c6 0 5 6.5-.5 6.5 6 0 4.5 6.5-1.5 6.5ZM7 12h6.5', shade('M2 6l19-3 1 15-19 3Z')),
  cargo: draw(orange, 'M2.5 9 7 4h10l4.5 5ZM4 9v11h16V9M8 20v-7h8v7'),
  compose: draw(cyan, 'M12 3 2.5 7.5 12 12l9.5-4.5ZM7.25 9.75 2.5 12l9.5 4.5 9.5-4.5-4.75-2.25M7.25 14.25 2.5 16.5 12 21l9.5-4.5-4.75-2.25'),
  ci: draw(green, 'M7 12l3.5 3.5 6.75-6.75', ring(12, 12, 9)),
  diff: draw(green, 'M12 5v8m-4-4h8', tile, deletion),
  map: draw(slate, 'M3 4l6 3 6-3 6 3v13l-6-3-6 3-6-3ZM9 7v13m6-16v13'),
  mmd: draw(pink, 'M7 3h10v5H7ZM3 16h7v5H3Zm11 0h7v5h-7ZM12 8v4m-5.5 4v-4h11v4'),
  proto: draw(teal, 'M6 8v8M8 6l9 5M8 18l9-5', ring(6, 5.5, 2.75), ring(6, 18.5, 2.75), ring(18.5, 12, 2.75)),

  // Documents, credentials and personal data
  doc: foldedPage(ink('#509cff', blue.dark), '#316ccc', 'M7 10.75l2.5 6.25 2.5-4.75L14.5 17l2.5-6.25'),
  xls: foldedPage(ink('#32c789', green.dark), '#16805c', 'M9 10.75 15 17m0-6.25L9 17'),
  ppt: foldedPage(ink('#ff8746', orange.dark), '#d2532a', 'M9.5 17v-6.25h3.25a2 2 0 0 1 0 4H9.5'),
  rtf: foldedPage(ink('#9973ef', violet.dark), '#7451c2', 'M8.5 10.75h7M12 10.75V17m-1.25 0h2.5'),
  ipynb: draw(ink('#b8521e', '#ffb368'), 'M10 7.5l4.5 4.5-4.5 4.5M15 16h5',
    '<rect x="4" y="1.75" width="17.5" height="20.5" rx="2.25" stroke="none" fill="#ef8831" opacity=".24"/>',
    '<path d="M6.75 1.75h-.5Q4 1.75 4 4v16q0 2.25 2.25 2.25h.5ZM16 1.75h3.25V7l-1.625-1L16 7Z" stroke="none" fill="#ef8831"/>',
    '<path d="M2.75 6h4m-4 6h4m-4 6h4" stroke="#818ba4"/>'),
  file: draw(slate, page(6) + 'M13.5 2.5v6h6M8 15h8'),
  txt: draw(slate, page(4.5, 3.5, 3) + 'M7.5 11h9m-9 4.5h6.75'),
  book: draw(teal, 'M12 6Q8 3 2.5 4.5V19q5.5-1.5 9.5 1.5 4-3 9.5-1.5V4.5Q16 3 12 6ZM12 6v14.5M17 4v7'),
  epub: draw(teal, 'M5 18.5V6q0-3 3-3h11v18H7.5a2.5 2.5 0 0 1 0-5H19M10 3v8l2.5-2.5L15 11V3'),
  agents: draw(violet, 'M12 4v4M3 11q0-3 3-3h12q3 0 3 3v6q0 3-3 3H6q-3 0-3-3ZM9 12.5v3m6-3v3', dot(12, 3.5, 1.75)),
  changes: draw(green, 'M2 4.5V10h5.5M12 7v5l4 2.5', ring(12, 12, 9)),
  todo: draw(teal, 'M3 6.5l2.5 2.75L10 4.5M13 7h8M3 16.5l2.5 2.75L10 14.5M13 17h8'),
  cert: draw(green, 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6ZM8.5 11.5 11 14l5-5'),
  license: draw(amber, 'M7.5 14 5 21l7-2.5 7 2.5-2.5-7M9 9l2 2 4-4', ring(12, 9, 6.5)),
  key: draw(amber, 'M12 12 3 21m2.5-2.5 2 2m1-5 2 2', ring(15.75, 8.25, 5.5), dot(16.75, 7.25, 1.25)),
  pages: draw(orange, 'M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM7 17l.75-3.75 6.5-6.5 3 3-6.5 6.5Z'),
  keynote: draw(cyan, 'M4 4h16v12H4ZM12 16v5m-4 0h8M7 12l3.5-3 3 1.5L17 7'),
  numbers: draw(green, 'M2.5 20h19M5 20V10m7 10V3m7 17V7'),
  calendar: draw(red, frame + 'M3 9h18M8 2.5V6m8-3.5V6', dot(8, 14, 1.35), dot(12, 14, 1.35), dot(16, 14, 1.35)),
  contact: draw(violet, 'M5.5 19q1-5 6.5-5t6.5 5', tile, ring(12, 8, 3.5)),
  mail: draw(blue, frame + 'M3.5 5l8.5 7 8.5-7'),
  link: draw(blue, 'M8 10l-3.75 3.75a4.25 4.25 0 0 0 6 6L14 16M10 8l3.75-3.75a4.25 4.25 0 0 1 6 6L16 14M8.25 15.75l7.5-7.5'),
  http: draw(cyan, 'M3 12h18M12 3q-8 9 0 18 8-9 0-18', ring(12, 12, 9)),
  rss: draw(orange, 'M4 4a16 16 0 0 1 16 16M4 10a10 10 0 0 1 10 10', dot(5, 19, 2)),

  // Structured data and logs
  db: draw(blue, 'M4 6v12c0 4 16 4 16 0V6M4 12q8 5 16 0', oval(12, 6, 8, 3)),
  csv: draw(green, frame + 'M3 9h18M10 9v11M14 13h4m-4 3.5h4', shade('M3 4h18v5H3Z')),
  parquet: draw(violet, 'M3.5 4H9v10H3.5ZM15 10h5.5v10H15ZM3.5 18H9m6-12h5.5'),
  log: draw(slate, 'M9 5h12M9 12h8M9 19h12', dot(4, 5), dot(4, 12), dot(4, 19)),
  bin: draw(slate, 'M7 5v5m10 4v5M14 5h4v5h-4ZM6 14h4v5H6Z', tile),
  lib: draw(indigo, 'M4 4v16M10 4v16M15 5l5 14'),
  obj: draw(slate, cube),

  // Artwork, photos and typography
  aep: draw(violet, 'M4.5 17 8 7l3.5 10M6 14h4M19 7h-5v10h5m-5-5h4', tile),
  ai: draw(orange, 'M5 17 9.5 6.5 14 17M6.75 13.5h5.5M18 11v6', tile, dot(18, 7, 1.25)),
  indd: draw(pink, 'M5 7h5M7.5 7v10M5 17h5M13 7v10h1.5c6 0 6-10 0-10Z', tile),
  psd: draw(blue, 'M5 17V7h3.5a3 3 0 0 1 0 6H5M18.5 10.5c-5-1.5-6.5 2-2.5 3s3 4.5-2.5 3', tile),
  xd: draw(pink, 'M4.5 7 11 17M11 7 4.5 17M14 7v10h1c6 0 6-10 0-10Z', tile),
  font: draw(violet, 'M4 20 12 4l8 16M7 14h10M2.5 20h4m11 0h4'),
  svg: draw(orange, 'M12 2.5 3.5 12.5 7 17h10l3.5-4.5ZM12 2.5v9M7 17v4h10v-4', dot(12, 11.5, 1.9)),
  eps: draw(orange, 'M3 6h7m4 0h7M3 18Q3 9 10 6m4 0q7 3 7 12M10 4h4v4h-4Z', dot(3, 18), dot(21, 18)),
  ico: draw(amber, 'M12 2.5l3 6 6.5 1-4.75 4.75L18 21l-6-3-6 3 1.25-6.75L2.5 9.5 9 8.5Z'),
  png: draw(cyan, frame + 'M3.5 19l6.5-7 7.5 8', dot(15.5, 9, 1.9)),
  jpg: draw(green, 'M3 8q0-2 2-2h3l2-3h4l2 3h3q2 0 2 2v10q0 2-2 2H5q-2 0-2-2Z', ring(12, 13, 4)),
  webp: draw(teal, 'M5 16l4.5-8 4 6 2-3 3.5 5Z', screen, dot(16, 7.5, 1.45)),
  tiff: draw(blue, sheets + 'M8 18l5-5 8 8'),
  raw: draw(slate, 'M12 3l5.2 9M4.2 7.5h10.4M4.2 16.5l5.2-9M12 21l-5.2-9M19.8 16.5H9.4M19.8 7.5l-5.2 9', ring(12, 12, 9)),
  heic: draw(violet, 'M12 3v18M3 12h18M6 6l12 12M6 18 18 6', dot(12, 12, 2.25)),

  // Audio, video and captions
  mp3: draw(pink, 'M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4'),
  wav: draw(indigo, 'M2.5 12H6l3-9 5.5 18 3.5-12 1.5 3h2'),
  flac: draw(teal, 'M3.5 15v-4a8.5 8.5 0 0 1 17 0v4M3.5 13H8v7H5.5q-2 0-2-2ZM20.5 13H16v7h2.5q2 0 2-2Z'),
  midi: draw(violet, 'M6 6v12M12 6v12M18 6v12', screen, dot(6, 10, 2), dot(12, 14, 2), dot(18, 9, 2)),
  playlist: draw(pink, 'M3 5h9M3 10h7M3 15h4M16 17V4l5 2', oval(12.5, 17, 3.5, 3)),
  avi: draw(indigo, play + 'M5 6v2.5m0 2.25v2.5m0 2.25V18M19 6v2.5m0 2.25v2.5m0 2.25V18', screen),
  gif: draw(violet, 'M7 3h14v13H7ZM7 8H3v12h13v-4M12 7v5l4-2.5Z'),
  mov: draw(blue, 'M3 7q0-2 2-2h9q2 0 2 2v10q0 2-2 2H5q-2 0-2-2ZM16 10l5-3v10l-5-3'),
  mp4: draw(violet, 'M3 9h18M7 9l3-5m4 5 3-5M10 12v6l5-3Z', screen),
  webm: draw(cyan, play, ring(12, 12, 9)),
  srt: draw(teal, 'M5.5 9.5h8m3 0h2m-13 5h2m3 0h8', screen),

  // Archives, installers and temporary files
  zip: draw(amber, archive + 'M8.5 11h7l-7 6h7'),
  rar: draw(pink, 'M3 5h18v14H3ZM3 12h6m6 0h6M12 5v4m0 6v4M9 9h6v6H9Z'),
  tar: draw(orange, archive + 'M9 13h6'),
  seven: draw(violet, 'M3 5h8L5.5 19M14 10h7l-7 9h7'),
  gz: draw(green, 'M6 5v4h4m8-4v4h-4M6 19v-4h4m8 4v-4h-4', tile),
  iso: draw(cyan, 'M12 6q5 0 6 5M12 18q-5 0-6-5', ring(12, 12, 9.5), ring(12, 12, 2.5)),
  dmg: draw(blue, 'M3 14l3-10h12l3 10v4q0 2-2 2H5q-2 0-2-2ZM3 14h18', dot(17, 17, 1.25)),
  jar: draw(orange, 'M4 3h16v4H4ZM6 7v12q0 2 2 2h8q2 0 2-2V7M10 12h4m-4 4h2'),
  exe: draw(blue, frame + 'M3 9h18M10 12v5l4.5-2.5Z'),
  bak: draw(amber, sheets + 'M12 14.5h6M15 11.5l-3 3 3 3'),
  tmp: draw(slate, 'M4 3h16M4 21h16M6 3v2q0 4 6 7-6 3-6 7v2m12 0v-2q0-4-6-7 6-3 6-7V3')
}
