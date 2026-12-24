import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Input } from '@/components/motion/input'
import { FolderOpen, LicensePin, Pencil, Plus, Search, Trash2 } from '@/lib/icons'
import { useI18n } from '@/i18n'
import { MEMORY_PAGE_SIZE, MEMORY_QUERY_LIMIT, type MemoryFileLocation, type MemoryList, type MemoryRecord,
  type MemorySourceLocation } from '../../../../../shared/memory'
import { MemoryEditor } from '../MemoryEditor'
import { useToast } from '../ToastProvider'
import { MemoryOrganizationSettings } from './MemoryOrganizationSettings'
import { SettingsList, SettingsRow } from './SettingsRow'

export function MemorySection({ active, onOpenSource }: {
  active: boolean
  onOpenSource?: (source: MemorySourceLocation) => Promise<void>
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [fileLocation, setFileLocation] = useState<MemoryFileLocation>()
  const [locationFailed, setLocationFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<MemoryList | null>(null)
  const [version, refresh] = useState(0)
  const [failed, setFailed] = useState(false)
  const [toggleBusy, setToggleBusy] = useState(false)
  const [editor, setEditor] = useState<{ record?: MemoryRecord; trigger: HTMLElement } | null>(null)
  const [forget, setForget] = useState<{ record: MemoryRecord; trigger: HTMLElement } | null>(null)
  const [forgetBusy, setForgetBusy] = useState(false)
  const [forgetError, setForgetError] = useState(false)
  const [sourceBusy, setSourceBusy] = useState<string | null>(null)
  const [missingSource, setMissingSource] = useState<string | null>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const add = useRef<HTMLButtonElement>(null)

  useEffect(() => window.pi.onMemoryChanged(() => refresh(value => value + 1)), [])
  useEffect(() => {
    if (!active || fileLocation) return
    let pending = true
    void window.pi.memoryFileLocation().then(location => {
      if (!pending) return
      setFileLocation(location)
      setLocationFailed(false)
    }, () => { if (pending) setLocationFailed(true) })
    return () => { pending = false }
  }, [active, fileLocation])
  useEffect(() => {
    if (!active) return
    let pending = true
    const timer = setTimeout(() => {
      void window.pi.memoryList({ query, offset }).then(value => {
        if (!pending) return
        if (offset > 0 && !value.records.length) { setOffset(Math.max(0, offset - MEMORY_PAGE_SIZE)); return }
        setData(value)
        setFailed(false)
      }, () => { if (pending) setFailed(true) })
    }, query ? 120 : 0)
    return () => { pending = false; clearTimeout(timer) }
  }, [active, query, offset, version])

  const openMemoryFolder = async () => {
    if (!fileLocation) return
    try {
      if (!await window.pi.openPath(fileLocation.directoryPath)) return
    } catch { /* IPC and system errors share the same feedback. */ }
    toast.error({ title: t('files.actionError') })
  }

  const setEnabled = async (enabled: boolean) => {
    setToggleBusy(true)
    try {
      const next = await window.pi.setMemoryEnabled(enabled)
      setData(value => value && { ...value, enabled: next })
    } catch { setFailed(true) }
    finally { setToggleBusy(false) }
  }

  const closeForget = (removed = false) => {
    const trigger = removed ? add.current : forget?.trigger
    setForget(null)
    setForgetError(false)
    requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }) })
  }

  const confirmForget = async () => {
    if (!forget || forgetBusy) return
    setForgetBusy(true)
    try {
      const { id, revision } = forget.record
      const outcome = await window.pi.memoryForget({ id, revision })
      if (outcome.ok) closeForget(true)
      else { setForgetError(true); refresh(value => value + 1) }
    } catch { setForgetError(true) }
    finally { setForgetBusy(false) }
  }

  const viewSource = async ({ id, revision }: MemoryRecord) => {
    setSourceBusy(id)
    setMissingSource(null)
    try {
      const source = await window.pi.memorySource({ id, revision })
      if (source && onOpenSource) await onOpenSource(source)
      else setMissingSource(id)
    } catch { setMissingSource(id) }
    finally { setSourceBusy(null) }
  }

  return <div className="space-y-5" data-memory-settings>
    <div>
      <SettingsList>
        <SettingsRow label={t('memory.enabled')} description={t('memory.enabledHint')}>
          <Checkbox mark="square" aria-label={t('memory.enabled')} checked={data?.enabled ?? false}
            disabled={toggleBusy || !data} onCheckedChange={value => void setEnabled(value)} />
        </SettingsRow>
        <SettingsRow label={t('memory.file')} description={fileLocation ?
          <code className="block [overflow-wrap:anywhere]">{fileLocation.filePath}</code> : locationFailed ? t('memory.fileUnavailable') : undefined}>
          <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={!fileLocation} onClick={() => void openMemoryFolder()}>
            <FolderOpen aria-hidden className="size-4 shrink-0" />
            {t('memory.openFolder')}
          </Button>
        </SettingsRow>
      </SettingsList>
      <MemoryOrganizationSettings active={active} />
    </div>
    <div className="flex items-center gap-2">
      <Input value={query} onChange={value => { setQuery(value); setOffset(0) }} leftIcon={<Search className="size-4" />} className="min-w-0 flex-1"
        classNames={{ input: 'text-sm' }} maxLength={MEMORY_QUERY_LIMIT} aria-label={t('memory.find')} placeholder={t('memory.find')} />
      <Button ref={add} size="sm" onClick={event => setEditor({ trigger: event.currentTarget })}>
        <Plus className="size-4" />{t('memory.add')}
      </Button>
    </div>
    {failed ? <div className="flex items-center justify-between gap-2 text-xs text-destructive" role="alert">
      <p>{t('memory.error.unavailable')}</p>
      <Button variant="ghost" size="sm" onClick={() => refresh(value => value + 1)}>{t('memory.retry')}</Button>
    </div> : null}
    {data?.records.length ? <ul className="divide-y-(length:--app-frame-width) divide-border-l2">
      {data.records.map(item => <li key={item.id} data-memory-record={item.id} className="min-w-0 py-3.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 break-words text-sm font-medium">
              <span className="min-w-0 break-words">{item.title}</span>
              {item.pinned ? <LicensePin role="img" aria-label={t('memory.pinned')} className="size-3.5 shrink-0 text-primary" /> : null}
            </h3>
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.body}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="icon" aria-label={t('memory.edit')} onClick={event => setEditor({ record: item, trigger: event.currentTarget })}>
              <Pencil className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" aria-label={t('memory.forget')} onClick={event => setForget({ record: item, trigger: event.currentTarget })}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <time dateTime={new Date(item.updatedAt).toISOString()}>{new Date(item.updatedAt).toLocaleDateString(locale)}</time>
          {item.source && onOpenSource ? <Button variant="ghost" size="sm" disabled={!!sourceBusy} onClick={() => void viewSource(item)}>{t('memory.viewSource')}</Button> : null}
          {missingSource === item.id ? <span role="status">{t('memory.error.sourceUnavailable')}</span> : null}
        </div>
      </li>)}
    </ul> : data ? <p className="text-sm text-muted-foreground" role="status">{t(query ? 'memory.noMatches' : 'memory.empty')}</p> : null}
    {data && data.total > MEMORY_PAGE_SIZE && <div className="flex justify-end gap-2">
      <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(value => value - MEMORY_PAGE_SIZE)}>{t('sessionSearch.previous')}</Button>
      <Button size="sm" variant="outline" disabled={offset + MEMORY_PAGE_SIZE >= data.total} onClick={() => setOffset(value => value + MEMORY_PAGE_SIZE)}>{t('sessionSearch.next')}</Button>
    </div>}
    {editor && active && <MemoryEditor record={editor.record} pinned={data?.pinned} returnFocus={editor.trigger}
      onSaved={() => refresh(value => value + 1)} onClose={() => setEditor(null)} />}
    <CenterMorphModal open={Boolean(forget && active)} onOpenChange={open => { if (!open && !forgetBusy) closeForget() }}>
      <CenterMorphModalContent ariaLabel={t('memory.forget')} initialFocusRef={cancel} dismissible={!forgetBusy} showCloseButton={false} className="p-5">
        <h2 className="text-base font-medium">{t('memory.forgetTitle', { title: forget?.record.title ?? '' })}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('memory.forgetHint')}</p>
        {forgetError && <p role="alert" className="mt-2 text-xs text-destructive">{t('memory.forgetError')}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button ref={cancel} variant="ghost" size="sm" disabled={forgetBusy} onClick={() => closeForget()}>{t('common.cancel')}</Button>
          <Button variant="destructive" size="sm" disabled={forgetBusy} onClick={() => void confirmForget()}>{t('memory.forget')}</Button>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  </div>
}
