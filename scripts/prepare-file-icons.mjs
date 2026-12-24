#!/usr/bin/env node
/**
 * Prepares Pith and the retained file icon sets. Only icons reachable
 * through the committed maps are copied into public assets.
 *
 * Output is generated and gitignored. Install, dev and build run this offline;
 * delete src/renderer/public/file-icons to force a rewrite.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAllIcons } from 'material-file-icons'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { minimalFileIcons, sharedMarks } from '../resources/pith-minimal-file-icons/artwork.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PITH_DIR = join(root, 'resources/pith-file-icons')
const SOURCE_DIR = join(root, 'resources/bearded-icons')
const TABLER_DIR = join(root, 'resources/tabler-file-icons')
const UNFANCY_DIR = join(root, 'resources/unfancy-file-icons')
const OUT_DIR = join(root, 'src/renderer/public/file-icons')
const MARKER = join(OUT_DIR, '.generated.json')
const map = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/file-icons.map.json'), 'utf8'))
const dshMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/dsh-file-icons.map.json'), 'utf8'))
const dshArtwork = JSON.parse(await readFile(join(root, 'resources/dsh-file-icons/artwork.json'), 'utf8'))
const pithMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/pith-file-icons.map.json'), 'utf8'))
const untitledMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/untitled-ui-file-icons.map.json'), 'utf8'))
const materialCodeMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/material-file-icons.map.json'), 'utf8'))
const pierreMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/pierre-file-icons.map.json'), 'utf8'))
const pierreExtensions = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/pierre-file-icons.extensions.json'), 'utf8'))
const pierrePalette = JSON.parse(await readFile(join(root, 'resources/pierre-icons/palette.json'), 'utf8'))
const unfancyMap = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/unfancy-file-icons.map.json'), 'utf8'))
const unfancyArtwork = JSON.parse(await readFile(join(UNFANCY_DIR, 'artwork.json'), 'utf8'))
const tablerTheme = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/tabler-file-icons.map.json'), 'utf8'))
const tablerPalette = JSON.parse(await readFile(join(TABLER_DIR, 'palette.json'), 'utf8'))
const reachable = icons => [...new Set([
  icons.default,
  ...Object.values(icons.names),
  ...Object.values(icons.prefixes ?? {}),
  ...Object.values(icons.extensions),
  ...(icons.globs ?? []).map(glob => glob.i)
].filter(Boolean))].sort()
const wanted = reachable(map)
// Folders are an explicit upstream kind and Flutter requires project context.
const dshWanted = [...reachable(dshMap), 'folder', 'flutter']
const pithWanted = reachable(pithMap)
const minimalNames = [...sharedMarks, ...Object.keys(minimalFileIcons)].sort()
if (minimalNames.join('/') !== pithWanted.join('/')) {
  throw new Error('Each Pith file type needs exactly one Minimal drawing or shared mark')
}
const untitledWanted = reachable(untitledMap)
const materialWanted = reachable(materialCodeMap)
const unfancyWanted = reachable(unfancyMap)
const tablerWanted = Object.keys(tablerTheme.icons).sort()
const pierreWanted = reachable({
  ...pierreMap,
  extensions: { ...pierreMap.extensions, ...pierreExtensions.extensions }
})

function markupFor(svg, name) {
  // Several original 16px SVGs omit viewBox. Supply the intrinsic viewport so
  // the whole drawing scales when an attachment card renders it at 18px.
  const tag = /<svg\b[^>]*>/.exec(svg)?.[0]
  if (!tag) throw new Error(`${name}: no SVG root`)
  if (/\bviewBox=/.test(tag)) return svg
  const width = /\bwidth="([\d.]+)(?:px)?"/.exec(tag)?.[1]
  const height = /\bheight="([\d.]+)(?:px)?"/.exec(tag)?.[1]
  if (!(Number(width) > 0 && Number(height) > 0)) throw new Error(`${name}: no SVG viewport`)
  return svg.replace(tag, tag.replace(/>$/, ` viewBox="0 0 ${width} ${height}">`))
}

function withPalette(svg, color, name) {
  if (!color || !/^#[\da-f]{6}$/i.test(color.light) || !/^#[\da-f]{6}$/i.test(color.dark)) throw new Error(`${name}: missing theme colors`)
  // SVG images inherit the embedding element's light/dark color scheme.
  return svg.replace(/<svg\b[^>]*>/, tag => tag +
    `\n  <style>:root{color:${color.light}}@media(prefers-color-scheme:dark){:root{color:${color.dark}}}</style>`)
}

// Untitled UI renders the same drawing for both themes. One <img> URL can
// follow the embedding element's color scheme by varying only its paint.
function themedArtwork(light, dark, name) {
  const paint = /(?:\b(?:fill|stroke|stop-color)=")(#[\da-f]{3,8})(?=")/gi
  const withoutColors = svg => svg.replace(paint, (attribute, color) => attribute.slice(0, -color.length))
  if (withoutColors(light) !== withoutColors(dark)) throw new Error(`${name}: Untitled UI theme geometry differs`)
  const darkColors = [...dark.matchAll(paint)].map(match => match[1])
  const variables = new Map()
  let index = 0
  const svg = light.replace(paint, (attribute, lightColor) => {
    const color = darkColors[index++]
    if (lightColor === color) return attribute
    const key = `${lightColor}/${color}`
    if (!variables.has(key)) variables.set(key, [`--file-icon-paint-${variables.size}`, color])
    const [variable] = variables.get(key)
    return `${attribute.slice(0, -lightColor.length)}var(${variable},${lightColor})`
  })
  if (!variables.size) return svg
  const declarations = [...variables.values()].map(([variable, color]) => `${variable}:${color}`).join(';')
  return svg.replace(/<svg\b[^>]*>/, tag => tag +
    `\n  <style>@media(prefers-color-scheme:dark){:root{${declarations}}}</style>`)
}

// Validate every source before replacing output: a missing asset is a broken
// snapshot, not a reason to silently disguise the file with another drawing.
const files = await Promise.all(wanted.map(async name => {
  if (!/^[\w-]+$/.test(name)) throw new Error(`Invalid file icon name: ${name}`)
  const svg = await readFile(join(SOURCE_DIR, `${name}.svg`), 'utf8')
  return [`${name}.svg`, markupFor(svg, name)]
}))
for (const name of ['LICENSE.txt', 'NOTICE.txt']) files.push([name, await readFile(join(SOURCE_DIR, name), 'utf8')])
const pithFiles = await Promise.all(pithWanted.map(async name => {
  if (!/^[\w-]+$/.test(name)) throw new Error('Invalid Pith file icon: ' + name)
  const svg = markupFor(await readFile(join(PITH_DIR, name + '.svg'), 'utf8'), name)
  const drawing = minimalFileIcons[name]
  const minimal = width => sharedMarks.has(name) ? svg : withPalette(drawing.svg(width), drawing.color, name)
  return [
    ['pith/' + name + '.svg', svg],
    ['minimal/' + name + '.svg', minimal(2)],
    ['minimal-contour/' + name + '.svg', minimal(1.75)],
    ['minimal-dsh/' + name + '.svg', minimal(1.5)]
  ]
}))
files.push(...pithFiles.flat())
for (const name of dshWanted) {
  if (!/^[\w-]+$/.test(name) || !Object.hasOwn(dshArtwork, name)) throw new Error('Missing DSH file icon: ' + name)
  files.push([`dsh/${name}.svg`, markupFor(dshArtwork[name], name)])
}
files.push(['dsh/LICENSE.txt', await readFile(join(root, 'src/renderer/public/licenses/deepseek-harness.txt'), 'utf8')])
const untitledFiles = await Promise.all(untitledWanted.map(async name => {
  if (!/^[\w-]+$/.test(name)) throw new Error(`Invalid Untitled UI name: ${name}`)
  const [Icon] = Object.values(await import(`@untitledui/file-icons/dist/${name}.mjs`))
  if (typeof Icon !== 'function') throw new Error(`Missing Untitled UI drawing: ${name}`)
  const paint = theme => {
    const svg = renderToStaticMarkup(createElement(Icon, {
      theme,
      xmlns: 'http://www.w3.org/2000/svg',
      // Add equal insets around the native 40-unit canvas to balance Material's artwork.
      viewBox: '-3 -3 46 46'
    }))
    const paperStroke = theme === 'dark' ? '#373A41' : '#D5D7DA'
    const paperColor = theme === 'dark' ? '#8E959F' : '#848A95'
    // Give the paper and internal marks more coverage at small sizes.
    return svg
      .replaceAll(`stroke="${paperStroke}" stroke-width="1.5"`, `stroke="${paperColor}" stroke-width="2.25"`)
      .replaceAll('stroke-width="1.5"', 'stroke-width="2"')
      // Stretch the white lettering around the badge's center at y=26.
      .replace('<path fill="#fff" d=', '<path fill="#fff" stroke="#fff" stroke-width="0.35" stroke-linejoin="round" transform="translate(0 26) scale(1 1.15) translate(0 -26)" d=')
  }
  return [`untitled-ui/${name}.svg`, themedArtwork(paint('light'), paint('dark'), name)]
}))
files.push(...untitledFiles)
files.push(['untitled-ui/LICENSE.txt', await readFile(join(root, 'src/renderer/public/licenses/untitled-ui-file-icons.txt'), 'utf8')])
const materialArtwork = new Map(getAllIcons().map(({ name, svg }) => [name, svg]))
for (const name of materialWanted) {
  const svg = materialArtwork.get(name)
  if (!/^[\w-]+$/.test(name) || !svg) throw new Error(`Missing Material file drawing: ${name}`)
  files.push([`material-file-icons/${name}.svg`, markupFor(svg, name)])
}
files.push(['material-file-icons/LICENSE.txt', await readFile(new URL('LICENSE', import.meta.resolve('material-file-icons/package.json')), 'utf8')])
const tablerFiles = await Promise.all(tablerWanted.map(async name => {
  if (!/^[\w-]+$/.test(name)) throw new Error(`Invalid Tabler file icon: ${name}`)
  const svg = await readFile(join(TABLER_DIR, `${name}.svg`), 'utf8')
  const color = tablerPalette[tablerTheme.icons[name].color]
  return [`tabler/${name}.svg`, withPalette(markupFor(svg, name), color, name)]
}))
files.push(...tablerFiles)
for (const name of ['LICENSE.txt', 'NOTICE.txt']) files.push([`tabler/${name}`, await readFile(join(TABLER_DIR, name), 'utf8')])
const unfancyFiles = await Promise.all(unfancyWanted.map(async name => {
  const artwork = unfancyArtwork[name]
  if (!/^[\w-]+$/.test(name) || !artwork || !/^[\w-]+$/.test(artwork.glyph)) throw new Error(`Invalid Unfancy file icon: ${name}`)
  const svg = markupFor(await readFile(join(UNFANCY_DIR, `${artwork.glyph}.svg`), 'utf8'), name)
  return [`unfancy-lucide/${name}.svg`, withPalette(svg, artwork, name)]
}))
files.push(...unfancyFiles)
for (const name of ['LICENSE.txt', 'LUCIDE-LICENSE.txt', 'NOTICE.txt']) {
  files.push([`unfancy-lucide/${name}`, await readFile(join(UNFANCY_DIR, name), 'utf8')])
}
const pierreFiles = await Promise.all(pierreWanted.map(async name => {
  if (!/^[\w-]+$/.test(name)) throw new Error(`Invalid Pierre file icon name: ${name}`)
  const customArtwork = Object.hasOwn(pierreExtensions.colors, name)
  const sourceDir = customArtwork ? 'pierre-icons-extensions' : 'pierre-icons'
  const svg = markupFor(await readFile(join(root, 'resources', sourceDir, `${name}.svg`), 'utf8'), name)
  const color = pierrePalette.palette[customArtwork ? pierreExtensions.colors[name] : pierrePalette.colors[name]]
  const drawing = svg.replace(/<svg\b[^>]*>/, tag => tag.replace(/>$/, ' fill="currentColor">'))
  return [`pierre/${name}.svg`, withPalette(drawing, color, name)]
}))
files.push(...pierreFiles)
for (const name of ['LICENSE.txt', 'NOTICE.txt']) files.push([`pierre/${name}`, await readFile(join(root, 'resources/pierre-icons', name), 'utf8')])
files.push(['pierre/EXTENSIONS-NOTICE.txt', await readFile(join(root, 'resources/pierre-icons-extensions/NOTICE.txt'), 'utf8')])
const sources = [pithMap.source, dshMap.source, 'Pith Minimal', 'Pith Minimal for Contour', 'Pith Minimal for DSH', map.source, pierreMap.source, pierreExtensions.source, unfancyMap.source, tablerTheme.source, untitledMap.source, materialCodeMap.source]
const hash = createHash('sha256').update(JSON.stringify(sources))
for (const [name, contents] of files) hash.update(`\0${name}\0`).update(contents)
const fingerprint = hash.digest('hex')
const current = await readFile(MARKER, 'utf8').then(JSON.parse).catch(() => null)
const counts = `${pithWanted.length} Pith Soft Geometry, ${minimalNames.length} Pith Minimal per weight, ${dshWanted.length} DSH, ${untitledWanted.length} Untitled UI, ${materialWanted.length} Material, ${tablerWanted.length} Tabler Outline, ${unfancyWanted.length} Unfancy Lucide, ${pierreWanted.length} Pierre, ${wanted.length} Bearded`
if (current?.fingerprint === fingerprint) {
  console.log(`file icons: up to date (${counts})`)
  process.exit(0)
}

await rm(OUT_DIR, { recursive: true, force: true })
await mkdir(OUT_DIR, { recursive: true })
await mkdir(join(OUT_DIR, 'dsh'), { recursive: true })
await mkdir(join(OUT_DIR, 'pith'), { recursive: true })
await mkdir(join(OUT_DIR, 'minimal'), { recursive: true })
await mkdir(join(OUT_DIR, 'minimal-contour'), { recursive: true })
await mkdir(join(OUT_DIR, 'minimal-dsh'), { recursive: true })
await mkdir(join(OUT_DIR, 'untitled-ui'), { recursive: true })
await mkdir(join(OUT_DIR, 'material-file-icons'), { recursive: true })
await mkdir(join(OUT_DIR, 'tabler'), { recursive: true })
await mkdir(join(OUT_DIR, 'unfancy-lucide'), { recursive: true })
await mkdir(join(OUT_DIR, 'pierre'), { recursive: true })
await Promise.all(files.map(([name, contents]) => writeFile(join(OUT_DIR, name), contents)))
await writeFile(MARKER, JSON.stringify({ fingerprint, source: sources, icons: files.filter(([name]) => name.endsWith('.svg')).length }, null, 2) + '\n')
console.log(`file icons: ${counts}`)
