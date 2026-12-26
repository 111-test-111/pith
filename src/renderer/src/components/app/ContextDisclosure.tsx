import { useId, type ReactNode } from 'react'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import { Button } from '@/components/motion/button'
import { ChevronRight } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { FadeScroll } from './FadeScroll'

export function ContextDisclosure({ kind, title, open, onToggle, stats, action, children }: {
  kind: 'system-prompt' | 'memory'
  title: string
  open: boolean
  onToggle: () => void
  stats?: string
  action?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const toggleId = `${id}-toggle`
  return (
    <section className="min-w-0" {...{ [`data-context-${kind}`]: true }}>
      <div className="flex flex-wrap items-center gap-x-3">
        <Button variant="ghost" size="sm" id={toggleId}
          className="h-auto min-h-8 min-w-0 flex-auto justify-start gap-1.5 whitespace-normal px-0 py-1.5 text-left text-sm hover:bg-transparent active:bg-transparent"
          aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <ChevronRight aria-hidden="true" className={cn('size-3 shrink-0', open && 'rotate-90')} />
          {title}
        </Button>
        {open && stats && (
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <span data-context-disclosure-stats className="wrap-anywhere text-xs tabular-nums text-muted-foreground">{stats}</span>
            {action}
          </div>
        )}
      </div>
      <AgentDisclosure id={id} open={open}>
        {open && (
          <div className="pt-1 pb-3">
            {stats ? (
              <FadeScroll role="region" tabIndex={0} aria-labelledby={toggleId}
                className={cn('max-h-[15lh] text-xs leading-ui text-foreground outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring',
                  kind === 'system-prompt' && 'font-mono')}
                contentClassName="pr-0">
                {children}
              </FadeScroll>
            ) : children}
          </div>
        )}
      </AgentDisclosure>
    </section>
  )
}
