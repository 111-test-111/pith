import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { UI_ICON_SIZE } from '@/lib/icon-metrics'
import { CalendarCheck, Home, Settings } from '@/lib/icons'
import { useSidebarGlass } from '@/lib/sidebar-glass'
import { cn } from '@/lib/utils'
import { useScheduledTasks } from '@/state/scheduled-tasks-store'
import { windowGlassSurfaceClassName } from './SidebarGlass'

const DESTINATIONS = [
  { id: 'home', label: 'workspace.home', icon: Home },
  { id: 'scheduled', label: 'scheduledTasks.open', icon: CalendarCheck },
  { id: 'settings', label: 'workspace.settings', icon: Settings }
] as const

export type WorkspaceDestination = (typeof DESTINATIONS)[number]['id']

export function WorkspaceNavigation({ destination, onNavigate }: {
  destination: WorkspaceDestination
  onNavigate: (destination: WorkspaceDestination) => void
}) {
  const { t } = useI18n()
  const [glass] = useSidebarGlass()
  const { unreadCount } = useScheduledTasks()

  return (
    <nav aria-label={t('workspace.navigation')} className={cn(
      'workspace-navigation flex w-(--workspace-navigation-width) shrink-0 flex-col',
      windowGlassSurfaceClassName(glass),
      glass && 'window-glass-wash'
    )}>
      <div aria-hidden="true" className="workspace-navigation-titlebar shrink-0 border-b border-border/50" />
      <div className="flex flex-1 flex-col items-center gap-1.5 border-r border-border/50 py-2">
        {DESTINATIONS.map(({ id, label, icon: Icon }) => {
          const name = t(label)
          const current = destination === id
          const hasUnread = id === 'scheduled' && unreadCount > 0
          return (
            <Tooltip key={id} content={name} side="right" wrapperClassName={id === 'settings' ? 'mt-auto' : undefined}>
              <Button
                variant="ghost"
                size="icon"
                className={cn('relative size-9', current && 'bg-accent text-primary hover:bg-accent hover:text-primary')}
                aria-label={name}
                aria-current={current ? 'page' : undefined}
                aria-description={hasUnread ? t('scheduledTasks.unread', { count: unreadCount }) : undefined}
                onClick={() => onNavigate(id)}
              >
                <Icon aria-hidden="true" size={UI_ICON_SIZE.primary} />
                {hasUnread ? (
                  <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-capsule bg-primary px-1 text-micro font-semibold text-primary-foreground">
                    {unreadCount}
                  </span>
                ) : null}
              </Button>
            </Tooltip>
          )
        })}
      </div>
    </nav>
  )
}
