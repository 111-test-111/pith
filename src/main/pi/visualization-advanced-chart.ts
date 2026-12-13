import type { DefaultTreeAdapterTypes as HTML } from 'parse5'
import {
  VISUALIZATION_ADVANCED_CHART_TAGS, type VisualizationAdvancedChart, type VisualizationAdvancedChartTag
} from '../../shared/visualization-advanced-chart'
import type { VisualizationFilter, VisualizationState } from '../../shared/visualization'
import { attributes, children, isElement, requireEmpty } from './visualization-html'

export function isAdvancedChartTag(tag: string): tag is VisualizationAdvancedChartTag {
  return VISUALIZATION_ADVANCED_CHART_TAGS.some(item => item === tag)
}

interface ParserContext {
  dataset(input: string | undefined): { data: string; rows: VisualizationState[] }
  filter(attrs: Record<string, string>, rows: VisualizationState[]): VisualizationFilter | undefined
  identifier(input: unknown): string
  label(input: unknown, max?: number): string
}

const common = ['label', 'data-ref', 'filter-field', 'filter-ref', 'unit']
const extras = {
  'pith-box-plot': ['category', 'value', 'whiskers', 'min', 'q1', 'median', 'q3', 'max'],
  'pith-sparkline': ['category', 'value'],
  'pith-ranking': ['category', 'value', 'sort'],
  'pith-sankey': ['value']
}

export function parseAdvancedChart(element: HTML.Element, context: ParserContext): VisualizationAdvancedChart {
  const tag = element.tagName
  if (!isAdvancedChartTag(tag)) throw new Error('Unknown advanced chart.')
  const attrs = attributes(element, [...common, ...extras[tag]])
  const { dataset, filter, identifier, label } = context
  const { data, rows } = dataset(attrs['data-ref'])
  const base = {
    type: 'advanced-chart' as const, label: label(attrs.label), data, filter: filter(attrs, rows),
    unit: attrs.unit === undefined ? undefined : label(attrs.unit, 32)
  }

  function field(input: unknown, type: 'category' | 'numeric' | 'optional numeric' = 'category') {
    const key = identifier(input)
    if (rows.some(row => {
      const value = Object.hasOwn(row, key) ? row[key] : undefined
      if (type === 'category') return value === undefined || (typeof value === 'string' && !value.trim())
      return typeof value !== 'number' && (type !== 'optional numeric' || value !== undefined)
    })) throw new Error(type === 'category' ? 'Every chart row needs a category.' : 'Chart measurements must be numeric.')
    return key
  }

  if (tag === 'pith-sankey') {
    const stageNodes = children(element)
    if (stageNodes.length < 2 || stageNodes.length > 4) throw new Error('A Sankey diagram needs two to four stages.')
    const stages = stageNodes.map(stage => {
      if (!isElement(stage) || stage.tagName !== 'pith-stage') throw new Error('Use pith-stage children to declare Sankey stages.')
      requireEmpty(stage)
      const attrs = attributes(stage, ['label', 'field'])
      return { label: label(attrs.label), field: field(attrs.field) }
    })
    const value = field(attrs.value, 'numeric')
    const stageFields = new Set(stages.map(stage => stage.field))
    if (stageFields.size !== stages.length || stageFields.has(value)) throw new Error('Use distinct fields for Sankey stages and weight.')
    if (rows.some(row => (row[value] as number) <= 0 || stages.some(stage => typeof row[stage.field] !== 'string'))) {
      throw new Error('A Sankey path needs nonblank stage names and a positive numeric weight.')
    }
    const paths = rows.map(row => stages.map(stage => (row[stage.field] as string).trim()))
    if (new Set(paths.map(path => JSON.stringify(path))).size !== paths.length) throw new Error('Supply each complete Sankey path only once.')
    if (stages.some((_, index) => new Set(paths.map(path => path[index])).size > 20)) {
      throw new Error('A Sankey stage can contain at most 20 nodes.')
    }
    const links = new Set(paths.flatMap(path => path.slice(1).map((name, index) => JSON.stringify([index, path[index], name]))))
    if (links.size > 96) throw new Error('A Sankey diagram can contain at most 96 distinct links.')
    return { ...base, kind: 'sankey', stages, value }
  }

  requireEmpty(element)
  if (tag === 'pith-sparkline') {
    return { ...base, kind: 'sparkline', value: field(attrs.value, 'optional numeric'),
      category: attrs.category === undefined ? undefined : field(attrs.category) }
  }

  const category = field(attrs.category)
  const categories = new Set(rows.map(row => String(row[category])))
  if (tag === 'pith-ranking') {
    const value = field(attrs.value, 'numeric')
    const sort = attrs.sort ?? 'descending'
    if (sort !== 'ascending' && sort !== 'descending') throw new Error('Choose ascending or descending ranking order.')
    if (categories.size !== rows.length || rows.some(row => (row[value] as number) < 0)) {
      throw new Error('A ranking needs distinct categories and nonnegative values.')
    }
    return { ...base, kind: 'ranking', category, value, sort }
  }

  if (categories.size > 20) throw new Error('A box plot can contain at most 20 categories.')
  const summaryKeys = ['min', 'q1', 'median', 'q3', 'max'] as const
  if (attrs.value !== undefined) {
    if (summaryKeys.some(key => attrs[key] !== undefined)) throw new Error('Choose raw observations or a five-number summary.')
    const whiskers = attrs.whiskers ?? 'tukey'
    if (whiskers !== 'tukey' && whiskers !== 'min-max') throw new Error('Choose tukey or min-max whiskers.')
    return { ...base, kind: 'box-plot', category, source: { type: 'raw', value: field(attrs.value, 'numeric'), whiskers } }
  }
  if (attrs.whiskers !== undefined || categories.size !== rows.length) {
    throw new Error('Supply one ordered five-number summary per box plot category.')
  }
  const summaryFields: [string, string, string, string, string] =
    [field(attrs.min, 'numeric'), field(attrs.q1, 'numeric'), field(attrs.median, 'numeric'), field(attrs.q3, 'numeric'), field(attrs.max, 'numeric')]
  if (rows.some(row => summaryFields.some((key, index) => index > 0 && row[key] < row[summaryFields[index - 1]]))) {
    throw new Error('Box summary values must be ordered from minimum to maximum.')
  }
  return { ...base, kind: 'box-plot', category, source: { type: 'summary', fields: summaryFields } }
}
