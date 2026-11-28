import { useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import type { ComposerFileAttachment, ComposerImageAttachment } from '@/lib/attachments'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { useWheelScroll } from '@/lib/hooks/use-wheel-scroll'
import { ATTACHMENT_FACE, AttachmentCard, FileAttachmentCard } from './FileAttachmentCard'
import { FileTypeIcon } from './FileTypeIcon'
import { ImagePreviewGroup, useImagePreviewTrigger } from './ImagePreview'

function ImageAttachmentCard({ attachment, onRemove }: { attachment: ComposerImageAttachment; onRemove: () => void }) {
  const { t } = useI18n()
  const { name, dataUrl } = attachment
  const { ref, open } = useImagePreviewTrigger({ src: dataUrl, label: name })
  const [failed, setFailed] = useState(false)
  return <AttachmentCard kind="image" label={name} tooltip={name} onRemove={onRemove}>
    <Button ref={ref} variant="secondary" data-attachment-image="" aria-label={t('imagePreview.open', { name })}
      onClick={open} className={`${ATTACHMENT_FACE} cursor-zoom-in`}>
      {failed ? <FileTypeIcon path={name} variant="card" /> : <img src={dataUrl} alt={name} draggable={false} decoding="async" loading="lazy"
        onError={() => setFailed(true)} className="size-full object-contain" />}
    </Button>
  </AttachmentCard>
}

export function ComposerAttachments({ images, files, onRemoveImage, onRemoveFile }: {
  images: readonly ComposerImageAttachment[]
  files: readonly ComposerFileAttachment[]
  onRemoveImage: (id: string) => void
  onRemoveFile: (id: string) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const { maskImage } = useScrollFade(viewport, { axis: 'horizontal' })
  useWheelScroll(viewport)
  return <div ref={viewport} data-composer-attachments="" className="w-full min-w-0 overflow-x-auto p-1 pt-2.5 pr-2.5"
    style={{ maskImage }}>
    <div className="flex w-max gap-3">
      <ImagePreviewGroup>
        {images.map(attachment => <ImageAttachmentCard key={attachment.id} attachment={attachment}
          onRemove={() => onRemoveImage(attachment.id)} />)}
        {files.map(attachment => <FileAttachmentCard key={attachment.id} path={attachment.path} label={attachment.relPath}
          size={attachment.size} onRemove={() => onRemoveFile(attachment.id)} />)}
      </ImagePreviewGroup>
    </div>
  </div>
}
