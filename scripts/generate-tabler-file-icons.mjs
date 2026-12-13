#!/usr/bin/env node
/** Refresh the pinned Tabler Outline SVGs used by the file icon map. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const version = '3.57.0'
const upstream = 'https://github.com/tabler/tabler-icons'
const tarball = `https://registry.npmjs.org/@tabler/icons/-/icons-${version}.tgz`
const integrity = 'hopwQR9//iYIT/f6eyoDuXRkE2T9HuaX7EnAWytzEXlzCDll4OC676pPLiUsnNwg0WuLO1YHPvkUlDZ3wwE3Ow=='
const sourceDir = join(root, 'resources/tabler-file-icons')
const map = JSON.parse(await readFile(join(root, 'src/renderer/src/lib/tabler-file-icons.map.json'), 'utf8'))
const names = Object.keys(map.icons).sort()
if (map.source !== `Tabler Icons ${version} (outline), MIT`) throw new Error('Tabler file icon map and archive version differ')
if (names.some(name => !/^[a-z0-9-]+$/.test(name))) throw new Error('Invalid Tabler file icon name')

const response = await fetch(tarball, { signal: AbortSignal.timeout(30_000) })
if (!response.ok) throw new Error(`Tabler Icons: HTTP ${response.status}`)
const archive = Buffer.from(await response.arrayBuffer())
if (createHash('sha512').update(archive).digest('base64') !== integrity) throw new Error('Tabler Icons archive integrity mismatch')

const temporary = await mkdtemp(join(tmpdir(), 'pith-tabler-icons-'))
try {
  const path = join(temporary, 'tabler-icons.tgz')
  await writeFile(path, archive)
  execFileSync('tar', ['-xzf', path, '-C', temporary, 'package/LICENSE', ...names.map(name => `package/icons/outline/${name}.svg`)])
  const files = await Promise.all(names.map(async name => [
    `${name}.svg`, await readFile(join(temporary, 'package/icons/outline', `${name}.svg`))
  ]))
  files.push(['LICENSE.txt', await readFile(join(temporary, 'package/LICENSE'))])
  files.push(['NOTICE.txt', `Tabler Icons ${version} — Outline SVGs\nSource: ${upstream}/tree/v${version}\n` +
    'The original SVGs are vendored unchanged under the MIT License. Pith adds theme colors at build time.\n'])
  await mkdir(sourceDir, { recursive: true })
  await Promise.all(files.map(([name, contents]) => writeFile(join(sourceDir, name), contents)))
  const used = new Set(names.map(name => `${name}.svg`))
  for (const name of await readdir(sourceDir)) {
    if (name.endsWith('.svg') && !used.has(name)) await rm(join(sourceDir, name))
  }
  console.log(`Tabler Outline: ${names.length} file icon SVGs`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
