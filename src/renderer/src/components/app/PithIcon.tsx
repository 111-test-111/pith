import appIcon from '../../../../../resources/icons/256x256.png'
import squareIcon from '../../../../../resources/pith-square.svg'
import markIcon from '../../../../../resources/pith-mark.svg'
import { cn } from '@/lib/utils'

/** Decorative brand artwork; the adjacent translated text supplies its name.
 *
 * The default uses the same app artwork as the Dock. The background-free
 * `mark` inherits currentColor through an alpha mask. */
export function PithIcon({
  className,
  variant = 'rounded'
}: {
  className?: string
  variant?: 'rounded' | 'square' | 'mark'
}) {
  if (variant === 'mark') {
    return (
      <span
        aria-hidden="true"
        className={cn('inline-block shrink-0 bg-current', className)}
        style={{
          maskImage: `url("${markIcon}")`,
          maskMode: 'alpha',
          maskSize: 'contain',
          maskRepeat: 'no-repeat',
          maskPosition: 'center'
        }}
      />
    )
  }

  return (
    <img
      src={variant === 'square' ? squareIcon : appIcon}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn('shrink-0', className)}
    />
  )
}
