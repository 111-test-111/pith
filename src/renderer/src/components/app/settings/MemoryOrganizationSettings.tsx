import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/motion/button'
import { FolderOpen, Loader2 } from '@/lib/icons'
import { useI18n } from '@/i18n'
import type { MemoryOrganizationFolder, MemoryOrganizationState } from '../../../../../shared/memory'
import { useToast } from '../ToastProvider'
import { SettingsCard, SettingsRow } from './SettingsRow'

export function MemoryOrganizationSettings({ active }: { active: boolean }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [state, setState] = useState<MemoryOrganizationState>()
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)
  const apply = useCallback((next: MemoryOrganizationState) => {
    setState(current => current && current.revision > next.revision ? current : next)
    setFailed(false)
  }, [])

  useEffect(() => {
    if (!active) return
    let current = true
    const unsubscribe = window.pi.onMemoryOrganizationChanged(apply)
    void window.pi.memoryOrganization().then(next => { if (current) apply(next) }, () => { if (current) setFailed(true) })
    return () => { current = false; unsubscribe() }
  }, [active, apply])

  const start = async () => {
    setStarting(true)
    setFailed(false)
    try { apply(await window.pi.organizeMemory(locale)) }
    catch { setFailed(true) }
    finally { setStarting(false) }
  }

  const open = async (folder: MemoryOrganizationFolder) => {
    try { if (await window.pi.openMemoryOrganizationFolder(folder)) return }
    catch { /* The same feedback covers IPC and operating-system failures. */ }
    toast.error({ title: t('files.actionError') })
  }

  const running = starting || state?.running === true
  const completed = state?.lastCompletedAt ? new Date(state.lastCompletedAt) : null
  const error = failed ? t('memory.organizationUnavailable') : state?.error ? t(`memory.organizationError.${state.error}`) : null

  return <div data-memory-organization>
    <SettingsCard>
      <SettingsRow label={t('memory.organization')} description={t('memory.organizationHint')}>
        <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={running} aria-busy={running}
          onClick={() => void start()}>
          {running && <Loader2 aria-hidden className="size-3.5 animate-spin" />}
          {t(running ? 'memory.organizing' : 'memory.organize')}
        </Button>
      </SettingsRow>
      <SettingsRow className="flex-wrap" controlClassName="flex-wrap" label={t('memory.lastOrganized')}
        description={completed ? <time dateTime={completed.toISOString()}>
          {completed.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' })}
        </time> : t('memory.neverOrganized')}>
        <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => void open('logs')}>
          <FolderOpen aria-hidden className="size-3.5" />{t('memory.openOrganizationLogs')}
        </Button>
        <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => void open('backup')}>
          <FolderOpen aria-hidden className="size-3.5" />{t('memory.openOrganizationBackup')}
        </Button>
      </SettingsRow>
    </SettingsCard>
    {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
  </div>
}
