import type { DefaultTreeAdapterTypes as HTML } from 'parse5'
import {
  DIAGRAM_EDGE_KINDS, DIAGRAM_PORTS, DIAGRAM_ROUTES, DIAGRAM_SHAPES, DIAGRAM_TONES,
  type DiagramCell, type DiagramEdge, type DiagramItem, type VisualizationDiagram
} from '../../shared/visualization-diagram'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

const ITEM_ATTRIBUTES = ['id', 'label', 'x', 'y', 'width', 'height', 'tone']
const DIAGRAM_ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/

function integer(value: string | undefined, field: string, min: number, max: number): number {
  const result = value && /^\d{1,4}$/.test(value) ? Number(value) : NaN
  if (!Number.isInteger(result) || result < min || result > max) {
    throw new Error(`Diagram ${field} must be an integer from ${min} to ${max}.`)
  }
  return result
}

function text(input: string | undefined, max: number): string {
  const value = input?.trim()
  if (!value || value.length > max) throw new Error(`Use a diagram label of 1–${max} characters.`)
  return value
}

function choice<T extends string>(value: string | undefined, choices: readonly T[], fallback: T): T {
  if (value === undefined) return fallback
  const result = choices.find(item => item === value)
  if (result === undefined) throw new Error(`Use one of ${choices.join(', ')} in the diagram.`)
  return result
}

function matrixCells(element: HTML.Element, rows: number, columns: number, numericRef: (input?: string) => string | undefined): DiagramCell[] {
  const seen = new Set<number>()
  return children(element).map(cell => {
    if (!isElement(cell) || cell.tagName !== 'pith-cell') throw new Error('Use pith-cell inside pith-matrix.')
    requireEmpty(cell)
    const attrs = attributes(cell, ['row', 'column', 'label', 'value-ref', 'tone'])
    const row = integer(attrs.row, 'cell row', 1, rows)
    const column = integer(attrs.column, 'cell column', 1, columns)
    const key = (row - 1) * columns + column
    if (seen.has(key)) throw new Error('Use each matrix coordinate once.')
    seen.add(key)
    return {
      row, column,
      label: attrs.label === undefined ? undefined : text(attrs.label, 32),
      ref: numericRef(attrs['value-ref']),
      tone: attrs.tone === undefined ? undefined : choice(attrs.tone, DIAGRAM_TONES, 'neutral')
    }
  })
}

export function parseDiagram(element: HTML.Element, numericBindings: ReadonlySet<string>): VisualizationDiagram {
  const settings = attributes(element, ['label', 'width', 'height', 'min-width'])
  const label = text(settings.label, 140)
  const width = integer(settings.width, 'width', 160, 1000)
  const height = integer(settings.height, 'height', 64, 800)
  const minWidth = settings['min-width'] === undefined ? Math.min(width, 420) : integer(settings['min-width'], 'min-width', 160, width)
  const items: DiagramItem[] = []
  const edges: DiagramEdge[] = []
  const ids = new Set<string>()
  let cells = 0

  function numericRef(input?: string): string | undefined {
    if (input !== undefined && !numericBindings.has(input)) throw new Error('Unknown numeric binding in the diagram.')
    return input
  }

  for (const child of children(element)) {
    if (!isElement(child)) throw new Error('Use diagram components inside pith-diagram.')
    if (child.tagName === 'pith-edge') {
      requireEmpty(child)
      const attrs = attributes(child, ['from', 'to', 'from-port', 'to-port', 'label', 'kind', 'route', 'tone'])
      edges.push({
        from: attrs.from, to: attrs.to,
        fromPort: choice(attrs['from-port'], DIAGRAM_PORTS, 'auto'),
        toPort: choice(attrs['to-port'], DIAGRAM_PORTS, 'auto'),
        kind: choice(attrs.kind, DIAGRAM_EDGE_KINDS, 'arrow'),
        route: choice(attrs.route, DIAGRAM_ROUTES, 'straight'),
        label: attrs.label === undefined ? undefined : text(attrs.label, 80),
        tone: choice(attrs.tone, DIAGRAM_TONES, 'neutral')
      })
      continue
    }
    const matrix = child.tagName === 'pith-matrix'
    if (!matrix && child.tagName !== 'pith-node') throw new Error('Use pith-node, pith-matrix, or pith-edge inside pith-diagram.')
    const attrs = attributes(child, matrix ? [...ITEM_ATTRIBUTES, 'rows', 'columns'] : [...ITEM_ATTRIBUTES, 'shape', 'value-ref'])
    const id = attrs.id
    if (!DIAGRAM_ID.test(id ?? '') || ids.has(id)) throw new Error('Diagram items need distinct IDs starting with a letter.')
    ids.add(id)
    const x = integer(attrs.x, 'x', 0, width - 16)
    const y = integer(attrs.y, 'y', 0, height - 16)
    const bounds = {
      id, x, y, label: text(attrs.label, 80), tone: choice(attrs.tone, DIAGRAM_TONES, 'neutral'),
      width: integer(attrs.width, 'item width', 16, width - x),
      height: integer(attrs.height, 'item height', 16, height - y)
    }
    if (matrix) {
      const rows = integer(attrs.rows, 'matrix rows', 1, Math.min(12, Math.floor(bounds.height / 16)))
      const columns = integer(attrs.columns, 'matrix columns', 1, Math.min(12, Math.floor(bounds.width / 16)))
      cells += rows * columns
      if (cells > 384) throw new Error('A diagram can contain at most 384 matrix cells.')
      items.push({ ...bounds, type: 'matrix', rows, columns, cells: matrixCells(child, rows, columns, numericRef) })
      continue
    }
    requireEmpty(child)
    const shape = choice(attrs.shape, DIAGRAM_SHAPES, 'box')
    if (shape === 'circle' && bounds.width !== bounds.height) throw new Error('A circle needs the same width and height.')
    items.push({ ...bounds, type: 'shape', shape, ref: numericRef(attrs['value-ref']) })
  }
  if (!items.length || items.length > 40 || edges.length > 64) throw new Error('Use 1–40 items and up to 64 edges in one diagram.')
  if (edges.some(edge => edge.from === edge.to || !ids.has(edge.from) || !ids.has(edge.to))) {
    throw new Error('Each diagram edge needs two distinct item IDs in this diagram.')
  }
  return { type: 'diagram', label, width, height, minWidth, items, edges }
}
