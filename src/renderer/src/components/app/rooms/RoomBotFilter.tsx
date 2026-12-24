import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { ListFilter } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { cn } from '@/lib/utils'
import type { RoomAuthor } from '../../../../../shared/rooms'

export function RoomBotFilter({ bots, selected, onChange }: {
  bots: ReadonlyMap<string, RoomAuthor>
  selected: ReadonlySet<string> | null
  onChange: (ids: string[] | null) => void
}) {
  const { t } = useI18n()
  const label = t('rooms.filterBots')
  const [open, setOpen] = useState(false)
  const options = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      const first = options.current?.querySelector<HTMLElement>('button:not(:disabled)') ?? options.current
      first?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])
  const toggle = (id: string, checked: boolean) => {
    const next = [...bots.keys()].filter(botId => botId === id ? checked : (selected?.has(botId) ?? true))
    if (next.length) onChange(next.length === bots.size ? null : next)
  }

  return (
    <MorphPopover open={open} onOpenChange={setOpen} className="shrink-0">
      <Tooltip content={label}>
        <MorphPopoverTrigger>
          <Button variant="ghost" size="icon" className={cn('size-8', selected && 'bg-surface-selected text-foreground')}
            aria-label={label} disabled={bots.size === 0}>
            <ListFilter className="size-4" aria-hidden="true" />
          </Button>
        </MorphPopoverTrigger>
      </Tooltip>
      <MorphPopoverContent radius="var(--app-radius-card)" className="w-56 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-caption font-medium">{label}</h3>
          <Button variant="ghost" size="sm" disabled={!selected} className="h-6 shrink-0 px-1.5 text-caption disabled:invisible"
            onClick={() => { onChange(null); options.current?.focus({ preventScroll: true }) }}>{t('rooms.showAllBots')}</Button>
        </div>
        <div ref={options} role="group" aria-label={label} tabIndex={-1} className="flex max-h-64 flex-col gap-2 overflow-y-auto p-1 outline-none">
          {[...bots].map(([id, bot]) => {
            const checked = selected?.has(id) ?? true
            const name = roomDisplayName(bot, t)
            return <Checkbox key={id} label={name} aria-label={`${name} (@${bot.handle})`} checked={checked}
              disabled={checked && (selected?.size ?? bots.size) === 1} onCheckedChange={next => toggle(id, next)} />
          })}
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  )
}
