import { useImperativeHandle, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import type { FileDiffLine } from '@/components/agents/file-diff'
import { diffChangeStarts, hasFoldableDiffContext, type DiffRow, type WrappedDiff } from '@/lib/diff-layout'

export interface DiffNavigation {
  hasChanges: boolean
  canFold: boolean
  step: (direction: -1 | 1) => void
}

/** Navigate the complete row model, including changes outside the DOM window. */
export function useDiffNavigation({ handle, viewport, body, lines, rows, wrapped, rowHeight, virtual }: {
  handle?: Ref<DiffNavigation>
  viewport: RefObject<HTMLElement | null>
  body: RefObject<HTMLElement | null>
  lines: readonly FileDiffLine[]
  rows: readonly DiffRow[]
  wrapped: WrappedDiff | null
  rowHeight: number
  virtual: boolean
}): string | undefined {
  const changes = useMemo(() => handle ? diffChangeStarts(lines, rows) : [], [handle, lines, rows])
  const cursor = useRef<{ id: string; top: number; lines: typeof lines }>(null)
  const [selected, setSelected] = useState<{ id: string; lines: typeof lines }>()

  useImperativeHandle(handle, () => ({
    hasChanges: changes.length > 0,
    canFold: hasFoldableDiffContext(lines),
    step: direction => {
      const scroll = viewport.current, content = body.current
      if (!scroll || !content || !changes.length) return
      const top = scroll.scrollTop
      const inset = Math.min(64, scroll.clientHeight / 4)
      const viewportTop = scroll.getBoundingClientRect().top
      const contentTop = content === scroll ? 0 : top + content.getBoundingClientRect().top - viewportTop
      const positions = changes.flatMap(index => {
        const id = rows[index].id
        if (virtual) return [{ id, top: contentTop + (wrapped?.prefix[index] ?? index) * rowHeight }]
        const row = content.querySelector<HTMLElement>(`[data-diff-row-id="${CSS.escape(id)}"]`)
        return row ? [{ id, top: top + row.getBoundingClientRect().top - viewportTop }] : []
      })
      const current = cursor.current
      const active = current?.lines === lines && Math.abs(current.top - top) <= 1
        ? positions.findIndex(position => position.id === current.id) : -1
      const next = active >= 0 ? positions[Math.max(0, Math.min(positions.length - 1, active + direction))]
        : direction > 0 ? positions.find(position => position.top > top + inset + 1) ?? positions.at(-1)
          : positions.findLast(position => position.top < top + inset - 1) ?? positions[0]
      if (!next) return
      scroll.scrollTop = next.top - inset
      // The last blocks can share a clamped scroll position. Keep the exact
      // selected block so each subsequent click still advances in order.
      cursor.current = { id: next.id, top: scroll.scrollTop, lines }
      setSelected(current => current?.id === next.id && current.lines === lines ? current : { id: next.id, lines })
    }
  }), [body, changes, lines, rowHeight, rows, viewport, virtual, wrapped])

  return selected?.lines === lines ? selected.id : undefined
}
