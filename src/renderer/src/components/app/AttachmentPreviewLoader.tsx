import { LoaderCircle } from '@/lib/icons'

export function AttachmentPreviewLoader() {
  return <span aria-hidden="true" data-attachment-preview="loading" className="grid size-full place-items-center text-muted-foreground">
    <LoaderCircle className="size-4 motion-safe:animate-spin" />
  </span>
}
