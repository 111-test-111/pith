import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { MorphingModal } from '@/components/motion/morphing-modal'
import { Button } from '@/components/motion/button'
import { extractUserDisplay } from '@/lib/user-message'
import {
  intakeComposerAttachments, nextAttachmentId, updateComposerAttachments,
  type AttachmentIntakeMode, type ComposerAttachmentList, type RegisterAttachmentUndo
} from '@/lib/attachments'
import type { PromptEditorHandle } from '@/lib/hooks/use-prompt-editor'
import { X } from '@/lib/icons'
import { useI18n } from '@/i18n'
import type { ImageContent, ModelDTO, ThinkingLevel, UserMsg } from '../../../../shared/types'
import { ComposerInput } from './ComposerInput'
import { ModelPicker } from './ModelPicker'

/** The resend path re-inlines files by path, not by their displayed label. */
export interface EditMessagePayload {
  text: string
  images: ImageContent[]
  files: string[]
}

/** Use the chat's editor and attachments over an isolated, non-persisted draft. */
export function EditMessageDialog({
  open,
  message,
  models,
  model,
  thinkingLevel,
  availableThinkingLevels,
  onModelChange,
  onThinkingLevelChange,
  onResend,
  onCancel
}: {
  open: boolean
  message: UserMsg | null
  models: readonly ModelDTO[]
  model: ModelDTO | null
  thinkingLevel: ThinkingLevel
  availableThinkingLevels: ThinkingLevel[]
  onModelChange: (model: ModelDTO) => void
  onThinkingLevelChange: (level: ThinkingLevel) => void
  onResend: (payload: EditMessagePayload) => void | Promise<void>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [{ images, files }, setAttachments] = useState<ComposerAttachmentList>({ images: [], files: [] })
  const [editorKey, setEditorKey] = useState(0)
  const [pendingAttachments, setPendingAttachments] = useState(false)
  const [resending, setResending] = useState(false)
  const draftScope = useRef<{ pending: number; resending: boolean } | null>(null)
  const editorRef = useRef<PromptEditorHandle>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const seedDraft = useEffectEvent((message: UserMsg) => {
    const display = extractUserDisplay(message.content)
    setText(display.text)
    setAttachments({
      images: display.images.map((image, index) => ({
        id: nextAttachmentId(),
        name: t('imagePreview.attachment', { index: index + 1 }),
        dataUrl: `data:${image.mimeType};base64,${image.data}`,
        image
      })),
      files: display.files.map(path => ({ id: nextAttachmentId(), path, relPath: path }))
    })
    setEditorKey(current => current + 1)
    setPendingAttachments(false)
    setResending(false)
  })
  useLayoutEffect(() => {
    if (!open || !message) return
    // Focus and seed on open, not on a model/thinking update or locale change.
    const trigger = document.activeElement
    draftScope.current = { pending: 0, resending: false }
    seedDraft(message)
    const frame = requestAnimationFrame(() => editorRef.current?.focusAtEnd())
    return () => {
      cancelAnimationFrame(frame)
      draftScope.current = null
      if (trigger instanceof HTMLElement && trigger.isConnected && dialogRef.current?.contains(document.activeElement)) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [open, message])

  const attachFiles = (picked: File[], mode: AttachmentIntakeMode, registerUndo?: RegisterAttachmentUndo) => {
    const scope = draftScope.current
    if (!scope || scope.resending) return
    intakeComposerAttachments(picked, mode, {
      begin: () => {
        if (++scope.pending === 1) setPendingAttachments(true)
        return () => { if (--scope.pending === 0 && draftScope.current === scope) setPendingAttachments(false) }
      },
      update: (batch, applied) => {
        // A slow file lookup never appends to a reopened or different draft.
        if (draftScope.current === scope) setAttachments(current => updateComposerAttachments(current, batch, applied))
      },
      registerUndo
    })
  }

  const removeFile = (id: string) => {
    const target = files.find(entry => entry.id === id)
    setAttachments(current => ({ ...current, files: current.files.filter(entry => entry.id !== id) }))
    // Older messages may still carry an inline mention beside their file block.
    if (target) setText(value => value.replace(`@${target.relPath}`, '').replace(/ {2,}/g, ' ').trimStart())
  }

  const submit = async (text: string) => {
    const scope = draftScope.current
    if (!scope || scope.pending || scope.resending) return
    scope.resending = true
    setResending(true)
    try {
      await onResend({ text, images: images.map(entry => entry.image), files: files.map(entry => entry.path) })
    } finally {
      scope.resending = false
      if (draftScope.current === scope) setResending(false)
    }
  }

  const cancel = useCallback(() => {
    if (!draftScope.current?.resending) onCancel()
  }, [onCancel])
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      // The model picker consumes Escape in capture; the portalled image viewer
      // and attachment menu must also be able to close without losing this draft.
      const owningDialog = event.target instanceof Element ? event.target.closest('[role="dialog"]') : null
      const topModal = [...document.querySelectorAll('[aria-modal="true"]')]
        .filter(modal => !modal.closest('[inert], [aria-hidden="true"]')).at(-1)
      if ((owningDialog && owningDialog !== dialogRef.current) || topModal !== dialogRef.current) return
      event.preventDefault()
      cancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, cancel])

  return (
    <MorphingModal viewId={open && message ? 'edit-message' : null} onClose={cancel} placement="center" bare className="max-w-(--chat-column-width)">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('chat.editMessageTitle')}
        className="max-h-[55dvh] overflow-y-auto p-1">
        <ComposerInput
          aria-label={t('chat.editMessageBodyAria')}
          placeholder={t('composer.placeholder')}
          mainComposer={false}
          submitShortcut="mod-enter"
          submitLabel={t('chat.editMessageResend')}
          value={text}
          inputRef={editorRef}
          editorKey={editorKey}
          onValueChange={setText}
          onSubmit={submit}
          submitDisabled={pendingAttachments || resending}
          actionsDisabled={resending}
          attachmentIntake={{
            images, files, onAttach: attachFiles, onRemoveFile: removeFile,
            onRemoveImage: id => setAttachments(current => ({ ...current, images: current.images.filter(entry => entry.id !== id) }))
          }}
          beforeSubmit={
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={t('common.cancel')}
              disabled={resending} onClick={cancel}>
              <X aria-hidden="true" className="size-4" />
            </Button>
          }
          leadingAction={
            <ModelPicker
              models={models}
              value={model ? `${model.providerId}/${model.id}` : null}
              thinkingLevel={thinkingLevel}
              availableThinkingLevels={availableThinkingLevels}
              onChange={onModelChange}
              onThinkingLevelChange={onThinkingLevelChange}
              panelId="edit-message-model-picker-panel"
              disabled={resending}
              portal
            />
          }
        />
      </div>
    </MorphingModal>
  )
}
