import type { VisualizationFilter } from './visualization'

export const VISUALIZATION_ADVANCED_CHART_TAGS = [
  'pith-box-plot', 'pith-sparkline', 'pith-ranking', 'pith-sankey'
] as const

export type VisualizationAdvancedChartTag = typeof VISUALIZATION_ADVANCED_CHART_TAGS[number]

type ChartBase = {
  type: 'advanced-chart'
  label: string
  data: string
  filter?: VisualizationFilter
  unit?: string
}

type BoxSource =
  | { type: 'raw'; value: string; whiskers: 'tukey' | 'min-max' }
  | { type: 'summary'; fields: [string, string, string, string, string] }

export type VisualizationAdvancedChart = ChartBase & (
  | { kind: 'box-plot'; category: string; source: BoxSource }
  | { kind: 'sparkline'; category?: string; value: string }
  | { kind: 'ranking'; category: string; value: string; sort: 'descending' | 'ascending' }
  | { kind: 'sankey'; value: string; stages: { field: string; label: string }[] }
)

export interface VisualizationAdvancedChartLabels {
  chartMinimum?: string
  chartLowerQuartile?: string
  chartMedian?: string
  chartUpperQuartile?: string
  chartMaximum?: string
  chartLowerWhisker?: string
  chartUpperWhisker?: string
  chartOutlier?: string
  chartShowMore?: string
  chartShowLess?: string
  chartUnavailable?: string
}
