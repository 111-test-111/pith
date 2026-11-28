import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Shared row layout for settings sections: a labelled line with an optional
 * description on the left and a control on the right. Pure composition of
 * theme tokens — every interactive control stays a beUI primitive.
 */
export function SettingsRow({
  label,
  description,
  children,
  className,
  controlClassName,
  ...props
}: Omit<ComponentPropsWithoutRef<'div'>, 'children'> & {
  label: ReactNode
  description?: ReactNode
  children?: ReactNode
  controlClassName?: string
}) {
  return (
    <div {...props} className={cn('flex items-center justify-between gap-4 px-4 py-3', className)}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children ? <div className={cn('flex shrink-0 items-center gap-1.5', controlClassName)}>{children}</div> : null}
    </div>
  )
}

export function SettingsCard({ children }: { children: ReactNode }) {
  // Inline pickers need to extend beyond the card when open.
  return (
    <div className="min-w-0 divide-y divide-border/60 rounded-control border border-border/70 bg-card">
      {children}
    </div>
  )
}

/** A titled group of settings, rendered as a divided card. */
export function SettingsGroup({
  title,
  children,
  description,
  actions
}: {
  title: ReactNode
  children: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <section className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {description ? <p className="mt-1 text-xs leading-ui-tight text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
      <SettingsCard>{children}</SettingsCard>
    </section>
  )
}
