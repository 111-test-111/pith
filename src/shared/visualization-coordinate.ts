export interface CoordinateBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface CoordinateSpec {
  bounds: CoordinateBounds
  xLabel?: string
  yLabel?: string
}
