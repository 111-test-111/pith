import { useRef } from 'react'
import type { DiagramTone } from '../../../shared/visualization-diagram'
import type { GeometryPoint, GeometryShape, VisualizationGeometry } from '../../../shared/visualization-geometry'
import { Mark, captionWidth, shorten, useChartWidth } from './chart-plot'
import { CoordinatePlane, type CoordinateLayout } from './coordinate-plane'

type Point = { x: number; y: number }
type ResolvedPoint = Omit<GeometryPoint, 'x' | 'y'> & Point
type LabelBounds = { left: number; right: number; top: number; bottom: number }

function coordinate(value: GeometryPoint['x'], values: ReadonlyMap<string, number>) {
  return typeof value === 'number' ? value : values.get(value.ref)
}

function paint(tone: DiagramTone = 'accent') {
  return tone === 'neutral' ? 'var(--muted-foreground)' : `var(--pith-viz-${tone})`
}

function Shape({ shape, points }: { shape: GeometryShape; points: ReadonlyMap<string, Point> }) {
  const stroke = paint(shape.tone)
  if (shape.type === 'polygon') {
    const corners = shape.points.map(id => points.get(id))
    if (!corners.every(point => point !== undefined)) return null
    return <polygon data-geometry-polygon={shape.points.join(' ')} points={corners.map(({ x, y }) => `${x},${y}`).join(' ')}
      fill={`color-mix(in oklab, ${stroke} 14%, transparent)`} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
  }
  if (shape.type === 'segment') {
    const from = points.get(shape.from), to = points.get(shape.to)
    if (!from || !to) return null
    return <line data-geometry-segment={`${shape.from} ${shape.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y}
      stroke={stroke} strokeWidth={1.8} strokeLinecap="round" />
  }
  const center = points.get(shape.center), outside = points.get(shape.through)
  if (!center || !outside) return null
  const radius = Math.hypot(center.x - outside.x, center.y - outside.y)
  if (!Number.isFinite(radius) || radius === 0) return null
  return <circle data-geometry-circle={`${shape.center} ${shape.through}`} cx={center.x} cy={center.y} r={radius}
    fill="none" stroke={stroke} strokeWidth={1.5} />
}

function overlaps(a: LabelBounds, b: LabelBounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function PointLabels({ points, plot, captionSize }: {
  points: ResolvedPoint[]; plot: CoordinateLayout; captionSize: number
}) {
  const gap = 7
  const occupied: LabelBounds[] = points.map(({ x, y }) => ({
    left: plot.x(x) - gap, right: plot.x(x) + gap, top: plot.y(y) - gap, bottom: plot.y(y) + gap
  }))
  const slots = Math.floor((plot.right - plot.left - 4) / (captionSize * 0.62))
  if (slots < 2) return null
  return <g className="pointer-events-none" aria-hidden="true">
    {points.map(point => {
      const x = plot.x(point.x), y = plot.y(point.y)
      const label = shorten(point.label, slots)
      const width = captionWidth(label, captionSize) + 4, height = Math.ceil(captionSize * 1.2)
      const centered = Math.max(plot.left, Math.min(plot.right - width, x - width / 2))
      const candidates = [
        { x: x + gap, y: y - height - 2 },
        { x: x - gap - width, y: y - height - 2 },
        { x: x + gap, y: y + 2 },
        { x: x - gap - width, y: y + 2 },
        { x: centered, y: y - gap - height },
        { x: centered, y: y + gap }
      ]
      const placement = candidates.map(({ x, y }) => ({ left: x, right: x + width, top: y, bottom: y + height }))
        .find(box => box.left >= plot.left && box.right <= plot.right && box.top >= plot.top &&
          box.bottom <= plot.bottom && !occupied.some(obstacle => overlaps(box, obstacle)))
      if (!placement) return null
      occupied.push(placement)
      return <text key={point.id} data-geometry-label={point.id} x={placement.left + 2} y={(placement.top + placement.bottom) / 2}
        dominantBaseline="middle" paintOrder="stroke" stroke="var(--background)" strokeWidth={3} strokeLinejoin="round"
        className="fill-foreground text-caption font-medium">{label}</text>
    })}
  </g>
}

export function CoordinateGeometry({ node, values, format, compact, captionSize, empty }: {
  node: VisualizationGeometry
  values: ReadonlyMap<string, number>
  format(value: number): string
  compact(value: number): string
  captionSize: number
  empty: string
}) {
  const figure = useRef<HTMLElement>(null)
  const width = useChartWidth(figure)
  const resolved = node.points.flatMap(point => {
    const x = coordinate(point.x, values), y = coordinate(point.y, values)
    return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? [{ ...point, x, y }] : []
  })
  const { xMin, xMax, yMin, yMax } = node.bounds
  const visible = resolved.filter(({ x, y }) => x >= xMin && x <= xMax && y >= yMin && y <= yMax)

  return <figure ref={figure} className="visualization-chart min-w-0 space-y-3" data-visualization-geometry>
    <figcaption className="font-medium">{node.label}</figcaption>
    <CoordinatePlane bounds={node.bounds} width={width} label={node.label} xLabel={node.xLabel} yLabel={node.yLabel}
      captionSize={captionSize} compact={compact} format={format} equalScale markCount={visible.length}>
      {plot => {
        const points = new Map(resolved.flatMap(({ id, x, y }) => {
          const screen = { x: plot.x(x), y: plot.y(y) }
          return Number.isFinite(screen.x) && Number.isFinite(screen.y) ? [[id, screen] as const] : []
        }))
        return <>
          <g clipPath={plot.clipPath} aria-hidden="true" className="pointer-events-none">
            {node.shapes.map((shape, index) => <Shape key={index} shape={shape} points={points} />)}
          </g>
          <g clipPath={plot.clipPath}>
            {visible.map((point, index) => {
              const cx = plot.x(point.x), cy = plot.y(point.y)
              return <Mark key={point.id} index={index} readout={{ label: point.label, details: [`(${format(point.x)}, ${format(point.y)})`] }}>
                <circle cx={cx} cy={cy} r={9} fill="transparent" />
                <circle cx={cx} cy={cy} r={4.5} fill={paint(point.tone)} stroke="var(--background)" strokeWidth={1.5}
                  data-geometry-point={point.id} data-visualization-mark={index} data-chart-anchor />
              </Mark>
            })}
          </g>
          <PointLabels points={visible} plot={plot} captionSize={captionSize} />
        </>
      }}
    </CoordinatePlane>
    {!resolved.length && <p role="status" className="text-muted-foreground">{empty}</p>}
  </figure>
}
