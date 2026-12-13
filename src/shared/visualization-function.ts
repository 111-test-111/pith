import type { CoordinateSpec } from './visualization-coordinate'

export const FUNCTION_UNARY = {
  neg: (value: number) => -value,
  abs: Math.abs,
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan
} as const

export const FUNCTION_BINARY = {
  add: (left: number, right: number) => left + right,
  sub: (left: number, right: number) => left - right,
  mul: (left: number, right: number) => left * right,
  div: (left: number, right: number) => left / right,
  pow: Math.pow,
  min: Math.min,
  max: Math.max
} as const

export type VisualizationFunctionExpression =
  | number
  | string
  | [keyof typeof FUNCTION_UNARY, VisualizationFunctionExpression]
  | [keyof typeof FUNCTION_BINARY, VisualizationFunctionExpression, VisualizationFunctionExpression]

export interface VisualizationCurve {
  label: string
  expression: VisualizationFunctionExpression
  breaks: number[]
}

export interface VisualizationFunctionPlot extends CoordinateSpec {
  type: 'function-plot'
  label: string
  curves: VisualizationCurve[]
  probeRef?: string
}

export function evaluateFunction(expression: VisualizationFunctionExpression, x: number, bindings: ReadonlyMap<string, number>): number | undefined {
  if (typeof expression === 'number') return Number.isFinite(expression) ? expression : undefined
  if (typeof expression === 'string') {
    const value = expression === 'x' ? x : bindings.get(expression)
    return Number.isFinite(value) ? value : undefined
  }
  const first = evaluateFunction(expression[1], x, bindings)
  if (first === undefined) return undefined
  if (expression.length === 2) {
    const result = FUNCTION_UNARY[expression[0]](first)
    return Number.isFinite(result) ? result : undefined
  }
  const second = evaluateFunction(expression[2], x, bindings)
  if (second === undefined) return undefined
  const result = FUNCTION_BINARY[expression[0]](first, second)
  return Number.isFinite(result) ? result : undefined
}
