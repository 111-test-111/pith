import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import type { DiagnosticFrame, DiagnosticSpan, DiagnosticStackTrace, DiagnosticTiming, VisualizationDiagnostics } from '../../../shared/visualization-diagnostics'
import { horizontalTicks, Mark, Plot, scale, seriesColor, shorten, useChartWidth } from './chart-plot'
import { VisualizationCaption } from './visualization-caption'
import './diagnostics.css'

type Format = (value: number) => string

function Horizontal({ children, label }: { children: ReactNode; label: string }) {
  const viewport = useRef<HTMLDivElement>(null)
  const { edges, maskImage } = useScrollFade(viewport, { axis: 'horizontal' })
  return <div ref={viewport} role="group" aria-label={label} tabIndex={edges.top || edges.bottom ? 0 : undefined}
    data-visualization-scroll style={{ maskImage }}
    className="visualization-diagnostics-scroll overflow-x-auto px-px outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
    onFocusCapture={event => {
      // Chart navigation moves focus without scrolling the transcript. Reveal
      // the focused span inside its horizontal viewport instead.
      const mark = event.target.querySelector('[data-diagnostics-bar]')
      const element = viewport.current
      if (!mark || !element) return
      const frame = element.getBoundingClientRect(), target = mark.getBoundingClientRect()
      if (target.left < frame.left + 12) element.scrollLeft += target.left - frame.left - 12
      else if (target.right > frame.right - 12) element.scrollLeft += target.right - frame.right + 12
    }}>
    {children}
  </div>
}

function TickLabels({ at, ticks, axisY, start, end, width, height, compact, captionSize }: {
  at: (value: number) => number; ticks: number[]; axisY: number; start: number; end: number; width: number; height: number
  compact: Format; captionSize: number
}) {
  const labels = horizontalTicks(ticks.map(value => ({ value, label: compact(value) })), at, width, captionSize)
  return <g aria-hidden="true">
    <line x1={start} x2={end} y1={axisY} y2={axisY} className="stroke-border" />
    {ticks.map(value => <line key={value} x1={at(value)} x2={at(value)} y1={axisY - 4} y2={height} className="stroke-border/75" />)}
    {labels.map(({ value, x, anchor, label }) => <text key={value} x={x} y={axisY - 8} textAnchor={anchor} data-diagnostics-tick={value}
      className="fill-muted-foreground text-caption tabular-nums">{label}</text>)}
  </g>
}

function SpanPlot({ node, format, compact, captionSize }: { node: DiagnosticTiming; format: Format; compact: Format; captionSize: number }) {
  const size = useRef<HTMLDivElement>(null)
  const width = useChartWidth(size)
  const flame = node.kind === 'flame-chart'
  const marks = useMemo(() => flame ? [...node.spans].sort((a, b) => a.depth - b.depth || a.start - b.start) : node.spans, [node.spans, flame])
  const groupColors = useMemo(() => new Map([...new Set(node.spans.flatMap(item => item.group ? [item.group] : []))]
    .map((group, index) => [group, seriesColor(index % 24)])), [node.spans])
  const spanLabels = useMemo(() => new Map(node.spans.map(item => [item.id, item.label])), [node.spans])
  const rowHeight = Math.ceil(captionSize * 1.35) + 16
  const axisY = Math.ceil(captionSize * 1.4) + 14
  const left = flame ? 6 : Math.min(Math.round(captionSize * 18), Math.round(width * 0.42))
  const right = Math.max(left + 20, width - Math.ceil(captionSize * 0.8))
  const glyphWidth = captionSize * 0.55
  const rows = flame ? Math.max(...marks.map(item => item.depth)) + 1 : marks.length
  const height = axisY + rows * rowHeight + 3
  const { at, ticks } = scale([0, node.total], left, right)
  const duration = (value: number) => `${format(value)} ${node.unit}`

  function color(item: DiagnosticSpan): string {
    if (item.tone === 'neutral') return 'var(--muted-foreground)'
    if (item.tone) return `var(--pith-viz-${item.tone})`
    return groupColors.get(item.group ?? '') ?? seriesColor(flame ? item.depth : 0)
  }

  return <Horizontal label={node.label}>
    <div ref={size} className="visualization-diagnostics-plot" data-diagnostics-layout={node.kind}>
      <Plot width={width} height={height} label={node.label} count={marks.length}>
        <TickLabels at={at} ticks={ticks} axisY={axisY} start={left} end={right} width={width} height={height}
          compact={compact} captionSize={captionSize} />
        {marks.map((item, index) => {
          const x = Math.min(right - 1, at(item.start))
          const barWidth = Math.max(1, at(item.end) - x)
          const y = axisY + (flame ? item.depth : index) * rowHeight
          const visible = shorten(item.label, Math.floor((flame ? barWidth - 14 : left - 12) / glyphWidth))
          const parent = item.parent === undefined ? undefined : spanLabels.get(item.parent)
          const label = parent ? `${parent} › ${item.label}` : item.label
          const details = [item.group, `${format(item.start)}–${duration(item.end)}`, duration(item.duration), item.detail]
            .filter((value): value is string => value !== undefined)
          return <Mark key={item.id} index={index} readout={{ label, details }}>
            <g data-diagnostics-span={item.id} data-diagnostics-parent={item.parent} style={{ color: color(item) }}>
              <rect x={flame ? x : 0} y={y + 1} width={flame ? Math.max(6, barWidth) : right} height={rowHeight - 1} className="fill-transparent" />
              <rect data-diagnostics-bar data-chart-anchor x={x} y={y + 5} width={barWidth} height={rowHeight - 10}
                className="visualization-diagnostics-bar" />
              {!flame && <text x={0} y={y + rowHeight / 2} dominantBaseline="middle" data-diagnostics-row-label
                className="fill-foreground text-caption">{visible}</text>}
              {flame && barWidth > glyphWidth * 3 + 14 && <text x={x + 7} y={y + rowHeight / 2} dominantBaseline="middle"
                className="fill-foreground text-caption">{visible}</text>}
            </g>
          </Mark>
        })}
      </Plot>
    </div>
  </Horizontal>
}

function location(frame: DiagnosticFrame): string | undefined {
  if (frame.line === undefined) return frame.file
  return `${frame.file}:${frame.line}${frame.column === undefined ? '' : `:${frame.column}`}`
}

function StackTrace({ node, format }: { node: DiagnosticStackTrace; format: Format }) {
  const [selected, select] = useState(0)
  const sourceId = useId()
  const current = node.frames[selected]
  const currentLocation = location(current)
  return <>
    <div className="min-w-0 break-words rounded-item border border-border bg-muted/35 px-3 py-2">
      <p className="font-medium">{node.name}</p>
      <p className="whitespace-pre-wrap text-muted-foreground">{node.message}</p>
    </div>
    <ol className="grid gap-px" aria-label={node.label}>
      {node.frames.map((frame, index) => {
        const source = location(frame)
        return <li key={index} className="min-w-0">
          <Button data-diagnostics-frame={index} variant="ghost" size="sm" aria-pressed={selected === index} aria-controls={sourceId}
            className="h-auto min-h-8 w-full justify-between gap-2 px-2 text-left text-caption data-[selected]:bg-muted"
            data-selected={selected === index ? '' : undefined} onClick={() => select(index)}>
            <span className={frame.kind === 'runtime' ? 'min-w-0 truncate text-muted-foreground' : 'min-w-0 truncate'}>{frame.label}</span>
            {source && <code className="max-w-[55%] shrink-0 truncate font-mono text-caption text-muted-foreground" dir="ltr">{source}</code>}
          </Button>
        </li>
      })}
    </ol>
    <div id={sourceId} data-diagnostics-source role="region" aria-label={current.label}
      className="min-w-0 rounded-item border border-border bg-muted/35 p-px">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 px-2 py-1.5 text-caption">
        <span className="min-w-0 break-words font-medium">{current.label}</span>
        {currentLocation && <code className="min-w-0 break-all font-mono text-muted-foreground" dir="ltr">{currentLocation}</code>}
      </p>
      {current.source.length > 0 && <Horizontal label={currentLocation ?? current.label}>
        <pre className="inline-grid w-full min-w-max grid-cols-[auto_1fr] pb-1 font-mono text-code" dir="ltr">
          {current.source.map(line => <code key={line.line} aria-current={line.line === current.line ? 'location' : undefined}
            className="visualization-diagnostics-source-row">
            <span aria-hidden="true" className="px-2 text-right text-muted-foreground tabular-nums">{format(line.line)}</span>
            <span className="pr-2">{line.text}</span>
          </code>)}
        </pre>
      </Horizontal>}
    </div>
  </>
}

export function Diagnostics({ node, format, compact, captionSize }: {
  node: VisualizationDiagnostics; format: Format; compact: Format; captionSize: number
}) {
  return <figure className="visualization-chart min-w-0 space-y-3" data-visualization-diagnostics={node.kind}>
    <VisualizationCaption label={node.label} unit={node.kind === 'stack-trace' ? undefined : node.unit} />
    {node.kind === 'stack-trace' ? <StackTrace node={node} format={format} />
      : <SpanPlot node={node} format={format} compact={compact} captionSize={captionSize} />}
  </figure>
}
