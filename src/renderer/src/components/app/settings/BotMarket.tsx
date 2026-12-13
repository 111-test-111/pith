import { useId, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { BookOpenText, CircleCheck, ListChecks, Network, Plus, ScanSearch, SearchCode, Waypoints, type IconComponent } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { ROOM_BOT_PRESET_IDS, type RoomBot, type RoomBotPresetId } from '../../../../../shared/rooms'

const PRESET_ICONS: Record<RoomBotPresetId, IconComponent> = {
  coordinator: Network,
  reviewer: ScanSearch,
  qa: ListChecks,
  'code-guide': SearchCode,
  docs: BookOpenText,
  contrarian: Waypoints
}

export function BotMarket({ bots, onAdded, headingRef, modelNames }: {
  bots: readonly RoomBot[]
  onAdded: (bot: RoomBot) => void
  headingRef: RefObject<HTMLHeadingElement | null>
  modelNames: Partial<Record<RoomBotPresetId, string>>
}) {
  const { t } = useI18n()
  const headingId = useId()
  const installed = new Map(bots.map(bot => [bot.presetId, bot] as const))

  return <section className="@container min-w-0" aria-labelledby={headingId}>
    <h3 id={headingId} ref={headingRef} tabIndex={-1} className="text-base font-semibold text-foreground outline-none">
      {t('bots.market.title')}
    </h3>
    <p className="mt-1 text-sm leading-ui text-muted-foreground">{t('bots.market.hint')}</p>
    <ul className="mt-4 grid gap-3 @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
      {ROOM_BOT_PRESET_IDS.map(presetId => <BotPresetCard key={presetId} presetId={presetId}
        modelName={modelNames[presetId]} installed={installed.get(presetId)} onAdded={onAdded} />)}
    </ul>
  </section>
}

function BotPresetCard({ presetId, installed, onAdded, modelName }: {
  presetId: RoomBotPresetId
  installed?: RoomBot
  onAdded: (bot: RoomBot) => void
  modelName?: string
}) {
  const { t } = useI18n()
  const Icon = PRESET_ICONS[presetId]
  const name = installed ? roomDisplayName(installed, t) : t(`bots.market.${presetId}.name`)
  const description = t(`bots.market.${presetId}.description`)
  const pending = useRef(false)
  const [adding, setAdding] = useState(false)
  const [failed, setFailed] = useState(false)
  const add = async () => {
    if (installed || pending.current) return
    pending.current = true
    setAdding(true)
    setFailed(false)
    try {
      const result = await window.pi.roomsInstallPreset({ presetId })
      if (result.ok) onAdded(result.value)
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      pending.current = false
      setAdding(false)
    }
  }

  return <li className="flex min-w-0 flex-col gap-2.5 rounded-card border border-border/70 bg-card px-3.5 py-3">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <h4 className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="break-words">{name}</span>
      </h4>
      <Button variant={installed ? 'ghost' : 'outline'} size="sm" className="shrink-0 px-2.5"
        aria-label={t(installed ? 'bots.market.addedNamed' : adding ? 'bots.market.addingNamed' : 'bots.market.addNamed', { name })}
        aria-disabled={!!installed || adding} aria-busy={adding} onClick={() => void add()}>
        {installed ? <CircleCheck aria-hidden="true" className="size-3.5" /> : <Plus aria-hidden="true" className="size-3.5" />}
        {t(installed ? 'bots.market.added' : adding ? 'bots.market.adding' : 'bots.market.add')}
      </Button>
    </div>
    <p className="text-xs leading-ui text-muted-foreground">{description}</p>
    {modelName ? <p className="truncate text-xs text-muted-foreground" title={modelName}>{t('bots.market.selectedModel', { model: modelName })}</p> : null}
    {failed && !installed ? <p role="alert" className="text-xs text-destructive">{t('bots.market.error')}</p> : null}
  </li>
}
