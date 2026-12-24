import { useId, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import type { VisualizationAdvancedChart, VisualizationAdvancedChartLabels } from '../../../shared/visualization-advanced-chart'
import type { VisualizationState, VisualizationValue } from '../../../shared/visualization'
import { Mark, Plot, reading, scale, shorten, useChartWidth } from './chart-plot'
import { Sankey } from './chart-sankey'
import { VisualizationCaption } from './visualization-caption'
import './charts.css'

interface AdvancedOptions {
  format(value: VisualizationValue): string
  compact(value: number): string
  formatPercent(value: number): string
  captionSize: number
  empty: string
  labels: VisualizationAdvancedChartLabels
}

type ChartProps<K extends VisualizationAdvancedChart['kind']> = AdvancedOptions & {
  width: number
  node: Extract<VisualizationAdvancedChart, { kind: K }>
  rows: VisualizationState[]
}

type Box = {
  label: string
  values: [number, number, number, number, number]
  outliers: number[]
}

const caption = 'fill-muted-foreground text-caption tabular-nums'

function boxGroups({ node, rows, format }: ChartProps<'box-plot'>): Box[] {
  const { category, source } = node
  if (source.type === 'summary') {
    return rows.map(row => ({
      label: format(row[category]), values: source.fields.map(key => row[key] as number) as Box['values'], outliers: []
    }))
  }
  const groups = new Map<string, { label: string; values: number[] }>()
  for (const row of rows) {
    const key = String(row[category])
    let group = groups.get(key)
    if (!group) groups.set(key, group = { label: format(row[category]), values: [] })
    group.values.push(row[source.value] as number)
  }
  return [...groups.values()].map(group => {
    const values = group.values.sort((a, b) => a - b)
    const percentile = (fraction: number) => {
      const index = fraction * (values.length - 1)
      const lower = values[Math.floor(index)], upper = values[Math.ceil(index)]
      return lower + (upper - lower) * (index % 1)
    }
    const q1 = percentile(0.25), middle = percentile(0.5), q3 = percentile(0.75)
    if (source.whiskers === 'min-max') {
      return { label: group.label, values: [values[0], q1, middle, q3, values.at(-1)!], outliers: [] }
    }
    const spread = q3 - q1
    const lowerFence = q1 - 1.5 * spread, upperFence = q3 + 1.5 * spread
    const within = values.filter(value => value >= lowerFence && value <= upperFence)
    const minimum = within[0] ?? q1, maximum = within.at(-1) ?? q3
    return {
      label: group.label, values: [Math.min(q1, minimum), q1, middle, q3, Math.max(q3, maximum)],
      outliers: values.filter(value => value < lowerFence || value > upperFence)
    }
  })
}

function BoxPlot(props: ChartProps<'box-plot'>) {
  const { node, width, captionSize, compact, labels } = props
  const boxes = boxGroups(props)
  const rowHeight = Math.max(30, captionSize * 1.9)
  const left = Math.min(width * 0.32, captionSize * 11)
  const bottom = 5 + boxes.length * rowHeight
  const option = { unit: node.unit, format: props.format }
  const values = boxes.flatMap(box => [...box.values, ...box.outliers])
  const x = scale(values, left + 5, Math.max(left + 6, width - captionSize * 1.8), false)
  const tukey = node.source.type === 'raw' && node.source.whiskers === 'tukey'
  const keys = [tukey ? labels.chartLowerWhisker : labels.chartMinimum, labels.chartLowerQuartile, labels.chartMedian,
    labels.chartUpperQuartile, tukey ? labels.chartUpperWhisker : labels.chartMaximum]
  const outlierCount = boxes.reduce((result, box) => result + box.outliers.length, 0)
  let markIndex = 0
  return <Plot label={node.label} width={width} height={bottom + captionSize * 2} count={boxes.length + outlierCount}>
    {x.ticks.map((value, index) => <g key={value}>
      <line x1={x.at(value)} x2={x.at(value)} y1={3} y2={bottom} className="stroke-border/55" />
      {width >= 230 || index === 0 || index === x.ticks.length - 1
        ? <text x={x.at(value)} y={bottom + captionSize * 1.25} textAnchor="middle" className={caption}>{compact(value)}</text>
        : null}
    </g>)}
    {boxes.map(({ label, values, outliers }, row) => {
      const y = 5 + rowHeight * (row + 0.5)
      const [minimum, q1, median, q3, maximum] = values.map(x.at)
      const index = markIndex++
      const details = values.map((value, index) => keys[index] ? `${keys[index]} · ${reading(value, option)}` : reading(value, option))
      return <g key={row}>
        <text x={0} y={y} dominantBaseline="middle" className={caption}>{shorten(label, Math.floor((left - 5) / (captionSize * 0.54)))}</text>
        <Mark index={index} readout={{ label, details }}>
          <rect x={minimum - 4} y={y - 11} width={Math.max(8, maximum - minimum + 8)} height={22} fill="transparent" />
          <line x1={minimum} x2={maximum} y1={y} y2={y} className="stroke-muted-foreground" />
          {[minimum, maximum].map((end, index) => <line key={index} x1={end} x2={end} y1={y - 5} y2={y + 5} className="stroke-muted-foreground" />)}
          <rect x={q1} y={y - 7} width={Math.max(1, q3 - q1)} height={14}
            className="fill-primary/20 stroke-primary" data-visualization-mark={index} />
          <line x1={median} x2={median} y1={y - 7} y2={y + 7} className="stroke-primary" strokeWidth={2} />
        </Mark>
        {outliers.map((value, offset) => {
          const index = markIndex++
          const detail = labels.chartOutlier ? `${labels.chartOutlier} · ${reading(value, option)}` : reading(value, option)
          return <Mark key={offset} index={index} readout={{ label, details: [detail] }}>
            <circle cx={x.at(value)} cy={y} r={7} fill="transparent" />
            <circle cx={x.at(value)} cy={y} r={3} className="fill-primary" data-box-outlier="" data-visualization-mark={index} />
          </Mark>
        })}
      </g>
    })}
  </Plot>
}

function Sparkline({ node, rows, captionSize, format, labels, empty }: ChartProps<'sparkline'>) {
  const values = rows.flatMap(row => typeof row[node.value] === 'number' ? [row[node.value] as number] : [])
  if (!values.length) return <p role="status" className="text-muted-foreground">{labels.chartUnavailable ?? empty}</p>
  return <SparklinePlot node={node} rows={rows} values={values} captionSize={captionSize} format={format} />
}

function SparklinePlot({ node, rows, values, captionSize, format }: Pick<ChartProps<'sparkline'>, 'node' | 'rows' | 'captionSize' | 'format'> & { values: number[] }) {
  const plot = useRef<HTMLDivElement>(null)
  const width = useChartWidth(plot)
  const height = Math.max(45, captionSize * 3.5)
  const x = (row: number) => rows.length === 1 ? width / 2 : 8 + (width - 16) * row / (rows.length - 1)
  const y = scale(values, height - 7, 7, false).at
  let index = 0
  let segment = 'M'
  const path = rows.map((row, rowIndex) => {
    const value = row[node.value]
    if (typeof value !== 'number') {
      segment = 'M'
      return ''
    }
    const point = `${segment}${x(rowIndex)},${y(value)}`
    segment = 'L'
    return point
  }).join(' ')
  return <div className="flex min-w-0 items-end gap-2" data-sparkline-body>
    <div ref={plot} className="w-0 flex-1">
      <Plot label={node.label} height={height} width={width} count={values.length}>
        <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
          className="text-primary" pointerEvents="none" />
        {rows.map((row, rowIndex) => {
          const value = row[node.value]
          if (typeof value !== 'number') return null
          const mark = index++
          const label = node.category ? format(row[node.category]) : format(rowIndex + 1)
          return <Mark key={rowIndex} index={mark} readout={{ label, details: [reading(value, { unit: node.unit, format })] }}>
            <circle cx={x(rowIndex)} cy={y(value)} r={7} fill="transparent" />
            <circle cx={x(rowIndex)} cy={y(value)} r={mark === values.length - 1 ? 3.5 : 2.5}
              className="fill-primary" data-visualization-mark={mark} />
          </Mark>
        })}
      </Plot>
    </div>
    <span className="max-w-[32%] shrink-0 self-center text-caption tabular-nums text-muted-foreground">{reading(values.at(-1)!, { unit: node.unit, format })}</span>
  </div>
}

const RANKING_VISIBLE = 6

function Ranking({ node, rows, format, labels }: ChartProps<'ranking'>) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const ranked = rows.map(row => ({ label: format(row[node.category]), value: row[node.value] as number }))
    .sort((a, b) => node.sort === 'ascending' ? a.value - b.value : b.value - a.value)
  const maximum = Math.max(...ranked.map(item => item.value))
  const canExpand = rows.length > RANKING_VISIBLE && labels.chartShowMore && labels.chartShowLess
  return <>
    <ol className="grid gap-2.5" id={id}>
      {ranked.slice(0, expanded || !canExpand ? ranked.length : RANKING_VISIBLE).map(({ label, value }, index) => <li key={index} className="grid min-w-0 gap-1">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 text-caption">
          <span className="min-w-0 break-words">{label}</span>
          <span className="tabular-nums text-foreground">{reading(value, { unit: node.unit, format })}</span>
        </div>
        <span aria-hidden="true" className="flex h-1.5 rounded-capsule bg-muted">
          <span className="rounded-inherit bg-primary" data-visualization-mark={index} style={{ width: `${maximum ? value / maximum * 100 : 0}%` }} />
        </span>
      </li>)}
    </ol>
    {canExpand
      ? <Button size="sm" variant="ghost" className="show-more" data-ranking-expand aria-controls={id} aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? labels.chartShowLess : labels.chartShowMore}</Button>
      : null}
  </>
}

export function AdvancedChart({ node, rows, ...options }: AdvancedOptions & { node: VisualizationAdvancedChart; rows: VisualizationState[] }) {
  const ref = useRef<HTMLElement>(null)
  const width = useChartWidth(ref)
  const shared = { ...options, width, rows }
  let body
  if (!rows.length) body = <p role="status" className="text-muted-foreground">{options.empty}</p>
  else if (node.kind === 'box-plot') body = <BoxPlot {...shared} node={node} />
  else if (node.kind === 'sparkline') body = <Sparkline {...shared} node={node} />
  else if (node.kind === 'ranking') body = <Ranking {...shared} node={node} />
  else body = <Sankey {...shared} node={node} />
  return <figure ref={ref} data-visualization-chart={node.kind} className="visualization-chart min-w-0 space-y-2">
    <VisualizationCaption label={node.label} unit={node.kind === 'box-plot' || node.kind === 'sankey' ? node.unit : undefined} />
    {body}
  </figure>
}
