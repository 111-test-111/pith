import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { useOpenWebLink } from '@/lib/browser/open-link'
import { useFilePreviewActive } from '@/lib/file-preview-activity'
import { FileText, LoaderCircle } from '@/lib/icons'
import { useOfficePreviewEnabled } from '@/lib/office-preview-setting'
import type { FileTab } from '@/state/file-browser-store'
import type { OfficePdf, OfficePreviewResult } from '../../../../shared/office-preview'
import { FilePdf } from './FilePdf'
import { FilePreviewNotice } from './FilePreviewNotice'
import { useToast } from './ToastProvider'

const LIBREOFFICE_DOWNLOAD = 'https://www.libreoffice.org/download/'

type Props = { tab: FileTab; manualRefresh: number; onOpenFile: (path: string) => void }

function DisabledNotice() {
  const { t } = useI18n()
  return <div role="status" data-office-preview="disabled" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center text-xs leading-ui text-muted-foreground">
    <FileText aria-hidden className="size-5" />
    {t('files.office.disabled')}
  </div>
}

export function FileOffice(props: Props) {
  const enabled = useOfficePreviewEnabled()
  if (enabled === undefined) return <OfficePreviewStatus />
  return enabled ? <OfficeDocument {...props} /> : <DisabledNotice />
}

function OfficeDocument({ tab, manualRefresh, onOpenFile }: Props) {
  const active = useFilePreviewActive()
  const retained = useRef<OfficePdf | undefined>(undefined)
  const lastRequest = useRef<{ id: string; refreshKey: string; pending: boolean } | undefined>(undefined)
  const [result, setResult] = useState<OfficePreviewResult>()

  useEffect(() => () => {
    if (lastRequest.current?.pending) window.pi.releaseOfficePreview(lastRequest.current.id)
    if (retained.current) window.pi.releaseOfficePreview(retained.current.id)
    lastRequest.current = undefined
    retained.current = undefined
  }, [])

  useEffect(() => {
    if (!active) return
    const refreshKey = `${tab.cwd}\0${tab.path}\0${manualRefresh}`
    if (lastRequest.current?.refreshKey === refreshKey) return
    if (lastRequest.current?.pending) window.pi.releaseOfficePreview(lastRequest.current.id)
    const request = { id: crypto.randomUUID(), refreshKey, pending: true }
    // Keep the request through tab switches, including after export completes.
    lastRequest.current = request
    const settled = (next: OfficePreviewResult) => {
      if (lastRequest.current !== request) return
      request.pending = false
      const previous = retained.current
      if (next.pdf && next.pdf.id === previous?.id) return
      retained.current = next.pdf
      setResult(next)
      if (previous) window.pi.releaseOfficePreview(previous.id)
    }
    if (!retained.current) setResult(undefined)
    void window.pi.prepareOfficePreview({ cwd: tab.cwd, path: tab.path, id: request.id, reuse: retained.current?.id })
      .then(settled, () => settled({ error: 'unreadable' }))
  }, [active, manualRefresh, tab.cwd, tab.path])

  if (result?.pdf) return <FilePdf tab={tab} source={result.pdf} onOpenFile={onOpenFile} />
  const error = result?.error
  if (error === 'disabled') return <DisabledNotice />
  if (error && error !== 'converterMissing' && error !== 'conversionFailed') return <FilePreviewNotice error={error} />
  return <OfficePreviewStatus error={error} />
}

function OfficePreviewStatus({ error }: { error?: 'converterMissing' | 'conversionFailed' }) {
  const { t } = useI18n()
  const openWebLink = useOpenWebLink()
  const toast = useToast()
  const install = () => {
    void openWebLink(LIBREOFFICE_DOWNLOAD).catch(() => toast.error({ title: t('files.actionError') }))
  }
  return (
    <div data-office-preview={error ?? 'loading'} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center text-xs leading-ui text-muted-foreground">
      <div role="status" className="flex flex-col items-center gap-3">
        {error ? <FileText aria-hidden className="size-5" /> : <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" />}
        <p className="text-pretty">{t(error === 'converterMissing'
          ? 'files.office.converterMissing'
          : error === 'conversionFailed' ? 'files.office.conversionFailed' : 'files.office.preparing')}</p>
      </div>
      {error === 'converterMissing' ? <Button type="button" size="sm" onClick={install}>{t('files.office.install')}</Button> : null}
    </div>
  )
}
