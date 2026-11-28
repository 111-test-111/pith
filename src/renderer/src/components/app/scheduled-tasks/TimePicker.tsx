import { memo, useState } from 'react'
import { Clock } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

type TimePart = 'hour' | 'minute'

export function padTimePart(value: number): string {
  return String(value).padStart(2, '0')
}

export function timeParts(value: string): [number, number] {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? [Number(match[1]), Number(match[2])] : [9, 0]
}

/** One beUI Button grid for both parts; its height stays fixed as phases change. */
export function TimeGrid({
  value,
  phase,
  onPhaseChange,
  onChange,
  onComplete
}: {
  value: string
  phase: TimePart
  onPhaseChange: (phase: TimePart) => void
  onChange: (value: string) => void
  onComplete?: () => void
}) {
  const { t } = useI18n()
  const [hour, minute] = timeParts(value)
  const count = phase === 'hour' ? 24 : 60
  const selected = phase === 'hour' ? hour : minute

  return (
    <div className="flex flex-col gap-2" data-time-picker-phase={phase}>
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
        <Tabs value={phase} onValueChange={value => onPhaseChange(value as TimePart)} variant="underline">
          <TabsList className="h-7 border-b-0">
            <TabsTrigger value="hour" className="h-7 min-h-0 px-2 text-xs">{t('scheduledTasks.editor.hour')}</TabsTrigger>
            <TabsTrigger value="minute" className="h-7 min-h-0 px-2 text-xs">{t('scheduledTasks.editor.minute')}</TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="text-xs font-medium tabular-nums text-foreground">{padTimePart(hour)}:{padTimePart(minute)}</span>
      </div>
      <div className={cn('grid min-h-48 gap-1', phase === 'hour' ? 'grid-cols-6 content-center' : 'grid-cols-10 content-start')} data-time-picker-grid={phase}>
        {Array.from({ length: count }, (_, value_) => (
          <Button
            key={value_}
            variant="ghost"
            size="icon"
            aria-label={`${t(phase === 'hour' ? 'scheduledTasks.editor.hour' : 'scheduledTasks.editor.minute')} ${padTimePart(value_)}`}
            aria-pressed={selected === value_}
            className={cn(
              'group relative h-7 w-full rounded-detail text-caption font-normal tabular-nums text-foreground',
              selected === value_ && 'hover:bg-transparent'
            )}
            onClick={() => {
              onChange(phase === 'hour' ? `${padTimePart(value_)}:${padTimePart(minute)}` : `${padTimePart(hour)}:${padTimePart(value_)}`)
              if (phase === 'hour') onPhaseChange('minute')
              else onComplete?.()
            }}
          >
            {/* The pressed fill is its own layer, so it mounts on the selected
                number instead of cross-fading out of the other phase's cell. */}
            {selected === value_ ? (
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-inherit bg-primary/15 transition-colors group-hover:bg-primary/25" />
            ) : null}
            <span className="relative">{padTimePart(value_)}</span>
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Recurring schedules choose HH:mm in one portalled, two-phase control. */
export const TimeOfDayField = memo(function TimeOfDayField({
  value,
  onChange,
  invalid
}: {
  value: string
  onChange: (value: string) => void
  invalid?: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<TimePart>('hour')

  return (
    <div data-scheduled-time>
      <MorphPopover open={open} onOpenChange={(next) => { setOpen(next); if (next) setPhase('hour') }} className="w-full">
        <MorphPopoverTrigger>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('scheduledTasks.editor.time')}
            aria-invalid={invalid || undefined}
            className={cn('h-9 w-full justify-start gap-2 rounded-control border border-transparent bg-transparent px-2.5 text-sm font-normal', invalid && 'text-destructive hover:bg-destructive/10')}
          >
            <Clock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="tabular-nums">{value}</span>
          </Button>
        </MorphPopoverTrigger>
        <MorphPopoverContent align="start" radius="var(--app-radius-card)" className="w-[21rem] p-2">
          <TimeGrid value={value} phase={phase} onPhaseChange={setPhase} onChange={onChange} onComplete={() => setOpen(false)} />
        </MorphPopoverContent>
      </MorphPopover>
    </div>
  )
})
