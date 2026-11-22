import { useI18n } from '@/i18n'
import { useUsageStats } from '@/lib/usage-stats-store'
import { dayKey } from '@/lib/usage-view'
import { TokenActivityPanel } from './usage/TokenActivityPanel'
import { UsageTrendsPanel } from './usage/UsageTrendsPanel'

/** Both panels render the same snapshot, maintained outside Settings. */
export function UsageSection() {
  const { t } = useI18n()
  const stats = useUsageStats()
  // Only a cold profile has no snapshot. Do not block the view or portray
  // missing data as zero usage; the startup worker will publish the result.
  if (!stats) return <p role="status" className="text-sm text-muted-foreground">{t('settings.usage.noSnapshot')}</p>

  // Anchor every "today" to the snapshot itself so the heatmap, the ranges
  // and the records always agree with the data they were built from.
  const today = dayKey(new Date(stats.generatedAt))

  return (
    <div className="space-y-4">
      <TokenActivityPanel stats={stats} today={today} />
      <UsageTrendsPanel stats={stats} today={today} />
    </div>
  )
}
