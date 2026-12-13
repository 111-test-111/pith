import { useMemo } from 'react'
import { HeatCalendar, HeatCalendarGrid, HeatCalendarTooltip, useHeatCalendar } from '@/components/charts/heat-calendar'
import { mondayOf, STEPS } from '@/components/charts/heat-calendar/utils'
import type { VisualizationNode, VisualizationState } from '../../../shared/visualization'
import { VisualizationCaption } from './visualization-caption'

type CalendarNode = Extract<VisualizationNode, { type: 'calendar' }>
const DAY_MS = 86_400_000

function CalendarScale({ format }: { format: (value: number) => string }) {
  const { fill, count } = useHeatCalendar()
  const peak = count(1)
  if (!peak) return null
  return <div data-calendar-scale className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption tabular-nums text-muted-foreground">
    <span>{format(0)}</span>
    <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
      {STEPS.map((step, index) => <span key={step} className="size-2.5 rounded-detail" style={{ background: fill(index) }} />)}
    </span>
    <span>{format(peak)}</span>
  </div>
}

export function Calendar({ node, rows, locale, format, empty }: {
  node: CalendarNode; rows: VisualizationState[]; locale: string; format: (value: number) => string; empty: string
}) {
  const endDate = useMemo(() => node.endDate ? new Date(node.endDate) : null, [node.endDate])
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }), [locale])
  const grid = useMemo(() => {
    if (!endDate || !rows.length) return null
    const start = mondayOf(endDate).getTime() - (node.weeks - 1) * 7 * DAY_MS
    const days = new Map(rows.flatMap(row => {
      const index = (Date.parse(row[node.date] as string) - start) / DAY_MS
      return index >= 0 ? [[index, row[node.value] as number] as const] : []
    }))
    if (!days.size) return null
    const peak = Math.max(0, ...days.values())
    const values = Array.from({ length: node.weeks }, (_, week) =>
      Array.from({ length: 7 }, (_, day) => (days.get(week * 7 + day) ?? 0) / (peak || 1)))
    return { peak, values }
  }, [endDate, node, rows])
  const metric = (value: number) => node.unit ? `${format(value)} ${node.unit}` : format(value)
  const cellLabel = (count: number, date: Date | null) => date ? `${dateFormat.format(date)} · ${metric(count)}` : metric(count)
  return <figure className="min-w-0 space-y-3" data-visualization-calendar>
    <VisualizationCaption label={node.label} unit={node.unit} />
    {endDate && grid ? <HeatCalendar weeks={node.weeks} endDate={endDate} maxCount={grid.peak}
      values={grid.values} locale={locale} unit={node.unit ?? ''} color="var(--primary)">
      <HeatCalendarGrid cellLabel={cellLabel} rovingFocus animateEntrance={false}>
        <HeatCalendarTooltip>
          {tip => <>
            <span className="text-muted-foreground">
              {tip.days > 1 ? dateFormat.formatRange(tip.startDate, tip.endDate) : dateFormat.format(tip.date)}
            </span>
            <span className="tabular-nums">{metric(tip.days > 1 ? tip.total : tip.count)}</span>
          </>}
        </HeatCalendarTooltip>
      </HeatCalendarGrid>
      <div className="mt-3"><CalendarScale format={format} /></div>
    </HeatCalendar> : <p className="text-muted-foreground" role="status">{empty}</p>}
  </figure>
}
