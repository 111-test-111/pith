import { useState } from 'react'
import { ImageGeneration, type ImageGenerationStatus } from '@/components/agents/image-generation'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { basename } from '@/lib/format'
import { IMAGE_MAX_COUNT, parseImageToolResult } from '../../../../shared/image'
import type { GeneratedImageFile } from '../../../../shared/image'
import type { ImageReplayRecord } from '../../../../shared/image-replay'
import { mediaUrl } from '../../../../shared/media'
import { ChevronLeft, ChevronRight, RotateCcw, Square } from '@/lib/icons'
import type { ImageContent, ToolCallContent, ToolResultMsg } from '../../../../shared/types'
import type { ToolRun } from '@/state/pi-store'
import { ImagePreviewGroup, PreviewThumb } from './ImagePreview'
import { generationPreviewImages } from '@/lib/image-preview-images'
import { LabelTooltip } from './LabelTooltip'

const MAX_DIAGNOSTIC_LENGTH = 1000

function diagnosticText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length > MAX_DIAGNOSTIC_LENGTH) return text.slice(0, MAX_DIAGNOSTIC_LENGTH - 1).trimEnd() + '…'
  return text || undefined
}

function failedContentText(content: unknown): string | undefined {
  if (!Array.isArray(content)) return undefined
  for (const part of content) {
    if (part?.type !== 'text') continue
    const text = diagnosticText(part.text)
    if (text) return text
  }
}

/** Images share the beUI generation surface, with no prompt or receipt details. */
export function ImageGenerationResult({ call, result, run, images, initialFailure, savedFiles = false, replays, onRetry, onCancel, retryDisabled = false, groupedPreview = true }: {
  call: ToolCallContent
  result?: ToolResultMsg
  run?: ToolRun
  images: ImageContent[]
  /** Only the tool transcript reports an initial call failure; delivery may
   * still contain successful files from that call. */
  initialFailure?: 'notRun' | 'error'
  savedFiles?: boolean
  replays?: ReadonlyMap<string, readonly ImageReplayRecord[]>
  onRetry?: (file: GeneratedImageFile, restoreId: string | null) => void
  onCancel?: (replay: ImageReplayRecord) => void
  retryDisabled?: boolean
  /** A delivery section supplies its complete collection across generations. */
  groupedPreview?: boolean
}) {
  const { t } = useI18n()
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const [versions, setVersions] = useState<Record<string, { id: string | null; latestId: string | null }>>({})
  const details = parseImageToolResult(result ? result.details : run?.partial?.details)
  const active = !result && (!run || run.status === 'running')
  const status: ImageGenerationStatus = active ? (run?.startedAt ? 'generating' : 'queued') : 'complete'
  const diagnostic = initialFailure === 'notRun' ? t('tool.notRun') : initialFailure === 'error'
    ? diagnosticText(details?.error) ?? failedContentText(result ? result.content : run?.partial?.content) ?? t('imageGeneration.error')
    : undefined
  const args = call.arguments ?? {}
  const requestedRatio = typeof args.aspect_ratio === 'string' && /^\d+:\d+$/.test(args.aspect_ratio)
    ? args.aspect_ratio.replace(':', ' / ') : '1 / 1'
  const files = details?.files ?? []
  const requestedCount = typeof args.n === 'number' && Number.isInteger(args.n) && args.n >= 1 && args.n <= IMAGE_MAX_COUNT
    ? args.n : 1
  const count = Math.max(files.length, images.length, active ? requestedCount : initialFailure ? 0 : 1)
  const tiles = Array.from({ length: count }, (_, index) => {
    const original = files[index]
    const history = original && replays?.get(original.path) || []
    const latest = history.at(-1)
    const latestId = latest?.id ?? null
    const cursor = original && versions[original.path]
    const rememberedIndex = cursor?.id ? history.findIndex(item => item.id === cursor.id) : -1
    const remembered = cursor && cursor.latestId === latestId
      ? cursor.id === null ? 0 : rememberedIndex < 0 ? -1 : rememberedIndex + 1 : -1
    const versionIndex = remembered >= 0 ? remembered : history.length
    const replay = history[versionIndex - 1]
    const runningReplay = latest?.status === 'queued' || latest?.status === 'generating' ? latest : undefined
    const replayActive = replay?.status === 'queued' || replay?.status === 'generating'
    const file = replay ? replay.cancelled ? replay.previousResult?.files[0] ?? original
      : replay.status === 'complete' ? replay.result?.files[0] : undefined : original
    const ratioFile = file ?? replay?.previousResult?.files[0] ?? original
    const image = replay ? undefined : images[index]
    const src = savedFiles && file ? mediaUrl(file.path) : image ? `data:${image.mimeType};base64,${image.data}` : undefined
    const tileStatus: ImageGenerationStatus = replay ? replayActive ? replay.status : file ? 'complete' : 'error'
      : file || image ? 'complete' : status
    const replayError = replay && !replay.cancelled && !replayActive && tileStatus === 'error'
      ? replay.interrupted ? t('imageGeneration.retryInterrupted') : replay.error ?? replay.result?.error ?? t('imageGeneration.error') : undefined
    // An empty floating wrapper paints a stray dot at the image corner.
    const hasActions = history.length > 0
      || Boolean(onRetry && original && !runningReplay)
      || Boolean(onCancel && runningReplay && !runningReplay.id.startsWith('pending:'))
    return { original, replay, file, src, ratioFile, replayError, history, versionIndex, latestId, runningReplay, hasActions, status: tileStatus,
      label: file ? basename(file.path) : t('chat.imageAlt', { index: index + 1 }) }
  })
  const selectVersion = (index: number, next: number) => {
    const tile = tiles[index]
    if (!tile?.original || next < 0 || next > tile.history.length) return
    setVersions(previous => ({ ...previous, [tile.original!.path]: { id: tile.history[next - 1]?.id ?? null, latestId: tile.latestId } }))
  }
  const gallery = count > 0 ? (
    <div data-image-result className="flex min-w-0 max-w-full flex-wrap items-start gap-x-4 gap-y-2">
      {tiles.map((tile, index) => (
        <div key={tile.original?.path ?? index} data-image-tile data-image-file={tile.file?.path}
          data-image-version={tile.replay?.id ?? 'original'} data-image-history-count={tile.history.length + 1}
          className="group/generated-image relative w-52 min-w-0 max-w-full">
          <ImageGeneration layout="vertical" size="fluid" status={tile.status} showStatus={false}
            statusText={t(`imageGeneration.${tile.status}`)} label={tile.label}
            aspectRatio={tile.ratioFile?.width && tile.ratioFile.height ? `${tile.ratioFile.width} / ${tile.ratioFile.height}` : requestedRatio}
            resolution="" mediaClassName="[&_img]:object-contain">
            {tile.src && !failed.has(tile.src) ? (
              <div className="size-full">
                <PreviewThumb src={tile.src} alt={tile.label} path={tile.file?.path} className="size-full rounded-item" imageClassName="object-contain"
                  onError={() => setFailed(previous => new Set(previous).add(tile.src!))} />
              </div>
            ) : !active && tile.status === 'complete' ? (
              <div className="flex items-center justify-center p-4 text-center text-xs text-muted-foreground">{t('imageGeneration.previewUnavailable')}</div>
            ) : null}
          </ImageGeneration>
          {tile.replayError ? <div data-image-retry-error role="alert" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-item p-4 text-center text-xs text-destructive">
            <div className="min-w-0 space-y-1">
              <p>{t('imageGeneration.error')}</p>
              {tile.replayError !== t('imageGeneration.error') ? <p className="line-clamp-3 break-words">{tile.replayError}</p> : null}
            </div>
          </div> : null}
          {tile.hasActions ? <div data-image-actions className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 text-foreground opacity-0 group-hover/generated-image:pointer-events-auto group-hover/generated-image:opacity-100 group-focus-within/generated-image:pointer-events-auto group-focus-within/generated-image:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
            {tile.history.length ? <div data-image-history-actions className="flex min-w-0 items-center gap-0.5 rounded-control bg-background/90 p-0.5 shadow-overlay">
              <LabelTooltip content={t('imageGeneration.previousImage')}>
                <Button variant="ghost" size="icon" className="size-7 text-foreground"
                  aria-label={t('imageGeneration.previousImage')} disabled={tile.versionIndex === 0}
                  onClick={() => selectVersion(index, tile.versionIndex - 1)}><ChevronLeft className="size-3.5" /></Button>
              </LabelTooltip>
              <span data-image-history-position aria-label={t('imageGeneration.historyPosition', { current: tile.versionIndex + 1, total: tile.history.length + 1 })}
                className="px-1 text-micro tabular-nums">{tile.versionIndex + 1}/{tile.history.length + 1}</span>
              <LabelTooltip content={t('imageGeneration.nextImage')}>
                <Button variant="ghost" size="icon" className="size-7 text-foreground"
                  aria-label={t('imageGeneration.nextImage')} disabled={tile.versionIndex === tile.history.length}
                  onClick={() => selectVersion(index, tile.versionIndex + 1)}><ChevronRight className="size-3.5" /></Button>
              </LabelTooltip>
            </div> : null}
            {onRetry && tile.original && !tile.runningReplay ? <LabelTooltip content={t('imageGeneration.retry')}>
              <Button variant="ghost" size="icon" className="size-7 text-foreground" disabled={retryDisabled}
                aria-label={t('imageGeneration.retryImage', { name: tile.label })}
                onClick={() => onRetry(tile.original!, tile.replay?.id.startsWith('pending:') ? tile.replay.restoreId ?? null : tile.replay?.id ?? null)}><RotateCcw className="size-3.5" /></Button>
            </LabelTooltip> : null}
            {onCancel && tile.runningReplay && !tile.runningReplay.id.startsWith('pending:') ? <LabelTooltip content={t('imageGeneration.cancelRetry')}>
              <Button variant="ghost" size="icon" className="size-7 text-foreground" aria-label={t('imageGeneration.cancelRetry')}
                onClick={() => { selectVersion(index, tile.history.length); onCancel(tile.runningReplay!) }}><Square className="size-3.5" /></Button>
            </LabelTooltip> : null}
          </div> : null}
        </div>
      ))}
    </div>
  ) : null
  const content = diagnostic ? <>
    <p data-image-error role="alert" className="text-xs text-destructive [overflow-wrap:anywhere] not-last:mb-2">{diagnostic}</p>
    {gallery}
  </> : gallery
  return groupedPreview ? <ImagePreviewGroup images={generationPreviewImages({ files, images, savedFiles, replays,
    imageLabel: index => t('chat.imageAlt', { index: index + 1 }) }).filter(image => !failed.has(image.src))}>{content}</ImagePreviewGroup> : content
}
