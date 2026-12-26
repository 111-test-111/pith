import type { VisualizationDiagram } from './visualization-diagram'
import type { VisualizationAdvancedChart, VisualizationAdvancedChartLabels } from './visualization-advanced-chart'
import type { VisualizationDiagnostics } from './visualization-diagnostics'
import type { VisualizationFunctionPlot } from './visualization-function'
import type { VisualizationGeometry } from './visualization-geometry'

export const VISUALIZE_TOOL = 'visualize'
export const VISUALIZATION_PARTITION = 'pith-visualization'
export const VISUALIZATION_SCHEME = 'pith-visualization'
export const VISUALIZATION_MAX_PENDING_MOUNTS = 3
export const VISUALIZATION_REFERENCE_PREFIX = '[pith-view:'

export function visualizationReference(id: string): string {
  return `${VISUALIZATION_REFERENCE_PREFIX}${id}]`
}

export type VisualizationValue = string | number
export type VisualizationState = Record<string, VisualizationValue>
type Operand = number | { ref: string }
export type VisualizationExpression = {
  op: 'add' | 'sub' | 'mul' | 'div' | 'ceil' | 'floor' | 'round'
  args: Operand[]
}

export type VisualizationNode =
  | { type: 'text'; text: string }
  | { type: 'math'; source: string; display: boolean }
  | { type: 'stack' | 'row' | 'p' | 'strong' | 'em' | 'code'; children: VisualizationNode[] }
  | { type: 'slider'; label: string; bind: string; min: number; max: number; step: number }
  | { type: 'toggle'; label: string; bind: string }
  | { type: 'number'; label: string; ref: string }
  | { type: 'meter'; label: string; ref: string; min: number; max: number; unit?: string }
  | { type: 'select'; label: string; bind: string; options: { label: string; value: string }[] }
  | { type: 'tabs' | 'steps'; label: string; bind: string; panels: { label: string; value: string; children: VisualizationNode[] }[] }
  | { type: 'table'; label: string; data: string; filter?: VisualizationFilter; columns: { field: string; label: string }[] }
  | { type: 'calendar'; label: string; data: string; filter?: VisualizationFilter; date: string; value: string;
      endDate?: string; weeks: number; unit?: string }
  | { type: 'map'; label: string; data: string; filter?: VisualizationFilter; place: string; latitude: string; longitude: string;
      value?: string; unit?: string }
  | VisualizationChart
  | VisualizationAdvancedChart
  | VisualizationDiagnostics
  | VisualizationDiagram
  | VisualizationFunctionPlot
  | VisualizationGeometry
  | { type: 'grid'; label: string; rows: number; columns: number; windowRows: number; windowColumns: number; rowRef?: string; columnRef?: string }

export const VISUALIZATION_CHART_KINDS = [
  'bar', 'column', 'line', 'area', 'pie', 'donut', 'scatter', 'bubble',
  'histogram', 'heatmap', 'radar', 'funnel', 'waterfall'
] as const
export type VisualizationChartKind = typeof VISUALIZATION_CHART_KINDS[number]

export interface VisualizationChart {
  type: 'chart'
  label: string
  kind: VisualizationChartKind
  mode: 'grouped' | 'stacked'
  xLabel?: string
  yLabel?: string
  sizeLabel?: string
  unit?: string
  source: VisualizationChartSource
}

export type VisualizationChartSource =
  | { type: 'dataset'; data: string; filter?: VisualizationFilter; category?: string; x?: string; size?: string; yCategory?: string;
      series: { label?: string; field: string }[] }
  | { type: 'series'; items: { label: string; ref: string }[] }

export interface VisualizationFilter { field: string; ref: string }

export interface VisualizationDocument {
  nodes: VisualizationNode[]
  state: VisualizationState
  derived: Record<string, VisualizationExpression>
  data: Record<string, VisualizationState[]>
}

export interface VisualizationRef {
  id: string
  entryId: string
  version: number
  title: string
  summary: string
  /** New receipts are placed by the assistant's final Markdown. */
  inline?: true
}

export interface VisualizationRequest {
  sessionPath: string
  sessionId: string
  entryId: string
  id: string
}

export interface VisualizationTheme {
  dark: boolean
  reduceMotion: boolean
  cornerStyle?: 'squircle' | 'round'
  locale: 'en' | 'zh-CN' | 'zh-TW'
  palette: Record<string, string>
  typography?: Partial<Record<keyof typeof VISUALIZATION_TYPOGRAPHY, string>>
  labels: {
    empty: string
    missing: string
    gridArea?: string
    chartTotal?: string
    chartSize?: string
    mapPointMagnitude?: string
    chartUnavailable?: string
    previousStep?: string
    nextStep?: string
    advancedChart?: VisualizationAdvancedChartLabels
  }
}

export const VISUALIZATION_PALETTE = [
  '--background', '--foreground', '--card', '--card-foreground', '--popover', '--popover-foreground',
  '--primary', '--primary-foreground', '--muted', '--muted-foreground', '--accent', '--accent-foreground',
  '--border', '--input', '--ring',
  '--action-fill', '--action-hover', '--action-text', '--action-selected', '--action-soft', '--on-action'
] as const

export const VISUALIZATION_TYPOGRAPHY = {
  '--app-font-ui': 'font', '--app-font-mono': 'font', '--app-font-math': 'font',
  '--app-text-ui-micro': 'size', '--app-text-ui-caption': 'size', '--app-text-ui-xs': 'size', '--app-text-ui-sm': 'size',
  '--app-text-ui-base': 'size', '--app-text-ui-lg': 'size',
  '--app-text-content': 'size', '--app-line-content': 'size', '--app-text-code': 'size', '--app-line-code': 'size',
  '-webkit-font-smoothing': 'smoothing'
} as const

export interface VisualizationFrameData {
  document: VisualizationDocument
  state: VisualizationState
  theme: VisualizationTheme
}

export interface VisualizationFrameOptions { theme: VisualizationTheme; title: string }

export type VisualizationOpenResult = { ok: true; mountId: string; url: string }
  | { ok: false; retry?: 'capacity' }
export interface VisualizationFrameEvent { mountId: string; height: number }

export interface VisualizationWheel { deltaY: number; deltaMode: number }
export interface VisualizationScrollEvent { mountId: string; wheels: VisualizationWheel[] }

export type VisualizationSelect = Extract<VisualizationNode, { type: 'select' }>

export interface VisualizationAnchor { left: number; top: number; width: number; height: number }

/** Coordinates are relative to the guest viewport. Main supplies the choices
 * from the committed document before this request reaches the app UI. */
export interface VisualizationSelectEvent {
  mountId: string
  requestId: number
  menu: {
    anchor: VisualizationAnchor
    label: string
    options: VisualizationSelect['options']
    value: string
  } | null
}

export interface VisualizationSelectReply {
  requestId: number
  value?: string
  restoreFocus: boolean
}

export function visualizationUrl(mountId: string, path: string): string {
  return `${VISUALIZATION_SCHEME}://${mountId}/${path}`
}

export function isVisualizationMountId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
}
