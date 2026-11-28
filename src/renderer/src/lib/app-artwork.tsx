// App-owned artwork for meanings the icon packs do not draw. Everywhere else
// the adapter binds a real pack export; this file exists only for the gaps.
// Square-side drawings keep the Remix family's filled-outline contract: one
// 24-grid, `fill: currentColor`, no stroke. Squircle-side stroke drawings use
// the native 24-grid and weight; filled artwork retains its upstream canvas.
import type { ReactElement, SVGProps } from 'react'
import { UI_ICON_STROKE } from './icon-metrics'

/** Mirrors the Remix pack's prop surface without importing the pack here (the
 * icon adapter is the only module allowed to touch `@remixicon/react`). */
type AppArtworkProps = Pick<
  SVGProps<SVGSVGElement>,
  Exclude<keyof SVGProps<SVGSVGElement>, 'color' | 'size' | 'width' | 'height' | 'fill' | 'viewBox'>
> & {
  color?: string
  size?: number | string
  children?: never
}

/** One app-owned drawing, bound through `GLYPHS` like any pack export. */
export type AppArtworkComponent = (props: AppArtworkProps) => ReactElement

// Pi's original paths share one fill. Keeping them in one path avoids a seam
// where the first two shapes meet at small sizes.
const piMarkPath = [
  'M165.29 165.29H517.36V400H400V282.65H165.29Z',
  'M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z',
  'M517.36 400H634.72V634.72H517.36Z'
].join(' ')

export function PiMarkArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="100 100 600 600"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <path d={piMarkPath} />
    </svg>
  )
}

// Square rendering of LinkBackward's arrow head and curved tail, with a
// filled outline and angular corners on the native 24 grid.
const restoreSquareArrow = 'M10.75 4.25V9.5H11.25C17.25 9.5 21.5 14 21.5 19.75V22.5L19.7 20.5C17.5 17.75 14.75 16 10.75 16V21.25L2 12.75Z M8.75 8.9L4.85 12.75L8.75 16.6V14H10.75C14.45 14 17.27 15.15 19.27 17.55C18.1 13.9 14.9 11.5 11.25 11.5H8.75Z'

export function restoreSquareArtwork(badge?: ReactElement): AppArtworkComponent {
  // The bare arrow needs an upward adjustment to center its visual weight.
  const arrowTransform = badge ? undefined : 'translate(0 -1.5)'
  return function RestoreSquareArtwork({ size = 24, color, ...props }) {
    return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} color={color} fill={color ?? 'currentColor'} {...props}>
      <path d={restoreSquareArrow} fillRule="evenodd" transform={arrowTransform} />
      {badge ? <g aria-hidden="true">{badge}</g> : null}
    </svg>
  }
}

/** Diff: a plus above a minus — the same change mark the squircle style's
 * Hugeicons `DiffIcon` draws, redrawn as filled bars so the square style keeps
 * its filled-outline family. Bars are 2 units thick, matching Remix Line's
 * drawn weight (its inner rules are 2-unit rects). Used by `Diff` and `FileDiff`. */
export function DiffArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <rect x="11" y="3" width="2" height="14" rx="1" />
      <rect x="5" y="9" width="14" height="2" rx="1" />
      <rect x="5" y="20" width="14" height="2" rx="1" />
    </svg>
  )
}

/** A change comparison: rose for the original, emerald for the revised file. */
function diffLayoutArtwork(sideBySide: boolean, rounded: boolean): AppArtworkComponent {
  return function DiffLayoutArtwork({ size = 24, color, ...props }) {
    const width = sideBySide ? 5.5 : 14
    const height = sideBySide ? 11 : 4.5
    const rx = rounded ? 1.1 : undefined
    return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} fill={rounded ? 'none' : color ?? 'currentColor'} {...props}>
      {rounded
        ? <rect x="2.75" y="3.75" width="18.5" height="16.5" rx="3" fill="none" stroke={color ?? 'currentColor'} strokeWidth={UI_ICON_STROKE} />
        : <path fillRule="evenodd" d="M2 3H22V21H2ZM4 5H20V19H4Z" />}
      <rect x="5" y="6.5" width={width} height={height} rx={rx} fill="var(--color-rose-400)" />
      <rect x={sideBySide ? 13.5 : 5} y={sideBySide ? 6.5 : 13} width={width} height={height} rx={rx} fill="var(--color-emerald-400)" />
    </svg>
  }
}

export const DiffStackedSquareArtwork = /* @__PURE__ */ diffLayoutArtwork(false, false)
export const DiffStackedRoundedArtwork = /* @__PURE__ */ diffLayoutArtwork(false, true)
export const DiffSideBySideSquareArtwork = /* @__PURE__ */ diffLayoutArtwork(true, false)
export const DiffSideBySideRoundedArtwork = /* @__PURE__ */ diffLayoutArtwork(true, true)

/** Modified-file mark with the same 18-unit frame and weight as the add box. */
export function SquareDotArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <path fillRule="evenodd" d="M3 3H21V21H3ZM5 5H19V19H5Z" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  )
}

/** MCP: the plug mark shared by the settings tab and the empty server roster.
 * Redrawn on the square family's 24 grid by scaling the supplied 32-grid path
 * uniformly. The path is filled; a 0.2-unit stroke on that 32 grid adds the
 * 0.15-unit outline weight that matches Remix Line's 2-unit rules at 24px. */
export function McpSquareArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <g transform="scale(0.75)">
        <path
          d="M29 8.75h-4.757l0.017-6.747c0-0.001 0-0.002 0-0.003 0-0.689-0.557-1.248-1.246-1.25h-0.004c0 0 0 0 0 0-0.689 0-1.248 0.558-1.25 1.247v0l-0.017 6.753h-11.454l0.050-6.73c0-0.003 0-0.006 0-0.009 0-0.687-0.554-1.245-1.24-1.25h-0.010c-0 0-0 0-0 0-0.687 0-1.244 0.554-1.25 1.24v0l-0.050 6.75h-4.789c-0.69 0-1.25 0.56-1.25 1.25s0.56 1.25 1.25 1.25v0h1.826c0 0.001 0 0.002 0 0.004 0 4.009 1.229 7.73 3.331 10.809l-0.043-0.066c1.54 2.177 3.876 3.702 6.577 4.153l0.059 0.008v3.843c0 0.69 0.56 1.25 1.25 1.25s1.25-0.56 1.25-1.25v0-3.846c2.748-0.461 5.076-1.979 6.592-4.113l0.021-0.031c2.070-3.015 3.307-6.743 3.31-10.759v-0.001h1.827c0.69 0 1.25-0.56 1.25-1.25s-0.56-1.25-1.25-1.25v0zM15.993 23.75h-0.005c-2.442-0.086-4.573-1.344-5.857-3.226l-0.016-0.026c-1.75-2.597-2.793-5.797-2.793-9.24 0-0.003 0-0.006 0-0.008v0h17.389c-0.388 8.57-4.694 12.5-8.718 12.5z"
          stroke={color ?? 'currentColor'}
          strokeWidth={0.2}
        />
      </g>
    </svg>
  )
}

/** Pin: Phosphor's PushPin, the mark a pinned session, a pinned picture-in-
 * picture window and the always-on-top titlebar control share. Path data is
 * vendored verbatim from `@phosphor-icons/react` 2.1.10 (MIT, see
 * public/licenses/phosphor-icons.txt) on its native 256 grid: filled geometry,
 * no stroke, and no rescaling that would redraw the shipped shape. */
export function PinArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <path d="M216,168h-9.29L185.54,48H192a8,8,0,0,0,0-16H64a8,8,0,0,0,0,16h6.46L49.29,168H40a8,8,0,0,0,0,16h80v56a8,8,0,0,0,16,0V184h80a8,8,0,0,0,0-16ZM86.71,48h82.58l21.17,120H65.54Z" />
    </svg>
  )
}

/** PinOff: Phosphor's PushPinSlash, the same pin with the slash that reads as
 * "not pinned". Vendored from the same release and canvas as `PinArtwork`. */
export function PinOffArtwork({ size = 24, color, ...props }: AppArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill={color ?? 'currentColor'}
      {...props}
    >
      <path d="M83.25,40a8,8,0,0,1,8-8H192a8,8,0,0,1,0,16h-6.46l18.75,106.3a8,8,0,0,1-6.48,9.26,7.52,7.52,0,0,1-1.4.13,8,8,0,0,1-7.87-6.61L169.29,48h-78A8,8,0,0,1,83.25,40ZM213.38,221.92a8,8,0,0,1-11.3-.54L168.1,184H136v56a8,8,0,0,1-16,0V184H40a8,8,0,0,1,0-16h9.29L66.24,72,42.08,45.38A8,8,0,1,1,53.92,34.62l160,176A8,8,0,0,1,213.38,221.92ZM153.55,168,79.84,86.92,65.54,168Z" />
    </svg>
  )
}
