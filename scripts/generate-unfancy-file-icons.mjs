#!/usr/bin/env node
/** Import the pinned Unfancy Lucide theme and its original SVGs. Ordinary
 * builds prepare the checked-in snapshot offline. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const version = '4.2.0'
const revision = '906c780ee0e0a3671535bddf1576cdcac2f91b3d'
const upstream = 'https://github.com/alexesprit/vscode-unfancy-file-icons'
const raw = `https://raw.githubusercontent.com/alexesprit/vscode-unfancy-file-icons/${revision}`
const lucideVersion = '0.563.0'
const lucideArchive = `https://registry.npmjs.org/lucide-static/-/lucide-static-${lucideVersion}.tgz`
const integrity = 'O7ZlK+VFfc/G5KYwUb9jO60RlPNKV6Dyu+OgQC/QCiO4FMPIK9qrIIkYHHG6PLgLKvmELmf1eKSAso+D/vAvcg=='
const sourceDir = join(root, 'resources/unfancy-file-icons')
const ruleFiles = ['source', 'data', 'docs', 'media', 'build', 'style']

async function fetchFile(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response
}

async function data(file) {
  return (await fetchFile(`${raw}/src/data/${file}.json`)).json()
}

const sorted = entries => Object.fromEntries([...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
function associations(mappings, property) {
  const categories = Object.assign({}, ...mappings.map(mapping => mapping[property]))
  const entries = new Map()
  for (const category of Object.keys(categories).sort()) {
    for (const rule of categories[category]) {
      const names = typeof rule === 'string' ? [rule] : rule.names.flatMap(name =>
        rule.templates.map(template => template.replaceAll('${name}', name)))
      for (const name of names) entries.set(name.toLowerCase(), category)
    }
  }
  return sorted(entries)
}

// Match the upstream light theme's 40% reduction in HSL lightness.
function lightColor(dark) {
  const channels = dark.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
  const min = Math.min(...channels)
  const max = Math.max(...channels)
  const lightness = (min + max) / 2
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1))
  const target = lightness * 0.6
  const chroma = (1 - Math.abs(2 * target - 1)) * saturation
  const offset = target - chroma / 2
  return '#' + channels.map(channel => {
    const fraction = max === min ? 0 : (channel - min) / (max - min)
    return Math.round((offset + fraction * chroma) * 255).toString(16).padStart(2, '0')
  }).join('')
}

const [definitions, iconMap, colors, mappings, license, download] = await Promise.all([
  data('icon-definitions'), data('iconmaps/lucide'), data('colors'),
  Promise.all(ruleFiles.map(file => data(`mappings/${file}`))),
  fetchFile(`${raw}/LICENSE.md`).then(response => response.text()),
  fetchFile(lucideArchive).then(response => response.arrayBuffer())
])
const archive = Buffer.from(download)
if (createHash('sha512').update(archive).digest('base64') !== integrity) throw new Error('Unfancy Lucide SVG archive integrity mismatch')

const map = {
  source: `Unfancy file icons (Lucide) ${version} (${revision}), MIT`,
  default: definitions.file,
  names: associations(mappings, 'fileNames'),
  extensions: associations(mappings, 'fileExtensions')
}
const categories = new Set([map.default, ...Object.values(map.names), ...Object.values(map.extensions)])
const artwork = sorted([...categories].map(category => {
  const { iconName, iconColor } = definitions.iconDefinitions[category]
  const glyph = iconMap[iconName] ?? iconName
  const dark = colors[iconColor]?.toLowerCase()
  if (!/^[\w-]+$/.test(category) || !/^[\w-]+$/.test(glyph) || !/^#[\da-f]{6}$/.test(dark)) {
    throw new Error(`Invalid Unfancy icon definition: ${category}`)
  }
  return [category, { glyph, light: lightColor(dark), dark }]
}))
const slugs = new Set(Object.values(artwork).map(entry => entry.glyph))
const temporary = await mkdtemp(join(tmpdir(), 'pith-unfancy-icons-'))
try {
  const tarball = join(temporary, 'lucide.tgz')
  await writeFile(tarball, archive)
  execFileSync('tar', ['-xzf', tarball, '-C', temporary, 'package/LICENSE', ...[...slugs].map(slug => `package/icons/${slug}.svg`)])
  const files = await Promise.all([...slugs].map(async slug => [`${slug}.svg`, await readFile(join(temporary, 'package/icons', `${slug}.svg`))]))
  files.push(
    ['LICENSE.txt', license],
    ['LUCIDE-LICENSE.txt', await readFile(join(temporary, 'package/LICENSE'))],
    ['NOTICE.txt', `Unfancy file icons (Lucide) by alexesprit\nSource: ${upstream}/tree/${revision}\nVersion: ${version}\n` +
      `Associations and light/dark colors are adapted from the upstream theme under MIT.\n` +
      `Original SVGs from lucide-static ${lucideVersion} are vendored unchanged under ISC and Feather MIT.\n`],
    ['artwork.json', JSON.stringify(artwork, null, 2) + '\n']
  )
  await mkdir(sourceDir, { recursive: true })
  await Promise.all(files.map(([name, contents]) => writeFile(join(sourceDir, name), contents)))
  for (const name of await readdir(sourceDir)) {
    if (name.endsWith('.svg') && !slugs.has(name.slice(0, -4))) await rm(join(sourceDir, name))
  }
  await writeFile(join(root, 'src/renderer/src/lib/unfancy-file-icons.map.json'), JSON.stringify(map, null, 2) + '\n')
  console.log(`Unfancy Lucide: ${slugs.size} SVGs, ${Object.keys(map.names).length} names, ${Object.keys(map.extensions).length} extensions`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
