import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AlertCircle, CheckCircle2 } from '@/lib/icons'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { FORM_FIELD_HEADING, FORM_PANEL_TITLE } from '@/lib/form-standard'
import { FadeScroll } from '../../FadeScroll'

export function ProviderApiField({ value, options, onChange, disabled }: {
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  const label = t('settings.api')
  const [open, setOpen] = useState(false)
  const optionsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    // The portal sits outside the form's tab order. Enter it once placement is ready.
    const frame = requestAnimationFrame(() => {
      const selected = optionsRef.current?.querySelector<HTMLButtonElement>('[role=option][aria-selected=true]')
      selected?.focus({ preventScroll: true })
      selected?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  return (
    <div className="min-w-0">
      <p className={FORM_FIELD_HEADING}>{label}</p>
      <Select value={value} onValueChange={onChange} disabled={disabled} open={open} onOpenChange={setOpen} textClassName="text-sm">
        <SelectTrigger aria-label={label} className="py-1.5">
          <span className="truncate font-mono">{value}</span>
        </SelectTrigger>
        <SelectContent portal portalWidth={320}>
          <FadeScroll className="max-h-[min(18rem,calc(50dvh-3rem))]" contentClassName="pr-0">
            <div ref={optionsRef}>
              {options.map(option => (
                <SelectItem key={option} value={option} className="font-mono">
                  <span className="min-w-0 break-all">{option}</span>
                </SelectItem>
              ))}
            </div>
          </FadeScroll>
        </SelectContent>
      </Select>
    </div>
  )
}

export function ProviderNotice({
  children, tone = 'neutral', action
}: {
  children: ReactNode
  tone?: 'neutral' | 'success' | 'error'
  action?: ReactNode
}) {
  const icon = tone === 'error' ? <AlertCircle className="size-3.5" />
    : tone === 'success' ? <CheckCircle2 className="size-3.5" /> : null
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-control px-3 py-2.5 text-xs leading-ui',
        tone === 'error' ? 'bg-destructive/10 text-destructive'
          : tone === 'success' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : 'bg-muted/60 text-muted-foreground'
      )}
    >
      {/* Icon and action share the notice's first line box, so the message keeps
       * its own 20px line: a taller compact control overflows that box into the
       * notice's padding instead of dragging the whole row off the text. */}
      {icon ? <span className="flex h-[1lh] shrink-0 items-center">{icon}</span> : null}
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {action ? <span className="flex h-[1lh] shrink-0 items-center">{action}</span> : null}
    </div>
  )
}

/** One beUI dialog frame; its body scrolls only when the viewport needs it. */
export function ProviderDialog({
  open, onClose, title, description, children, footer, suspended = false,
  initialFocusRef, className, busy = false, toolbar, headerDivider = true
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  toolbar?: ReactNode
  suspended?: boolean
  busy?: boolean
  initialFocusRef?: RefObject<HTMLElement | null>
  className?: string
  headerDivider?: boolean
}) {
  const { t } = useI18n()
  const descriptionId = useId()
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // A stable context callback keeps typing from re-running beUI's initial focus.
  const onOpenChange = useCallback((next: boolean) => {
    if (!next) closeRef.current()
  }, [])

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])

  return (
    <CenterMorphModal open={open} onOpenChange={onOpenChange}>
      <CenterMorphModalContent
        ariaLabel={title}
        ariaDescribedBy={description ? descriptionId : undefined}
        closeButtonLabel={t('common.close')}
        suspended={suspended}
        dismissible={!busy}
        showCloseButton={!busy}
        initialFocusRef={initialFocusRef}
        className={cn('flex max-h-[calc(100dvh-4rem)] max-w-xl flex-col text-sm', className)}
      >
        <div className={cn('shrink-0 px-5 py-4 pr-16', headerDivider && 'border-b border-border/60')}>
          <h2 className={FORM_PANEL_TITLE}>{title}</h2>
          {description ? <div id={descriptionId} className="mt-1.5 leading-ui text-muted-foreground">{description}</div> : null}
        </div>
        {toolbar ? <div className="shrink-0 border-b border-border/60 px-5 py-3">{toolbar}</div> : null}
        {/* Contain wheel overscroll here: the modal's centered portal layer is
            itself scrollable and otherwise drifts when the list hits an edge. */}
        <FadeScroll className="min-h-0 flex-1 overscroll-contain px-5 py-4">{children}</FadeScroll>
        {footer ? <div className="shrink-0 border-t border-border/60 px-5 py-3">{footer}</div> : null}
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}
