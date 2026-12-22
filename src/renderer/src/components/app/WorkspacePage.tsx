import type { ReactNode } from 'react'
import { motion, useIsPresent, useReducedMotion, type HTMLMotionProps } from 'motion/react'
import { EASE_OUT } from '@/lib/ease'
import { cn } from '@/lib/utils'

/** Keep the titlebar stationary. Electron computes its native drag exclusions
 * during layout and cannot track the back button through a page transform. */
export function WorkspacePage({ children, ...props }: Omit<HTMLMotionProps<'div'>, 'children'> & { children: ReactNode }) {
  const reduce = useReducedMotion()
  const present = useIsPresent()

  return (
    <motion.div
      {...props}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
      className={cn('window-page absolute inset-0 flex flex-col bg-background', present ? 'z-40' : 'pointer-events-none z-30')}
      inert={!present}
      data-shortcut-layer
    >
      {children}
    </motion.div>
  )
}
