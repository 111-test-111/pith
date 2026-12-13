import type { DefaultTreeAdapterTypes as HTML } from 'parse5'
import { DIAGRAM_TONES } from '../../shared/visualization-diagram'
import type { DiagnosticFrame, DiagnosticSpan, VisualizationDiagnostics } from '../../shared/visualization-diagnostics'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const TIME_LIMIT = 1e9
const DECIMAL_SCALE = 1e6

export function isDiagnosticsTag(tag: string): boolean {
  return tag === 'pith-timing' || tag === 'pith-flame-chart' || tag === 'pith-stack-trace'
}

function requiredText(input: string | undefined, field: string, max: number): string {
  const result = input?.trim()
  if (!result || result.length > max) throw new Error(`Use ${field} text of 1–${max} characters.`)
  return result
}

function optionalText(input: string | undefined, field: string, max: number): string | undefined {
  return input === undefined ? undefined : requiredText(input, field, max)
}

function entries(element: HTML.Element, tag: string, min: number, max: number): HTML.Element[] {
  const items = children(element)
  if (items.length < min || items.length > max) throw new Error(`${element.tagName} accepts ${min}–${max} ${tag} children.`)
  return items.map(item => {
    if (!isElement(item) || item.tagName !== tag) throw new Error(`Use ${tag} inside ${element.tagName}.`)
    return item
  })
}

function coordinate(value: string | undefined, label: string): number {
  const number = value && /^\d{1,8}$/.test(value) ? Number(value) : 0
  if (number < 1 || number > 10_000_000) throw new Error(`A stack frame ${label} must be a one-based integer up to 10000000.`)
  return number
}

function frame(element: HTML.Element): DiagnosticFrame {
  const attrs = attributes(element, ['label', 'file', 'line', 'column', 'kind'])
  const label = requiredText(attrs.label, 'frame label', 140)
  const file = optionalText(attrs.file, 'frame file', 240)
  const line = attrs.line === undefined ? undefined : coordinate(attrs.line, 'line')
  const column = attrs.column === undefined ? undefined : coordinate(attrs.column, 'column')
  const kind = attrs.kind ?? 'app'
  if (kind !== 'app' && kind !== 'runtime') throw new Error('Use app or runtime as the frame kind.')
  if (column !== undefined && line === undefined) throw new Error('A stack frame column needs a line.')
  if (line !== undefined && !file) throw new Error('A stack frame location needs a file label.')
  const source = entries(element, 'pith-source-line', 0, 12).map(item => {
    requireEmpty(item)
    const attrs = attributes(item, ['line', 'text'])
    if (attrs.text === undefined || attrs.text.length > 300 || /[\r\n]/.test(attrs.text)) {
      throw new Error('Supply one line of source text of up to 300 characters.')
    }
    return { line: coordinate(attrs.line, 'source line'), text: attrs.text }
  })
  if (source.some((entry, index) => index > 0 && entry.line !== source[index - 1].line + 1)) {
    throw new Error('Stack source lines must be consecutive and in source order.')
  }
  if (source.length && (line === undefined || !source.some(entry => entry.line === line))) {
    throw new Error('The source excerpt must include the stack frame line.')
  }
  return { label, file, line, column, kind, source }
}

function time(value: string | undefined, label: string): number {
  const number = value && /^\d{1,10}(?:\.\d{1,6})?$/.test(value) ? Number(value) : NaN
  if (!Number.isFinite(number) || number > TIME_LIMIT) throw new Error(`Use a nonnegative decimal up to ${TIME_LIMIT} for ${label}.`)
  return number
}

function span(element: HTML.Element): DiagnosticSpan {
  requireEmpty(element)
  const attrs = attributes(element, ['id', 'label', 'start', 'duration', 'parent', 'group', 'tone', 'detail'])
  if (!ID.test(attrs.id ?? '')) throw new Error('Span IDs start with a letter and may contain letters, digits, underscores or hyphens.')
  const start = time(attrs.start, 'span start')
  const duration = time(attrs.duration, 'span duration')
  // Normalize the accepted decimal precision so a child ending at 0.1 + 0.2 can fit a parent ending at 0.3.
  const end = (Math.round(start * DECIMAL_SCALE) + Math.round(duration * DECIMAL_SCALE)) / DECIMAL_SCALE
  if (end > TIME_LIMIT) throw new Error(`A span must end by ${TIME_LIMIT}.`)
  const tone = DIAGRAM_TONES.find(option => option === attrs.tone)
  if (attrs.tone !== undefined && !tone) throw new Error(`Use one of ${DIAGRAM_TONES.join(', ')} for span tone.`)
  return {
    id: attrs.id,
    label: requiredText(attrs.label, 'span label', 140),
    start, duration, end, depth: 0, tone, parent: attrs.parent,
    group: optionalText(attrs.group, 'span group', 60), detail: optionalText(attrs.detail, 'span detail', 240)
  }
}

function validateHierarchy(spans: DiagnosticSpan[], flame: boolean): void {
  const byId = new Map(spans.map(item => [item.id, item]))
  if (byId.size !== spans.length) throw new Error('Span IDs must be distinct.')
  const siblings = new Map<string | undefined, DiagnosticSpan[]>()
  for (const item of spans) {
    if (flame && item.duration <= 0) throw new Error('Flame chart spans need positive durations.')
    const visited = new Set([item.id])
    let child = item
    while (child.parent !== undefined) {
      const ancestor = byId.get(child.parent)
      if (!ancestor || visited.has(ancestor.id)) throw new Error('Each span parent must exist, and the hierarchy cannot contain cycles.')
      if (flame && (child.start < ancestor.start || child.end > ancestor.end)) {
        throw new Error('A flame chart child must start and end within its parent.')
      }
      visited.add(ancestor.id)
      child = ancestor
    }
    item.depth = visited.size - 1
    if (item.depth > 11) throw new Error('Use at most 12 levels of span nesting.')
    if (flame) {
      const group = siblings.get(item.parent) ?? []
      group.push(item)
      siblings.set(item.parent, group)
    }
  }
  for (const group of siblings.values()) {
    group.sort((a, b) => a.start - b.start)
    if (group.some((item, index) => index > 0 && item.start < group[index - 1].end)) {
      throw new Error('Flame chart siblings must not overlap.')
    }
  }
}

export function parseDiagnostics(element: HTML.Element): VisualizationDiagnostics {
  if (element.tagName === 'pith-stack-trace') {
    const attrs = attributes(element, ['label', 'name', 'message'])
    return {
      type: 'diagnostics', kind: 'stack-trace',
      label: requiredText(attrs.label, 'stack trace label', 140),
      name: requiredText(attrs.name, 'error name', 100),
      message: requiredText(attrs.message, 'error message', 600),
      frames: entries(element, 'pith-frame', 1, 32).map(frame)
    }
  }
  const flame = element.tagName === 'pith-flame-chart'
  const attrs = attributes(element, ['label', 'unit', 'total'])
  const label = requiredText(attrs.label, 'timing label', 140)
  const unit = optionalText(attrs.unit, 'time unit', 24) ?? 'ms'
  const spans = entries(element, 'pith-span', 1, flame ? 96 : 32).map(span)
  validateHierarchy(spans, flame)
  const last = Math.max(...spans.map(item => item.end))
  const total = attrs.total === undefined ? last || 1 : time(attrs.total, 'total time')
  if (total <= 0 || total < last) throw new Error('The total time must be positive and cover every span.')
  return { type: 'diagnostics', kind: flame ? 'flame-chart' : 'timing', label, unit, total, spans }
}
