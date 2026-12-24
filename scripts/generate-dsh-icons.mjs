// One-time import from a local DeepSeek Harness checkout. Run with Node 24.
// Keep the complete product catalog, including symbols without Pith actions.
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { XMLParser } from 'fast-xml-parser'

const root = resolve(process.argv[2] ?? '../deepseek-harness')
const source = 'packages/client/ui-primitives/src/client/icons/artwork.ts'
const { ICON_ARTWORK, ICON_REGULAR_STROKE, ICON_MEDIUM_STROKE } = await import(pathToFileURL(resolve(root, source)))
const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '' })

function shape(node) {
  const tag = Object.keys(node)[0]
  if (!['path', 'circle', 'rect', 'ellipse', 'mask', 'g'].includes(tag)) throw new Error('Unexpected SVG tag ' + tag)
  const attrs = Object.fromEntries(Object.entries(node[':@'] ?? {}).map(([key, value]) =>
    [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]))
  return node[tag].length ? [tag, attrs, node[tag].map(shape)] : [tag, attrs]
}

function read(svg, weight) {
  const [node] = parser.parse(svg)
  const { xmlns, viewBox, 'stroke-width': width, ...rootAttrs } = node[':@']
  const attrs = { ...rootAttrs }
  if (width && Number(width) !== weight) attrs['stroke-width'] = width
  return { viewBox, paths: node.svg.map(child => shape({ ...child, ':@': { ...attrs, ...child[':@'] } })) }
}

const lines = [
  '// DeepSeek Harness, ' + source,
  '// Copyright (c) 2026 DeepSeek. MIT, see public/licenses/deepseek-harness.txt.',
  '// Refresh with node scripts/generate-dsh-icons.mjs <checkout>.',
  'export const DSH_REGULAR = ' + ICON_REGULAR_STROKE,
  'export const DSH_MEDIUM = ' + ICON_MEDIUM_STROKE
]
const catalog = []
for (const [key, icon] of Object.entries(ICON_ARTWORK)) {
  const regular = read(icon.svg(ICON_REGULAR_STROKE), ICON_REGULAR_STROKE)
  const medium = read(icon.svg(ICON_MEDIUM_STROKE), ICON_MEDIUM_STROKE)
  const data = { size: icon.size, aspect: icon.aspect, ...regular }
  if (JSON.stringify(regular) !== JSON.stringify(medium)) data.medium = medium.paths
  // Facet shares this one drawing without bundling the entire DSH catalog.
  if (key === 'paperclip-outline') {
    lines.push(`export const DSH_PAPERCLIP = ${JSON.stringify(data)} as const`)
    catalog.push(`  '${key}': DSH_PAPERCLIP,`)
  } else catalog.push(`  '${key}': ${JSON.stringify(data)},`)
}
lines.push('export const DSH_ARTWORK = {', ...catalog)
// DSH keeps the permission controls outside its product sprite.
const permissions = await readFile(resolve(root, source, '../../PermissionIcon.tsx'), 'utf8')
const drawings = [...permissions.matchAll(/function (\w+)Artwork\([^]*?<svg [^>]*>([^]*?)<\/svg>/g)]
if (drawings.length !== 4) throw new Error('Review upstream PermissionIcon artwork')
for (const [, name, body] of drawings) {
  const paths = parser.parse('<svg>' + body + '</svg>')[0].svg.map(shape)
  lines.push(`  'permission-${name}': {size:16,viewBox:"0 0 16 16",paths:${JSON.stringify(paths)}},`)
}
lines.push('} as const', '')
await writeFile(new URL('../src/renderer/src/lib/dsh-artwork.ts', import.meta.url), lines.join('\n'))
await copyFile(resolve(root, 'LICENSE'), new URL('../src/renderer/public/licenses/deepseek-harness.txt', import.meta.url))
