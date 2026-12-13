#!/usr/bin/env node
import { writeFile } from 'node:fs/promises'
import { getAllIcons, getIcon } from 'material-file-icons'

// Keep the pinned pack's source, markup, build and developer settings icons.
// Allow exact developer document names through even when they end in .txt.
const developerDocumentIcons = new Set(`
  architecture authors certificate changelog conduct contributing credits lock readme roadmap
`.trim().split(/\s+/))
const nonCode = new Set(`
  file image pdf table database zip exe hex url word key
  font lib powerpoint video virtual email audio document flash swc otne
  favicon todo log figma 3d disc sketch drawio search chess lilypond siyuan
`.trim().split(/\s+/))
const nonCodeExtensions = new Set([
  'cer', 'cert', 'crt', // The certificate drawing is used for project license filenames.
  'directory', 'dlc', 'dll', 'har', 'geojson', 'svg', 'mdoc', 'rss'
])
const sqlExtensions = ['sql', 'pks', 'pkb', 'pgsql', 'postgres', 'psql', 'dsql']
const names = new Set()
const extensions = new Set()
for (const icon of getAllIcons()) {
  if (nonCode.has(icon.name)) continue
  for (const name of icon.files ?? []) {
    if (developerDocumentIcons.has(icon.name) || !/\.(md|rst|txt)$/i.test(name)) names.add(name.toLowerCase())
  }
  for (const extension of icon.extensions ?? []) {
    const suffix = extension.toLowerCase()
    if (!nonCodeExtensions.has(suffix)) extensions.add(suffix)
  }
}

function associations(keys, resolve) {
  return Object.fromEntries([...keys].sort().flatMap(key => {
    const { name } = getIcon(resolve(key))
    return nonCode.has(name) ? [] : [[key, name]]
  }))
}

const map = {
  source: 'material-file-icons@2.4.0',
  names: associations(names, name => name),
  extensions: associations(extensions, extension => `example.${extension}`),
  globs: [{
    n: ['.env'],
    e: ['example', 'sample', 'local', 'development', 'production', 'test', 'staging'],
    i: 'settings'
  }]
}
for (const extension of sqlExtensions) map.extensions[extension] = 'database'
// SVG remains a document/image format in the general set, even though it is
// encoded as XML. Reuse the language icon for common extensions added later.
Object.assign(map.extensions, {
  cxx: 'cpp', dot: 'uml', gv: 'uml', hxx: 'hpp', wgsl: 'shader'
})
map.extensions = Object.fromEntries(Object.entries(map.extensions).sort(([a], [b]) => a.localeCompare(b, 'en')))
await writeFile(new URL('../src/renderer/src/lib/material-file-icons.map.json', import.meta.url), JSON.stringify(map, null, 2) + '\n')
