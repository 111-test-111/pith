import type { ComponentProps } from 'react'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { UI_ICON_SIZE } from '@/lib/icon-metrics'
import { CalendarCheck, Discuss, Home, Settings } from '@/lib/icons'
import { useSidebarGlass } from '@/lib/sidebar-glass'
import { cn } from '@/lib/utils'
import { useScheduledTasks } from '@/state/scheduled-tasks-store'
import { windowGlassSurfaceClassName } from './SidebarGlass'

const DESTINATIONS = [
  { id: 'home', label: 'workspace.home', icon: Home },
  { id: 'rooms', label: 'rooms.title', icon: Discuss },
  { id: 'scheduled', label: 'scheduledTasks.open', icon: CalendarCheck },
  { id: 'settings', label: 'workspace.settings', icon: Settings }
] as const

export type WorkspaceDestination = (typeof DESTINATIONS)[number]['id']

export function WorkspaceNavigation({ destination, onNavigate, homeHover, homePreviewOpen, unreadChats }: {
  destination: WorkspaceDestination
  onNavigate: (destination: WorkspaceDestination) => void
  homeHover?: Pick<ComponentProps<typeof Button>, 'ref' | 'onPointerEnter' | 'onPointerLeave'>
  homePreviewOpen: boolean
  /** Any conversation is marked unread: the Home entry carries the dot. */
  unreadChats?: boolean
}) {
  const { t } = useI18n()
  const [glass] = useSidebarGlass()
  const { unreadCount } = useScheduledTasks()

  return (
    <nav aria-label={t('workspace.navigation')} className={cn(
      'workspace-navigation flex w-(--workspace-navigation-width) shrink-0 flex-col',
      homePreviewOpen && 'relative z-45',
      windowGlassSurfaceClassName(glass),
      glass && 'window-glass-wash'
    )}>
      <div aria-hidden="true" className="workspace-navigation-titlebar shrink-0 border-b border-border/50" />
      <div className="flex flex-1 flex-col items-center gap-1.5 border-r border-border/50 py-2">
        {DESTINATIONS.map(({ id, label, icon: Icon }) => {
          const name = t(label)
          const current = destination === id
          const hasUnread = id === 'scheduled' && unreadCount > 0
          const hasUnreadChats = id === 'home' && unreadChats
          return (
            <Tooltip key={id} content={name} side="right" openOnHover={id !== 'home' || !homeHover} wrapperClassName={id === 'settings' ? 'mt-auto' : undefined}>
              <Button
                {...(id === 'home' ? homeHover : undefined)}
                variant="ghost"
                size="icon"
                className={cn(
                  'relative size-9',
                  current && 'bg-accent text-primary hover:bg-accent hover:text-primary',
                  // Keep slow pointer crossings in Home's hit area until the panel begins.
                  id === 'home' && homePreviewOpen && 'after:absolute after:inset-y-0 after:left-full after:w-4'
                )}
                aria-label={name}
                aria-current={current ? 'page' : undefined}
                aria-description={hasUnread ? t('scheduledTasks.unread', { count: unreadCount }) : hasUnreadChats ? t('sessionSidebar.unread') : undefined}
                onClick={() => onNavigate(id)}
              >
                <Icon aria-hidden="true" size={UI_ICON_SIZE.primary} />
                {hasUnreadChats ? (
                  // The dot anchors to the button's corner, clear of the 20px
                  // glyph box, so a wider future mark (rooms, calendar) can
                  // carry the same dot without it covering the artwork.
                  <span aria-hidden="true" data-unread-chat-dot className="pointer-events-none absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary" />
                ) : null}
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
