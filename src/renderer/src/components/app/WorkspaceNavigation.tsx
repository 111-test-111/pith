import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { CalendarCheck, Discuss, Settings } from '@/lib/icons'
import { useScheduledTasks } from '@/state/scheduled-tasks-store'

const DESTINATIONS = [
  { id: 'rooms', label: 'rooms.title', icon: Discuss },
  { id: 'scheduled', label: 'scheduledTasks.open', icon: CalendarCheck },
  { id: 'settings', label: 'workspace.settings', icon: Settings }
] as const

export type WorkspaceDestination = 'home' | (typeof DESTINATIONS)[number]['id']

export function WorkspaceNavigation({ destination, onNavigate }: {
  destination: WorkspaceDestination
  onNavigate: (destination: WorkspaceDestination) => void
}) {
  const { t } = useI18n()
  const { unreadCount } = useScheduledTasks()

  return (
    <nav aria-label={t('workspace.navigation')} className="workspace-navigation flex shrink-0 flex-col gap-0.5 px-1">
      {DESTINATIONS.map(({ id, label, icon: Icon }) => {
        const name = t(label)
        const hasUnread = id === 'scheduled' && unreadCount > 0
        return (
          <Button
            key={id}
            variant="ghost"
            size="sm"
            className="h-auto min-h-8 justify-start gap-2 rounded-item px-(--session-gutter-inset) py-1 text-sm text-text-primary hover:bg-interactive-hover aria-[current=page]:bg-interactive-hover"
            aria-label={name}
            aria-current={destination === id ? 'page' : undefined}
            aria-description={hasUnread ? t('scheduledTasks.unread', { count: unreadCount }) : undefined}
            onClick={() => onNavigate(id)}
          >
            <span className="grid w-(--session-gutter-size) shrink-0 place-items-center">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-left">{name}</span>
            {hasUnread && (
              <span aria-hidden="true" data-unread-count className="min-w-4 shrink-0 rounded-capsule bg-action-text px-1 text-micro font-medium text-on-action">
                {unreadCount}
              </span>
            )}
          </Button>
        )
      })}
    </nav>
  )
}
