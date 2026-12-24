// One-time snapshot from a local DeepSeek Harness checkout (Node 24).
// Regular builds need only the checked-in SVGs and filename associations.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { transformWithEsbuild } from 'vite'
import { renderToStaticMarkup } from 'react-dom/server'
import { XMLValidator } from 'fast-xml-parser'

const root = resolve(process.argv[2] ?? '../deepseek-harness')
const client = join(root, 'packages/client/ui-primitives/src/client')
const read = name => readFile(join(client, name), 'utf8')
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const source = `DeepSeek Harness (${revision}), MIT`
const destination = new URL('../resources/dsh-file-icons/', import.meta.url)

// Expose the private rule tables and render the original JSX without importing
// the upstream app, CSS modules or a second copy of React.
async function load(source, filename) {
  const { code } = await transformWithEsbuild(source, filename, { jsx: 'transform', sourcemap: false })
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
const code = await load(await read('code-file-types.ts') + `
export { FILE_NAME_TYPES, FILE_NAME_PREFIX_TYPES, FILE_NAME_SUFFIX_TYPES, EXTENSION_TYPES }
`, 'code-file-types.ts')
const component = await read('FileTypeIcon.tsx')
const traditional = await load(`
import React from '${import.meta.resolve('react')}'
${component.slice(component.indexOf('const EXTENSION_TYPES'), component.indexOf('export function FileTypeIcon('))}
export { NAME_TYPES, EXTENSION_TYPES, glyph }
`, 'FileTypeIcon.tsx')

const { CODE_FILE_ARTWORK, CODE_FILE_ICON_ID_TOKEN } = await import(pathToFileURL(join(client, 'code-file-icon-artwork.ts')))
const manifest = JSON.parse(await read('code-file-icon-artwork.manifest.json'))
assert.deepEqual(Object.keys(CODE_FILE_ARTWORK), code.CODE_FILE_TYPES)
assert.deepEqual(manifest.sources.flatMap(entry => entry.icons).sort(), code.CODE_FILE_TYPES)

const artwork = {}
for (const [name, inner] of Object.entries(CODE_FILE_ARTWORK)) {
  // Every SVG is a separate image document, so local fragment IDs are stable.
  artwork[name] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">${inner.replaceAll(CODE_FILE_ICON_ID_TOKEN, 'dsh-')}</svg>`
}
const css = await read('FileTypeIcon.module.css')
const theme = await readFile(join(root, 'packages/client/ui-theme/src/styles/design-platform.css'), 'utf8')
const colors = new Map([...(`${theme}\n${css}`).matchAll(/(--[\w-]+): (rgb\([^)]+\));/g)].map(([, key, rgb]) => [key, rgb]))
for (const [, name, token] of css.matchAll(/\.(\w+)\s*\{\s*--dsh-file-type-default-color: var\(([^)]+)\)/g)) {
  const svg = renderToStaticMarkup(traditional.glyph(name, 28))
  artwork[name] = svg.replace('<svg ', `<svg color="var(${token})" `)
    .replace(/var\(([^)]+)\)/g, (_, key) => {
      assert(colors.has(key), `Missing color ${key}`)
      return colors.get(key)
    }).replace(/ (?:aria-hidden|data-file-type-mark)="true"/g, '')
}

const map = {
  source,
  default: 'other',
  names: Object.fromEntries([...traditional.NAME_TYPES, ...code.FILE_NAME_TYPES]),
  prefixes: Object.fromEntries(code.FILE_NAME_PREFIX_TYPES),
  extensions: Object.fromEntries([...traditional.EXTENSION_TYPES, ...code.EXTENSION_TYPES,
    ...code.FILE_NAME_SUFFIX_TYPES.map(([suffix, name]) => [suffix.slice(1), name])])
}
const expected = new Set([map.default, ...Object.values(map.names), ...Object.values(map.prefixes),
  ...Object.values(map.extensions), 'flutter', 'folder'])
assert.deepEqual(new Set(Object.keys(artwork)), expected)
for (const [name, svg] of Object.entries(artwork)) {
  assert.equal(XMLValidator.validate(svg), true, name)
  assert.doesNotMatch(svg, /<(?:script|style|foreignObject)\b|\son\w+\s*=|href="(?!#)|url\((?!#)|var\(/i)
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length, name + ': duplicate ID')
  for (const [, id] of svg.matchAll(/(?:url\(#|href="#)([^")]+)/g)) assert(ids.includes(id), name + ': missing ' + id)
}

const save = (url, data) => writeFile(url, JSON.stringify(data, null, 2) + '\n')
await mkdir(destination, { recursive: true })
await save(new URL('artwork.json', destination), artwork)
await save(new URL('../src/renderer/src/lib/dsh-file-icons.map.json', import.meta.url), map)
await copyFile(join(root, 'LICENSE'), new URL('../src/renderer/public/licenses/deepseek-harness.txt', import.meta.url))
console.log(`Imported ${expected.size} file icons from ${source}`)
