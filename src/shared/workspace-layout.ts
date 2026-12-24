export const CHAT_MIN = 560
export const LEFT_PANEL_MIN = 180
export const RIGHT_PANEL_MIN = 260
export const WINDOW_MIN_WIDTH = CHAT_MIN
export const PANEL_SNAP_DISTANCE = 24

export type PanelSide = 'left' | 'right'

/** Insets in CSS pixels. A folded or overlay panel takes no space. */
export interface PanelLayout {
  left: number
  right: number
}

export function compressionTarget(panels: PanelLayout, edge: PanelSide): PanelSide {
  const opposite = edge === 'left' ? 'right' : 'left'
  return panels[opposite] ? opposite : edge
}

/** Native resize and the renderer must agree on which edge has hit its stop. */
export function windowResizeStop(panels: PanelLayout, edge: PanelSide): number {
  const side = compressionTarget(panels, edge)
  if (!panels[side]) return WINDOW_MIN_WIDTH
  return WINDOW_MIN_WIDTH + (side === 'left' ? LEFT_PANEL_MIN + panels.right : RIGHT_PANEL_MIN + panels.left)
}

export interface WindowResizeDTO {
  width: number
  edge: PanelSide
  /** Sent on initial subscription and native fullscreen transitions only. */
  fullscreen?: boolean
}

/** Compare both edges, including the moving origin of a left/corner resize.
 * A symmetric/programmatic change with no clear anchor favours the right edge. */
export function resizeEdge(before: { x: number; width: number }, after: { x: number; width: number }): PanelSide {
  const dx = after.x - before.x
  return Math.abs(dx) > Math.abs(dx + after.width - before.width) ? 'left' : 'right'
}
