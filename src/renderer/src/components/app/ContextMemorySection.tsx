import { useEffect, useState } from 'react'
import { useI18n } from '@/i18n'
import type { MemoryExcerpt } from '../../../../shared/memory'
import { ContextDisclosure } from './ContextDisclosure'
import { CopyAction } from './MessageActions'

export function ContextMemorySection({ sessionPath, revision, branchRevision }: {
  sessionPath?: string
  revision?: string
  branchRevision?: number
}) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const [readout, setReadout] = useState<{ branchRevision?: number; memories: MemoryExcerpt[] } | null>(null)

  // Read while the pane is visible, even when collapsed, to decide whether
  // this branch has a disclosure at all. Expanding does not make another read.
  useEffect(() => {
    let active = true
    // Identical usage updates are deduplicated. Retry a transient failure
    // once even if this branch stays idle, keeping the last good excerpts.
    let timer: number | undefined
    const read = () => {
      void window.pi.contextMemories(sessionPath).then(memories => {
        if (!active) return
        setReadout({ branchRevision, memories })
        if (!memories.length) setOpen(false)
      }, () => {
        if (active && timer === undefined) timer = window.setTimeout(read, 2000)
      })
    }
    read()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [sessionPath, revision, branchRevision])

  // Keep the disclosure mounted while the selected branch grows. A branch
  // change can invalidate the previous captures before the next read finishes.
  if (!readout || readout.branchRevision !== branchRevision || !readout.memories.length) return null
  const { memories } = readout
  const stats = open ? t(memories.length === 1 ? 'contextMemory.statsOne' : 'contextMemory.stats', {
    count: memories.length.toLocaleString(locale),
    chars: memories.reduce((total, { title, excerpt }) => total + title.length + excerpt.length, 0).toLocaleString(locale)
  }) : undefined
  const copyText = open ? memories.map(({ title, excerpt }) => `${title}\n\n${excerpt}`).join('\n\n') : ''

  return (
    <ContextDisclosure kind="memory" title={t('contextMemory.title')} open={open} onToggle={() => setOpen(value => !value)}
      stats={stats} action={open && <CopyAction text={copyText} label="contextMemory.copy" copiedLabel="contextMemory.copied" />}>
      {open && (
        <ul className="space-y-3">
          {memories.map(memory => (
            <li key={memory.id} className="select-text whitespace-pre-wrap wrap-anywhere">
              <p className="font-medium">{memory.title}</p>
              <p className="mt-0.5">{memory.excerpt}</p>
            </li>
          ))}
        </ul>
      )}
    </ContextDisclosure>
  )
}
