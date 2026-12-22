import { forwardRef, type ReactNode } from 'react'
import { motion, type SVGMotionProps } from 'motion/react'
import { UI_ICON_SIZE } from './icon-metrics'
import { animatedGlyph, outlineStyle, type AnimatedGlyph } from './icons'

const MOTION_TAGS = {
  path: motion.path,
  circle: motion.circle
} as const

type DrawProps = Pick<SVGMotionProps<SVGPathElement>, 'initial' | 'animate' | 'transition'>

export const AnimatedIcon = forwardRef<SVGSVGElement, Omit<SVGMotionProps<SVGSVGElement>, 'children'> & {
  icon: AnimatedGlyph
  draw?: DrawProps
  children?: ReactNode
}>(({ icon, draw, children, ...props }, ref) => {
  const glyph = animatedGlyph(icon)
  const filled = glyph.family === 'remix'
  const strokeWidth = filled ? undefined : props.strokeWidth ?? glyph.strokeWidth
  const reveal = (value: DrawProps['initial'] | DrawProps['animate']) =>
    value && typeof value === 'object' && 'pathLength' in value
      ? { opacity: value.pathLength }
      : undefined
  // The nested native SVG fits the common 24-unit animation canvas without
  // rewriting paths; inline sizing prevents ancestor SVG utilities resizing it.
  return (
    <motion.svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={UI_ICON_SIZE.normal}
      height={UI_ICON_SIZE.normal}
      viewBox="0 0 24 24"
      {...outlineStyle}
      aria-hidden="true"
      focusable="false"
      data-app-icon={icon}
      data-icon-family={glyph.family}
      {...props}
      fill={filled ? 'currentColor' : props.fill ?? 'none'}
      stroke={filled ? 'none' : props.stroke ?? 'currentColor'}
      strokeWidth={strokeWidth}
    >
      {/* Filled Remix outlines reveal together. Stroke icons draw along the
          same centerlines as their static counterparts. */}
      {filled ? (
        <motion.g initial={reveal(draw?.initial)} animate={reveal(draw?.animate)} transition={draw?.transition}>
          <glyph.Glyph size={24} style={{ width: '100%', height: '100%' }} aria-hidden="true" focusable="false" stroke="none" />
        </motion.g>
      ) : glyph.paths.map(([tag, { key, ...attributes }], index) => {
        const Tag = MOTION_TAGS[tag as keyof typeof MOTION_TAGS]
        const width = glyph.family === 'dsh' && typeof strokeWidth === 'number'
          ? Number(attributes.strokeWidth) * strokeWidth / glyph.strokeWidth : strokeWidth
        return <Tag key={key ?? index} {...attributes} {...draw} strokeWidth={width} />
      })}
      {children}
    </motion.svg>
  )
})
AnimatedIcon.displayName = 'AnimatedIcon'
