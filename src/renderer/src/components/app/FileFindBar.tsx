import { useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Tooltip } from '@/components/motion/tooltip'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { ArrowDown, ArrowUp, Settings2, X } from '@/lib/icons'
import { useI18n } from '@/i18n'
import { useFilePreviewPopup } from '@/lib/file-preview-activity'
import { cn } from '@/lib/utils'
import type { FileSearchOptions, FileSearchResult } from '@/lib/file-search'

const modes = ['matchCase', 'wholeWord', 'regex'] as const

type FileFindBarProps = {
  inputRef: RefObject<HTMLInputElement | null>; query: string; options: FileSearchOptions
  current: number; searching: boolean; supportedModes?: readonly (typeof modes)[number][]
  onQuery: (value: string) => void; onOptions: (value: FileSearchOptions) => void; onMove: (direction: number) => void; onClose: () => void
} & ({ result: FileSearchResult; matchCount?: never } | { result?: never; matchCount: number })

export function FileFindBar({ inputRef, query, options, result, matchCount, current, searching, supportedModes = modes, onQuery, onOptions, onMove, onClose }: FileFindBarProps) {
  const { t } = useI18n()
  const { open: settings, onOpenChange: setSettings } = useFilePreviewPopup()
  const settingsRef = useRef<HTMLButtonElement>(null)
  const composition = useRef(false)
  const [composingText, setComposingText] = useState<string>()
  const error = result?.error ? t(`files.searchError.${result.error}`) : undefined
  const symbol = (mode: typeof modes[number]) => <span aria-hidden className={mode === 'wholeWord' ? 'underline underline-offset-2' : undefined}>{t(`files.findSymbol.${mode}`)}</span>
  const toggle = (mode: typeof modes[number]) => onOptions({ ...options, [mode]: !options[mode] })
  const controls = supportedModes.map(mode => <Tooltip key={mode} content={t(`files.${mode}`)}><Button variant="ghost" size="icon" className={cn('size-5 rounded-detail text-caption font-medium', options[mode] && 'bg-muted text-primary')} aria-label={t(`files.${mode}`)} aria-pressed={options[mode]} onClick={() => toggle(mode)}>{symbol(mode)}</Button></Tooltip>)
  const total = result?.matches.length ?? matchCount ?? 0
  const count = t('files.matches', { current: total ? Math.min(current + 1, total) : 0, total: `${total}${result?.limited ? '+' : ''}` })
  return <div data-file-find className="@container/find flex min-h-9 shrink-0 items-center gap-0.5 border-b border-border/40 px-1 py-0.5" onKeyDown={event => {
    if (composition.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === 'Escape' || event.key === 'Enter') event.stopPropagation()
      return
    }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (settings) { setSettings(false); settingsRef.current?.focus({ preventScroll: true }) } else onClose() }
    if (event.key === 'Enter' && event.target === inputRef.current) { event.preventDefault(); onMove(event.shiftKey ? -1 : 1) }
  }}>
    <Input ref={inputRef} value={composingText ?? query}
      onChange={value => composition.current ? setComposingText(value) : onQuery(value)}
      onCompositionStart={() => { composition.current = true; setComposingText(query) }}
      onCompositionEnd={event => { composition.current = false; setComposingText(undefined); onQuery(event.currentTarget.value) }}
      aria-label={t('files.find')} placeholder={t('files.findPlaceholder')} error={!!error} spellCheck={false} autoComplete="off" className="min-w-0 flex-1"
      classNames={{ input: supportedModes.length === 2 ? '@min-[360px]/find:pr-12' : '@min-[360px]/find:pr-[4.25rem]', rightIcon: 'right-1 [&_button]:size-5' }}
      rightIcon={<div className="hidden items-center gap-0.5 @min-[360px]/find:flex">{controls}</div>} />
    <div className="shrink-0 @min-[360px]/find:hidden">
      <MorphPopover open={settings} onOpenChange={setSettings}>
        <MorphPopoverTrigger><Button ref={settingsRef} size="icon" variant="ghost" className={cn('size-5', supportedModes.some(mode => options[mode]) && 'text-primary')} aria-label={t('files.findOptions')}><Settings2 aria-hidden className="size-3" /></Button></MorphPopoverTrigger>
        <MorphPopoverContent align="end" radius="var(--app-radius-card)" className="w-44 bg-card p-1">
          {supportedModes.map(mode => <Button key={mode} variant="ghost" size="sm" className={cn('h-8 w-full justify-start gap-2 text-xs font-normal', options[mode] && 'bg-muted text-primary')} aria-pressed={options[mode]} onClick={() => toggle(mode)}><span className="w-5 text-center">{symbol(mode)}</span>{t(`files.${mode}`)}</Button>)}
        </MorphPopoverContent>
      </MorphPopover>
    </div>
    <Tooltip content={error ?? count}><span data-file-find-count role="status" aria-live="polite" className={cn('block w-16 shrink-0 truncate whitespace-nowrap px-1 text-center text-micro tabular-nums text-muted-foreground', error && 'text-destructive')}>
      {error ? <span aria-label={error}>!</span> : count}
    </span></Tooltip>
    {([{ key: 'previousMatch', icon: ArrowUp, move: -1 }, { key: 'nextMatch', icon: ArrowDown, move: 1 }] as const).map(({ key, icon: Icon, move }) => <Tooltip key={key} content={t(`files.${key}`)}><Button variant="ghost" size="icon" className="size-5" disabled={searching || !total} aria-label={t(`files.${key}`)} onClick={() => onMove(move)}><Icon aria-hidden className="size-3" /></Button></Tooltip>)}
    <Tooltip content={t('files.closeFind')}><Button variant="ghost" size="icon" className="size-5" aria-label={t('files.closeFind')} onClick={onClose}><X aria-hidden className="size-3" /></Button></Tooltip>
  </div>
}
