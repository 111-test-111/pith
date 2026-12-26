import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MarkdownMath } from '@/components/app/MarkdownMath'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { RangeSlider } from '@/components/motion/range-slider'
import { Select, SelectTrigger } from '@/components/motion/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { setReduceMotion } from '@/lib/reduce-motion'
import { wheelPixels } from '@/lib/wheel-gesture'
import { AdvancedChart } from './advanced-charts'
import { Calendar } from './calendar'
import { Chart, type ChartSeries } from './charts'
import { Diagnostics } from './diagnostics'
import { Diagram } from './diagrams'
import { CoordinateGeometry } from './coordinate-geometry'
import { FunctionPlot } from './function-plot'
import { SpatialGrid } from './graphics'
import { LocationMap } from './location-map'
import { formatVisualizationCaption } from './visualization-caption'
import { VISUALIZATION_TYPOGRAPHY } from '../../../shared/visualization'
import type {
  VisualizationDocument, VisualizationFilter, VisualizationFrameData, VisualizationNode, VisualizationState,
  VisualizationSelect, VisualizationSelectReply, VisualizationTheme, VisualizationValue
} from '../../../shared/visualization'
import '../styles.css'
import './palette.css'
import './frame.css'

function applyTheme(theme: VisualizationTheme) {
  const root = document.documentElement
  root.lang = theme.locale
  root.dataset.cornerStyle = theme.cornerStyle ?? 'squircle'
  // A different CSS color scheme from the shell makes Chromium paint the
  // otherwise transparent iframe canvas. Theme the contents through tokens.
  root.classList.toggle('dark', theme.dark)
  for (const [key, color] of Object.entries(theme.palette)) root.style.setProperty(key, color)
  for (const key of Object.keys(VISUALIZATION_TYPOGRAPHY) as (keyof typeof VISUALIZATION_TYPOGRAPHY)[]) {
    root.style.setProperty(key, theme.typography?.[key] ?? '')
  }
  setReduceMotion(theme.reduceMotion)
}

function numbers(state: VisualizationState, derived: VisualizationDocument['derived']): Map<string, number> {
  const results = new Map<string, number>()
  for (const [key, item] of Object.entries(state)) if (typeof item === 'number') results.set(key, item)
  for (const [key, calculation] of Object.entries(derived)) {
    const [a, b] = calculation.args.map(item => typeof item === 'number' ? item : results.get(item.ref) ?? NaN)
    let result: number
    switch (calculation.op) {
      case 'add': result = a + b; break
      case 'sub': result = a - b; break
      case 'mul': result = a * b; break
      case 'div': result = a / b; break
      case 'ceil': result = Math.ceil(a); break
      case 'floor': result = Math.floor(a); break
      case 'round': result = Math.round(a); break
    }
    if (Number.isFinite(result)) results.set(key, result)
  }
  return results
}

function filtered(rows: VisualizationState[], state: VisualizationState, filter?: VisualizationFilter) {
  if (!filter || state[filter.ref] === '') return rows
  return rows.filter(row => String(row[filter.field]) === state[filter.ref])
}

function filterChoices(nodes: VisualizationNode[]): Map<string, string[]> {
  const choices = new Map<string, string[]>()
  const pending = [...nodes]
  while (pending.length) {
    const node = pending.pop()!
    if ('children' in node) pending.push(...node.children)
    if (node.type === 'toggle') choices.set(node.bind, ['off', 'on'])
    if (node.type === 'select') choices.set(node.bind, node.options.map(option => option.value))
    if (node.type === 'tabs' || node.type === 'steps') {
      choices.set(node.bind, node.panels.map(panel => panel.value))
      for (const panel of node.panels) pending.push(...panel.children)
    }
  }
  return choices
}

function SelectControl({ node, value, open, onOpenChange }: {
  node: VisualizationSelect
  value: string
  open: boolean
  onOpenChange(open: boolean, trigger: HTMLButtonElement): void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const selectedLabel = node.options.find(option => option.value === value)?.label
  return <div className="min-w-0 space-y-1" data-visualization-select>
    <p className="font-medium">{node.label}</p>
    <Select open={open} className="w-full max-w-sm" onOpenChange={next => { if (trigger.current) onOpenChange(next, trigger.current) }}>
      <SelectTrigger ref={trigger} external className="[&>span[aria-hidden]]:shrink-0"
        aria-label={selectedLabel ? `${node.label} · ${selectedLabel}` : node.label}>
        <span className="min-w-0 truncate text-start" title={selectedLabel} data-visualization-select-value>{selectedLabel}</span>
      </SelectTrigger>
    </Select>
  </div>
}

function Steps({ node, value, onChange, labels, render }: {
  node: Extract<VisualizationNode, { type: 'tabs' | 'steps' }>
  value: VisualizationValue
  onChange(value: string): void
  labels: VisualizationTheme['labels']
  render(nodes: VisualizationNode[]): ReactNode
}) {
  const titleId = useId()
  const previous = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const focusAfterChange = useRef<HTMLButtonElement | null>(null)
  const step = Math.max(0, node.panels.findIndex(panel => panel.value === value))
  const panel = node.panels[step]
  const lastStep = node.panels.length - 1

  useLayoutEffect(() => {
    focusAfterChange.current?.focus({ preventScroll: true })
    focusAfterChange.current = null
  }, [step])

  function goTo(target: number, trigger: HTMLButtonElement) {
    // The button at a newly reached endpoint becomes disabled. Keep keyboard
    // focus on the navigation controls if that button had focus.
    if (document.activeElement === trigger) {
      if (target === 0) focusAfterChange.current = next.current
      if (target === lastStep) focusAfterChange.current = previous.current
    }
    onChange(node.panels[target].value)
  }

  return <div data-visualization-steps className="min-w-0 space-y-3" role="group" aria-labelledby={titleId}>
    <p id={titleId} className="font-medium">{node.label}</p>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <span aria-live="polite">{panel.label}</span>
      <div className="flex items-center gap-1">
        <span className="px-1 text-caption tabular-nums text-muted-foreground">{step + 1} / {node.panels.length}</span>
        <Button ref={previous} size="sm" variant="ghost" disabled={step === 0}
          onClick={event => goTo(step - 1, event.currentTarget)}>{labels.previousStep}</Button>
        <Button ref={next} size="sm" variant="ghost" disabled={step === lastStep}
          onClick={event => goTo(step + 1, event.currentTarget)}>{labels.nextStep}</Button>
      </div>
    </div>
    <div key={panel.value} className="visualization-stack" data-visualization-step-panel>{render(panel.children)}</div>
  </div>
}

function DataTable({ node, data, state, format, empty }: {
  node: Extract<VisualizationNode, { type: 'table' }>
  data: VisualizationState[]
  state: VisualizationState
  format(value: VisualizationValue): string
  empty: string
}) {
  const titleId = useId()
  const viewport = useRef<HTMLDivElement>(null)
  const rows = filtered(data, state, node.filter)
  const { maskImage } = useScrollFade(viewport, { axis: 'horizontal', dependsOn: rows })
  const scrollable = Boolean(maskImage)
  const columns = node.columns
  // Give short labels their natural width before the table assigns space to
  // numeric columns. Cap prose so a long label wraps even in a wide scroller.
  const boundedText = 'block w-max max-w-[min(28ch,70cqi)]'

  return <figure className="min-w-0">
    <figcaption id={titleId} className="mb-3 font-medium" data-visualization-table-title>{node.label}</figcaption>
    <div ref={viewport}
      className="px-px text-content" data-markdown-table
      data-visualization-table data-visualization-scroll role={scrollable ? 'region' : undefined}
      aria-labelledby={scrollable ? titleId : undefined} tabIndex={scrollable ? 0 : undefined} style={{ maskImage }}>
      <table aria-labelledby={titleId}>
        <thead><tr>{columns.map((column, columnIndex) =>
          <th key={columnIndex} scope="col" className="text-muted-foreground">
            <span className={boundedText}>{column.label}</span>
          </th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>
          {columns.map((column, columnIndex) => {
            const value = row[column.field]
            return <td key={columnIndex}>
              {typeof value === 'number'
                ? <span className="whitespace-nowrap">{format(value)}</span>
                : <span className={boundedText}>{format(value)}</span>}
            </td>
          })}
        </tr>)}</tbody>
      </table>
      {!rows.length ? <p className="px-3 py-1.5 text-muted-foreground" role="status">{empty}</p> : null}
    </div>
  </figure>
}

function Frame({ input, port }: { input: VisualizationFrameData; port: MessagePort }) {
  const [state, setState] = useState(input.state)
  const [theme, updateTheme] = useState(input.theme)
  const [openSelect, setOpenSelect] = useState<string>()
  const selection = useRef<{ requestId: number; bind: string; trigger: HTMLButtonElement } | null>(null)
  const selectSequence = useRef(0)
  const values = useMemo(() => numbers(state, input.document.derived), [state, input.document.derived])
  const filters = useMemo(() => filterChoices(input.document.nodes), [input.document])
  const numberFormat = useMemo(() => new Intl.NumberFormat(theme.locale, { maximumFractionDigits: 6 }), [theme.locale])
  const compactFormat = useMemo(() => new Intl.NumberFormat(theme.locale, { notation: 'compact', maximumFractionDigits: 1 }), [theme.locale])
  const scientificFormat = useMemo(() => new Intl.NumberFormat(theme.locale, { notation: 'scientific', maximumFractionDigits: 4 }), [theme.locale])
  const axisFormat = useMemo(() => new Intl.NumberFormat(theme.locale, { notation: 'scientific', maximumFractionDigits: 1 }), [theme.locale])
  const percentFormat = useMemo(() => new Intl.NumberFormat(theme.locale, { style: 'percent', maximumFractionDigits: 1 }), [theme.locale])
  const captionSize = Number.parseFloat(theme.typography?.['--app-text-ui-caption'] ?? '') || 11
  const isExtreme = (value: number) => value !== 0 && (Math.abs(value) < 1e-6 || Math.abs(value) >= 1e15)
  const format = (value: VisualizationValue) => typeof value === 'number'
    ? (isExtreme(value) ? scientificFormat : numberFormat).format(value) : value
  const compact = (value: number) => Math.abs(value) >= 10000 && !isExtreme(value) ? compactFormat.format(value) : format(value)
  const update = useCallback((key: string, value: VisualizationValue) =>
    setState(previous => previous[key] === value ? previous : { ...previous, [key]: value }), [])
  useEffect(() => {
    const listener = ({ data }: MessageEvent<{ type: 'theme'; theme: VisualizationTheme } | { type: 'select-reply'; reply: VisualizationSelectReply }>) => {
      if (data.type === 'theme') {
        applyTheme(data.theme)
        updateTheme(data.theme)
      }
      if (data.type === 'select-reply') {
        const active = selection.current
        if (!active || active.requestId !== data.reply.requestId) return
        selection.current = null
        setOpenSelect(undefined)
        if (data.reply.value !== undefined) update(active.bind, data.reply.value)
        if (data.reply.restoreFocus) active.trigger.focus({ preventScroll: true })
      }
    }
    port.addEventListener('message', listener)
    port.start()
    return () => port.removeEventListener('message', listener)
  }, [port, update])
  useEffect(() => {
    if (state !== input.state) port.postMessage({ type: 'state', state })
  }, [state, input.state, port])
  useLayoutEffect(() => {
    const root = document.getElementById('visualization-root')!
    let lastHeight = 0
    const observer = new ResizeObserver(([entry]) => {
      const { inlineSize, blockSize } = entry.borderBoxSize[0]
      const height = Math.ceil(blockSize)
      if (inlineSize > 0 && height > 0 && height !== lastHeight) {
        lastHeight = height
        port.postMessage({ type: 'size', height })
      }
    })
    observer.observe(root, { box: 'border-box' })
    return () => observer.disconnect()
  }, [port])

  useEffect(() => {
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey) return
      const scroller = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-visualization-scroll], .markdown-math') : null
      if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return
      // Chromium latches a diagonal wheel gesture to the nested horizontal
      // scroller. Apply each axis to its own scrollport across the guest.
      const input = wheelPixels(event, scroller)
      event.preventDefault()
      scroller.scrollLeft += input.deltaX
      if (input.deltaY) port.postMessage({ type: 'wheel', wheel: { deltaY: event.deltaY, deltaMode: event.deltaMode } })
    }
    document.addEventListener('wheel', wheel, { passive: false })
    return () => document.removeEventListener('wheel', wheel)
  }, [port])

  function changeSelect(node: VisualizationSelect, open: boolean, trigger: HTMLButtonElement) {
    if (!open) {
      const active = selection.current
      if (active?.bind !== node.bind) return
      selection.current = null
      setOpenSelect(undefined)
      port.postMessage({ type: 'select', select: { requestId: active.requestId, menu: null } })
      return
    }
    const { left, top, width, height } = trigger.getBoundingClientRect()
    const requestId = ++selectSequence.current
    selection.current = { bind: node.bind, requestId, trigger }
    setOpenSelect(node.bind)
    port.postMessage({ type: 'select', select: { requestId, menu: {
      bind: node.bind, value: state[node.bind], anchor: { left, top, width, height }
    } } })
  }

  function render(nodes: VisualizationNode[]): ReactNode {
    return nodes.map((node, index) => {
      switch (node.type) {
        case 'text': return node.text
        case 'math': return <MarkdownMath key={index} source={node.source} raw={node.source} display={node.display} />
        case 'p': return <p key={index} data-markdown className="text-content">{render(node.children)}</p>
        case 'code': return <code key={index} data-inline-code>{render(node.children)}</code>
        case 'strong': case 'em': {
          const Tag = node.type
          return <Tag key={index}>{render(node.children)}</Tag>
        }
        case 'stack': return <div className="visualization-stack" key={index}>{render(node.children)}</div>
        case 'row': return <div className="visualization-row" key={index}>{render(node.children)}</div>
        case 'slider': return <div key={index} className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">
            <span className="min-w-0 grow basis-[min(12ch,100%)]">{node.label}</span>
            <span className="ms-auto w-max max-w-full shrink-0 text-end tabular-nums" data-visualization-slider-value
              aria-hidden="true">{format(state[node.bind])}</span>
          </div>
          <RangeSlider aria-label={node.label} value={state[node.bind] as number} min={node.min} max={node.max} step={node.step}
            className="[&>[aria-hidden=true]]:rounded-capsule" showTicks={false}
            onValueChange={value => update(node.bind, value)} formatValueText={format} />
        </div>
        // The animated check mark must not change the baseline of an inline line box.
        case 'toggle': return <div key={index} className="flex min-w-0" data-visualization-toggle>
          <Checkbox label={node.label} aria-label={node.label} mark="square" checked={state[node.bind] === 'on'}
            className="items-start [&>button]:mt-[calc((1lh-0.875rem)/2)]"
            onCheckedChange={checked => update(node.bind, checked ? 'on' : 'off')} />
        </div>
        case 'number': {
          const number = values.get(node.ref)
          return <dl key={index} className="min-w-0 space-y-1">
            <dt className="font-medium text-muted-foreground">{node.label}</dt>
            <dd className="text-lg font-medium tabular-nums" aria-live="polite">{number === undefined ? theme.labels.missing : format(number)}</dd>
          </dl>
        }
        case 'meter': {
          const value = values.get(node.ref)
          const metric = (number: number) => node.unit ? `${format(number)} ${node.unit}` : format(number)
          const clamped = value === undefined ? node.min : Math.min(node.max, Math.max(node.min, value))
          return <div key={index} data-visualization-meter className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="min-w-0 grow basis-[min(12ch,100%)] font-medium">{formatVisualizationCaption(node.label, node.unit)}</span>
              <span className="ms-auto w-max max-w-full shrink-0 text-end tabular-nums" aria-live="polite">
                {value === undefined ? theme.labels.missing : format(value)}
              </span>
            </div>
            {value !== undefined && <>
              <div className="h-2 rounded-capsule bg-muted" role="meter" aria-label={node.label}
                aria-valuemin={node.min} aria-valuemax={node.max} aria-valuenow={clamped} aria-valuetext={metric(value)}>
                <div className="h-full rounded-inherit bg-primary motion-safe:transition-[width]"
                  style={{ width: `${(clamped - node.min) / (node.max - node.min) * 100}%` }} />
              </div>
              <div aria-hidden="true" className="flex justify-between gap-2 text-caption tabular-nums text-muted-foreground">
                <span>{format(node.min)}</span><span className="text-end">{format(node.max)}</span>
              </div>
            </>}
          </div>
        }
        case 'select': return <SelectControl key={index} node={node} value={state[node.bind] as string} open={openSelect === node.bind}
          onOpenChange={(open, trigger) => changeSelect(node, open, trigger)} />
        case 'tabs': return <div className="min-w-0 space-y-1.5" key={index}>
          <p className="font-medium">{node.label}</p>
          <Tabs variant="underline" keyboardNavigation value={state[node.bind] as string} onValueChange={value => update(node.bind, value)}>
            <TabsList ariaLabel={node.label} className="max-w-full flex-wrap">
              {node.panels.map(panel => <TabsTrigger key={panel.value} value={panel.value}
                className="min-h-8 min-w-0 max-w-full justify-center text-center outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring">
                {panel.label}
              </TabsTrigger>)}
            </TabsList>
            {node.panels.map(panel => <TabsContent key={panel.value} value={panel.value}
              className="mt-3 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring">
              <div className="visualization-stack">{render(panel.children)}</div>
            </TabsContent>)}
          </Tabs>
        </div>
        case 'steps': return <Steps key={index} node={node} value={state[node.bind]}
          onChange={value => update(node.bind, value)} labels={theme.labels} render={render} />
        case 'chart': {
          const source = node.source
          let series: ChartSeries[]
          let comparison: ChartSeries[][] | undefined
          if (source.type === 'dataset') {
            const rows = input.document.data[source.data]
            const datasetSeries = (selection: VisualizationState[]) => source.series.map(metric => ({ label: metric.label, points: selection.map(row => ({
              label: source.category ? format(row[source.category]) : source.x ? format(row[source.x]) : '',
              categoryKey: source.category ? String(row[source.category]) : undefined,
              value: row[metric.field] as number,
              x: source.x ? row[source.x] as number : undefined,
              size: source.size ? row[source.size] as number : undefined,
              yLabel: source.yCategory ? format(row[source.yCategory]) : undefined,
              yKey: source.yCategory ? String(row[source.yCategory]) : undefined
            })) }))
            const filter = source.filter
            series = datasetSeries(filtered(rows, state, filter))
            comparison = filter && filters.get(filter.ref)?.map(value => {
              return datasetSeries(filtered(rows, { [filter.ref]: value }, filter))
            })
          } else {
            series = [{ points: source.items.flatMap(item => {
              const value = values.get(item.ref)
              return value === undefined ? [] : [{ label: item.label, value }]
            }) }]
          }
          return <Chart key={index} kind={node.kind} label={node.label} series={series} comparison={comparison} mode={node.mode}
            xLabel={node.xLabel} yLabel={node.yLabel} unit={node.unit} format={format} compact={compact}
            formatAxis={axisFormat.format} formatPercent={percentFormat.format} captionSize={captionSize} empty={theme.labels.empty}
            sizeLabel={node.sizeLabel ?? theme.labels.chartSize} totalLabel={theme.labels.chartTotal}
            unavailable={theme.labels.chartUnavailable} />
        }
        case 'diagram': return <Diagram key={index} node={node} values={values} format={format} />
        case 'function-plot': return <FunctionPlot key={index} node={node} values={values} format={format}
          compact={compact} captionSize={captionSize} empty={theme.labels.empty} missing={theme.labels.missing} />
        case 'geometry': return <CoordinateGeometry key={index} node={node} values={values} format={format}
          compact={compact} captionSize={captionSize} empty={theme.labels.empty} />
        case 'advanced-chart': return <AdvancedChart key={index} node={node}
          rows={filtered(input.document.data[node.data], state, node.filter)} format={format} compact={compact}
          formatPercent={percentFormat.format} captionSize={captionSize} empty={theme.labels.empty}
          labels={{ ...theme.labels.advancedChart, chartUnavailable: theme.labels.chartUnavailable }} />
        case 'diagnostics': return <Diagnostics key={index} node={node} format={format} compact={compact} captionSize={captionSize} />
        case 'calendar': return <Calendar key={index} node={node}
          rows={filtered(input.document.data[node.data], state, node.filter)} locale={theme.locale}
          format={format} empty={theme.labels.empty} />
        case 'map': return <LocationMap key={index} node={node}
          rows={filtered(input.document.data[node.data], state, node.filter)} format={format} empty={theme.labels.empty}
          magnitudeLabel={theme.labels.mapPointMagnitude} />
        case 'grid': return <SpatialGrid key={index} node={node} values={values} areaLabel={theme.labels.gridArea} />
        case 'table': return <DataTable key={index} node={node} data={input.document.data[node.data]} state={state}
          format={format} empty={theme.labels.empty} />
      }
    })
  }

  return <div className="visualization-stack p-px text-sm">{render(input.document.nodes)}</div>
}

function connect(event: MessageEvent) {
  if (event.source !== window.parent || event.data?.type !== 'pith-visualization-port' || event.ports.length !== 1) return
  window.removeEventListener('message', connect)
  const input = event.data.data as VisualizationFrameData
  applyTheme(input.theme)
  createRoot(document.getElementById('visualization-root')!).render(<Frame input={input} port={event.ports[0]} />)
}

window.addEventListener('message', connect)
window.parent.postMessage({ type: 'pith-visualization-ready' }, '*')
