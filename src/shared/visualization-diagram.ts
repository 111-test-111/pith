export const DIAGRAM_TONES = ['neutral', 'accent', 'red', 'green', 'blue', 'amber', 'violet', 'cyan'] as const
export const DIAGRAM_SHAPES = ['box', 'circle', 'diamond', 'pill', 'text', 'operator'] as const
export const DIAGRAM_PORTS = ['auto', 'left', 'right', 'top', 'bottom'] as const
export const DIAGRAM_EDGE_KINDS = ['arrow', 'line'] as const
export const DIAGRAM_ROUTES = ['straight', 'elbow'] as const

export type DiagramTone = typeof DIAGRAM_TONES[number]
export type DiagramPort = typeof DIAGRAM_PORTS[number]

export interface DiagramReadout {
  label?: string
  ref?: string
}

interface DiagramBounds {
  id: string
  label: string
  x: number
  y: number
  width: number
  height: number
  tone: DiagramTone
}

export interface DiagramShape extends DiagramBounds {
  type: 'shape'
  shape: typeof DIAGRAM_SHAPES[number]
  ref?: string
}

export interface DiagramCell extends DiagramReadout {
  row: number
  column: number
  tone?: DiagramTone
}

export interface DiagramMatrix extends DiagramBounds {
  type: 'matrix'
  rows: number
  columns: number
  cells: DiagramCell[]
}

export type DiagramItem = DiagramShape | DiagramMatrix

export interface DiagramEdge {
  from: string
  to: string
  fromPort: DiagramPort
  toPort: DiagramPort
  kind: typeof DIAGRAM_EDGE_KINDS[number]
  route: typeof DIAGRAM_ROUTES[number]
  label?: string
  tone: DiagramTone
}

export interface VisualizationDiagram {
  type: 'diagram'
  label: string
  width: number
  height: number
  minWidth: number
  items: DiagramItem[]
  edges: DiagramEdge[]
}
