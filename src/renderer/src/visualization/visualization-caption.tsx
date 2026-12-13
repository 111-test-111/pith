import { captionWidth, shorten } from './chart-plot'

const CJK_TEXT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

export function labelWithoutUnit(label: string, unit: string): string {
  const normalizedUnit = unit.normalize('NFKC')
  if (label.normalize('NFKC') === normalizedUnit) return ''

  for (const { index } of label.matchAll(/[（(［\[]/gu)) {
    const suffix = label.slice(index).normalize('NFKC')
    const wrapped = /^(?:\((.*)\)|\[(.*)\])$/su.exec(suffix)
    if ((wrapped?.[1] ?? wrapped?.[2])?.trim() === normalizedUnit) return label.slice(0, index).trimEnd()
  }
  return label
}

export function formatVisualizationCaption(label: string, unit?: string): string {
  if (!unit) return label
  const title = labelWithoutUnit(label, unit)
  if (!title) return label
  return CJK_TEXT.test(title) ? `${title}（${unit}）` : `${title} (${unit})`
}

export function VisualizationCaption({ label, unit }: { label: string; unit?: string }) {
  return <figcaption className="min-w-0 font-medium">{formatVisualizationCaption(label, unit)}</figcaption>
}

export function VisualizationAxisTitle({ value, axis, x = 0, y, width, captionSize }: {
  value?: string; axis: 'x' | 'y'; x?: number; y: number; width: number; captionSize: number
}) {
  if (!value) return null
  const text = captionWidth(value, captionSize) <= width
    ? value : shorten(value, Math.max(2, Math.floor(width / (captionSize * 0.62))))
  return <text x={x} y={y} textAnchor={axis === 'x' ? 'middle' : 'start'}
    className="fill-muted-foreground text-caption font-medium" data-chart-axis-title={axis} aria-label={value}>
    {text}{text === value ? null : <title>{value}</title>}
  </text>
}
