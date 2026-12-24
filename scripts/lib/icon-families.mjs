import { readFileSync } from 'node:fs'

const materialMap = JSON.parse(readFileSync(new URL('../../src/renderer/src/lib/material-file-icons.map.json', import.meta.url), 'utf8'))

export function interfaceIconFamily() {
  const family = process.env.VITE_PITH_UI_ICON_FAMILY
  if (family === 'legacy') return 'hugeicons'
  return family === 'dsh' || family === 'remix' || family === 'lucide' || family === 'tabler' ? family : 'pith'
}

export function pithIconCut() {
  const family = process.env.VITE_PITH_UI_ICON_FAMILY
  return family === 'minimal' || family === 'contour' || family === 'contour-ink' ? family : 'facet'
}

export function fileIconFamily(path) {
  const family = process.env.VITE_PITH_FILE_ICON_FAMILY
  const ui = interfaceIconFamily()
  if (family === 'dsh' || (!family && ui === 'dsh')) return 'dsh'
  if (!family && ui === 'pith') {
    const cut = pithIconCut()
    if (cut === 'facet') return 'minimal-dsh'
    if (cut === 'minimal') return 'minimal'
  }
  if (family === 'minimal' || family === 'minimal-contour' || family === 'minimal-dsh') return family
  if (family === 'pierre') return 'pierre'
  if (family === 'unfancy') return 'unfancy-lucide'
  if (family === 'tabler') return 'tabler'
  if (family !== 'untitled-ui') return 'pith'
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
