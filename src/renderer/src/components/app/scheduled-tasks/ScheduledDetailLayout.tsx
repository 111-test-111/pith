import type { ReactNode } from 'react'

export const SCHEDULED_DETAIL_BODY = 'flex min-h-0 flex-1 flex-col px-5 pb-4 pt-3'

export function ScheduledDetailHeader({ title, children, actions, notice }: {
  title: string
  children: ReactNode
  actions: ReactNode
  notice?: ReactNode
}) {
  return (
    <header className="shrink-0 border-b border-border/60 px-5 pb-3 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-[1_1_14rem]">
          <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
          {children}
        </div>
        <div className="ml-auto flex max-w-full flex-wrap justify-end gap-1.5 whitespace-nowrap">
          {actions}
        </div>
      </div>
      {notice}
    </header>
  )
}
