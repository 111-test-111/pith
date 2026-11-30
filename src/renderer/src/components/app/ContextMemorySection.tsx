import { useEffect, useState } from 'react'
import { useI18n } from '@/i18n'
import type { MemoryExcerpt } from '../../../../shared/memory'
import { ContextDisclosure, ContextDisclosurePreview } from './ContextDisclosure'

export function ContextMemorySection({ sessionPath, revision, branchRevision, refresh }: {
  sessionPath?: string
  revision?: string
  branchRevision?: number
  refresh: number
}) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const [readout, setReadout] = useState<{ branchRevision?: number; memories: MemoryExcerpt[] } | null>(null)

  // Read while the pane is visible, even when collapsed, to decide whether
  // this branch has a disclosure at all. Expanding does not make another read.
  useEffect(() => {
    let active = true
    void window.pi.contextMemories(sessionPath).then(memories => {
      if (!active) return
      setReadout({ branchRevision, memories })
      if (!memories.length) setOpen(false)
    }, () => { /* Keep the last successful read; Refresh can retry. */ })
    return () => { active = false }
  }, [sessionPath, revision, branchRevision, refresh])

  // Keep the disclosure mounted while the selected branch grows. A branch
  // change can invalidate the previous captures before the next read finishes.
  if (!readout || readout.branchRevision !== branchRevision || !readout.memories.length) return null
  const { memories } = readout
  const stats = open ? t(memories.length === 1 ? 'contextMemory.statsOne' : 'contextMemory.stats', {
    count: memories.length.toLocaleString(locale),
    chars: memories.reduce((total, { title, excerpt }) => total + title.length + excerpt.length, 0).toLocaleString(locale)
  }) : ''

  return (
    <ContextDisclosure kind="memory" title={t('contextMemory.title')} open={open} onToggle={() => setOpen(value => !value)}>
      {toggleId => open ? (
        <ContextDisclosurePreview toggleId={toggleId} className="font-sans" stats={stats}>
          <ul className="space-y-3">
            {memories.map(memory => (
              <li key={memory.id} className="select-text whitespace-pre-wrap wrap-anywhere">
                <p className="font-medium">{memory.title}</p>
                <p className="mt-0.5">{memory.excerpt}</p>
              </li>
            ))}
          </ul>
        </ContextDisclosurePreview>
      ) : null}
    </ContextDisclosure>
  )
}
