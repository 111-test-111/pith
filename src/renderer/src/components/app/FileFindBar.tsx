import type { RefObject } from 'react'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { ArrowDown, ArrowUp, X } from '@/lib/icons'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { FileSearchOptions, FileSearchResult } from '@/lib/file-search'
import { FileSearchRow } from './FileSearchRow'

type FileFindBarProps = {
  inputRef: RefObject<HTMLInputElement | null>; query: string; options: FileSearchOptions
  current: number; searching: boolean; supportedModes?: readonly (keyof FileSearchOptions)[]
  onQuery: (value: string) => void; onOptions: (value: FileSearchOptions) => void; onMove: (direction: number) => void; onClose: () => void
} & ({ result: FileSearchResult; matchCount?: never } | { result?: never; matchCount: number })

export function FileFindBar({ inputRef, query, options, result, matchCount, current, searching, supportedModes, onQuery, onOptions, onMove, onClose }: FileFindBarProps) {
  const { t } = useI18n()
  const error = result?.error ? t(`files.searchError.${result.error}`) : undefined
  const total = result?.matches.length ?? matchCount ?? 0
  const count = t('files.matches', { current: total ? Math.min(current + 1, total) : 0, total: `${total}${result?.limited ? '+' : ''}` })
  return <FileSearchRow data-file-find inputRef={inputRef} query={query} options={options} supportedModes={supportedModes}
    label={t('files.find')} placeholder={t('files.findPlaceholder')} error={!!error} onQuery={onQuery} onOptions={onOptions} onEnter={onMove} onClose={onClose}>
    <Tooltip content={error ?? count}><span data-file-find-count role="status" aria-live="polite" className={cn('block w-16 shrink-0 truncate whitespace-nowrap px-1 text-center text-micro tabular-nums text-muted-foreground', error && 'text-destructive')}>
      {error ? <span aria-label={error}>!</span> : count}
    </span></Tooltip>
    {([{ key: 'previousMatch', icon: ArrowUp, move: -1 }, { key: 'nextMatch', icon: ArrowDown, move: 1 }] as const).map(({ key, icon: Icon, move }) => <Tooltip key={key} content={t(`files.${key}`)}><Button variant="ghost" size="icon" className="size-5" disabled={searching || !total} aria-label={t(`files.${key}`)} onClick={() => onMove(move)}><Icon aria-hidden className="size-3" /></Button></Tooltip>)}
    <Tooltip content={t('files.closeFind')}><Button variant="ghost" size="icon" className="size-5" aria-label={t('files.closeFind')} onClick={onClose}><X aria-hidden className="size-3" /></Button></Tooltip>
  </FileSearchRow>
}
