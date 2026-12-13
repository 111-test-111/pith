import type { DiagramTone } from './visualization-diagram'

export interface DiagnosticSpan {
  id: string
  label: string
  start: number
  end: number
  duration: number
  depth: number
  parent?: string
  group?: string
  tone?: DiagramTone
  detail?: string
}

export interface DiagnosticTiming {
  type: 'diagnostics'
  kind: 'timing' | 'flame-chart'
  label: string
  unit: string
  total: number
  spans: DiagnosticSpan[]
}

export interface DiagnosticFrame {
  label: string
  file?: string
  line?: number
  column?: number
  kind: 'app' | 'runtime'
  source: { line: number; text: string }[]
}

export interface DiagnosticStackTrace {
  type: 'diagnostics'
  kind: 'stack-trace'
  label: string
  name: string
  message: string
  frames: DiagnosticFrame[]
}

export type VisualizationDiagnostics = DiagnosticTiming | DiagnosticStackTrace
