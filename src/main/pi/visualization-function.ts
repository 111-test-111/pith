import type { DefaultTreeAdapterTypes as HTML } from 'parse5'
import {
  FUNCTION_BINARY, FUNCTION_UNARY, type VisualizationFunctionExpression, type VisualizationFunctionPlot
} from '../../shared/visualization-function'
import { coordinateAttrs, parseCoordinateSpec } from './visualization-coordinate'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

interface FunctionParser {
  numericAttribute(input: string | undefined): number
  label(input: unknown, max?: number): string
  numericBinding(input: unknown): string
}

function parseExpression(source: string | undefined, numericBinding: FunctionParser['numericBinding']): VisualizationFunctionExpression {
  if (!source || source.length > 2048) throw new Error('Supply a function expression of at most 2048 characters.')
  let decoded: unknown
  try {
    decoded = JSON.parse(source)
  } catch {
    throw new Error('Write function expressions as JSON.')
  }

  let count = 0
  function read(input: unknown, depth: number): VisualizationFunctionExpression {
    if (++count > 64 || depth > 12) throw new Error('A function expression can have at most 64 terms and 12 levels.')
    if (typeof input === 'number' && Number.isFinite(input) && Math.abs(input) <= 1e9) return input
    if (typeof input === 'string') return input === 'x' ? input : numericBinding(input)
    if (!Array.isArray(input) || typeof input[0] !== 'string') throw new Error('Expected a number, x, a numeric binding, or an operation.')
    const [operation, first, second] = input
    if (input.length === 2 && Object.hasOwn(FUNCTION_UNARY, operation)) {
      return [operation as keyof typeof FUNCTION_UNARY, read(first, depth + 1)]
    }
    if (input.length === 3 && Object.hasOwn(FUNCTION_BINARY, operation)) {
      return [operation as keyof typeof FUNCTION_BINARY, read(first, depth + 1), read(second, depth + 1)]
    }
    throw new Error('Unsupported function operation or wrong number of arguments.')
  }
  return read(decoded, 1)
}

export function parseFunctionPlot(element: HTML.Element, helpers: FunctionParser): VisualizationFunctionPlot {
  const attrs = attributes(element, ['label', ...coordinateAttrs, 'probe-ref'])
  const spec = parseCoordinateSpec(attrs, helpers)
  const items = children(element)
  if (!items.length || items.length > 4) throw new Error('A function plot needs between one and four curves.')
  const curves = items.map(item => {
    if (!isElement(item) || item.tagName !== 'pith-curve') throw new Error('Use pith-curve children to declare functions.')
    requireEmpty(item)
    const curve = attributes(item, ['label', 'expr', 'breaks'])
    const entries = curve.breaks === undefined ? [] : curve.breaks.split(',')
    if (entries.length > 12) throw new Error('A function curve supports up to 12 breaks.')
    const breaks = entries.map(entry => helpers.numericAttribute(entry.trim())).sort((a, b) => a - b)
    if (new Set(breaks).size !== breaks.length || breaks.some(value => value <= spec.bounds.xMin || value >= spec.bounds.xMax)) {
      throw new Error('Function breaks must be distinct and strictly inside the x axis.')
    }
    return { label: helpers.label(curve.label), expression: parseExpression(curve.expr, helpers.numericBinding), breaks }
  })
  return {
    ...spec, type: 'function-plot', label: helpers.label(attrs.label), curves,
    probeRef: attrs['probe-ref'] === undefined ? undefined : helpers.numericBinding(attrs['probe-ref'])
  }
}
