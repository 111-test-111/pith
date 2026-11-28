import { lazy, Suspense, useMemo, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { X } from '@/lib/icons'
import { basename, formatBytes } from '@/lib/format'
import { useFileNavigation } from '@/lib/file-navigation'
import { resolveFromCwd } from '@/lib/tool-path'
import { useI18n } from '@/i18n'
import { AttachmentPreviewLoader } from './AttachmentPreviewLoader'
import { FileTypeIcon } from './FileTypeIcon'
import { LabelTooltip } from './LabelTooltip'
import { MiddleEllipsis } from './MiddleEllipsis'

const FileAttachmentPreview = lazy(() => import('./FileAttachmentPreview').then(module => ({ default: module.FileAttachmentPreview })))

export const ATTACHMENT_FACE = 'peer size-full min-w-0 scroll-mx-3 overflow-hidden rounded-item bg-composer-tile p-0 hover:bg-composer-tile focus-visible:ring-inset focus-visible:ring-offset-0'

export function AttachmentCard({ kind, label, tooltip, onRemove, children }: {
  kind: 'file' | 'image'
  label: string
  tooltip: string
  onRemove: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  return <LabelTooltip content={tooltip} wrap>
    <span data-attachment-card={kind === 'file' ? '' : undefined} className="composer-attachment group relative block size-(--composer-attachment-size)">
      {children}
      <Button variant="ghost" size="icon" aria-label={t('workspace.removeAttachment', { name: label })} onClick={onRemove}
        className="absolute -top-1.5 -right-1.5 z-10 size-5 scroll-mx-3 rounded-capsule
          bg-composer-attachment-remove text-foreground hover:bg-composer-attachment-remove hover:text-destructive focus-visible:ring-offset-0
          pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100
          focus-visible:pointer-events-auto focus-visible:opacity-100 peer-focus-visible:pointer-events-auto peer-focus-visible:opacity-100
          [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100 motion-safe:transition-[color,opacity]">
        <X aria-hidden="true" className="size-3" />
      </Button>
    </span>
  </LabelTooltip>
}

/** The cover previews local content. Opening the card uses normal file navigation. */
export function FileAttachmentCard({
  path,
  label,
  size,
  onRemove
}: {
  /** An older message can seed a path relative to its workspace. */
  path: string
  label: string
  size?: number
  onRemove: () => void
}) {
  const { t } = useI18n()
  const navigation = useFileNavigation()
  const absolute = resolveFromCwd(path, navigation.cwd)
  const name = basename(absolute)
  const request = useMemo(() => ({ cwd: navigation.cwd, path }), [navigation.cwd, path])
  return (
    <AttachmentCard kind="file" label={label} tooltip={size === undefined ? absolute : `${absolute} · ${formatBytes(size)}`} onRemove={onRemove}>
      <Button variant="secondary" data-attachment-frame="" aria-label={t('review.openFile', { name })}
        onClick={() => navigation.openPath(path)}
        className={`${ATTACHMENT_FACE} flex-col items-stretch gap-0 text-left`}>
        <Suspense fallback={<span className="block min-h-0 flex-1 bg-background/20"><AttachmentPreviewLoader /></span>}>
          <FileAttachmentPreview key={`${request.cwd}\0${path}`} request={request} />
        </Suspense>
        <span className="flex h-7 shrink-0 items-center gap-1.5 px-2 text-caption leading-ui-tight text-foreground">
          <FileTypeIcon path={path} variant="card" className="shrink-0" />
          <MiddleEllipsis name={name} className="flex" />
        </span>
      </Button>
    </AttachmentCard>
  )
}
