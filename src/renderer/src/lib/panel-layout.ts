import {
  CHAT_MIN, LEFT_PANEL_MIN, RIGHT_PANEL_MIN, PANEL_SNAP_DISTANCE, compressionTarget,
  type PanelLayout, type PanelSide
} from '../../../shared/workspace-layout.ts'

export { CHAT_MIN, LEFT_PANEL_MIN, RIGHT_PANEL_MIN, type PanelLayout, type PanelSide }
export const LEFT_PANEL_MAX = 420
export const DEFAULT_PANEL_LAYOUT: PanelLayout = { left: 280, right: 400 }
const STORAGE_KEY = 'pi-app:panel-layout'
const minimum = { left: LEFT_PANEL_MIN, right: RIGHT_PANEL_MIN }

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function readWidth(value: unknown, side: PanelSide): number {
  const parsed = Math.round(Number(value))
  if (!Number.isSafeInteger(parsed)) return DEFAULT_PANEL_LAYOUT[side]
  return side === 'left' ? clamp(parsed, LEFT_PANEL_MIN, LEFT_PANEL_MAX) : Math.max(parsed, RIGHT_PANEL_MIN)
}

/** Only deliberate divider adjustments change the saved docked sizes. */
export function loadPanelLayout(): PanelLayout {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PANEL_LAYOUT
    const parsed = JSON.parse(raw) as Partial<PanelLayout>
    return { left: readWidth(parsed.left, 'left'), right: readWidth(parsed.right, 'right') }
  } catch {
    return DEFAULT_PANEL_LAYOUT
  }
}

export function savePanelLayout(layout: PanelLayout): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    /* a full/blocked storage must not break resizing */
  }
}

/** Single-column fit for independent splits such as the room list. */
export function clampPanelWidth(
  value: number,
  min: number,
  max: number,
  siblingWidth: number,
  viewport: number
): number {
  const ceiling = Math.max(min, Math.min(max, viewport - CHAT_MIN - siblingWidth))
  return Math.round(clamp(value, min, ceiling))
}

export interface PanelFit {
  /** Available width after subtracting the permanent navigation strip. */
  viewport: number
  /** Actual in-flow sizes. A zero is never saved as a preferred width. */
  panels: PanelLayout
  /** Only panels folded for space can come back on window expansion. */
  restore: Partial<PanelLayout>
}

function other(side: PanelSide): PanelSide {
  return side === 'left' ? 'right' : 'left'
}

/** A wide saved rail must not displace sessions when it reopens. If the
 * minima cannot coexist, the explicitly requested panel takes precedence. */
export function fitPanelLayout(
  preferred: PanelLayout, viewport: number, visible: { left: boolean; right: boolean }, requested: PanelSide
): PanelFit {
  const panels = { left: 0, right: 0 }
  const restore: Partial<PanelLayout> = {}
  let room = viewport - CHAT_MIN
  const bothFit = visible.left && visible.right && room >= LEFT_PANEL_MIN + RIGHT_PANEL_MIN
  const priority = bothFit ? 'left' : requested
  const sibling = other(priority)
  for (const side of [priority, sibling]) {
    if (!visible[side]) continue
    if (room < minimum[side]) {
      restore[side] = viewport - room + minimum[side]
      continue
    }
    const reserve = bothFit && side === 'left' ? RIGHT_PANEL_MIN : 0
    panels[side] = Math.min(preferred[side], room - reserve)
    room -= panels[side]
  }
  return { viewport, panels, restore }
}

/** Work from the last *visible* split. Changing edges halfway through a resize
 * should never reassign the space already taken out of the other panel. */
export function resizeWindow(
  fit: PanelFit, preferred: PanelLayout, viewport: number, edge: PanelSide
): PanelFit {
  const panels = { ...fit.panels }
  const restore = { ...fit.restore }
  let room = viewport - CHAT_MIN - panels.left - panels.right
  if (room < 0) {
    const first = compressionTarget(panels, edge)
    for (const side of [first, other(first)]) {
      if (!panels[side]) continue
      if (panels[side] + room >= minimum[side]) {
        panels[side] += room
        break
      }
      // Manual native resizes pause at this boundary. A single large resize
      // (tiling, restoring or moving to a smaller display) can cross both.
      restore[side] = CHAT_MIN + panels[other(side)] + minimum[side]
      room += panels[side]
      panels[side] = 0
      if (room >= 0) break
    }
  } else if (viewport > fit.viewport) {
    // Restore in the reverse order of collapse. Leave a dead band so a
    // one-pixel reversal cannot make a panel flicker in and out.
    const folded = (Object.keys(restore) as PanelSide[]).sort((a, b) => restore[a]! - restore[b]!)
    for (const side of folded) {
      if (viewport < restore[side]! + PANEL_SNAP_DISTANCE || room < minimum[side]) continue
      panels[side] = minimum[side]
      room -= minimum[side]
      delete restore[side]
    }
    const first = compressionTarget(panels, edge)
    for (const side of [first, other(first)]) {
      if (!panels[side]) continue
      // Space freed by a fold belongs to chat until that panel can return.
      // Otherwise a one-pixel reversal can grow the survivor by a whole
      // column and consume the space reserved for reopening its neighbour.
      const sibling = other(side)
      const stop = restore[sibling]
      const limit = stop ? Math.min(preferred[side], stop - CHAT_MIN - minimum[sibling]) : preferred[side]
      const growth = Math.min(room, Math.max(0, limit - panels[side]))
      panels[side] += growth
      room -= growth
    }
  }
  return { viewport, panels, restore }
}

export interface DividerResult {
  panels: PanelLayout
  action?: 'fold-left' | 'fold-right' | 'fullscreen'
}

/** The pointer can travel past a limit while the divider stays pinned. Using
 * total travel lets the user reverse out of the detent without a timer. */
export function dragDivider(fit: PanelFit, side: PanelSide, delta: number): DividerResult {
  const panels = { ...fit.panels }
  const requested = Math.round(panels[side] + delta)
  const budget = fit.viewport - CHAT_MIN
  if (requested <= minimum[side] - PANEL_SNAP_DISTANCE) {
    panels[side] = 0
    return { panels, action: side === 'left' ? 'fold-left' : 'fold-right' }
  }

  if (side === 'right') {
    const ceiling = budget - panels.left
    panels.right = clamp(requested, RIGHT_PANEL_MIN, ceiling)
    return { panels, action: requested >= ceiling + PANEL_SNAP_DISTANCE ? 'fullscreen' : undefined }
  }

  const limit = Math.min(LEFT_PANEL_MAX, budget)
  const ceiling = Math.min(limit, budget - (panels.right ? RIGHT_PANEL_MIN : 0))
  if (ceiling < limit && requested >= ceiling + PANEL_SNAP_DISTANCE) {
    return { panels: { left: Math.min(requested, limit), right: 0 }, action: 'fold-right' }
  }
  panels.left = clamp(requested, LEFT_PANEL_MIN, ceiling)
  panels.right = Math.min(panels.right, budget - panels.left)
  return { panels }
}
