import type { CoordinateSpec } from '../../shared/visualization-coordinate'

export const coordinateAttrs = ['x-min', 'x-max', 'y-min', 'y-max', 'x-label', 'y-label'] as const

export function parseCoordinateSpec(attrs: Record<string, string>, helpers: {
  numericAttribute(input: string | undefined): number
  label(input: unknown, max?: number): string
}): CoordinateSpec {
  const xMin = helpers.numericAttribute(attrs['x-min'])
  const xMax = helpers.numericAttribute(attrs['x-max'])
  const yMin = helpers.numericAttribute(attrs['y-min'])
  const yMax = helpers.numericAttribute(attrs['y-max'])
  if (xMin >= xMax || yMin >= yMax) throw new Error('Each coordinate axis needs a minimum smaller than its maximum.')
  return {
    bounds: { xMin, xMax, yMin, yMax },
    xLabel: attrs['x-label'] === undefined ? undefined : helpers.label(attrs['x-label']),
    yLabel: attrs['y-label'] === undefined ? undefined : helpers.label(attrs['y-label'])
  }
}
