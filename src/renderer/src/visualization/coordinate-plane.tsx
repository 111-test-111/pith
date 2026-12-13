import { useId, type ReactNode } from 'react'
import type { CoordinateBounds } from '../../../shared/visualization-coordinate'
import { Plot, captionWidth, horizontalTicks, scale, shorten } from './chart-plot'
import { VisualizationAxisTitle } from './visualization-caption'

export interface CoordinateLayout {
  left: number
  right: number
  top: number
  bottom: number
  x(value: number): number
  y(value: number): number
  clipPath: string
}

interface CoordinatePlaneProps {
  bounds: CoordinateBounds
  width: number
  label: string
  xLabel?: string
  yLabel?: string
  captionSize: number
  compact(value: number): string
  format?(value: number): string
  equalScale?: boolean
  markCount?: number
  children(layout: CoordinateLayout): ReactNode
}

const caption = 'fill-muted-foreground text-caption tabular-nums'

function tickLabels(ticks: number[], compact: (value: number) => string, format: (value: number) => string) {
  const compactLabels = ticks.map(compact)
  const labels = new Set(compactLabels).size === ticks.length ? compactLabels : ticks.map(format)
  return ticks.map((value, index) => ({ value, label: labels[index] }))
}

export function CoordinatePlane({
  bounds, width, label, xLabel, yLabel, captionSize, compact, format = String, equalScale = false, markCount = 0, children
}: CoordinatePlaneProps) {
  const clipId = useId()
  const { xMin, xMax, yMin, yMax } = bounds
  const xTicks = tickLabels(scale([xMin, xMax], 0, 1, false).ticks, compact, format)
  const yTicks = tickLabels(scale([yMin, yMax], 0, 1, false).ticks, compact, format)
  const height = Math.round(Math.max(216, Math.min(equalScale ? 392 : 326, width * (equalScale ? 0.76 : 0.58))))
  const yGutter = Math.max(captionSize * 2.2, ...yTicks.map(tick => captionWidth(tick.label, captionSize) + 9))
  const gutter = Math.min(width * 0.34, yGutter)
  const rightInset = Math.min(width * 0.12, captionSize + 5)
  const topInset = yLabel ? captionSize * 2.4 : captionSize * 1.2
  const bottomInset = captionSize * (xLabel ? 3.9 : 2.2)
  const availableWidth = Math.max(1, width - gutter - rightInset)
  const availableHeight = Math.max(1, height - topInset - bottomInset)
  const unit = Math.min(availableWidth / (xMax - xMin), availableHeight / (yMax - yMin))
  const plotWidth = equalScale ? (xMax - xMin) * unit : availableWidth
  const plotHeight = equalScale ? (yMax - yMin) * unit : availableHeight
  const left = gutter + (availableWidth - plotWidth) / 2
  const top = topInset + (availableHeight - plotHeight) / 2
  const right = left + plotWidth, bottom = top + plotHeight
  const x = (value: number) => left + (value - xMin) * (plotWidth / (xMax - xMin))
  const y = (value: number) => bottom - (value - yMin) * (plotHeight / (yMax - yMin))
  const xCaptions = horizontalTicks(xTicks, x, width, captionSize)
  const yCaptions = yTicks.filter((tick, index) => index === 0 ||
    Math.abs(y(tick.value) - y(yTicks[0].value)) >= index * (captionSize + 4))

  return <Plot label={label} width={width} height={height} count={markCount}>
    <defs><clipPath id={clipId}><rect x={left} y={top} width={plotWidth} height={plotHeight} /></clipPath></defs>
    <g aria-hidden="true">
      <rect x={left} y={top} width={plotWidth} height={plotHeight} data-coordinate-grid className="fill-muted/20 stroke-border/75" />
      {xTicks.map(({ value }) => <line key={value} x1={x(value)} x2={x(value)} y1={top} y2={bottom}
        className={value === 0 ? 'stroke-muted-foreground/55' : 'stroke-border/65'} />)}
      {yTicks.map(({ value }) => <line key={value} x1={left} x2={right} y1={y(value)} y2={y(value)}
        className={value === 0 ? 'stroke-muted-foreground/55' : 'stroke-border/65'} />)}
      {xCaptions.map(tick => <text key={tick.value} x={tick.x} y={bottom + captionSize * 1.45}
        textAnchor={tick.anchor} className={caption}>{tick.label}</text>)}
      {yCaptions.map(tick => <text key={tick.value} x={left - 7} y={y(tick.value)} textAnchor="end"
        dominantBaseline="middle" className={caption}>{shorten(tick.label, Math.floor((left - 7) / (captionSize * 0.62)))}</text>)}
      <VisualizationAxisTitle value={yLabel} axis="y" x={left} y={top - captionSize * 0.75}
        width={right - left} captionSize={captionSize} />
      <VisualizationAxisTitle value={xLabel} axis="x" x={(left + right) / 2}
        y={bottom + captionSize * 3.15} width={width - left - rightInset} captionSize={captionSize} />
    </g>
    {children({ x, y, left, right, top, bottom, clipPath: `url(#${clipId})` })}
  </Plot>
}
