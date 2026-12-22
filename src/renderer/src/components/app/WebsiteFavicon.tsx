import { useState, type ReactNode } from 'react'
import { useFavicon } from '@/lib/hooks/use-favicon'
import { Globe2 } from '@/lib/icons'
import { cn } from '@/lib/utils'

/** Shared paint path for page-discovered and guest-reported artwork. */
export function FaviconImage({ src, mask, size, className, onError }: {
  src: string; mask?: boolean; size?: number; className?: string; onError?: () => void
}) {
  return mask ? (
    <span aria-hidden="true" data-favicon-mask className={className} style={{ maskImage: `url("${src}")` }} />
  ) : (
    <img src={src} alt="" aria-hidden="true" draggable={false} referrerPolicy="no-referrer"
      width={size} height={size} className={className} onError={onError} />
  )
}

export function WebsiteFavicon({ url, favicon, fallback, className }: {
  url?: string; favicon?: string; fallback?: ReactNode; className?: string
}) {
  const { ref, icon } = useFavicon(url, favicon)
  const [broken, setBroken] = useState<string>()
  return (
    <span ref={ref} aria-hidden="true" className={cn('grid size-4 shrink-0 place-items-center', className)}>
      {icon && icon.src !== broken ? (
        <FaviconImage {...icon} className="size-full rounded-detail object-contain" onError={() => setBroken(icon.src)} />
      ) : fallback ?? <Globe2 className="size-4 text-muted-foreground/70" />}
    </span>
  )
}
