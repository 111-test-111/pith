import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A full-page title reserves both native edges. In a split workspace
 * the conversation only reserves the edges it actually touches. */
export function WindowTitlebar({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <header data-window-titlebar className={cn(
      'window-titlebar flex shrink-0 items-center gap-3 bg-surface-base pl-(--window-titlebar-start) pr-(--window-titlebar-end)',
      className
    )}>
      {children}
    </header>
  )
}
