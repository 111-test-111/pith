import { useEffect, useRef, useState, type ReactNode } from 'react'
import { drawAttachmentOffice, drawAttachmentPdf, drawAttachmentVideo, readAttachmentArchive, readAttachmentTable, withAttachmentMedia } from '@/lib/attachment-preview'
import { formatElapsed } from '@/lib/format'
import { useOfficeThumbnail } from '@/lib/hooks/use-office-thumbnail'
import { FileText, MusicNote, Play } from '@/lib/icons'
import { useOfficePreviewEnabled } from '@/lib/office-preview-setting'
import { cn } from '@/lib/utils'
import { mediaUrl } from '../../../../shared/media'
import { OFFICE_PREVIEW_TIMEOUT_MS } from '../../../../shared/office-preview'
import { hasNativeAttachmentThumbnail, isOfficePresentationPath, previewKindOf, readsAsText, type PreviewKind } from '../../../../shared/preview'
import type { AttachmentPreviewDTO, FileBrowserRequest } from '../../../../shared/types'
import { AttachmentPreviewLoader } from './AttachmentPreviewLoader'
import { MiddleEllipsis } from './MiddleEllipsis'

const PREVIEW_TIMEOUT_MS = 8000
const drawCover = { pdf: drawAttachmentPdf, video: drawAttachmentVideo }

type Cover = AttachmentPreviewDTO | { type: 'table'; rows: string[][] } | { type: 'archive'; names: string[] }
  | { type: 'photo'; src: string } | { type: 'audio'; duration: number }

async function readCover(request: FileBrowserRequest, kind: PreviewKind, signal: AbortSignal): Promise<Cover | null> {
  if (kind === 'image') return { type: 'photo', src: mediaUrl(await window.pi.resolveFilePath(request)) }
  if (kind === 'audio') {
    const duration = await withAttachmentMedia('audio', request, signal, audio => audio.duration)
    return duration === undefined || !Number.isFinite(duration) ? null : { type: 'audio', duration }
  }
  if (kind === 'table' || kind === 'spreadsheet') {
    const rows = await readAttachmentTable(request, signal)
    return rows.length ? { type: 'table', rows } : null
  }
  if (kind === 'archive') {
    const names = await readAttachmentArchive(request, signal)
    return names.length ? { type: 'archive', names } : null
  }
  if (readsAsText(kind) || hasNativeAttachmentThumbnail(request.path)) return window.pi.readAttachmentPreview(request)
  return null
}

function PictureCover({ src, document, visible, fallback }: {
  src: string; document: boolean; visible: boolean | undefined; fallback: ReactNode
}) {
  const [ready, setReady] = useState<boolean>()
  useEffect(() => {
    if (ready !== undefined) return
    const timer = setTimeout(() => setReady(false), PREVIEW_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [ready])

  if (ready === false) return fallback
  return <>
    <img src={src} alt="" draggable={false} hidden={!ready}
      onLoad={() => setReady(true)} onError={() => setReady(false)}
      data-attachment-preview={document ? 'document' : 'image'}
      className={document ? 'block w-full object-top' : 'size-full object-contain'} />
    {!ready && visible !== false ? <AttachmentPreviewLoader /> : null}
  </>
}

function CanvasCover({ request, kind, visible, fallback }: {
  request: FileBrowserRequest; kind: keyof typeof drawCover | 'office'; visible: boolean | undefined; fallback: ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const thumbnailImage = useRef<HTMLImageElement>(null)
  const [ready, setReady] = useState<boolean>()
  const isPresentation = kind === 'office' && isOfficePresentationPath(request.path)
  const coverSizing = isPresentation ? 'size-full object-cover object-center'
    : kind === 'video' ? 'size-full object-contain' : 'w-full'
  const thumbnail = useOfficeThumbnail(kind === 'office' ? request : undefined, !!visible && !ready)
  // Once the card has its thumbnail, finish warming the PDF across scrolls.
  const shouldPrepare = !!visible || !!thumbnail
  useEffect(() => {
    if (!shouldPrepare || ready !== undefined || !canvas.current) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort()
      setReady(false)
    }, kind === 'office' ? OFFICE_PREVIEW_TIMEOUT_MS : PREVIEW_TIMEOUT_MS)
    const draw = kind === 'office'
      ? drawAttachmentOffice(canvas.current, request, controller.signal, () => !!thumbnailImage.current?.naturalWidth, isPresentation)
      : drawCover[kind](canvas.current, request, controller.signal)
    void draw.then(painted => {
      if (!controller.signal.aborted) setReady(Boolean(painted))
    }).catch(() => { if (!controller.signal.aborted) setReady(false) }).finally(() => clearTimeout(timer))
    return () => { clearTimeout(timer); controller.abort() }
  }, [kind, request, ready, shouldPrepare, isPresentation])

  const placeholder = ready === undefined && visible !== false ? <AttachmentPreviewLoader /> : fallback
  return <>
    <canvas ref={canvas} hidden={!ready} data-attachment-preview={kind} className={coverSizing} />
    {ready && kind === 'video' ? <span className="absolute inset-0 grid place-items-center">
      <span className="grid size-7 place-items-center rounded-icon bg-black/65 text-white">
        <Play aria-hidden className="size-3.5" />
      </span>
    </span> : null}
    {ready ? null : thumbnail
      ? <img ref={thumbnailImage} data-attachment-preview="office" src={thumbnail} alt="" draggable={false} className={`block ${coverSizing}`} />
      : placeholder}
  </>
}

function ContentCover({ request, kind, visible, fallback }: {
  request: FileBrowserRequest; kind: PreviewKind; visible: boolean | undefined; fallback: ReactNode
}) {
  const [cover, setCover] = useState<Cover | null>()
  useEffect(() => {
    if (!visible || cover !== undefined) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort()
      setCover(null)
    }, PREVIEW_TIMEOUT_MS)
    void readCover(request, kind, controller.signal).then(result => {
      if (!controller.signal.aborted) setCover(result)
    }).catch(() => { if (!controller.signal.aborted) setCover(null) }).finally(() => clearTimeout(timer))
    return () => { clearTimeout(timer); controller.abort() }
  }, [request, kind, cover, visible])

  switch (cover?.type) {
    case 'text':
      return <span className="block h-full px-2.5 pt-2">
        <span data-attachment-preview="text" className="block max-h-[round(down,100%,1lh)] overflow-clip font-mono text-micro leading-ui-tight whitespace-pre-wrap text-foreground/80 [overflow-wrap:anywhere]">
          {cover.text.replace(/^(?:[\t ]*\r?\n)+/, '').trimEnd()}
        </span>
      </span>
    case 'photo':
    case 'image':
      return <PictureCover src={cover.src} document={cover.type === 'image' && kind !== 'unplayable'} visible={visible} fallback={fallback} />
    case 'table': {
      const columns = Math.min(3, Math.max(1, ...cover.rows.map(row => row.length)))
      return <span data-attachment-preview="table" className="block h-full overflow-hidden p-1.5 text-micro leading-ui-tight text-foreground/85">
        {cover.rows.map((row, index) => <span key={index} className="grid gap-px bg-border/60"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }, (_, column) => <span key={column}
            className={cn('min-w-0 truncate bg-background px-1 py-0.5', index === 0 && 'bg-accent font-medium')}>
            {row[column] || '\u00a0'}
          </span>)}
        </span>)}
      </span>
    }
    case 'archive':
      return <span data-attachment-preview="archive" className="flex h-full flex-col gap-1 overflow-hidden px-2.5 py-2 text-micro leading-ui-tight text-foreground/80">
        {cover.names.map((name, index) => <MiddleEllipsis key={index} name={name} className="shrink-0" />)}
      </span>
    case 'audio':
      return <span data-attachment-preview="audio" className="grid size-full content-center justify-items-center gap-1 text-muted-foreground">
        <MusicNote className="size-6" />
        <span className="text-caption tabular-nums">{formatElapsed(cover.duration)}</span>
      </span>
    default:
      return cover === undefined && visible !== false ? <AttachmentPreviewLoader /> : fallback
  }
}

function OfficeCover(props: Omit<Parameters<typeof CanvasCover>[0], 'kind'>) {
  return useOfficePreviewEnabled() === true ? <CanvasCover {...props} kind="office" /> : props.fallback
}

export function FileAttachmentPreview({ request }: { request: FileBrowserRequest }) {
  const preview = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState<boolean>()
  useEffect(() => {
    if (!preview.current) return
    // Defer reads outside the scrollport. Completed covers stay with the draft.
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.1), { threshold: 0.1 })
    observer.observe(preview.current)
    return () => observer.disconnect()
  }, [])

  const kind = previewKindOf(request.path)
  const fallback = <span data-attachment-preview="icon" className="grid size-full place-items-center">
    <span className="grid size-10 place-items-center rounded-icon bg-background/70 text-muted-foreground">
      <FileText className="size-5" />
    </span>
  </span>
  const content = kind === 'pdf' || kind === 'video'
    ? <CanvasCover request={request} kind={kind} visible={visible} fallback={fallback} />
    : kind === 'office' ? <OfficeCover request={request} visible={visible} fallback={fallback} />
      : <ContentCover request={request} kind={kind} visible={visible} fallback={fallback} />
  return <span ref={preview} aria-hidden="true" className="relative block min-h-0 flex-1 overflow-hidden bg-background/20">
    {content}
  </span>
}
