import type { CoordinateSpec } from './visualization-coordinate'
import type { DiagramTone } from './visualization-diagram'

type CoordinateValue = number | { ref: string }

export interface GeometryPoint {
  id: string
  label: string
  x: CoordinateValue
  y: CoordinateValue
  tone?: DiagramTone
}

export type GeometryShape = (
  | { type: 'segment'; from: string; to: string }
  | { type: 'polygon'; points: string[] }
  | { type: 'circle'; center: string; through: string }
) & { tone?: DiagramTone }

export interface VisualizationGeometry extends CoordinateSpec {
  type: 'geometry'
  label: string
  points: GeometryPoint[]
  shapes: GeometryShape[]
}
