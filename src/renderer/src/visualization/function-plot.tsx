import { useMemo, useRef } from 'react'
import type { CoordinateBounds } from '../../../shared/visualization-coordinate'
import { evaluateFunction, type VisualizationCurve, type VisualizationFunctionPlot } from '../../../shared/visualization-function'
import { Mark, seriesColor, useChartWidth } from './chart-plot'
import { CoordinatePlane, type CoordinateLayout } from './coordinate-plane'
import './charts.css'

type Point = { x: number; y: number }
type Sample = { x: number; y: number | undefined }

const lineStyles = [undefined, '6 3', '2 3', '8 3 2 3']

function sampleCurve(curve: VisualizationCurve, bounds: CoordinateBounds, bindings: ReadonlyMap<string, number>, width: number): Point[][] {
  const { xMin, xMax, yMin, yMax } = bounds
  const xRange = xMax - xMin, yRange = yMax - yMin
  const baseSteps = Math.max(64, Math.min(192, Math.ceil(width / 4)))
  const edges = [xMin, ...curve.breaks, xMax]
  const tolerance = yRange / 160
  const result: Point[][] = []
  let run: Point[] | undefined
  const sample = (x: number): Sample => ({ x, y: evaluateFunction(curve.expression, x, bindings) })

  function append(left: Point, right: Point) {
    if (run?.at(-1)?.x !== left.x) {
      run = [left]
      result.push(run)
    }
    run.push(right)
  }

  function refine(left: Sample, right: Sample, depth: number) {
    const middle = sample((left.x + right.x) / 2)
    const a = left.y, b = right.y, m = middle.y
    if (a === undefined && b === undefined && m === undefined) return
    if (a !== undefined && b !== undefined && m !== undefined) {
      const low = Math.min(a, m, b), high = Math.max(a, m, b)
      if (low > yMax || high < yMin) return
      // A finite pair can straddle a pole. Check the midpoint before drawing
      // and drop unresolved large jumps once the subdivision budget runs out.
      if (Math.abs(m - (a / 2 + b / 2)) <= tolerance) {
        append({ x: left.x, y: a }, { x: right.x, y: b })
        return
      }
      if (!depth && high - low <= yRange / 4) {
        const point = { x: middle.x, y: m }
        append({ x: left.x, y: a }, point)
        append(point, { x: right.x, y: b })
        return
      }
    }
    if (depth && middle.x > left.x && middle.x < right.x) {
      refine(left, middle, depth - 1)
      refine(middle, right, depth - 1)
    }
  }

  for (let i = 1; i < edges.length; i++) {
    const lo = edges[i - 1], hi = edges[i]
    const steps = Math.max(1, Math.ceil(baseSteps * ((hi - lo) / xRange)))
    const gap = Math.min((hi - lo) / 4, Math.max((hi - lo) / steps / 100, Number.EPSILON * Math.max(1, Math.abs(lo), Math.abs(hi))))
    const start = i === 1 ? lo : lo + gap
    const end = i === edges.length - 1 ? hi : hi - gap
    let left = sample(start)
    run = undefined
    for (let step = 1; step <= steps; step++) {
      const right = sample(start + (end - start) * (step / steps))
      refine(left, right, 2)
      left = right
    }
  }
  return result
}

function curvePath(segments: Point[][], bounds: CoordinateBounds, { x, y }: CoordinateLayout): string {
  // Keep extreme finite values outside the clip without unbounded SVG coordinates.
  const range = bounds.yMax - bounds.yMin
  const min = bounds.yMin - range, max = bounds.yMax + range
  return segments.map(run => run.map((point, index) =>
    `${index === 0 ? 'M' : 'L'}${x(point.x)},${y(Math.min(max, Math.max(min, point.y)))}`).join('')).join(' ')
}

interface FunctionPlotProps {
  node: VisualizationFunctionPlot
  values: ReadonlyMap<string, number>
  format(value: number): string
  compact(value: number): string
  captionSize: number
  empty: string
  missing: string
}

export function FunctionPlot({ node, values, format, compact, captionSize, empty, missing }: FunctionPlotProps) {
  const figure = useRef<HTMLElement>(null)
  const width = useChartWidth(figure)
  const { bounds, curves, xLabel, yLabel, probeRef } = node
  const sampled = useMemo(() => curves.map(curve => sampleCurve(curve, bounds, values, width)), [curves, bounds, values, width])
  const probe = probeRef === undefined ? undefined : values.get(probeRef)
  const probeInView = probe !== undefined && probe >= bounds.xMin && probe <= bounds.xMax ? probe : undefined
  const readings = curves.map(curve => probe === undefined ? undefined : evaluateFunction(curve.expression, probe, values))
  const points = readings.flatMap((value, curveIndex) =>
    value !== undefined && value >= bounds.yMin && value <= bounds.yMax ? [{ curveIndex, value }] : [])

  return <figure ref={figure} data-visualization-function className="visualization-chart grid min-w-0 gap-2.5">
    <figcaption className="font-medium">{node.label}</figcaption>
    <ul role="list" aria-live={probeRef === undefined ? undefined : 'polite'} data-function-probe-readout={probeRef === undefined ? undefined : ''}
      className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
      {probeRef === undefined ? null : <li className="flex min-w-0 items-baseline gap-1.5">
        <span>{xLabel ?? 'x'}</span>
        <span className="tabular-nums text-foreground" data-function-probe-x>{probe === undefined ? missing : format(probe)}</span>
      </li>}
      {curves.map((curve, index) => <li key={index} className="flex min-w-0 items-baseline gap-1.5">
        <svg aria-hidden="true" className="shrink-0" width={20} height={8}>
          <line x1={1} x2={19} y1={4} y2={4} stroke={seriesColor(index)} strokeWidth={2} strokeDasharray={lineStyles[index]} />
        </svg>
        <span>{curve.label}</span>
        {probeRef === undefined ? null : <span className="tabular-nums text-foreground" data-function-probe-value={index}>
          {readings[index] === undefined ? missing : format(readings[index])}
        </span>}
      </li>)}
    </ul>
    <CoordinatePlane bounds={bounds} width={width} label={node.label} xLabel={xLabel} yLabel={yLabel} captionSize={captionSize}
      compact={compact} format={format} markCount={probeInView === undefined ? 0 : points.length}>
      {layout => <>
        <g clipPath={layout.clipPath}>
          {probeInView === undefined ? null : <line data-function-probe x1={layout.x(probeInView)} x2={layout.x(probeInView)}
            y1={layout.top} y2={layout.bottom} className="stroke-muted-foreground" strokeDasharray="3 3" aria-hidden="true" />}
          {sampled.map((segments, index) => <path key={index} data-function-curve={index} d={curvePath(segments, bounds, layout)}
            fill="none" stroke={seriesColor(index)} strokeWidth={2} strokeDasharray={lineStyles[index]} strokeLinejoin="round"
            pointerEvents="none" aria-hidden="true" />)}
        </g>
        {probeInView === undefined ? null : points.map(({ curveIndex, value }, index) => <Mark key={curveIndex} index={index}
          readout={{ label: curves[curveIndex].label, details: [`${xLabel ?? 'x'} · ${format(probeInView)}`, `${yLabel ?? 'y'} · ${format(value)}`] }}>
          <circle cx={layout.x(probeInView)} cy={layout.y(value)} r={7} fill="transparent" />
          <circle cx={layout.x(probeInView)} cy={layout.y(value)} r={4} fill={seriesColor(curveIndex)} strokeWidth={1}
            className="stroke-background" data-visualization-mark={index} data-function-probe-point={curveIndex} />
        </Mark>)}
      </>}
    </CoordinatePlane>
    {sampled.some(segments => segments.length) || (probeInView !== undefined && points.length) ? null
      : <p role="status" className="text-caption text-muted-foreground">{empty}</p>}
  </figure>
}
