import { useRef } from 'react'
import type { VisualizationNode, VisualizationState } from '../../../shared/visualization'
import { Mark, Plot, reading, useChartWidth } from './chart-plot'
import { VisualizationCaption } from './visualization-caption'
import land from './world-land.json'

type MapNode = Extract<VisualizationNode, { type: 'map' }>
const LAND_PATH = land.join(' ')
const MAX_RADIUS = 9

function pointRadius(value: number, max: number) {
  return Math.max(2, MAX_RADIUS * Math.sqrt(max ? Math.abs(value) / max : 0))
}

export function LocationMap({ node, rows, format, empty, magnitudeLabel }: {
  node: MapNode; rows: VisualizationState[]; format: (value: number) => string; empty: string; magnitudeLabel?: string
}) {
  const figure = useRef<HTMLElement>(null)
  const width = useChartWidth(figure)
  const inset = 12
  const project = Math.max(1, width - inset * 2) / 360
  const height = 180 * project + inset * 2
  const valueField = node.value
  const magnitudes = valueField ? [...new Set(rows.map(row => Math.abs(row[valueField] as number)))].sort((a, b) => a - b) : []
  const max = magnitudes.at(-1) ?? 0
  const examples = magnitudes.length <= 3 ? magnitudes : [magnitudes[0], magnitudes[Math.floor(magnitudes.length / 2)], max]
  const metric = (value: number) => reading(value, { format, unit: node.unit })

  return <figure ref={figure} data-visualization-map className="min-w-0 space-y-3">
    <VisualizationCaption label={node.label} unit={valueField ? node.unit : undefined} />
    {rows.length ? <Plot label={node.label} width={width} height={height} count={rows.length}>
      <path d={LAND_PATH} transform={`translate(${inset} ${inset}) scale(${project})`} fillRule="evenodd"
        className="fill-[color-mix(in_oklab,var(--foreground)_12%,var(--background))] stroke-muted-foreground/80"
        strokeWidth={0.75} vectorEffect="non-scaling-stroke"
        pointerEvents="none" data-map-land aria-hidden="true" />
      {rows.map((row, index) => {
        const lat = row[node.latitude] as number, lon = row[node.longitude] as number
        const value = valueField ? row[valueField] as number : undefined
        const radius = value === undefined ? 4 : pointRadius(value, max)
        const x = inset + (lon + 180) * project, y = inset + (90 - lat) * project
        const details = [`${format(lat)}°, ${format(lon)}°`]
        if (value !== undefined) details.unshift(metric(value))
        return <Mark key={index} index={index} readout={{ label: row[node.place] as string, details }}>
          <circle cx={x} cy={y} r={Math.max(7, radius)} fill="transparent" />
          <circle cx={x} cy={y} r={radius} className="fill-primary stroke-background" strokeWidth={1}
            data-visualization-mark={index} />
        </Mark>
      })}
    </Plot> : <p role="status" className="text-muted-foreground">{empty}</p>}
    {examples.length ? <div data-map-size-legend className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
      {magnitudeLabel ? <span aria-hidden="true">{magnitudeLabel}</span> : null}
      <ul role="list" aria-label={magnitudeLabel} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {examples.map(value => <li key={value} className="flex min-w-0 items-center gap-1 tabular-nums">
          <svg aria-hidden="true" className="shrink-0" width={MAX_RADIUS * 2 + 2} height={MAX_RADIUS * 2 + 2}>
            <circle cx={MAX_RADIUS + 1} cy={MAX_RADIUS + 1} r={pointRadius(value, max)}
              className="fill-primary stroke-background" strokeWidth={1} data-map-size-sample />
          </svg>
          <span className="min-w-0">{format(value)}</span>
        </li>)}
      </ul>
    </div> : null}
  </figure>
}
