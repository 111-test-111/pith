import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { formatSystemPromptForDisplay } from '@/lib/system-prompt-format'
import { ContextDisclosure, ContextDisclosurePreview } from './ContextDisclosure'
import { CopyAction } from './MessageActions'

export function SystemPromptSection({ sessionPath, revision }: {
  sessionPath?: string
  revision?: string
}) {
  const { t, locale } = useI18n()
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
    <ContextDisclosure kind="system-prompt" title={t('systemPrompt.title')} open={open} onToggle={toggle}>
      {toggleId => result === 'error' ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span role="alert" className="text-xs text-destructive">{t('systemPrompt.loadFailed')}</span>
          <Button variant="ghost" size="sm" onClick={() => { setResult(null); setAttempt(value => value + 1) }}>
            {t('contextDetail.retry')}
          </Button>
        </div>
      ) : text === null ? (
        open ? <p role="status" className="text-xs text-muted-foreground">{t('systemPrompt.loading')}</p> : null
      ) : (
        <ContextDisclosurePreview toggleId={toggleId} className="font-mono"
          stats={t('systemPrompt.stats', { chars: text.length.toLocaleString(locale), lines: lines.toLocaleString(locale) })}
          action={<CopyAction text={text} label="systemPrompt.copy" copiedLabel="systemPrompt.copied" />}>
          <pre data-system-prompt-text className="select-text whitespace-pre-wrap wrap-anywhere">{text}</pre>
        </ContextDisclosurePreview>
      )}
    </ContextDisclosure>
  )
}
