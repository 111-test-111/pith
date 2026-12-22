import { type Variants } from 'motion/react'
import { useMemo } from 'react'
import { EASE_OUT } from './ease'
import { useReduceMotion, useSystemReducedMotion } from './reduce-motion'

export type OverlayPlacement = 'top' | 'right' | 'bottom' | 'left' | 'center' | 'backdrop'

export const OVERLAY_ENTER = { duration: 0.18, ease: EASE_OUT } as const
export const OVERLAY_EXIT = { duration: 0.12, ease: EASE_OUT } as const
const SIDEBAR_ENTER = { duration: 0.34, ease: 'easeOut' } as const
const FADE_ENTER = { duration: 0.22, ease: EASE_OUT } as const
const FADE_EXIT = { duration: 0.16, ease: 'easeOut' } as const

const ORIGIN: Record<OverlayPlacement, string> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
  center: 'center',
  backdrop: 'center'
}

/**
 * Floating surfaces arrive as one piece, with a faster exit. Backdrops keep
 * the standard timing and fade in place. The fade preset gives a stationary
 * panel's entrance and exit more time while its text stays at its resting size.
 */
export function useOverlayMotion(placement: OverlayPlacement = 'center', instant = false, effect: 'scale' | 'fade' | 'sidebar' = 'scale') {
  const systemReduced = useSystemReducedMotion()
  const appReduced = useReduceMotion()
  const still = instant || systemReduced || appReduced

  return useMemo(() => {
    const fade = effect !== 'scale'
    const enter = effect === 'sidebar' ? SIDEBAR_ENTER : fade ? FADE_ENTER : OVERLAY_ENTER
    const exit = fade ? FADE_EXIT : OVERLAY_EXIT
    const closedScale = fade || placement === 'backdrop' ? 1 : 0.98
    const variants = {
      closed: {
        // Single-frame targets replace an active tween when reduced motion
        // turns on. Updating only its duration leaves an unchanged target's
        // existing animation running in Motion.
        opacity: still ? [0] : 0,
        scale: still ? [1] : closedScale,
        x: 0,
        y: 0,
        transition: still ? { duration: 0 } : exit
      },
      open: {
        opacity: still ? [1] : 1,
        scale: still ? [1] : 1,
        x: 0,
        y: 0,
        transition: still ? { duration: 0 } : enter
      }
    } satisfies Variants
    return {
      variants,
      initial: still ? false as const : 'closed' as const,
      animate: 'open' as const,
      exit: 'closed' as const,
      style: { transformOrigin: ORIGIN[placement] },
      transition: still ? { duration: 0 } : enter
    }
  }, [placement, still, effect])
}
