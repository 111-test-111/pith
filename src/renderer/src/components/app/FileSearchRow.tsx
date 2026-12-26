import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Tooltip } from '@/components/motion/tooltip'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { Settings2 } from '@/lib/icons'
import { useI18n } from '@/i18n'
import { useFilePreviewPopup } from '@/lib/file-preview-activity'
import { cn } from '@/lib/utils'
import type { FileSearchOptions } from '@/lib/file-search'

const modes = ['matchCase', 'wholeWord', 'regex'] as const

type FileSearchRowProps = {
  inputRef: RefObject<HTMLInputElement | null>
  query: string
  options: FileSearchOptions
  supportedModes?: readonly (keyof FileSearchOptions)[]
  label: string
  placeholder: string
  error?: boolean
  onQuery: (value: string) => void
  onOptions: (value: FileSearchOptions) => void
  onEnter?: (direction: number) => void
  onClose: () => void
  id?: string
  children?: ReactNode
}

export function FileSearchRow({ inputRef, query, options, supportedModes = modes, label, placeholder, error, onQuery, onOptions, onEnter, onClose, children, ...rowProps }: FileSearchRowProps) {
  const { t } = useI18n()
  const { open: settings, onOpenChange: setSettings } = useFilePreviewPopup()
  const settingsRef = useRef<HTMLButtonElement>(null)
  const composition = useRef(false)
  const [composingText, setComposingText] = useState<string>()
  const symbol = (mode: keyof FileSearchOptions) => <span aria-hidden className={mode === 'wholeWord' ? 'underline underline-offset-2' : undefined}>{t(`files.findSymbol.${mode}`)}</span>
  const toggle = (mode: keyof FileSearchOptions) => onOptions({ ...options, [mode]: !options[mode] })
  const controls = supportedModes.map(mode => <Tooltip key={mode} content={t(`files.${mode}`)}><Button variant="ghost" size="icon" className={cn('size-5 rounded-detail text-caption', options[mode] && 'bg-action-soft text-action-selected')} aria-label={t(`files.${mode}`)} aria-pressed={options[mode]} onClick={() => toggle(mode)}>{symbol(mode)}</Button></Tooltip>)
  return <div {...rowProps} className="@container/find flex min-h-9 shrink-0 items-center gap-0.5 border-b app-divider px-1 py-0.5" onKeyDown={event => {
    if (composition.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === 'Escape' || event.key === 'Enter') event.stopPropagation()
      return
    }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (settings) { setSettings(false); settingsRef.current?.focus({ preventScroll: true }) } else onClose() }
    if (event.key === 'Enter' && event.target === inputRef.current && onEnter) { event.preventDefault(); onEnter(event.shiftKey ? -1 : 1) }
  }}>
    <Input ref={inputRef} value={composingText ?? query}
      onChange={value => composition.current ? setComposingText(value) : onQuery(value)}
      onCompositionStart={() => { composition.current = true; setComposingText(query) }}
      onCompositionEnd={event => { composition.current = false; setComposingText(undefined); onQuery(event.currentTarget.value) }}
      aria-label={label} placeholder={placeholder} error={error} spellCheck={false} autoComplete="off" className="min-w-0 flex-1"
      classNames={{
        input: cn('pr-7 @max-[240px]/find:pl-2', supportedModes.length === 2 ? '@min-[360px]/find:pr-12' : '@min-[360px]/find:pr-[4.25rem]'),
        rightIcon: 'right-1 [&_button]:size-5 [&_svg]:size-3'
      }}
      rightIcon={<>
        <div className="hidden items-center gap-0.5 @min-[360px]/find:flex">{controls}</div>
        <MorphPopover open={settings} onOpenChange={setSettings} className="@min-[360px]/find:hidden">
          <MorphPopoverTrigger>
            <Button ref={settingsRef} size="icon" variant="ghost" className={cn('size-5 rounded-detail', supportedModes.some(mode => options[mode]) && 'text-primary')} aria-label={t('files.findOptions')}>
              <Settings2 aria-hidden />
            </Button>
          </MorphPopoverTrigger>
          <MorphPopoverContent align="end" radius="var(--app-radius-card)" className="flex w-max flex-col p-1">
            {supportedModes.map(mode => <Button key={mode} variant="ghost" size="sm" className={cn('h-8 justify-start gap-1.5 whitespace-nowrap px-2 text-left text-xs font-normal', options[mode] && 'bg-action-soft text-action-selected')} aria-pressed={options[mode]} onClick={() => toggle(mode)}>
              <span className="w-5 shrink-0 text-center">{symbol(mode)}</span>
              {t(`files.${mode}`)}
            </Button>)}
          </MorphPopoverContent>
        </MorphPopover>
      </>} />
    {children}
  </div>
}
