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
    <div {...props} data-settings-row className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5', className)}>
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="text-sm text-foreground">{label}</p>
        {description ? (
          <p className="mt-1 max-w-[44em] text-pretty text-sm leading-ui text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children ? <div className={cn('flex max-w-full shrink-0 items-center gap-1.5', controlClassName)}>{children}</div> : null}
    </div>
  )
}

/** Untitled lists start without a rule. A subheading or a preceding
 * group of rows can supply the first divider. Keep status text with its row. */
export function SettingsList({ children, leadingDivider, ...props }: Omit<ComponentPropsWithoutRef<'div'>, 'className'> & {
  leadingDivider?: boolean
}) {
  return (
    <div {...props} className={cn(
      'min-w-0 *:border-border-l2 [&>:not(:first-child,[role=alert],[role=status])]:border-t-(length:--app-frame-width)',
      leadingDivider && '[&>:first-child]:border-t-(length:--app-frame-width)'
    )}>
      {children}
    </div>
  )
}

export function SettingsGroup({
  title,
  children,
  description,
  divided = true,
  actions
}: {
  title: ReactNode
  children: ReactNode
  description?: ReactNode
  divided?: boolean
  actions?: ReactNode
}) {
  return (
    <section className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_16rem]">
          <h3 className="text-base font-medium text-foreground">{title}</h3>
          {description ? <p className="mt-1 text-sm leading-ui text-muted-foreground [overflow-wrap:anywhere]">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
      {divided ? <SettingsList leadingDivider>{children}</SettingsList> : children}
    </section>
  )
}
