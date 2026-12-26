import type { VisualizationNode } from '../../../shared/visualization'

export function SpatialGrid({ node, values, areaLabel }: {
  node: Extract<VisualizationNode, { type: 'grid' }>; values: ReadonlyMap<string, number>; areaLabel?: string
}) {
  const center = (binding: string | undefined, size: number) =>
    Math.max(0, Math.min(size - 1, Math.round((binding ? values.get(binding) : undefined) ?? Math.ceil(size / 2)) - 1))
  const row = center(node.rowRef, node.rows), column = center(node.columnRef, node.columns)
  const r0 = row - Math.floor(node.windowRows / 2), c0 = column - Math.floor(node.windowColumns / 2)
  const r1 = r0 + node.windowRows, c1 = c0 + node.windowColumns
  const count = (Math.min(r1, node.rows) - Math.max(0, r0)) * (Math.min(c1, node.columns) - Math.max(0, c0))
  const description = areaLabel?.replace('{row}', String(row + 1)).replace('{column}', String(column + 1)).replace('{count}', String(count))
  const cell = 20
  return <figure className="min-w-0 space-y-3" data-visualization-grid data-grid-covered={count}>
    <figcaption className="font-medium">{node.label}</figcaption>
    <svg role="img" aria-label={description ? `${node.label} · ${description}` : node.label}
      viewBox={`0 0 ${node.columns * cell} ${node.rows * cell}`} className="mx-auto block h-auto max-w-full"
      style={{ width: Math.min(480, node.columns * 32, 520 * node.columns / node.rows) }}>
      {Array.from({ length: node.rows * node.columns }, (_, index) => {
        const r = Math.floor(index / node.columns), c = index % node.columns
        const selected = r === row && c === column
        const covered = r >= r0 && r < r1 && c >= c0 && c < c1
        return <rect key={index} x={c * cell + 1} y={r * cell + 1} width={cell - 2} height={cell - 2}
          data-grid-cell={selected ? 'center' : covered ? 'window' : undefined}
          vectorEffect="non-scaling-stroke" strokeWidth="var(--app-frame-width)" rx="var(--app-radius-detail)"
          className={selected ? 'fill-primary' : covered ? 'fill-primary/25 stroke-primary/40' : 'fill-muted stroke-border'} />
      })}
    </svg>
  </figure>
}
