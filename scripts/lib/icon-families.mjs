import { readFileSync } from 'node:fs'

const materialMap = JSON.parse(readFileSync(new URL('../../src/renderer/src/lib/material-file-icons.map.json', import.meta.url), 'utf8'))

export function interfaceIconFamily() {
  const family = process.env.VITE_PITH_UI_ICON_FAMILY
  if (family === 'legacy') return 'hugeicons'
  return family === 'remix' || family === 'lucide' || family === 'tabler' ? family : 'pith'
}

export function pithIconCut() {
  const family = process.env.VITE_PITH_UI_ICON_FAMILY
  return family === 'soft' || family === 'contour-ink' ? family : 'contour'
}

export function fileIconFamily(path) {
  if (process.env.VITE_PITH_FILE_ICON_FAMILY === 'pierre') return 'pierre'
  if (process.env.VITE_PITH_FILE_ICON_FAMILY === 'unfancy') return 'unfancy-lucide'
  if (process.env.VITE_PITH_FILE_ICON_FAMILY === 'tabler') return 'tabler'
  if (process.env.VITE_PITH_FILE_ICON_FAMILY !== 'untitled-ui') return 'pith'
  if (path) {
    const name = path.split(/[\\/]/).at(-1).toLowerCase()
    const parts = name.split('.')
    if (Object.hasOwn(materialMap.names, name)) return 'material-file-icons'
    if (parts.slice(1).some((_, index) => Object.hasOwn(materialMap.extensions, parts.slice(index + 1).join('.')))) return 'material-file-icons'
    const base = parts.slice(0, -1).join('.')
    if (materialMap.globs.some(glob => glob.n.includes(base) && glob.e.includes(parts.at(-1)))) return 'material-file-icons'
  }
  return 'untitled-ui'
}
