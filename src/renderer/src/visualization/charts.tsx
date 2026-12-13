import { useRef } from 'react'
import type { VisualizationChartKind } from '../../../shared/visualization'
import { Categorical, XY } from './chart-axes'
import { Funnel, Heatmap, Pie, Radar, sliceShares } from './chart-specialized'
import { reading, seriesColor, useChartWidth, type ChartSeries, type PlotOptions } from './chart-plot'
import { labelWithoutUnit, VisualizationCaption } from './visualization-caption'
import './charts.css'

export type { ChartPoint, ChartSeries } from './chart-plot'

export interface ChartProps extends Omit<PlotOptions, 'width'> {
  kind: VisualizationChartKind
  label: string
  series: ChartSeries[]
  comparison?: ChartSeries[][]
  mode: 'grouped' | 'stacked'
  empty: string
  unavailable?: string
}

function Legend({ items, layout = 'series' }: {
  items: { color: string; label: string; value?: string }[]
  layout?: 'series' | 'slices' | 'slice-column'
}) {
  if (!items.length) return null
  return <ul data-visualization-legend data-legend-layout={layout} className="visualization-chart-legend min-w-0 text-caption text-muted-foreground">
    {items.map(({ label, color, value }, index) => <li key={index}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="min-w-0 break-words text-foreground">{label}</span>
      {value ? <span className="min-w-0 break-words tabular-nums">{value}</span> : null}
    </li>)}
  </ul>
}

export function Chart({ kind, label, series, mode, empty, unavailable, ...props }: ChartProps) {
  const ref = useRef<HTMLElement>(null)
  const width = useChartWidth(ref)
  const valueOnX = kind === 'bar' || kind === 'histogram'
  const valueOnY = kind === 'column' || kind === 'line' || kind === 'area' || kind === 'waterfall' || kind === 'scatter' || kind === 'bubble'
  const { unit } = props
  const options = {
    ...props, width,
    xLabel: valueOnX && unit && props.xLabel ? labelWithoutUnit(props.xLabel, unit) || undefined : props.xLabel,
    yLabel: valueOnY && unit && props.yLabel ? labelWithoutUnit(props.yLabel, unit) || undefined : props.yLabel
  }
  const hasSliceLegend = kind === 'pie' || kind === 'donut'
  const positiveTotal = hasSliceLegend || kind === 'funnel'
  const points = series[0]?.points ?? []
  const present = series.some(item => item.points.length)
  const hasNegative = (positiveTotal || kind === 'radar') && series.some(item => item.points.some(point => point.value < 0))
  const hasGeometry = !hasNegative && (!positiveTotal || points.some(point => point.value > 0))
  let contents
  if (!present || !hasGeometry) {
    contents = <p role="status" className="text-muted-foreground">{present ? unavailable ?? empty : empty}</p>
  } else if (kind === 'pie' || kind === 'donut') {
    const shares = sliceShares(points)
    const side = width >= Math.max(425, props.captionSize * 36)
    const legend = points.map((point, index) => ({
      label: point.label, value: `${reading(point.value, options)} · ${options.formatPercent(shares[index])}`, color: seriesColor(index)
    }))
    contents = <div className={side ? 'visualization-pie-body visualization-pie-side' : 'visualization-pie-body'}>
      <Pie {...options} label={label} points={points} shares={shares} donut={kind === 'donut'} />
      <Legend items={legend} layout={side ? 'slice-column' : 'slices'} />
    </div>
  } else if (kind === 'funnel') {
    contents = <Funnel {...options} label={label} points={points} />
  } else if (kind === 'heatmap') {
    contents = <Heatmap {...options} label={label} points={points} />
  } else {
    const legend = series.flatMap((item, index) => item.label ? [{ label: item.label, color: seriesColor(index) }] : [])
    contents = <>
      <Legend items={legend} />
      {kind === 'line' || kind === 'area' || kind === 'bar' || kind === 'column' || kind === 'histogram' || kind === 'waterfall'
        ? <Categorical {...options} label={label} kind={kind} mode={mode} series={series} />
        : kind === 'radar' ? <Radar {...options} label={label} series={series} />
          : <XY {...options} label={label} series={series} bubble={kind === 'bubble'} />}
    </>
  }
  return <figure ref={ref} data-visualization-chart={kind} className="visualization-chart grid min-w-0 gap-2.5">
    <VisualizationCaption label={label} unit={hasSliceLegend ? undefined : unit} />
    {contents}
  </figure>
}
