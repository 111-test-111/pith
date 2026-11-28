import { useEffect, useId, useMemo, useState } from 'react'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { ChevronRight } from '@/lib/icons'
import { formatSystemPromptForDisplay } from '@/lib/system-prompt-format'
import { cn } from '@/lib/utils'
import { FadeScroll } from './FadeScroll'
import { CopyAction } from './MessageActions'

export function SystemPromptSection({ sessionPath, revision }: {
  sessionPath?: string
  revision?: string
}) {
  const { t, locale } = useI18n()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ text: string } | 'error' | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    void window.pi.systemPrompt(sessionPath).then(
      prompt => { if (active) setResult({ text: formatSystemPromptForDisplay(prompt) }) },
      () => { if (active) setResult('error') }
    )
    return () => { active = false }
  }, [open, sessionPath, revision, attempt])

  const text = result && result !== 'error' ? result.text : null
  const lines = useMemo(() => text ? text.split('\n').length : 0, [text])
  const toggle = () => {
    setResult(null)
    setOpen(value => !value)
  }

  return (
    <section className="mt-2 min-w-0" data-context-system-prompt>
      <Button variant="ghost" size="sm" id={`${id}-toggle`}
        className="group h-auto min-h-8 w-full justify-start gap-1.5 whitespace-normal px-1 py-1.5 text-left font-medium hover:bg-transparent"
        aria-expanded={open} aria-controls={id} onClick={toggle}>
        <ChevronRight aria-hidden="true" className={cn('size-3 shrink-0 text-muted-foreground group-hover:text-foreground', open && 'rotate-90')} />
        {t('systemPrompt.title')}
      </Button>
      <AgentDisclosure id={id} open={open}>
        <div className="min-w-0 max-w-3xl px-1 pb-1 pt-1.5">
          {result === 'error' ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span role="alert" className="text-xs text-destructive">{t('systemPrompt.loadFailed')}</span>
              <Button variant="ghost" size="sm" onClick={() => { setResult(null); setAttempt(value => value + 1) }}>
                {t('contextDetail.retry')}
              </Button>
            </div>
          ) : text === null ? (
            open ? <p role="status" className="text-xs text-muted-foreground">{t('systemPrompt.loading')}</p> : null
          ) : (
            <>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-xs tabular-nums text-muted-foreground">
                  {t('systemPrompt.stats', { chars: text.length.toLocaleString(locale), lines: lines.toLocaleString(locale) })}
                </span>
                <CopyAction text={text} label="systemPrompt.copy" copiedLabel="systemPrompt.copied" />
              </div>
              <div className="app-input-line-multiline min-w-0">
                <FadeScroll role="region" tabIndex={0} aria-labelledby={`${id}-toggle`}
                  className="max-h-[calc(15lh+1.5rem)] min-w-0 font-mono text-code text-foreground outline-none"
                  contentClassName="p-3">
                  <pre data-system-prompt-text className="select-text whitespace-pre-wrap wrap-anywhere">{text}</pre>
                </FadeScroll>
              </div>
            </>
          )}
        </div>
      </AgentDisclosure>
    </section>
  )
}
