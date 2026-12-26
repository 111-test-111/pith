import { useRef } from 'react'
import { Plus } from '@/lib/icons'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import type { ProviderDTO } from '../../../../../../shared/types'
import { FadeScroll } from '../../FadeScroll'
import { ProviderIcon } from '../../ProviderIcon'

const CUSTOM_PROVIDER = '$custom'

/** Provider chooser, followed by the same connection editor for every provider. */
export function AddProviderMenu({
  providers, onSelect, onCustom
}: {
  providers: ProviderDTO[]
  onSelect: (providerId: string) => void
  onCustom: () => void
}) {
  const { t } = useI18n()
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <Select className="w-fit" value="" onOpenChange={open => { if (open) triggerRef.current?.focus({ preventScroll: true }) }}
      onValueChange={value => value === CUSTOM_PROVIDER ? onCustom() : onSelect(value)} textClassName="text-sm">
      <SelectTrigger ref={triggerRef} aria-label={t('settings.addProvider')} className="app-picker-hover-frame gap-1.5 px-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <Plus className="size-4 shrink-0" />
          <span className="truncate">{t('settings.addProvider')}</span>
        </span>
      </SelectTrigger>
      <SelectContent portal portalAlign="end" portalWidth={320}>
        <FadeScroll className="max-h-[clamp(2rem,round(down,100dvh_-_12rem,2rem),20rem)] px-1">
          {providers.map(provider => (
            <SelectItem key={provider.id} value={provider.id} className="h-8">
              <span data-provider-option={provider.id} className="flex min-w-0 flex-1 items-center gap-2">
                <ProviderIcon providerId={provider.id} name={provider.name} size={18} />
                <span className="min-w-0 flex-1 truncate text-foreground" title={provider.name}>{provider.name}</span>
                <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                  {provider.authTypes.map(kind => t(kind === 'oauth' ? 'settings.oauth' : 'settings.apiKey')).join(' · ')}
                </span>
              </span>
            </SelectItem>
          ))}
          {providers.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              {t('settings.allProvidersConfigured')}
            </p>
          ) : null}
        </FadeScroll>
        <div className="border-t app-divider pl-1 pr-2 pt-1">
          <SelectItem value={CUSTOM_PROVIDER}>
            <span className="flex min-w-0 items-center gap-2"><Plus className="size-4 shrink-0" /><span className="truncate">{t('settings.addCustomProvider')}</span></span>
          </SelectItem>
        </div>
      </SelectContent>
    </Select>
  )
}
