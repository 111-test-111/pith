import { memo, useCallback, useMemo, useState } from 'react'
import { ChevronDown, Diff } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { useFileNavigation } from '@/lib/file-navigation'
import { sumWrittenFileStats, type WrittenFile } from '@/lib/turn-written-files'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'

const VISIBLE_FILE_LIMIT = 3

/** These cards contain settled writes, so counts are final on the first paint. */
function LineStat({ value, sign }: { value: number; sign: '+' | '−' }) {
  return <>{sign}{value}</>
}

function LineStats({ added, removed, className }: { added: number; removed: number; className?: string }) {
  if (!added && !removed) return null
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5 font-mono text-sm tabular-nums', className)}>
      {added ? (
        <span className="text-emerald-600 dark:text-emerald-400">
          <LineStat value={added} sign="+" />
        </span>
      ) : null}
      {removed ? (
        <span className="text-rose-600 dark:text-rose-400">
          <LineStat value={removed} sign="−" />
        </span>
      ) : null}
    </span>
  )
}

/** A click navigates to the file's diff in the rail: no hover preview. */
const WrittenFileRow = memo(function WrittenFileRow({
  file, onClick
}: {
  file: WrittenFile
  onClick: (file: WrittenFile) => void
}) {
  const slash = file.displayPath.lastIndexOf('/')
  const dir = slash >= 0 ? file.displayPath.slice(0, slash) : ''
  const name = file.displayPath.slice(slash + 1)
  return (
    <li data-written-file={file.filePath} className="min-w-0">
      <Button
        variant="ghost"
        size="sm"
        className="h-8 w-full justify-start gap-2 rounded-none px-3 font-normal"
        onClick={() => onClick(file)}
      >
        <span className="min-w-0 truncate text-left text-sm">
          {dir ? <span className="text-muted-foreground/60">{dir}/</span> : null}
          <span className="text-foreground">{name}</span>
        </span>
        <LineStats added={file.added ?? 0} removed={file.removed ?? 0} />
      </Button>
    </li>
  )
})

export const TurnWrittenFiles = memo(function TurnWrittenFiles({
  files, onReview, onUndo
}: {
  files: WrittenFile[]
  onReview?: () => void
  /** Opens Rewind on the scope's opening user message, preselected files-only.
   * Absent in read-only views (or when the anchor was compacted away). */
  onUndo?: () => void
}) {
  const { t } = useI18n()
  const { openDiff } = useFileNavigation()
  const [expanded, setExpanded] = useState(false)
  const visible = useMemo(() => expanded ? files : files.slice(0, VISIBLE_FILE_LIMIT), [expanded, files])
  const onClick = useCallback((file: WrittenFile) => openDiff(file.filePath), [openDiff])

  if (files.length === 0) return null
  const stats = sumWrittenFileStats(files)
  const hidden = Math.max(0, files.length - VISIBLE_FILE_LIMIT)
  return (
    <div data-written-files className="w-full overflow-hidden rounded-2xl border border-border/70">
      <div data-written-files-header className="flex items-center gap-2 border-b border-border/60 px-3 py-1 text-content">
        <Diff aria-hidden="true" className="size-[1.2em] shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate font-medium text-foreground">
            {t(files.length === 1 ? 'tool.filesChangedOne' : 'tool.filesChangedMany', { count: files.length })}
          </span>
          {stats ? <LineStats added={stats.added} removed={stats.removed} className="text-content font-normal" /> : null}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {hidden > 0 ? (
            <Button variant="ghost" size="sm" data-written-files-more aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
              {expanded ? t('tool.filesShowLess') : t('tool.filesShowMore')}
              <ChevronDown aria-hidden="true" className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} />
            </Button>
          ) : null}
          {onUndo ? (
            <Button variant="ghost" size="sm" data-written-files-action="undo" onClick={onUndo}>{t('tool.filesUndo')}</Button>
          ) : null}
          {onReview ? (
            <Button variant="ghost" size="sm" data-written-files-action="review" onClick={onReview}>{t('tool.filesReview')}</Button>
          ) : null}
        </span>
      </div>
      <ul data-plain-list>
        {visible.map((file) => (
          <WrittenFileRow key={file.filePath} file={file} onClick={onClick} />
        ))}
      </ul>
    </div>
  )
})
