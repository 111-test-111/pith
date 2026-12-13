import { Mark, Plot, captionWidth, categoricalTicks, horizontalTicks, reading, scale, seriesColor, shorten, type ChartPoint, type ChartSeries, type PlotOptions } from './chart-plot'
import { VisualizationAxisTitle } from './visualization-caption'

type CategoryKind = 'bar' | 'column' | 'line' | 'area' | 'histogram' | 'waterfall'
type BandPoint = { category: number; from: number; to: number }
type Item = BandPoint & { point: ChartPoint; series: number }
type SignedPoint = BandPoint & { present: boolean }
type Props = PlotOptions & { label: string; series: ChartSeries[]; comparison?: ChartSeries[][] }
const caption = 'fill-muted-foreground text-caption tabular-nums'

function boundedSum(a: number, b: number) {
  const sum = a + b
  return Number.isFinite(sum) ? sum : Math.sign(sum) * Number.MAX_VALUE
}

function histogram(points: ChartPoint[], options: PlotOptions, comparison?: ChartSeries[][]) {
  const groups = comparison?.map(series => series[0].points) ?? [points]
  const samples = groups.flatMap(group => group.map(point => point.value))
  const low = Math.min(...samples), high = Math.max(...samples)
  const count = low === high ? 1 : Math.min(12, Math.ceil(Math.sqrt(Math.max(...groups.map(group => group.length)))))
  const edges = low === high ? [low]
    : Array.from({ length: count + 1 }, (_, index) => low * (1 - index / count) + high * (index / count))
  const indexOf = scale([low, high], 0, count, false).at
  function frequencies(group: ChartPoint[]) {
    const bins = Array<number>(count).fill(0)
    for (const point of group) bins[Math.min(count - 1, Math.max(0, Math.floor(indexOf(point.value))))]++
    return bins
  }
  const active = frequencies(points)
  return {
    edges, extent: comparison ? groups.flatMap(frequencies) : active,
    points: active.map((value, index) => ({
      label: edges.length === 1 ? options.format(low) : `${options.format(edges[index])}–${options.format(edges[index + 1])}`,
      value
    }))
  }
}

function categories(series: ChartSeries[], stacked: boolean, waterfall: boolean) {
  let running = 0
  const length = Math.max(...series.map(item => item.points.length))
  const labels: string[] = []
  const items: Item[] = []
  for (let category = 0; category < length; category++) {
    let positive = 0, negative = 0
    for (const [index, item] of series.entries()) {
      const point = item.points[category]
      if (!point) continue
      labels[category] ??= point.label
      const from = waterfall ? running : stacked ? point.value < 0 ? negative : positive : 0
      const to = boundedSum(from, point.value)
      if (waterfall) running = to
      else if (point.value < 0) negative = to
      else positive = to
      items.push({ point, category, series: index, from, to })
    }
  }
  return { labels, items }
}

function bandValues(items: Item[]) {
  return items.flatMap(({ from, to }) => [from, to])
}

function zeroCrossing(a: number, b: number): number | undefined {
  if (!(a < 0 && b > 0) && !(a > 0 && b < 0)) return
  const magnitude = Math.max(Math.abs(a), Math.abs(b))
  const left = Math.abs(a) / magnitude, right = Math.abs(b) / magnitude
  return left / (left + right)
}

function areaRuns(points: SignedPoint[]): BandPoint[][] {
  const runs: BandPoint[][] = []
  let run: BandPoint[] | undefined
  for (const [index, point] of points.entries()) {
    if (point.present) {
      if (!run) {
        run = index ? [points[index - 1]] : []
        runs.push(run)
      }
      run.push(point)
    } else if (run) {
      run.push(point)
      run = undefined
    }
  }
  return runs
}

function stackedAreaPaths(series: ChartSeries[], length: number): BandPoint[][][] {
  const bands = series.map(() => ({ positive: [] as SignedPoint[], negative: [] as SignedPoint[] }))
  const append = (category: number, values: number[]) => {
    let positive = 0, negative = 0
    for (const [index, value] of values.entries()) {
      const nextPositive = boundedSum(positive, Math.max(0, value))
      const nextNegative = boundedSum(negative, Math.min(0, value))
      bands[index].positive.push({ category, from: positive, to: nextPositive, present: value > 0 })
      bands[index].negative.push({ category, from: negative, to: nextNegative, present: value < 0 })
      positive = nextPositive
      negative = nextNegative
    }
  }
  const valuesAt = (category: number) => series.map(item => item.points[category]?.value ?? 0)
  let previous = valuesAt(0)
  append(0, previous)
  for (let category = 1; category < length; category++) {
    const current = valuesAt(category)
    // Each crossing also bends the baseline of the bands above it. Re-stack
    // at those positions so the positive and negative bands cannot overlap.
    const crossings = current.map((value, index) => zeroCrossing(previous[index], value))
    const fractions = [...new Set(crossings)].filter((fraction): fraction is number => fraction !== undefined && fraction > 0 && fraction < 1)
    for (const fraction of fractions.sort((a, b) => a - b)) {
      append(category - 1 + fraction, current.map((value, index) => crossings[index] === fraction
        ? 0 : boundedSum(previous[index] * (1 - fraction), value * fraction)))
    }
    append(category, current)
    previous = current
  }
  return bands.map(({ positive, negative }) => [...areaRuns(positive), ...areaRuns(negative)])
}

function tickLabels(ticks: number[], { compact, format, formatAxis, captionSize }: PlotOptions, width: number) {
  const variants = [compact, format, formatAxis ?? compact]
  return variants.reduce<{ value: number; label: string }[]>((best, formatter) => {
    if (best.length === ticks.length) return best
    const seen = new Set<string>()
    const labels = ticks.flatMap(value => {
      const label = value === 0 ? compact(0) : formatter(value)
      if (seen.has(label) || captionWidth(label, captionSize) > width) return []
      seen.add(label)
      return [{ value, label }]
    })
    return labels.length > best.length ? labels : best
  }, [])
}

function tickGutter(width: number, size: number) {
  // Keep the plot edge stationary when a filter or slider changes tick text.
  return Math.min(width * 0.31, size * 5.2 + 6)
}

function itemReadout(item: Item, series: ChartSeries[], kind: CategoryKind, options: PlotOptions) {
  const { point, to } = item
  const name = series[item.series].label
  const value = kind === 'histogram' ? options.format(point.value) : reading(point.value, options)
  const details = [name ? `${name} · ${value}` : value]
  if (kind === 'waterfall' && options.totalLabel) details.push(`${options.totalLabel} · ${reading(to, options)}`)
  const label = kind === 'histogram' && options.unit ? `${point.label} ${options.unit}` : point.label
  return { label, details }
}

function Horizontal({ label, width, captionSize, compact, series, comparison, yLabel, xLabel, unit, stacked, ...rest }: Props & { stacked: boolean }) {
  const options = { width, captionSize, compact, series, yLabel, xLabel, unit, ...rest }
  const { items, labels } = categories(series, stacked, false)
  const compared = comparison?.map(group => categories(group, stacked, false))
  const group = stacked ? 1 : series.length
  const row = Math.max(Math.ceil(captionSize * 1.7), Math.min(34, 20 + group * 6, Math.floor(1000 / labels.length)))
  const categoryNames = compared?.flatMap(group => group.labels) ?? labels
  const axis = Math.min(width * 0.38, Math.max(captionSize * 4, ...categoryNames.map(name => captionWidth(name, captionSize) + 15)))
  const end = Math.max(axis + 1, width - Math.min(12, width / 8))
  const top = yLabel ? captionSize * 1.8 : 5
  const bottom = top + row * labels.length
  const height = bottom + captionSize * (xLabel ? 3 : 1.9)
  const x = scale(compared ? compared.flatMap(group => bandValues(group.items)) : bandValues(items), axis, end)
  const barHeight = Math.max(2, Math.min(13, (row - 4) / group))
  const nameSlots = Math.max(2, Math.floor((axis - 8) / (captionSize * 0.56)))
  return <Plot label={label} width={width} height={height} count={items.length}>
    <VisualizationAxisTitle value={yLabel} axis="y" y={captionSize} width={width} captionSize={captionSize} />
    {horizontalTicks(tickLabels(x.ticks, options, width - 2), x.at, width, captionSize).map(({ value, label: tick, x, anchor }) => <g key={value}>
      <line x1={x} x2={x} y1={top} y2={bottom} className={value === 0 ? 'stroke-border' : 'stroke-border/55'} />
      <text x={x} y={bottom + captionSize * 1.45} textAnchor={anchor} className={caption} data-chart-x-tick>{tick}</text>
    </g>)}
    {labels.map((name, index) => <text key={index} x={0} y={top + (index + 0.5) * row} dominantBaseline="middle"
      className={caption} data-chart-category-label>
      {shorten(name, nameSlots)}
    </text>)}
    {items.map((item, index) => {
      const start = x.at(item.from), finish = x.at(item.to)
      const y = top + (item.category + 0.5) * row - barHeight * group / 2 + (stacked ? 0 : item.series * barHeight)
      const height = Math.max(1, barHeight - (stacked ? 0 : 1))
      return <Mark key={index} index={index} readout={itemReadout(item, series, 'bar', options)}>
        {item.point.value === 0 ? <ZeroBar index={index} x={start} y={y} length={height} stacked={stacked} vertical />
          : <rect x={Math.min(start, finish)} y={y} width={Math.max(1, Math.abs(finish - start))}
            height={height} fill={seriesColor(item.series)} data-visualization-mark={index} />}
      </Mark>
    })}
    <VisualizationAxisTitle value={xLabel} axis="x" x={(axis + end) / 2}
      y={height - captionSize * 0.2} width={end - axis} captionSize={captionSize} />
  </Plot>
}

function ZeroBar({ index, x, y, length, stacked, vertical = false }: {
  index: number; x: number; y: number; length: number; stacked: boolean; vertical?: boolean
}) {
  // A zero value keeps its readout but adds no filled area. Stacked zeros share
  // an edge with adjacent segments, so the hit target must leave them clickable.
  return <>
    {!stacked ? <rect x={vertical ? x - 4 : x} y={vertical ? y : y - 4}
      width={vertical ? 8 : length} height={vertical ? length : 8} fill="transparent" /> : null}
    <line x1={x} y1={y} x2={x + (vertical ? 0 : length)} y2={y + (vertical ? length : 0)}
      stroke="none" pointerEvents="none" data-visualization-mark={index} />
  </>
}

export function Categorical({ kind, mode, ...props }: Props & { kind: CategoryKind; mode: 'grouped' | 'stacked' }) {
  const stacked = mode === 'stacked'
  if (kind === 'bar') return <Horizontal {...props} stacked={stacked} />
  const { width, captionSize, label, xLabel, yLabel, comparison } = props
  const bins = kind === 'histogram' ? histogram(props.series[0].points, props, comparison) : undefined
  const series = bins ? [{ points: bins.points }] : props.series
  const { labels, items } = categories(series, stacked, kind === 'waterfall')
  const stroke = kind === 'line' || kind === 'area'
  const areaPaths = kind === 'area' && stacked ? stackedAreaPaths(series, labels.length) : undefined
  const height = Math.max(190, Math.min(270, width * 0.43))
  const extent = bins?.extent ?? (comparison
    ? comparison.flatMap(series => bandValues(categories(series, stacked, kind === 'waterfall').items))
    : bandValues(items))
  const domain = scale(extent, 0, 1)
  const left = tickGutter(width, captionSize)
  const yTicks = tickLabels(domain.ticks, props, left - 6)
  const right = Math.max(left + 1, width - 10)
  const step = (right - left) / labels.length
  const showValues = kind === 'column' && series.length === 1 && labels.length <= 4 && step >= 7 * captionSize
  const top = captionSize * (showValues && yLabel ? 2.8 : yLabel ? 2.4 : showValues ? 2.15 : 1.15)
  const bottom = height - captionSize * (xLabel ? 4 : showValues ? 2.8 : 2.35)
  const y = (value: number) => bottom + (top - bottom) * domain.ratio(value)
  const x = (category: number) => left + (category + 0.5) * step
  const spread = kind === 'histogram' ? step : Math.min(series.length * 34, step * 0.74)
  const bar = spread / (stacked ? 1 : series.length)
  const binAxis = bins ? scale(bins.edges, left, right, false) : undefined
  const categoryTicks = binAxis ? [] : categoricalTicks(labels, x, width, captionSize, step)
  const categoryY = bottom + captionSize * (showValues ? 2.35 : 1.85)

  return <Plot label={label} width={width} height={height} count={items.length}>
    <VisualizationAxisTitle value={yLabel} axis="y" y={captionSize} width={width} captionSize={captionSize} />
    {yTicks.map(({ value, label: tick }) => <g key={value}>
      <line x1={left} x2={right} y1={y(value)} y2={y(value)} className={value === 0 ? 'stroke-border' : 'stroke-border/55'} />
      <text x={left - 6} y={y(value)} dominantBaseline="middle" textAnchor="end" className={caption} data-chart-y-tick>{tick}</text>
    </g>)}
    {stroke ? series.flatMap((_, seriesIndex) => {
      const paths = areaPaths?.[seriesIndex] ?? [items.filter(item => item.series === seriesIndex)]
      return paths.map((path, index) => {
        const topPoints = path.map(item => `${x(item.category)},${y(item.to)}`)
        const bottomPoints = path.slice().reverse().map(item => `${x(item.category)},${y(item.from)}`)
        return <g key={`${seriesIndex}:${index}`} aria-hidden="true" pointerEvents="none">
          {kind === 'area' ? <polygon points={[...topPoints, ...bottomPoints].join(' ')} fill={seriesColor(seriesIndex)} fillOpacity={0.16} /> : null}
          <polyline points={topPoints.join(' ')} fill="none" stroke={seriesColor(seriesIndex)} strokeWidth={2} strokeLinejoin="round" />
        </g>
      })
    }) : null}
    {kind === 'waterfall' ? items.slice(0, -1).map((item, index) =>
      <line key={index} x1={x(item.category) + bar / 2} x2={x(item.category + 1) - bar / 2}
        y1={y(item.to)} y2={y(item.to)} className="stroke-muted-foreground/65" strokeDasharray="3 3" />) : null}
    {items.map((item, index) => {
      const center = x(item.category)
      const before = y(item.from), after = y(item.to)
      const fill = kind === 'waterfall' ? item.point.value < 0 ? 'var(--pith-viz-red)' : 'var(--pith-viz-green)' : seriesColor(item.series)
      const barX = center - spread / 2 + (stacked ? 0 : item.series * bar)
      const barWidth = Math.max(1, bar - (stacked || kind === 'histogram' ? 0 : 1))
      const value = props.format(item.point.value)
      return <Mark key={index} index={index} readout={itemReadout(item, series, kind, props)}>
        {stroke ? <>
          <circle cx={center} cy={after} r={7} fill="transparent" />
          <circle cx={center} cy={after} r={3} fill={fill} data-visualization-mark={index} />
        </> : item.point.value === 0 ? <ZeroBar index={index} x={barX} y={before} length={barWidth} stacked={stacked} />
          : <rect x={barX} y={Math.min(before, after)} width={barWidth} height={Math.max(1, Math.abs(before - after))}
            fill={fill} data-visualization-mark={index} />}
        {showValues && captionWidth(value, captionSize) <= step * 0.9 ? <text x={center} y={after + captionSize * (item.point.value < 0 ? 1.2 : -0.65)}
          textAnchor="middle" className="fill-foreground text-caption tabular-nums">{value}</text> : null}
      </Mark>
    })}
    {binAxis ? horizontalTicks(tickLabels(binAxis.ticks, props, width - 2), binAxis.at, width, captionSize).map(({ value, label: tick, x, anchor }) =>
      <text key={value} x={x} y={bottom + captionSize * 1.85} textAnchor={anchor} className={caption} data-chart-x-tick>{tick}</text>)
      : categoryTicks.map(({ value: index, label: tick, x, anchor }) => <text key={index} x={x} y={categoryY}
        textAnchor={anchor} aria-label={tick === labels[index] ? undefined : labels[index]}
        className={caption} data-chart-category-label>{tick}</text>)}
    <VisualizationAxisTitle value={xLabel} axis="x" x={(left + right) / 2}
      y={height - captionSize * 0.2} width={right - left} captionSize={captionSize} />
  </Plot>
}

export function XY({ label, width, series, comparison, compact, captionSize, xLabel, yLabel, unit, sizeLabel, ...rest }: Props & { bubble: boolean }) {
  const options = { width, captionSize, compact, xLabel, yLabel, unit, sizeLabel, ...rest }
  const { bubble, format } = rest
  const marks = series.flatMap((item, index) => item.points.flatMap(point =>
    point.x === undefined ? [] : [{ ...point, x: point.x, series: index }]))
  const reference = comparison ? comparison.flatMap(group => group.flatMap(item => item.points)) : marks
  const largest = Math.max(0, ...reference.map(point => point.size ?? 0))
  const height = Math.max(208, Math.min(300, width * 0.49))
  const yDomain = scale(reference.map(point => point.value), 0, 1, false)
  const left = tickGutter(width, captionSize)
  const yTicks = tickLabels(yDomain.ticks, options, left - 6)
  const right = Math.max(left + 1, width - Math.min(width * 0.15, captionSize * 1.7))
  const top = captionSize * (yLabel ? 2.4 : 1.4)
  const bottom = height - captionSize * (xLabel ? 3.5 : 2.2)
  const radius = bubble ? Math.min(17, (right - left) * 0.085) : 4
  const inset = Math.min(radius + 2, (right - left) / 3)
  const x = scale(reference.flatMap(point => point.x === undefined ? [] : [point.x]), left + inset, right - inset, false)
  const y = (value: number) => bottom - radius - 2 + (top - bottom + (radius + 2) * 2) * yDomain.ratio(value)

  return <Plot label={label} width={width} height={height} count={marks.length}>
    <VisualizationAxisTitle value={yLabel} axis="y" y={captionSize} width={width} captionSize={captionSize} />
    {yTicks.map(({ value, label: tick }) => <g key={value}>
      <line x1={left} x2={right} y1={y(value)} y2={y(value)} className="stroke-border/65" />
      <text x={left - 6} y={y(value)} dominantBaseline="middle" textAnchor="end" className={caption} data-chart-y-tick>{tick}</text>
    </g>)}
    {horizontalTicks(tickLabels(x.ticks, options, width - 2), x.at, width, captionSize).map(({ value, label: tick, x, anchor }) => <g key={value}>
      <line x1={x} x2={x} y1={top} y2={bottom} className="stroke-border/55" />
      <text x={x} y={bottom + captionSize * 1.3} textAnchor={anchor} className={caption} data-chart-x-tick>{tick}</text>
    </g>)}
    {marks.map(({ label: name, value, x: xValue, size, series: index }, mark) => {
      const xv = format(xValue), yv = reading(value, options)
      const xy = xLabel || yLabel ? `${xLabel ? `${xLabel} · ` : ''}${xv} / ${yLabel ? `${yLabel} · ` : ''}${yv}` : `(${xv}, ${yv})`
      const details = [series[index].label, xy, bubble && size !== undefined ? `${sizeLabel ? `${sizeLabel} · ` : ''}${format(size)}` : undefined]
        .filter((item): item is string => Boolean(item))
      const r = bubble ? Math.max(2, Math.sqrt((size ?? 0) / (largest || 1)) * radius) : radius
      return <Mark key={mark} index={mark} readout={{ label: name, details }}>
        <circle cx={x.at(xValue)} cy={y(value)} r={Math.max(r, 7)} fill="transparent" />
        <circle cx={x.at(xValue)} cy={y(value)} r={r} fill={seriesColor(index)} fillOpacity={bubble ? 0.64 : 0.92}
          stroke={seriesColor(index)} data-visualization-mark={mark} />
      </Mark>
    })}
    <VisualizationAxisTitle value={xLabel} axis="x" x={(left + right) / 2}
      y={height - captionSize * 0.2} width={right - left} captionSize={captionSize} />
  </Plot>
}
