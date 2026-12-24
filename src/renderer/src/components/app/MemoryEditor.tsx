import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Input } from '@/components/motion/input'
import { FORM_INPUT_LABEL, FORM_PANEL_TITLE } from '@/lib/form-standard'
import { useI18n } from '@/i18n'
import {
  MEMORY_ALIAS_COUNT_LIMIT, MEMORY_ALIAS_LENGTH_LIMIT, MEMORY_BODY_LIMIT, MEMORY_TITLE_LIMIT, memoryLength,
  type MemoryError, type MemoryRecord, type MemoryRef, type MemorySourceTarget
} from '../../../../shared/memory'

export function MemoryEditor({ record, from, pinned, returnFocus, onClose, onSaved }: {
  record?: MemoryRecord
  from?: { source: MemorySourceTarget; text: string }
  pinned?: MemoryRef | null
  returnFocus?: HTMLElement | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const first = useRef<HTMLInputElement>(null)
  const aliasInput = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(() => record?.title ?? Array.from(from?.text.trim().split('\n')[0] ?? '').slice(0, MEMORY_TITLE_LIMIT).join(''))
  const [body, setBody] = useState(() => record?.body ?? Array.from(from?.text.trim() ?? '').slice(0, MEMORY_BODY_LIMIT).join(''))
  const [aliasText, setAliasText] = useState(() => record?.aliases?.join(', ') ?? '')
  const [aliasInvalid, setAliasInvalid] = useState(false)
  const [pin, setPin] = useState(record?.pinned ?? false)
  const [busy, setBusy] = useState(false)
  const [expected, setExpected] = useState<MemoryRef | undefined>(record)
  const [error, setError] = useState<MemoryError | null>(null)
  const [conflict, setConflict] = useState<MemoryRecord | undefined>()
  const heading = t(record ? 'memory.edit' : 'memory.add')
  const aliasHintId = useId()
  const pinDescriptionId = useId()
  const pinLabel = t('memory.pin')
  const pinHint = t('memory.pinHint')
  const replacesPin = pin && !record?.pinned && pinned !== null
  const trimmedTitle = title.trim(), trimmedBody = body.trim()
  const aliasHint = t('memory.aliasesHint', { count: MEMORY_ALIAS_COUNT_LIMIT, length: MEMORY_ALIAS_LENGTH_LIMIT })
  const valid = !!trimmedTitle && !!trimmedBody && memoryLength(trimmedTitle) <= MEMORY_TITLE_LIMIT &&
    memoryLength(trimmedBody) <= MEMORY_BODY_LIMIT

  useEffect(() => () => { if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true }) }, [returnFocus])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!valid || busy || conflict) return
    const aliases = aliasText.split(/[,，、]/u).map(alias => alias.trim()).filter(Boolean)
    const lengths = aliases.map(memoryLength)
    if (aliases.length > MEMORY_ALIAS_COUNT_LIMIT || lengths.some(length => length < 2 || length > MEMORY_ALIAS_LENGTH_LIMIT)) {
      setAliasInvalid(true)
      aliasInput.current?.focus({ preventScroll: true })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await window.pi.memorySave({ title: trimmedTitle, body: trimmedBody, aliases, pinned: pin, expected,
        ...(!expected && from ? { source: from.source } : {}) })
      if (result.ok) { onSaved(); onClose(); return }
      setError(result.error)
      setConflict(result.current)
    } catch { setError('unavailable') }
    finally { setBusy(false) }
  }

  return <CenterMorphModal open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <CenterMorphModalContent ariaLabel={heading} initialFocusRef={first} showCloseButton={false} dismissible={!busy} className="max-w-xl p-5">
      <form onSubmit={event => void save(event)} data-memory-editor>
        <h2 className={FORM_PANEL_TITLE}>{heading}</h2>
        <div data-form-items className="mt-5 grid grid-cols-2 gap-5">
          <div className="col-span-2">
            <Input ref={first} label={t('memory.itemTitle')} value={title} onChange={setTitle} disabled={busy} autoComplete="off"
              classNames={FORM_INPUT_LABEL} maxLength={MEMORY_TITLE_LIMIT * 2} />
          </div>
          <div className="col-span-2">
            <Input ref={aliasInput} label={t('memory.aliases')} value={aliasText} onChange={value => {
              setAliasText(value)
              if (aliasInvalid) setAliasInvalid(false)
            }} disabled={busy} autoComplete="off" classNames={FORM_INPUT_LABEL}
              error={aliasInvalid} aria-describedby={aliasHintId}
              maxLength={MEMORY_ALIAS_COUNT_LIMIT * (MEMORY_ALIAS_LENGTH_LIMIT * 2 + 2)} />
            <p id={aliasHintId} role={aliasInvalid ? 'alert' : undefined}
              className={`mt-1.5 text-xs ${aliasInvalid ? 'text-destructive' : 'text-muted-foreground'}`}>{aliasHint}</p>
          </div>
          <div className="col-span-2">
            <Input label={t('memory.body')} value={body} onChange={setBody} multiline rows={5} maxRows={8} disabled={busy}
              classNames={FORM_INPUT_LABEL} maxLength={MEMORY_BODY_LIMIT * 2} />
            <p className="mt-1.5 text-xs text-muted-foreground">{from && memoryLength(from.text.trim()) > MEMORY_BODY_LIMIT
              ? t('memory.excerptLimit', { limit: MEMORY_BODY_LIMIT }) : t('memory.editorLimit', { title: MEMORY_TITLE_LIMIT, body: MEMORY_BODY_LIMIT })}</p>
          </div>
          <div className="col-span-2 flex flex-col gap-1.5">
            <Checkbox mark="square" checked={pin} onCheckedChange={setPin} disabled={busy}
              label={t('memory.pinWithHint', { label: pinLabel, hint: pinHint })}
              aria-describedby={replacesPin ? pinDescriptionId : undefined} />
            {replacesPin && <p id={pinDescriptionId} className="text-xs text-muted-foreground">{t('memory.replacePin')}</p>}
          </div>
        </div>
        {error && <p role="alert" className="mt-3 text-xs text-destructive">{t(`memory.error.${error}`)}</p>}
        {conflict && <div className="mt-3 flex flex-col gap-1.5 rounded-control border border-border p-3">
          <p className="text-sm font-medium">{conflict.title}</p>
          <p className="line-clamp-3 whitespace-pre-wrap break-words text-xs text-muted-foreground">{conflict.body}</p>
          <Button type="button" className="self-start" variant="outline" size="sm" onClick={() => {
            setExpected({ id: conflict.id, revision: conflict.revision }); setConflict(undefined); setError(null)
          }}>{t('memory.useCurrentVersion')}</Button>
        </div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" size="sm" disabled={!valid || busy || !!conflict}>{t('common.save')}</Button>
        </div>
      </form>
    </CenterMorphModalContent>
  </CenterMorphModal>
}
