import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { TooltipSurface } from '@/components/motion/tooltip-surface'

export interface ChartPoint {
  label: string
  value: number
  categoryKey?: string
  x?: number
  size?: number
  yLabel?: string
  yKey?: string
}

export interface ChartSeries {
  label?: string
  points: ChartPoint[]
}

export interface PlotOptions {
  width: number
  captionSize: number
  format(value: number): string
  compact(value: number): string
  formatAxis?(value: number): string
  formatPercent(value: number): string
  xLabel?: string
  yLabel?: string
  unit?: string
  sizeLabel?: string
  totalLabel?: string
}

type Readout = { label: string; details: string[] }

export function reading(value: number, options: Pick<PlotOptions, 'format' | 'unit'>) {
  const result = options.format(value)
  return options.unit ? `${result} ${options.unit}` : result
}

export function seriesColor(index: number) {
  const tone = `var(--viz-series-${index % 10})`
  const cycle = Math.floor(index / 10)
  return cycle ? `color-mix(in oklab, ${tone} ${100 - cycle * 12}%, var(--background))` : tone
}

export function shorten(text: string, slots: number) {
  // Wide glyphs occupy about one em. Allow narrow letters to use half that
  // budget, and truncate on a code-point boundary.
  let weight = 0
  let result = ''
  for (const char of text) {
    weight += char.codePointAt(0)! >= 0x2e80 ? 2 : 1
    if (weight > slots) return `${Array.from(result).slice(0, -1).join('')}…`
    result += char
  }
  return result
}

export function captionWidth(text: string, size: number) {
  return Array.from(text).reduce((width, char) => width + (char.codePointAt(0)! >= 0x2e80 ? size : size * 0.62), 0)
}

export function horizontalTicks(ticks: { value: number; label: string }[], at: (value: number) => number, width: number, size: number) {
  const candidates = ticks.map(tick => {
    const x = at(tick.value)
    const advance = captionWidth(tick.label, size)
    if (x - advance / 2 < 1) return { ...tick, x, left: x, right: x + advance, anchor: 'start' as const }
    if (x + advance / 2 > width - 1) return { ...tick, x, left: x - advance, right: x, anchor: 'end' as const }
    return { ...tick, x, left: x - advance / 2, right: x + advance / 2, anchor: 'middle' as const }
  })
  const last = candidates.pop()
  if (!last) return []
  let nextStart = Number.NEGATIVE_INFINITY
  const gap = size * 0.8
  const visible = candidates.filter(tick => {
    if (tick.left < nextStart || tick.right + gap > last.left) return false
    nextStart = tick.right + gap
    return true
  })
  return [...visible, last]
}

export function categoricalTicks(labels: string[], at: (index: number) => number, width: number, size: number, spacing: number) {
  const room = Math.min(width - 2, Math.max(size * 4, spacing - size * 0.8))
  const slots = Math.max(2, Math.floor(room / (size * 0.62)))
  return horizontalTicks(labels.map((label, value) => ({
    value, label: captionWidth(label, size) <= room ? label : shorten(label, slots)
  })), at, width, size)
}

export function scale(values: number[], from: number, to: number, zero = true) {
  const low = Math.min(...values, ...(zero ? [0] : []))
  const high = Math.max(...values, ...(zero ? [0] : []))
  const bound = Math.max(Math.abs(low), Math.abs(high)) || 1
  const start = low / bound, span = high / bound - start
  const ratio = (value: number) => span ? (value / bound - start) / span : (zero ? 0 : 0.5)
  const at = (value: number) => from + (to - from) * ratio(value)
  const rough = high / 4 - low / 4
  const base = 10 ** Math.floor(Math.log10(rough))
  const magnitude = [1, 2, 2.5, 5, 10].find(candidate => candidate * base >= rough)
  const step = (magnitude ?? 0) * base
  const first = Math.ceil(low / step), last = Math.floor(high / step)
  const ticks = step > 0 && Number.isSafeInteger(first) && Number.isSafeInteger(last) && last - first >= 1 && last - first < 8
    ? Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step)
    : [...new Set([low, high])]
  return { at, ratio, ticks }
}

export function useChartWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(420)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const actual = Math.floor(element.getBoundingClientRect().width)
      if (actual > 0) setWidth(actual)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

const Interaction = createContext<{
  active: number | undefined
  keyboardFocus: number | undefined
  tabStop: number
  hover(index: number): void
  leave(index: number): void
  focus(index: number, visible: boolean): void
  blur(index: number): void
  click(index: number, touch: boolean): void
} | null>(null)

type RetainedReadout = { index: number; source: 'keyboard' | 'touch' }

function markAnchor(mark: SVGGElement) {
  return mark.querySelector<SVGGraphicsElement>('[data-chart-anchor]')
    ?? mark.querySelector<SVGGraphicsElement>('[data-visualization-mark]')
    ?? mark
}

export function Plot({ width, height, label, count, onActiveChange, children }: {
  width: number; height: number; label: string; count: number; onActiveChange?(index: number | undefined): void; children: ReactNode
}) {
  const [hovered, setHovered] = useState<number>()
  const [retained, setRetained] = useState<RetainedReadout>()
  const [tabStopIndex, setTabStopIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const tabStop = tabStopIndex < count ? tabStopIndex : 0
  const keyboardFocus = retained?.source === 'keyboard' ? retained.index : undefined
  const active = dismissed ? undefined : hovered ?? retained?.index
  useEffect(() => onActiveChange?.(active), [active, onActiveChange])

  function retain(index: number, source: RetainedReadout['source']) {
    setRetained({ index, source })
    setDismissed(false)
  }

  function focus(index: number, visible: boolean) {
    // Pointer focus still sets the roving tab stop. Only keyboard focus
    // should bring back a readout when the pointer leaves a mark.
    setTabStopIndex(index)
    if (visible) retain(index, 'keyboard')
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Escape' && active !== undefined) {
      setDismissed(true)
      event.stopPropagation()
      return
    }
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    if (!forward && !backward && event.key !== 'Home' && event.key !== 'End') return
    const target = event.target as SVGElement
    const index = Number(target.dataset.chartHit)
    if (!Number.isInteger(index) || !count) return
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (index + (forward ? 1 : count - 1)) % count
    const mark = event.currentTarget.querySelector<SVGGElement>(`[data-chart-hit="${next}"]`)
    if (!mark) return
    event.preventDefault()
    setHovered(undefined)
    mark.focus({ preventScroll: true })
    focus(next, true)
    const scroller = mark.closest<HTMLElement>('[data-visualization-scroll]')
    if (scroller && scroller.scrollWidth > scroller.clientWidth) {
      const viewport = scroller.getBoundingClientRect()
      const bounds = markAnchor(mark).getBoundingClientRect()
      if (bounds.left < viewport.left || bounds.right > viewport.right) {
        scroller.scrollLeft += (bounds.left + bounds.right - viewport.left - viewport.right) / 2
      }
    }
  }
  return <Interaction.Provider value={{
    active, keyboardFocus, tabStop, focus,
    hover(index) {
      setHovered(index)
      setRetained(previous => previous?.source === 'touch' ? undefined : previous)
      setDismissed(false)
    },
    leave(index) { setHovered(previous => previous === index ? undefined : previous) },
    blur(index) { setRetained(previous => previous?.index === index ? undefined : previous) },
    click(index, touch) {
      if (touch) retain(index, 'touch')
      else {
        setRetained(undefined)
        setDismissed(false)
      }
    }
  }}>
    <svg role="group" aria-label={label} viewBox={`0 0 ${width} ${height}`} onKeyDown={keyboard}
      onPointerDown={event => {
        setRetained(undefined)
        if (event.pointerType === 'touch') setHovered(undefined)
      }}
      className="block max-w-full overflow-visible" width={width} height={height}>{children}</svg>
  </Interaction.Provider>
}

function ReadoutTooltip({ anchor, readout }: { anchor: RefObject<SVGGElement | null>; readout: Readout }) {
  const { refs, floatingStyles, placement, isPositioned } = useFloating({
    open: true,
    placement: 'top',
    strategy: 'fixed',
    transform: false,
    middleware: [offset(6), flip({ padding: 4 }), shift({ padding: 4, crossAxis: true })],
    whileElementsMounted: autoUpdate
  })
  useLayoutEffect(() => {
    if (anchor.current) refs.setReference(markAnchor(anchor.current))
  }, [anchor, refs.setReference])
  return createPortal(
    <TooltipSurface data-visualization-tooltip ref={refs.setFloating} side={placement.startsWith('bottom') ? 'bottom' : 'top'}
      style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
      className="visualization-chart-tooltip pointer-events-none z-50 max-w-[min(16rem,calc(100vw-8px))] whitespace-normal break-words">
      <span className="block">{readout.label}</span>
      {readout.details.map((detail, index) => <span key={index} className="block font-normal tabular-nums text-muted-foreground">{detail}</span>)}
    </TooltipSurface>,
    document.body
  )
}

export function Mark({ index, readout, children }: { index: number; readout: Readout; children: ReactNode }) {
  const { active, keyboardFocus, tabStop, hover, leave, focus, blur, click } = useContext(Interaction)!
  const anchor = useRef<SVGGElement>(null)
  return <g ref={anchor} data-chart-hit={index} data-active={active === index ? '' : undefined}
    data-keyboard-focus={keyboardFocus === index ? '' : undefined}
    className="visualization-chart-mark" tabIndex={index === tabStop ? 0 : -1} role="img"
    aria-label={[readout.label, ...readout.details].join(' · ')}
    onPointerEnter={event => { if (event.pointerType !== 'touch') hover(index) }}
    onPointerLeave={event => { if (event.pointerType !== 'touch') leave(index) }}
    onFocus={event => focus(index, event.currentTarget.matches(':focus-visible'))} onBlur={() => blur(index)}
    onClick={event => {
      event.currentTarget.focus({ preventScroll: true })
      const pointer = event.nativeEvent
      if (pointer instanceof PointerEvent && pointer.pointerType) click(index, pointer.pointerType === 'touch')
    }}>
    {children}
    {active === index ? <ReadoutTooltip anchor={anchor} readout={readout} /> : null}
  </g>
}
