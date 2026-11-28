import type { ReactNode } from 'react'

export function SettingsHeader({ title, description, leading, actions }: {
  title: ReactNode
  description?: ReactNode
  leading?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
        {leading}
        <div className="min-w-0">
          <h2 className="break-words text-lg font-semibold tracking-tight text-foreground">{title}</h2>
          {description ? <div className="mt-1.5 text-sm leading-ui text-muted-foreground">{description}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex max-w-full flex-wrap items-center gap-1.5">{actions}</div> : null}
    </header>
  )
}
