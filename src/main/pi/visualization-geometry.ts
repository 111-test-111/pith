import type { DefaultTreeAdapterTypes as HTML } from 'parse5'
import { DIAGRAM_TONES, type DiagramTone } from '../../shared/visualization-diagram'
import type { GeometryPoint, GeometryShape, VisualizationGeometry } from '../../shared/visualization-geometry'
import { coordinateAttrs, parseCoordinateSpec } from './visualization-coordinate'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

const POINT_ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const MAX_POINTS = 24
const MAX_SHAPES = 24

interface Helpers {
  numericAttribute(input: string | undefined): number
  label(input: unknown, max?: number): string
  numericBinding(input: unknown): string
}

function tone(value?: string): DiagramTone | undefined {
  if (value === undefined) return
  const parsed = DIAGRAM_TONES.find(tone => tone === value)
  if (!parsed) throw new Error(`Choose a geometry tone from ${DIAGRAM_TONES.join(', ')}.`)
  return parsed
}

function point(element: HTML.Element, helpers: Helpers): GeometryPoint {
  const attrs = attributes(element, ['id', 'label', 'x', 'y', 'x-ref', 'y-ref', 'tone'])
  if (!POINT_ID.test(attrs.id ?? '')) throw new Error('Geometry point IDs start with a letter and may contain letters, digits, underscores and hyphens.')
  function coordinate(axis: 'x' | 'y') {
    const value = attrs[axis], ref = attrs[`${axis}-ref`]
    if ((value === undefined) === (ref === undefined)) throw new Error(`Use either ${axis} or ${axis}-ref for each geometry point.`)
    return ref === undefined ? helpers.numericAttribute(value) : { ref: helpers.numericBinding(ref) }
  }
  return { id: attrs.id, label: helpers.label(attrs.label, 40), x: coordinate('x'), y: coordinate('y'), tone: tone(attrs.tone) }
}

function shape(element: HTML.Element): GeometryShape {
  switch (element.tagName) {
    case 'pith-segment': {
      const attrs = attributes(element, ['from', 'to', 'tone'])
      return { type: 'segment', from: attrs.from, to: attrs.to, tone: tone(attrs.tone) }
    }
    case 'pith-polygon': {
      const attrs = attributes(element, ['points', 'tone'])
      const points = attrs.points?.trim().split(/\s+/) ?? []
      if (points.length < 3 || points.length > 12) throw new Error('Use between 3 and 12 points around the polygon perimeter.')
      return { type: 'polygon', points, tone: tone(attrs.tone) }
    }
    case 'pith-circle': {
      const attrs = attributes(element, ['center', 'through', 'tone'])
      return { type: 'circle', center: attrs.center, through: attrs.through, tone: tone(attrs.tone) }
    }
    default: throw new Error('Use pith-point, pith-segment, pith-polygon or pith-circle inside pith-geometry.')
  }
}

function shapePoints(shape: GeometryShape): string[] {
  switch (shape.type) {
    case 'segment': return [shape.from, shape.to]
    case 'polygon': return shape.points
    case 'circle': return [shape.center, shape.through]
  }
}

export function parseGeometry(element: HTML.Element, helpers: Helpers): VisualizationGeometry {
  const attrs = attributes(element, ['label', ...coordinateAttrs])
  const spec = parseCoordinateSpec(attrs, helpers)
  const items = children(element)
  if (items.length > MAX_POINTS + MAX_SHAPES) throw new Error('Use up to 24 named points and 24 shapes in one geometry view.')
  const points: GeometryPoint[] = []
  const shapes: GeometryShape[] = []
  for (const item of items) {
    if (!isElement(item)) throw new Error('Use geometry elements inside pith-geometry.')
    requireEmpty(item)
    if (item.tagName === 'pith-point') points.push(point(item, helpers))
    else shapes.push(shape(item))
  }
  if (!points.length || points.length > MAX_POINTS || shapes.length > MAX_SHAPES) {
    throw new Error('Use 1–24 named points and up to 24 shapes in one geometry view.')
  }
  const ids = new Set(points.map(point => point.id))
  if (ids.size !== points.length) throw new Error('Geometry point IDs must be distinct.')
  for (const shape of shapes) {
    const references = shapePoints(shape)
    if (new Set(references).size !== references.length || references.some(id => !ids.has(id))) {
      throw new Error('Geometry shapes must reference distinct point IDs in the same view.')
    }
  }
  return { type: 'geometry', label: helpers.label(attrs.label), ...spec, points, shapes }
}
