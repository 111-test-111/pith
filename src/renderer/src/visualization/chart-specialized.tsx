import { Mark, Plot, captionWidth, categoricalTicks, reading, scale, seriesColor, shorten, type ChartPoint, type ChartSeries, type PlotOptions } from './chart-plot'
import { VisualizationAxisTitle } from './visualization-caption'

const TURN = 2 * Math.PI
const caption = 'fill-muted-foreground text-caption tabular-nums'

function polar(x: number, y: number, radius: number, angle: number) {
  return `${x + radius * Math.cos(angle)},${y + radius * Math.sin(angle)}`
}

function sectorPath(center: number, outer: number, inner: number, from: number, to: number) {
  const start = polar(center, center, outer, from), end = polar(center, center, outer, to)
  const innerStart = polar(center, center, inner, from), innerEnd = polar(center, center, inner, to)
  if (to - from >= TURN - 1e-10) {
    const middle = polar(center, center, outer, from + Math.PI)
    const ring = `M${start} A${outer},${outer} 0 1 1 ${middle} A${outer},${outer} 0 1 1 ${start} Z`
    if (!inner) return ring
    const innerMiddle = polar(center, center, inner, from + Math.PI)
    return `${ring} M${innerStart} A${inner},${inner} 0 1 0 ${innerMiddle} A${inner},${inner} 0 1 0 ${innerStart} Z`
  }
  const large = to - from > Math.PI ? 1 : 0
  const edge = `M${start} A${outer},${outer} 0 ${large} 1 ${end}`
  return inner ? `${edge} L${innerEnd} A${inner},${inner} 0 ${large} 0 ${innerStart} Z` : `${edge} L${center},${center} Z`
}

export function sliceShares(points: ChartPoint[]) {
  const largest = Math.max(...points.map(point => point.value))
  if (!(largest > 0)) return points.map(() => 0)
  const normalized = points.map(point => Math.max(0, point.value) / largest)
  const sum = normalized.reduce((a, b) => a + b, 0)
  return normalized.map(value => value / sum)
}

export function Pie({ label, points, shares, donut, ...options }: PlotOptions & {
  label: string; points: ChartPoint[]; shares: number[]; donut: boolean
}) {
  const size = Math.min(222, options.width)
  const outer = Math.max(1, size / 2 - 4), inner = donut ? outer * 0.58 : 0
  let angle = -Math.PI / 2
  const slices = points.flatMap((point, index) => {
    const share = shares[index]
    if (!share) return []
    const from = angle
    angle += share * TURN
    return [{ point, index, share, from, to: angle }]
  })
  return <Plot label={label} width={size} height={size} count={slices.length}>
    {slices.map(({ point, index, share, from, to }, mark) =>
      <Mark key={index} index={mark} readout={{ label: point.label, details: [reading(point.value, options), options.formatPercent(share)] }}>
        <path d={sectorPath(size / 2, outer, inner, from, to)} fill={seriesColor(index)} fillRule="evenodd"
          className="stroke-background" strokeWidth={1.5} data-visualization-mark={mark} />
      </Mark>)}
  </Plot>
}

export function Funnel({ label, points, ...options }: PlotOptions & { label: string; points: ChartPoint[] }) {
  const { width, captionSize, formatPercent } = options
  const max = Math.max(...points.map(point => point.value))
  const measure = (text: string) => captionWidth(text, captionSize)
  const values = points.map(point => options.format(point.value))
  const valueWidth = Math.max(...values.map(measure)) + 10
  const labelWidth = Math.min(width * 0.36, Math.max(...points.map(point => measure(point.label))) + 12)
  const stacked = width - labelWidth - valueWidth < captionSize * 7
  const row = Math.max(Math.ceil(captionSize * (stacked ? 2.8 : 1.72)), Math.min(33, Math.floor(780 / points.length)))
  const plotLeft = stacked ? 0 : labelWidth
  const plotWidth = Math.max(1, width - plotLeft - (stacked ? 0 : valueWidth))
  const center = plotLeft + plotWidth / 2
  const stageWidths = points.map(point => Math.max(1, plotWidth * (point.value / max) * 0.94))
  const labelRoom = stacked ? width - valueWidth : labelWidth - 8
  const labelSlots = Math.max(2, Math.floor(labelRoom / (captionSize * 0.62)))
  return <Plot label={label} width={width} height={row * points.length + 2} count={points.length}>
    {points.map((point, index) => {
      const y = index * row + 1
      const textY = y + (stacked ? captionSize * 0.6 : row / 2)
      const shapeTop = y + (stacked ? captionSize * 1.35 : 0), shapeBottom = y + row - 2
      const top = stageWidths[index], bottom = stageWidths[index + 1] ?? top * 0.82
      const share = point.value / points[0].value
      const details = [reading(point.value, options)]
      if (Number.isFinite(share)) details.push(formatPercent(share))
      return <Mark key={index} index={index} readout={{ label: point.label, details }}>
        <polygon points={`${center - top / 2},${shapeTop} ${center + top / 2},${shapeTop} ${center + bottom / 2},${shapeBottom} ${center - bottom / 2},${shapeBottom}`}
          fill={seriesColor(0)} fillOpacity={1 - 0.32 * index / Math.max(1, points.length - 1)} data-visualization-mark={index} />
        <text x={0} y={textY} dominantBaseline="middle" className={caption} data-funnel-stage-label={index}>
          {measure(point.label) <= labelRoom ? point.label : shorten(point.label, labelSlots)}
        </text>
        <text x={width - 1} y={textY} textAnchor="end" dominantBaseline="middle" data-funnel-stage-value={index}
          className="fill-foreground text-caption font-medium tabular-nums">{values[index]}</text>
      </Mark>
    })}
  </Plot>
}

export function Radar({ label, series, ...options }: PlotOptions & { label: string; series: ChartSeries[] }) {
  const { width, captionSize, compact } = options
  const largest = Math.max(0, ...series.flatMap(item => item.points.map(point => point.value))) || 1
  const categories = series[0].points
  const length = categories.length
  const height = Math.max(210, Math.min(296, width * 0.55))
  const cx = width / 2, cy = height / 2
  const radius = Math.max(1, Math.min(height / 2 - captionSize * 2.2, width * 0.28))
  const angle = (index: number) => index * TURN / length - Math.PI / 2
  const outline = (amount: number) => categories.map((_, index) => polar(cx, cy, radius * amount, angle(index))).join(' ')
  const marks = series.flatMap((item, s) => item.points.map((point, i) => ({ point, index: i, series: s })))
  const labelRadius = radius + Math.max(10, captionSize * 0.95)
  const axisLabels = categories.map((point, index) => {
    const direction = Math.cos(angle(index))
    const x = cx + labelRadius * direction, y = cy + labelRadius * Math.sin(angle(index))
    const anchor: 'middle' | 'start' | 'end' = Math.abs(direction) < 0.16 ? 'middle' : direction > 0 ? 'start' : 'end'
    const advance = captionWidth(point.label, captionSize)
    const left = anchor === 'middle' ? x - advance / 2 : anchor === 'end' ? x - advance : x
    return { label: point.label, x, y, anchor, left, right: left + advance }
  })
  const numbered = axisLabels.some((a, index) => a.left < 4 || a.right > width - 4 ||
    axisLabels.slice(index + 1).some(b => Math.abs(a.y - b.y) < captionSize + 2 && a.left < b.right + 4 && b.left < a.right + 4))
  return <>
    <Plot label={label} width={width} height={height} count={marks.length}>
      {[0.25, 0.5, 0.75, 1].map(amount => length <= 2
        ? <circle key={amount} cx={cx} cy={cy} r={radius * amount} fill="none" className="stroke-border/65" />
        : <polygon key={amount} points={outline(amount)} fill="none" className="stroke-border/65" />)}
      {categories.map((_, index) => <line key={index} x1={cx} y1={cy}
        x2={cx + radius * Math.cos(angle(index))} y2={cy + radius * Math.sin(angle(index))} className="stroke-border" />)}
      {series.map((item, index) => <polygon key={index}
        points={item.points.map((point, i) => polar(cx, cy, radius * (point.value / largest), angle(i))).join(' ')}
        fill={seriesColor(index)} fillOpacity={0.12} stroke={seriesColor(index)} strokeWidth={1.65} pointerEvents="none" />)}
      <text x={cx + captionSize * 0.95} y={cy - radius + captionSize * 1.25} className={caption}>{compact(largest)}</text>
      {axisLabels.map(({ label, x, y, anchor }, index) =>
        <text key={index} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className={caption}
          aria-hidden={numbered || undefined} data-radar-axis={index}>{numbered ? options.format(index + 1) : label}</text>)}
      {marks.map(({ point, index, series: name }, mark) => {
        const value = radius * (point.value / largest)
        const x = cx + value * Math.cos(angle(index)), y = cy + value * Math.sin(angle(index))
        const details = [series[name].label, reading(point.value, options)].filter((part): part is string => Boolean(part))
        return <Mark key={mark} index={mark} readout={{ label: point.label, details }}>
          <circle cx={x} cy={y} r={7} fill="transparent" />
          <circle cx={x} cy={y} r={3.5} fill={seriesColor(name)} data-visualization-mark={mark} />
        </Mark>
      })}
    </Plot>
    {numbered ? <ol data-radar-axis-key className="grid list-decimal gap-x-8 gap-y-1 pl-6 text-caption text-muted-foreground
      grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
      {axisLabels.map(({ label }, index) => <li key={index}>{label}</li>)}
    </ol> : null}
  </>
}

export function Heatmap({ label, points, ...options }: PlotOptions & { label: string; points: ChartPoint[] }) {
  const { width, captionSize, xLabel, yLabel, compact } = options
  const xKey = (point: ChartPoint) => point.categoryKey ?? point.label
  const yKey = (point: ChartPoint) => point.yKey ?? point.yLabel ?? ''
  const xs = new Map(points.map(point => [xKey(point), point.label]))
  const ys = new Map(points.map(point => [yKey(point), point.yLabel ?? '']))
  const xIndices = new Map([...xs.keys()].map((key, index) => [key, index]))
  const yIndices = new Map([...ys.keys()].map((key, index) => [key, index]))
  const intensity = scale(points.map(point => point.value), 0, 1, false).ratio
  const min = Math.min(...points.map(point => point.value)), max = Math.max(...points.map(point => point.value))
  const left = Math.min(width * 0.31, captionSize * 8)
  const cell = (width - left - 4) / xs.size
  const row = Math.min(29, Math.max(13, Math.floor(600 / ys.size)))
  const top = yLabel ? captionSize + 8 : 1
  const bottom = top + row * ys.size
  const height = bottom + captionSize * (xLabel ? 4 : 2.4)
  const labels = [...xs.values()]
  const ticks = categoricalTicks(labels, index => left + (index + 0.5) * cell, width, captionSize, cell)
  return <>
    <Plot label={label} width={width} height={height} count={points.length}>
      <VisualizationAxisTitle value={yLabel} axis="y" y={captionSize} width={width} captionSize={captionSize} />
      {[...ys.values()].map((name, index) => <text key={index} x={0} y={top + (index + 0.5) * row} dominantBaseline="middle" className={caption}>
        {shorten(name, Math.max(2, Math.floor((left - 6) / (captionSize * 0.55))))}
      </text>)}
      {ticks.map(({ value, label, x, anchor }) => <text key={value} x={x} y={bottom + captionSize * 1.45}
        textAnchor={anchor} className={caption} aria-label={labels[value]}>{label}</text>)}
      <VisualizationAxisTitle value={xLabel} axis="x" x={(left + width - 4) / 2}
        y={height - captionSize * 0.55} width={width - left - 4} captionSize={captionSize} />
      {points.map((point, index) => {
        const x = left + xIndices.get(xKey(point))! * cell, y = top + yIndices.get(yKey(point))! * row
        const percent = 12 + 88 * intensity(point.value)
        const fill = `color-mix(in oklab, var(--primary) ${percent}%, var(--muted))`
        const value = compact(point.value)
        const title = [point.label, point.yLabel].filter(Boolean).join(' · ')
        return <Mark key={index} index={index} readout={{ label: title, details: [reading(point.value, options)] }}>
          <rect x={x} y={y} width={Math.max(1, cell - 1.5)} height={row - 1.5} fill={fill} data-visualization-mark={index} />
          {cell > captionSize * (value.length * 0.56 + 0.7) && row >= captionSize * 1.45
            ? <text x={x + cell / 2} y={y + row / 2} textAnchor="middle" dominantBaseline="middle"
              className="text-caption tabular-nums pointer-events-none" style={{ fill: `contrast-color(${fill})` }}>{value}</text> : null}
        </Mark>
      })}
    </Plot>
    {max > min ? <div data-visualization-legend className="flex flex-wrap items-center gap-2 text-caption tabular-nums text-muted-foreground">
      <span>{options.format(min)}</span><span aria-hidden="true" className="visualization-heatmap-ramp h-2 w-24 rounded-capsule" />
      <span>{options.format(max)}</span>
    </div> : null}
  </>
}
