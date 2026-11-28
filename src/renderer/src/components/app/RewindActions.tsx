import { LinkBackward, LinkForward, RestoreConversation, RestoreFiles, RestoreFilesAndConversation, type IconComponent } from '@/lib/icons'
import { UI_ICON_SIZE } from '@/lib/icon-metrics'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import type { RewindMode } from '../../../../shared/types'

const restoreModes = ['files', 'conversation', 'all'] as const
const restoreIcons: Record<RewindMode, IconComponent> = {
  files: RestoreFiles,
  conversation: RestoreConversation,
  all: RestoreFilesAndConversation
}

export function RewindActions({ mode, action, actionLabel, confirming, executing, isDisabled, onRestore }: {
  mode: RewindMode
  action?: 'undo' | 'redo'
  actionLabel?: string
  confirming: boolean
  executing: boolean
  isDisabled: (mode: RewindMode) => boolean
  onRestore: (mode: RewindMode, trigger: HTMLButtonElement) => void
}) {
  const { t } = useI18n()
  return (action ? [mode] : restoreModes).map(target => {
    const Icon = action === 'undo' ? LinkBackward : action === 'redo' ? LinkForward : restoreIcons[target]
    const label = actionLabel ?? t(`rewind.restoreMode.${target}`)
    return <Tooltip key={target} content={executing ? t('rewind.executing') : label} disabled={confirming} wrapperClassName="shrink-0">
      <Button data-rewind-restore={target} data-rewind-history-action={action} variant="ghost" size="icon"
        disabled={isDisabled(target)} aria-label={label} aria-pressed={action ? undefined : target === mode} onClick={event => onRestore(target, event.currentTarget)}>
        <Icon size={action ? UI_ICON_SIZE.primary : UI_ICON_SIZE.normal} aria-hidden="true" />
      </Button>
    </Tooltip>
  })
}
