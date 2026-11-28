import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { PromptInput, type PromptAction, type PromptInputProps } from '@/components/agents/prompt-input'
import type { AttachmentIntakeMode, ComposerFileAttachment, ComposerImageAttachment, RegisterAttachmentUndo } from '@/lib/attachments'
import type { PromptEditorHandle } from '@/lib/hooks/use-prompt-editor'
import { ImagePlus, LinkSimple } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import { ComposerActions } from './ComposerActions'
import { ComposerAttachments } from './ComposerAttachments'

interface ComposerInputProps extends Omit<PromptInputProps, 'className' | 'actions' | 'onAction' | 'onPaste' | 'attachments' | 'inputRef'> {
  inputRef: RefObject<PromptEditorHandle | null>
  images: readonly ComposerImageAttachment[]
  files: readonly ComposerFileAttachment[]
  onAttach: (files: File[], mode: AttachmentIntakeMode, registerUndo?: RegisterAttachmentUndo) => void
  onRemoveImage: (id: string) => void
  onRemoveFile: (id: string) => void
  beforeInput?: ReactNode
  actions?: PromptAction[]
  onAction?: (action: string) => void
  onSkillSelect?: (name: string) => void
  sessionPath?: string | null
  initializing?: boolean
  actionsDisabled?: boolean
}

/** The shared app composer surface. Its caller owns the draft and what sending means. */
export function ComposerInput({
  inputRef, images, files, onAttach, onRemoveImage, onRemoveFile, beforeInput,
  actions = [], onAction, onSkillSelect, sessionPath = null, initializing = false, actionsDisabled,
  leadingAction, suggestion, disabled, ...inputProps
}: ComposerInputProps) {
  const { t } = useI18n()
  const [dragOver, setDragOver] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const dragging = dragOver && !disabled

  return (
    <div className="relative w-full"
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        if (!disabled) setDragOver(true)
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragOver(false)
      }}
      onDrop={event => {
        const picked = Array.from(event.dataTransfer.files)
        setDragOver(false)
        if (!picked.length) return
        event.preventDefault()
        if (!disabled) onAttach(picked, 'mixed')
      }}>
      <div className={cn('rounded-card', dragging && 'ring-1 ring-primary/60')}>
        {beforeInput}
        <PromptInput
          {...inputProps}
          inputRef={inputRef}
          className="composer-surface"
          disabled={disabled}
          suggestion={suggestion && { ...suggestion, accept: () => !dragging && suggestion.accept() }}
          onPaste={event => {
            const picked = Array.from(event.clipboardData.files)
            if (!picked.length) return
            // A clipboard holding files must not also paste their names as text.
            event.preventDefault()
            if (!disabled) onAttach(picked, 'mixed', inputRef.current?.registerUndo)
          }}
          attachments={images.length || files.length ? <ComposerAttachments images={images} files={files}
            onRemoveImage={onRemoveImage} onRemoveFile={onRemoveFile} /> : undefined}
          leadingAction={
            <span className="flex min-w-0 items-center gap-1">
              <ComposerActions
                sessionPath={sessionPath}
                initializing={initializing}
                disabled={Boolean(disabled || actionsDisabled)}
                onSkillSelect={onSkillSelect}
                actions={[
                  ...actions,
                  { value: 'attach-image', label: t('composer.attachImage'), icon: <ImagePlus /> },
                  { value: 'attach-file', label: t('composer.attachFile'), icon: <LinkSimple /> }
                ]}
                onAction={action => {
                  if (action === 'attach-image') imageInput.current?.click()
                  else if (action === 'attach-file') fileInput.current?.click()
                  else onAction?.(action)
                }}
              />
              {leadingAction}
            </span>
          }
        />
      </div>
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-background/70 text-sm font-medium text-primary">
          {t('composer.dropImages')}
        </div>
      ) : null}
      <input ref={imageInput} type="file" accept="image/*" multiple hidden onChange={event => {
        const picked = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (!disabled && picked.length) onAttach(picked, 'images')
      }} />
      <input ref={fileInput} type="file" multiple hidden onChange={event => {
        const picked = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (!disabled && picked.length) onAttach(picked, 'files')
      }} />
    </div>
  )
}
