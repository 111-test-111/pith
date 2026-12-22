// Vite inlines MODE so unused drawings can drop out of builds. Node fixtures
// have no import.meta.env and use the same defaults as an unconfigured build.
const requested: string | undefined = import.meta.env?.MODE && import.meta.env.VITE_PITH_UI_ICON_FAMILY

export const iconFamily = requested === 'legacy' ? 'hugeicons'
  : requested === 'dsh' || requested === 'lucide' || requested === 'tabler' || requested === 'remix' ? requested : 'pith'

export const pithCut = requested === 'contour' || requested === 'contour-ink' || requested === 'minimal'
  ? requested : 'facet'

const pithFilePacks = {
  facet: 'minimal-dsh',
  contour: 'pith',
  'contour-ink': 'pith',
  minimal: 'minimal'
} as const
export const fileIconPack = import.meta.env?.VITE_PITH_FILE_ICON_FAMILY ||
  (iconFamily === 'pith' ? pithFilePacks[pithCut] : iconFamily === 'dsh' ? 'minimal-dsh' : 'pith')
