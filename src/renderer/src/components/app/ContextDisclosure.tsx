import { useId, type ReactNode } from 'react'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import { Button } from '@/components/motion/button'
import { ChevronRight } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { FadeScroll } from './FadeScroll'

export function ContextDisclosure({ kind, title, open, onToggle, children }: {
  kind: 'system-prompt' | 'memory'
  title: string
  open: boolean
  onToggle: () => void
  children: (toggleId: string) => ReactNode
}) {
  const id = useId()
  const toggleId = `${id}-toggle`
  return (
    <section className="mt-2 min-w-0" {...{ [`data-context-${kind}`]: true }}>
      <Button variant="ghost" size="sm" id={toggleId}
        className="group h-auto min-h-8 w-full justify-start gap-1.5 whitespace-normal px-1 py-1.5 text-left font-medium hover:bg-transparent"
        aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <ChevronRight aria-hidden="true" className={cn('size-3 shrink-0 text-muted-foreground group-hover:text-foreground', open && 'rotate-90')} />
        {title}
      </Button>
      <AgentDisclosure id={id} open={open}>
        <div className="min-w-0 max-w-3xl px-1 pb-1 pt-1.5">
          {children(toggleId)}
        </div>
      </AgentDisclosure>
    </section>
  )
}

export function ContextDisclosurePreview({ toggleId, className, stats, action, children }: {
  toggleId: string
  className: string
  stats: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <div className="mb-1 flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span data-context-disclosure-stats className="text-xs tabular-nums text-muted-foreground">{stats}</span>
        {action}
      </div>
      <div className="app-input-line-multiline min-w-0">
        <FadeScroll role="region" tabIndex={0} aria-labelledby={toggleId}
          className={cn('max-h-[calc(15lh+1.5rem)] min-w-0 text-code text-foreground outline-none', className)}
          contentClassName="p-3">
          {children}
        </FadeScroll>
      </div>
    </>
  )
}
