import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** Window fixed-height display rows, including pre-segmented wrapped lines. */
export const DIFF_ROW_HEIGHT = 20
const DEFAULT_BUFFER = { overscan: 8, step: 1 }

export function useDiffWindow(
  viewportRef: RefObject<HTMLDivElement | null>,
  count: number,
  enabled: boolean,
  maxHeight: number,
  // The table grid shares this window with its own (zoom-dependent) row height.
  rowHeight: number = DIFF_ROW_HEIGHT,
  preservePosition = true,
  { overscan, step } = DEFAULT_BUFFER
) {
  const [range, setRange] = useState({ first: 0, size: Math.ceil(maxHeight / rowHeight) })
  const previousRowHeight = useRef(rowHeight)
  const scrollPosition = useRef(0)
  const onScroll = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    scrollPosition.current = viewport.scrollTop
    if (!enabled) return
    const first = Math.floor(viewport.scrollTop / rowHeight)
    const size = Math.ceil(viewport.clientHeight / rowHeight)
    // The browser scrolls every pixel. With a larger buffer, let several
    // rows pass before moving the mounted window and rebuilding find ranges.
    setRange(previous => previous.size === size && Math.abs(first - previous.first) < step ? previous : { first, size })
  }, [enabled, viewportRef, rowHeight, step])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (viewport && enabled && preservePosition && previousRowHeight.current !== rowHeight) {
      viewport.scrollTop = scrollPosition.current / previousRowHeight.current * rowHeight
    }
    previousRowHeight.current = rowHeight
  }, [viewportRef, rowHeight, preservePosition, enabled])

  useLayoutEffect(() => {
    if (!enabled) return
    onScroll()
    const viewport = viewportRef.current
    if (!viewport) return
    const observer = new ResizeObserver(onScroll)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [enabled, onScroll])

  const start = enabled ? Math.max(0, Math.min(range.first, count) - overscan) : 0
  const end = enabled ? Math.min(count, range.first + range.size + overscan) : count
  return { start, end, onScroll }
}
