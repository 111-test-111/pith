import { memo } from 'react'
import { fileIconArtwork } from '@/lib/file-icons'
import { FILE_ICON_SIZE } from '@/lib/icon-metrics'

/** File trees, tabs and cards share the same offline artwork lookup. */
export const FileTypeIcon = memo(function FileTypeIcon({ path, variant = 'tree', className }: {
  path: string
  variant?: keyof typeof FILE_ICON_SIZE
  className?: string
}) {
  const { family, src } = fileIconArtwork(path)
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      width={FILE_ICON_SIZE[variant]}
      height={FILE_ICON_SIZE[variant]}
      className={className}
      data-file-icon={path}
      data-file-icon-kind={variant}
      data-file-icon-family={family}
    />
  )
})
