import { parseFragment, type DefaultTreeAdapterTypes as HTML } from 'parse5'
import {
  VISUALIZATION_CHART_KINDS, type VisualizationChart, type VisualizationDocument, type VisualizationExpression,
  type VisualizationFilter, type VisualizationNode, type VisualizationState, type VisualizationValue
} from '../../shared/visualization'
import { parseDiagram } from './visualization-diagram'
import { isAdvancedChartTag, parseAdvancedChart } from './visualization-advanced-chart'
import { isDiagnosticsTag, parseDiagnostics } from './visualization-diagnostics'
import { parseFunctionPlot } from './visualization-function'
import { parseGeometry } from './visualization-geometry'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

export const VISUALIZATION_MAX_BYTES = 24 * 1024
const MAX_NODES = 256
const MAX_DEPTH = 10
const MAX_COORDINATE_VIEWS = 8
const MAX_LABEL = 140
const MAX_VALUE = 1e9
const DAY_MS = 86_400_000
const IDENTIFIER = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const RESERVED_KEYS = new Set(['constructor', 'prototype', '__proto__'])

export function visualizationObject(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.')
  return value as Record<string, unknown>
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !IDENTIFIER.test(value) || RESERVED_KEYS.has(value)) throw new Error('Invalid field or binding name.')
  return value
}

function label(value: unknown, max = MAX_LABEL): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Expected text of 1–${max} characters.`)
  return value.trim()
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > MAX_VALUE) throw new Error('Expected a finite numeric value.')
  return value
}

function value(input: unknown): VisualizationValue {
  if (typeof input === 'string' && input.length <= 240) return input
  return number(input)
}

function fields<T>(input: unknown, limit: number, parse: (value: unknown) => T): Record<string, T> {
  const entries = Object.entries(visualizationObject(input))
  if (entries.length > limit) throw new Error(`Use at most ${limit} fields.`)
  return Object.fromEntries(entries.map(([key, item]) => [identifier(key), parse(item)]))
}

/** The receipt stores `state`, `derived` and `data` even when the caller omits
 * them, so an empty collection must not count against the limit: a document
 * that fits on submission has to fit again when its receipt is read back. */
function documentBytes(input: Record<string, unknown>): number {
  const measured: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    const collection = key === 'state' || key === 'derived' || key === 'data'
    if (collection && typeof value === 'object' && value !== null && !Array.isArray(value) &&
        Object.keys(value).length === 0) continue
    measured[key] = value
  }
  return Buffer.byteLength(JSON.stringify(measured), 'utf8')
}

function onlyKeys(record: Record<string, unknown>, keys: readonly string[]): void {
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) throw new Error('Unexpected field in the visualization.')
  }
}

const OPERATIONS = {
  add: 2, sub: 2, mul: 2, div: 2, ceil: 1, floor: 1, round: 1
} as const

function parseExpression(input: unknown): VisualizationExpression {
  const expression = visualizationObject(input)
  onlyKeys(expression, ['op', 'args'])
  const { op, args } = expression
  if (typeof op !== 'string' || !Object.hasOwn(OPERATIONS, op)) throw new Error('Unsupported calculation.')
  const operation = op as keyof typeof OPERATIONS
  if (!Array.isArray(args) || args.length !== OPERATIONS[operation]) throw new Error('Wrong number of calculation arguments.')
  return { op: operation, args: args.map(arg => {
    if (typeof arg === 'number') return number(arg)
    const operand = visualizationObject(arg)
    onlyKeys(operand, ['ref'])
    return { ref: identifier(operand.ref) }
  }) }
}

function numericAttribute(input: string | undefined): number {
  if (!input || !/^-?\d+(?:\.\d{1,6})?$/.test(input)) throw new Error('Use decimal values for bounds, steps and dimensions.')
  return number(Number(input))
}

function onSliderStep(current: number, min: number, max: number, step: number): boolean {
  // beUI accepts the upper endpoint even when the last step falls short of it.
  if (current === max) return true
  const nearest = min + Math.round((current - min) / step) * step
  const tolerance = Math.max(step * 1e-5, 2 * Number.EPSILON * Math.max(1, Math.abs(current), Math.abs(min)))
  return Math.abs(current - nearest) <= tolerance
}

function calendarMonday(time: number): number {
  return time - ((new Date(time).getUTCDay() + 6) % 7) * DAY_MS
}

function makeNodes(document: VisualizationDocument, input: HTML.ChildNode[], numericBindings: ReadonlySet<string>): VisualizationNode[] {
  const bound = new Set<string>()
  let hasVisual = false
  let nodeCount = 0
  let coordinateViews = 0

  function binding(input: unknown): string {
    const key = identifier(input)
    if (!Object.hasOwn(document.state, key) || bound.has(key)) throw new Error('Each control needs its own declared state field.')
    bound.add(key)
    return key
  }

  function numericBinding(input: unknown): string {
    const ref = identifier(input)
    if (!numericBindings.has(ref)) throw new Error('Unknown numeric binding.')
    return ref
  }

  function dimension(value: string | undefined, max: number): number {
    const size = numericAttribute(value)
    if (!Number.isInteger(size) || size < 1 || size > max) throw new Error(`Grid dimensions must be integers from 1 to ${max}.`)
    return size
  }

  function filter(attrs: Record<string, string>, rows: VisualizationState[]): VisualizationFilter | undefined {
    if (attrs['filter-field'] === undefined && attrs['filter-ref'] === undefined) return
    const field = identifier(attrs['filter-field'])
    const ref = identifier(attrs['filter-ref'])
    if (typeof document.state[ref] !== 'string' || rows.some(row => !Object.hasOwn(row, field))) {
      throw new Error('A filter needs an existing data field and string state field.')
    }
    return { field, ref }
  }

  function options(element: HTML.Element, tag: string) {
    const items = children(element)
    if (!items.length || items.length > 12) throw new Error('Choose between 1 and 12 options or tabs.')
    const seen = new Set<string>()
    return items.map(item => {
      if (!isElement(item) || item.tagName !== tag) throw new Error(`Expected ${tag} children.`)
      const attrs = attributes(item, ['label', 'value'])
      const choice = attrs.value
      if (choice === undefined || choice.length > 80 || seen.has(choice)) throw new Error('Option and tab values must be distinct.')
      seen.add(choice)
      return { element: item, label: label(attrs.label), value: choice }
    })
  }

  function dataset(input: string | undefined): { data: string; rows: VisualizationState[] } {
    const data = identifier(input)
    if (!Object.hasOwn(document.data, data)) throw new Error('Unknown data source.')
    return { data, rows: document.data[data] }
  }

  function chart(node: HTML.Element): VisualizationChart {
    const attrs = attributes(node, ['label', 'kind', 'mode', 'x-label', 'y-label', 'size-label', 'unit',
      'data-ref', 'filter-field', 'filter-ref', 'category', 'value', 'x', 'size', 'y-category'])
    const kind = VISUALIZATION_CHART_KINDS.find(option => option === (attrs.kind ?? 'bar'))
    if (!kind) throw new Error(`Choose a chart kind from ${VISUALIZATION_CHART_KINDS.join(', ')}.`)
    const mode = attrs.mode ?? 'grouped'
    if (mode !== 'grouped' && mode !== 'stacked') throw new Error('Choose grouped or stacked chart mode.')
    if (attrs.mode !== undefined && kind !== 'bar' && kind !== 'column' && kind !== 'area') {
      throw new Error('Chart mode is available for bars, columns and areas.')
    }
    if (attrs['size-label'] !== undefined && kind !== 'bubble') throw new Error('Use size-label only for bubble charts.')
    const optionalLabel = (key: string, max = MAX_LABEL) => attrs[key] === undefined ? undefined : label(attrs[key], max)
    const props: Omit<VisualizationChart, 'source'> = { type: 'chart', label: label(attrs.label), kind, mode,
      xLabel: optionalLabel('x-label'), yLabel: optionalLabel('y-label'), sizeLabel: optionalLabel('size-label'), unit: optionalLabel('unit', 32) }
    const items = children(node)
    function seriesAttributes(item: HTML.ChildNode, field: 'value-ref' | 'field') {
      if (!isElement(item) || item.tagName !== 'pith-series') throw new Error('Use pith-series children to declare chart series.')
      requireEmpty(item)
      return attributes(item, ['label', field])
    }

    const scatter = kind === 'scatter' || kind === 'bubble'
    if (attrs['data-ref'] === undefined) {
      onlyKeys(attrs, ['label', 'kind', 'mode', 'x-label', 'y-label', 'unit'])
      if (scatter || kind === 'histogram' || kind === 'heatmap') throw new Error(`${kind} requires a dataset.`)
      if (mode === 'stacked') throw new Error('A stacked chart needs multiple dataset series.')
      if (!items.length || items.length > 12) throw new Error('A live chart needs between 1 and 12 series items.')
      const series = items.map(item => {
        const attrs = seriesAttributes(item, 'value-ref')
        return { label: label(attrs.label), ref: numericBinding(attrs['value-ref']) }
      })
      if (kind === 'radar' && new Set(series.map(item => item.label)).size < 3) {
        throw new Error('A radar chart needs at least three distinct categories.')
      }
      return { ...props, source: { type: 'series', items: series } }
    }

    const { data, rows } = dataset(attrs['data-ref'])
    const selection = filter(attrs, rows)
    const large = kind === 'histogram' || kind === 'heatmap'
    const limit = large ? 120 : 40
    if (rows.length > limit) throw new Error(`Use at most ${limit} rows for a ${kind} chart.`)
    if ((attrs.x !== undefined && !scatter) || (attrs.size !== undefined && kind !== 'bubble') ||
        (attrs['y-category'] !== undefined && kind !== 'heatmap') || (attrs.category !== undefined && kind === 'histogram')) {
      throw new Error('Check the field attributes for the selected chart kind.')
    }
    function field(input: string | undefined, numeric = false): string {
      const key = identifier(input)
      if (rows.some(row => !Object.hasOwn(row, key) || (numeric && typeof row[key] !== 'number'))) {
        throw new Error(numeric ? 'Chart metrics must be numeric on every row.' : 'Chart categories must exist on every row.')
      }
      return key
    }

    const category = kind === 'histogram' || (scatter && attrs.category === undefined) ? undefined : field(attrs.category)
    const x = scatter ? field(attrs.x, true) : undefined
    const size = kind === 'bubble' ? field(attrs.size, true) : undefined
    const yCategory = kind === 'heatmap' ? field(attrs['y-category']) : undefined
    if (size && rows.some(row => (row[size] as number) < 0)) throw new Error('Bubble sizes must be nonnegative.')
    if (yCategory && category) {
      const unique = new Set(rows.map(row => JSON.stringify([String(row[category]), String(row[yCategory])])))
      if (unique.size !== rows.length) throw new Error('Heatmap cells must have unique category pairs.')
      if ([category, yCategory].some(key => new Set(rows.map(row => String(row[key]))).size > 16)) {
        throw new Error('Use at most 16 categories per heatmap axis.')
      }
    }
    if (kind === 'radar' && category) {
      const count = new Set(rows.map(row => String(row[category]))).size
      if (count !== rows.length || count < 3 || count > 12) throw new Error('A radar chart needs 3–12 distinct categories.')
    }
    const multiSeries = scatter || kind === 'bar' || kind === 'column' || kind === 'line' || kind === 'area' || kind === 'radar'
    if (items.length && (!multiSeries || items.length > 6 || attrs.value !== undefined)) {
      throw new Error('This dataset chart needs a single value attribute or up to six supported series.')
    }
    const series = items.length ? items.map(item => {
      const attrs = seriesAttributes(item, 'field')
      return { label: label(attrs.label), field: field(attrs.field, true) }
    }) : [{ field: field(attrs.value, true) }]
    if (mode === 'stacked' && series.length < 2) throw new Error('A stacked chart needs multiple dataset series.')
    if (kind === 'pie' || kind === 'donut' || kind === 'funnel' || kind === 'radar') {
      if (rows.some(row => series.some(({ field }) => (row[field] as number) < 0))) {
        throw new Error(`${kind} chart values must be nonnegative.`)
      }
    }
    return { ...props, source: { type: 'dataset', data, filter: selection, category, x, size, yCategory, series } }
  }

  function calendar(node: HTML.Element): VisualizationNode {
    requireEmpty(node)
    const attrs = attributes(node, ['label', 'data-ref', 'date', 'value', 'weeks', 'unit', 'filter-field', 'filter-ref'])
    const { data, rows } = dataset(attrs['data-ref'])
    const date = identifier(attrs.date), value = identifier(attrs.value)
    const days = new Set(rows.map(row => {
      const day = row[date], count = row[value]
      const time = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN
      if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) {
        throw new Error('Use ISO calendar dates in YYYY-MM-DD form.')
      }
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
        throw new Error('Calendar values must be nonnegative integers.')
      }
      return time
    }))
    if (days.size !== rows.length) throw new Error('Use one calendar value per date.')
    const last = days.size ? Math.max(...days) : undefined
    const weeks = attrs.weeks === undefined
      ? last === undefined ? 1 : Math.min(18, 1 + (calendarMonday(last) - calendarMonday(Math.min(...days))) / (7 * DAY_MS))
      : numericAttribute(attrs.weeks)
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 18) throw new Error('Use between 1 and 18 calendar weeks.')
    return { type: 'calendar', label: label(attrs.label), data, filter: filter(attrs, rows), date, value, weeks,
      endDate: last === undefined ? undefined : new Date(last).toISOString().slice(0, 10),
      unit: attrs.unit === undefined ? undefined : label(attrs.unit, 32) }
  }

  function map(node: HTML.Element): VisualizationNode {
    requireEmpty(node)
    const attrs = attributes(node, ['label', 'data-ref', 'place', 'latitude', 'longitude', 'value', 'unit', 'filter-field', 'filter-ref'])
    const { data, rows } = dataset(attrs['data-ref'])
    const place = identifier(attrs.place), latitude = identifier(attrs.latitude), longitude = identifier(attrs.longitude)
    const value = attrs.value === undefined ? undefined : identifier(attrs.value)
    if (rows.length > 40) throw new Error('Use at most 40 locations on one map.')
    for (const row of rows) {
      label(row[place])
      const lat = number(row[latitude]), lon = number(row[longitude])
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Map points need valid latitude and longitude in degrees.')
      if (value) number(row[value])
    }
    return { type: 'map', label: label(attrs.label), data, filter: filter(attrs, rows), place, latitude, longitude, value,
      unit: attrs.unit === undefined ? undefined : label(attrs.unit, 32) }
  }

  function parseNodes(nodes: HTML.ChildNode[], depth: number, inline = false): VisualizationNode[] {
    return nodes.flatMap<VisualizationNode>(node => {
      nodeCount += 1
      if (depth > MAX_DEPTH || nodeCount > MAX_NODES) throw new Error('The HTML fragment is too complex.')
      if (node.nodeName === '#text') {
        const text = (node as HTML.TextNode).value
        if (!inline && !text.trim()) return []
        if (!inline) throw new Error('Put visible text inside a paragraph or a component label.')
        return [{ type: 'text' as const, text }]
      }
      if (!isElement(node)) throw new Error('Use only the documented HTML elements.')
      const tag = node.tagName
      if (tag === 'strong' || tag === 'em' || tag === 'code' || (!inline && tag === 'p')) {
        attributes(node, [])
        return [{ type: tag, children: parseNodes(node.childNodes, depth + 1, true) }]
      }
      if (tag === 'pith-math') {
        attributes(node, [])
        const [formula, extra] = node.childNodes
        if (formula?.nodeName !== '#text' || extra) throw new Error('pith-math needs one LaTeX expression as text.')
        const source = label((formula as HTML.TextNode).value, 1024)
        hasVisual = true
        return [{ type: 'math', source, display: !inline }]
      }
      if (inline) throw new Error('A paragraph accepts only text, strong, em, code and pith-math.')
      if (tag === 'pith-stack' || tag === 'pith-row') {
        attributes(node, [])
        return [{ type: tag === 'pith-stack' ? 'stack' : 'row', children: parseNodes(node.childNodes, depth + 1) }]
      }
      if (tag === 'pith-slider') {
        requireEmpty(node)
        const attrs = attributes(node, ['label', 'bind', 'min', 'max', 'step'])
        const bind = binding(attrs.bind)
        const min = numericAttribute(attrs.min), max = numericAttribute(attrs.max), step = numericAttribute(attrs.step)
        const initial = number(document.state[bind])
        if (min >= max || step <= 0 || step > max - min || initial < min || initial > max ||
            !onSliderStep(initial, min, max, step) || (max - min) / step > 1e6) {
          throw new Error('The slider needs an in-range initial value aligned to its step.')
        }
        return [{ type: 'slider', label: label(attrs.label), bind, min, max, step }]
      }
      if (tag === 'pith-toggle') {
        requireEmpty(node)
        const attrs = attributes(node, ['label', 'bind'])
        const bind = binding(attrs.bind), value = document.state[bind]
        if (value !== 'on' && value !== 'off') throw new Error('A toggle starts with the string on or off.')
        return [{ type: 'toggle', label: label(attrs.label), bind }]
      }
      if (tag === 'pith-number' || tag === 'pith-meter') {
        requireEmpty(node)
        const attrs = attributes(node, tag === 'pith-meter' ? ['label', 'value-ref', 'min', 'max', 'unit'] : ['label', 'value-ref'])
        const ref = numericBinding(attrs['value-ref'])
        hasVisual = true
        const title = label(attrs.label)
        if (tag === 'pith-number') return [{ type: 'number', label: title, ref }]
        const min = attrs.min === undefined ? 0 : numericAttribute(attrs.min)
        const max = attrs.max === undefined ? 100 : numericAttribute(attrs.max)
        if (min >= max) throw new Error('A meter needs a maximum greater than its minimum.')
        return [{ type: 'meter', label: title, ref, min, max, unit: attrs.unit === undefined ? undefined : label(attrs.unit, 32) }]
      }
      if (tag === 'pith-select' || tag === 'pith-tabs' || tag === 'pith-steps') {
        const attrs = attributes(node, ['label', 'bind'])
        const bind = binding(attrs.bind)
        const itemTag = tag === 'pith-tabs' ? 'pith-tab' : tag === 'pith-steps' ? 'pith-step' : 'pith-option'
        const items = options(node, itemTag)
        if (tag === 'pith-steps' && items.length < 2) throw new Error('A sequence needs at least two steps.')
        if (!items.some(item => item.value === document.state[bind])) throw new Error('Declare one of the choices as the initial value in state.')
        if (tag !== 'pith-select') return [{ type: tag === 'pith-tabs' ? 'tabs' : 'steps', label: label(attrs.label), bind, panels: items.map(item => ({
          label: item.label, value: item.value, children: parseNodes(item.element.childNodes, depth + 1)
        })) }]
        return [{ type: 'select', label: label(attrs.label), bind, options: items.map(item => {
          requireEmpty(item.element)
          return { label: item.label, value: item.value }
        }) }]
      }
      if (tag === 'pith-chart') {
        hasVisual = true
        return [chart(node)]
      }
      if (tag === 'pith-function-plot' || tag === 'pith-geometry') {
        coordinateViews += 1
        if (coordinateViews > MAX_COORDINATE_VIEWS) throw new Error('Use at most eight coordinate views in one visualization.')
        nodeCount += children(node).length
        if (nodeCount > MAX_NODES) throw new Error('The HTML fragment is too complex.')
        const helpers = { numericAttribute, label, numericBinding }
        hasVisual = true
        return [tag === 'pith-function-plot' ? parseFunctionPlot(node, helpers) : parseGeometry(node, helpers)]
      }
      if (isAdvancedChartTag(tag)) {
        hasVisual = true
        return [parseAdvancedChart(node, { dataset, filter, identifier, label })]
      }
      if (isDiagnosticsTag(tag)) {
        const diagnostics = parseDiagnostics(node)
        nodeCount += diagnostics.kind === 'stack-trace'
          ? diagnostics.frames.reduce((count, frame) => count + 1 + frame.source.length, 0)
          : diagnostics.spans.length
        if (nodeCount > MAX_NODES) throw new Error('The HTML fragment is too complex.')
        hasVisual = true
        return [diagnostics]
      }
      if (tag === 'pith-diagram') {
        const diagram = parseDiagram(node, numericBindings)
        nodeCount += diagram.items.length + diagram.edges.length + diagram.items.reduce((count, item) =>
          count + (item.type === 'matrix' ? Math.ceil(item.rows * item.columns / 8) : 0), 0)
        if (nodeCount > MAX_NODES) throw new Error('The HTML fragment is too complex.')
        hasVisual = true
        return [diagram]
      }
      if (tag === 'pith-calendar') {
        hasVisual = true
        return [calendar(node)]
      }
      if (tag === 'pith-map') {
        hasVisual = true
        return [map(node)]
      }
      if (tag === 'pith-table') {
        const attrs = attributes(node, ['label', 'data-ref', 'filter-field', 'filter-ref'])
        const title = label(attrs.label)
        const { data, rows } = dataset(attrs['data-ref'])
        const selection = filter(attrs, rows)
        const items = children(node)
        if (!items.length || items.length > 8) throw new Error('A table needs between 1 and 8 columns.')
        const columns = items.map(item => {
          if (!isElement(item) || item.tagName !== 'pith-column') throw new Error('Use pith-column inside pith-table.')
          requireEmpty(item)
          const column = attributes(item, ['field', 'label'])
          const field = identifier(column.field)
          if (rows.some(row => !Object.hasOwn(row, field))) throw new Error('A table column needs a field on each row.')
          return { field, label: label(column.label) }
        })
        hasVisual = true
        return [{ type: 'table', label: title, data, filter: selection, columns }]
      }
      if (tag === 'pith-grid') {
        requireEmpty(node)
        const attrs = attributes(node, ['label', 'rows', 'columns', 'window-rows', 'window-columns', 'row-ref', 'column-ref'])
        const rows = dimension(attrs.rows, 20), columns = dimension(attrs.columns, 20)
        hasVisual = true
        return [{ type: 'grid', label: label(attrs.label), rows, columns,
          windowRows: dimension(attrs['window-rows'], rows), windowColumns: dimension(attrs['window-columns'], columns),
          rowRef: attrs['row-ref'] === undefined ? undefined : numericBinding(attrs['row-ref']),
          columnRef: attrs['column-ref'] === undefined ? undefined : numericBinding(attrs['column-ref']) }]
      }
      throw new Error('This HTML element is outside the visualization component set.')
    })
  }
  const nodes = parseNodes(input, 0)
  if (!bound.size && !hasVisual) throw new Error('Include at least one visual component or control.')
  return nodes
}

export interface VisualizationInput {
  version: 1
  title: string
  summary: string
  html: string
  state: VisualizationState
  derived: VisualizationDocument['derived']
  data: VisualizationDocument['data']
}

export function parseVisualization(input: unknown): { source: VisualizationInput; document: VisualizationDocument } {
  const spec = visualizationObject(input)
  onlyKeys(spec, ['version', 'title', 'summary', 'html', 'state', 'derived', 'data'])
  if (spec.version !== 1 || typeof spec.html !== 'string') throw new Error('Expected visualization version 1 and an HTML fragment.')
  if (documentBytes(spec) > VISUALIZATION_MAX_BYTES) throw new Error('Keep the complete tool input within 24 KiB.')
  const html = spec.html.trim()
  // Reject document wrappers before parse5 discards them in fragment mode.
  if (!html || /<\/?(?:html|head|body)\b|<!|<\?/i.test(html)) throw new Error('Submit a fragment with explicit closing tags.')
  const title = label(spec.title)
  const summary = label(spec.summary, 800)
  const state = fields(spec.state === undefined ? {} : spec.state, 24, value)
  const derived = fields(spec.derived ?? {}, 24, parseExpression)
  const known = new Set(Object.keys(state).filter(key => typeof state[key] === 'number'))
  // Declaration order is the evaluation order. Unknown or cyclic bindings
  // fail at submission, so the guest never runs a recursive expression.
  for (const [key, expression] of Object.entries(derived)) {
    if (Object.hasOwn(state, key) || expression.args.some(arg => typeof arg !== 'number' && !known.has(arg.ref))) {
      throw new Error('Calculations can reference only numeric state or an earlier calculation.')
    }
    known.add(key)
  }
  const data = fields(spec.data ?? {}, 8, rows => {
    if (!Array.isArray(rows) || rows.length > 120) throw new Error('A data source can contain at most 120 rows.')
    return rows.map(row => fields(row, 12, value))
  })
  let malformed = false
  const fragment = parseFragment(html, { onParseError: () => { malformed = true }, sourceCodeLocationInfo: true })
  if (malformed) throw new Error('Malformed HTML fragment.')
  const pending = [...fragment.childNodes]
  while (pending.length) {
    const node = pending.pop()!
    if (!isElement(node)) continue
    if (!node.sourceCodeLocation?.endTag) throw new Error('Every component and HTML tag needs a closing tag.')
    pending.push(...node.childNodes)
  }
  const document = { nodes: [], state, derived, data }
  return { source: { version: 1, title, summary, html, state, derived, data }, document: {
    ...document, nodes: makeNodes(document, fragment.childNodes, known)
  } }
}

/** Revalidate restored or guest-provided state against the committed controls. */
export function visualizationState(document: VisualizationDocument, input: unknown): VisualizationState {
  const candidate = visualizationObject(input)
  const state = { ...document.state }
  const pending = [...document.nodes]
  while (pending.length) {
    const node = pending.pop()!
    if ('children' in node) pending.push(...node.children)
    if (node.type === 'tabs' || node.type === 'steps') for (const panel of node.panels) pending.push(...panel.children)
    if (node.type === 'slider') {
      const raw = candidate[node.bind]
      if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
      if (raw >= node.min && raw <= node.max && onSliderStep(raw, node.min, node.max, node.step)) state[node.bind] = raw
    }
    if (node.type === 'toggle') {
      const raw = candidate[node.bind]
      if (raw === 'on' || raw === 'off') state[node.bind] = raw
    }
    if (node.type === 'select' || node.type === 'tabs' || node.type === 'steps') {
      const raw = candidate[node.bind]
      const choices = node.type === 'select' ? node.options : node.panels
      if (typeof raw === 'string' && choices.some(choice => choice.value === raw)) state[node.bind] = raw
    }
  }
  return state
}
