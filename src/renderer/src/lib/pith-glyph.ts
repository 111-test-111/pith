// Pith artwork shares a 24-unit canvas. A compact drawing can replace the
// standard one at small rendered widths without changing the component.
export type Mark = readonly [tag: 'path' | 'circle' | 'rect' | 'ellipse', attrs: Record<string, string | number>]
type Drawing = readonly Mark[]
export type PithGlyph = { paths: Drawing, compact?: Drawing, strokeWidth: number }
export type Part = string | Mark

export const solid = (d: string): Mark => ['path', { d, stroke: 'none', fill: 'currentColor' }]
export const dot = (cx: number, cy: number, r = 1.55): Mark => ['circle', { cx, cy, r, fill: 'currentColor', stroke: 'none' }]
export const ring = (cx = 12, cy = 12, r = 9): Mark => ['circle', { cx, cy, r }]

export function drawingTools(strokeWidth: number) {
  const marks = (parts: Part[]): Drawing => parts.map(p => typeof p === 'string' ? ['path', { d: p }] : p)
  const draw = (...parts: Part[]): PithGlyph => ({ paths: marks(parts), strokeWidth })
  const cut = (full: Part[], small: Part[]): PithGlyph => ({ ...draw(...full), compact: marks(small) })
  return { draw, cut }
}

export function transform(icon: PithGlyph, value: string): PithGlyph {
  const apply = (paths: Drawing): Drawing => paths.map(([tag, attrs]) => [tag, {
    ...attrs, transform: attrs.transform ? value + ' ' + attrs.transform : value
  }])
  return { ...icon, paths: apply(icon.paths), compact: icon.compact && apply(icon.compact) }
}
export const rotate = (icon: PithGlyph, angle: number) => transform(icon, 'rotate(' + angle + ' 12 12)')
export const flip = (icon: PithGlyph) => transform(icon, 'translate(24 0) scale(-1 1)')
