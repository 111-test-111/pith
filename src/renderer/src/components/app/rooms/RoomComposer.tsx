import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import type { PromptEditorHandle } from '@/lib/hooks/use-prompt-editor'
import { UI_ICON_SIZE } from '@/lib/icon-metrics'
import { Stop, X } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { cn } from '@/lib/utils'
import type { RoomAuthor, RoomMessage } from '../../../../../shared/rooms'
import { ROOM_LIMITS } from '../../../../../shared/rooms'
import { roomMentionTokens } from '../../../../../shared/room-mentions'
import { ComposerInput } from '../ComposerInput'
import { highlightRoomMentions } from './room-mentions'

export interface RoomDraft {
  text: string
  reply: RoomMessage | null
  requestId?: string
}
export const EMPTY_ROOM_DRAFT: RoomDraft = { text: '', reply: null }

interface Match {
  start: number
  end: number
  query: string
}

export function RoomComposer({ draft, members, paused, sending, active, stopDisabled, editorRef, onChange, onSend, onStopAll }: {
  draft: RoomDraft
  members: readonly RoomAuthor[]
  paused: boolean
  sending: boolean
  active: boolean
  stopDisabled: boolean
  editorRef: React.RefObject<PromptEditorHandle | null>
  onChange: (update: (current: RoomDraft) => RoomDraft) => void
  onSend: (text: string) => void
  onStopAll: () => void
}) {
  const { t } = useI18n()
  const frameRef = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const [match, setMatch] = useState<Match | null>(null)
  const [activeOption, setActiveOption] = useState(0)
  const listId = useId()
  const targets = useMemo(() => [
    { handle: 'all', name: t('rooms.mentionAll') },
    ...members.filter(member => member.id !== null).map(member => ({ handle: member.handle, name: roomDisplayName(member, t) }))
  ], [members, t])
  const handles = useMemo(() => new Set(targets.map(target => target.handle)), [targets])
  const choices = match ? targets.filter(target => target.handle.startsWith(match.query)) : []
  const option = Math.min(activeOption, choices.length - 1)
  const hasChoices = choices.length > 0

  useLayoutEffect(() => {
    const editable = frameRef.current?.querySelector<HTMLElement>('[data-prompt-editor]')
    if (editable && !composing.current) return highlightRoomMentions(editable, draft.text, handles)
  }, [draft.text, handles])

  const updateMatch = () => {
    const editor = editorRef.current
    if (!editor || composing.current) return
    const end = editor.selectionStart
    const before = editor.value.slice(0, end)
    const mention = before.match(/@([a-z][a-z0-9_-]{0,31}|)$/i)
    // Use source offsets for replacement so the native editor preserves undo.
    const query = mention?.[1]
    if (query == null || !mention) { setMatch(null); return }
    const start = end - query.length - 1
    const probe = `${before.slice(0, start)}@roommention ${editor.value.slice(end)}`
    if (!roomMentionTokens(probe).some(token => token.start === start)) { setMatch(null); return }
    setMatch({ start, end, query: query.toLowerCase() })
    setActiveOption(0)
  }

  const choose = (handle: string) => {
    if (!match) return
    const editor = editorRef.current
    const remainder = editor?.value.slice(match.end).match(/^[a-z0-9_-]*/i)?.[0].length ?? 0
    editor?.replaceRange(match.start, match.end + remainder, `@${handle} `)
    setMatch(null)
  }

  const handleKeys = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (hasChoices) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveOption((option + (event.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setMatch(null)
        return
      }
      if ((event.key === 'Tab' && !event.shiftKey) || (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey)) {
        event.preventDefault()
        choose(choices[option].handle)
        return
      }
    }
    if (event.key === 'Escape' && active && !stopDisabled) {
      event.preventDefault()
      event.stopPropagation()
      onStopAll()
    }
  }

  const textTooLong = draft.text.trim().length > ROOM_LIMITS.message
  return (
    <div ref={frameRef} className="relative" data-room-composer>
      {hasChoices && (
        <div className="absolute inset-x-0 bottom-full z-10 mb-1.5 max-w-md rounded-card app-menu-surface p-1 shadow-overlay-menu"
          id={listId} role="listbox" aria-label={t('rooms.mention')}>
          {choices.map((target, index) => (
            <Button key={target.handle} type="button" role="option" aria-selected={index === option} tabIndex={-1}
              id={`${listId}-${index}`} variant="ghost" onMouseDown={(event) => event.preventDefault()}
              className={cn('flex w-full justify-start gap-3 rounded-item px-2.5', index === option && 'bg-interactive-hover')}
              onClick={() => choose(target.handle)}>
              <span className="shrink-0 font-medium text-primary">@{target.handle}</span>
              <span className="truncate text-muted-foreground">{target.name}</span>
            </Button>
          ))}
        </div>
      )}
      <ComposerInput mainComposer={false} placeholder={t(paused ? 'rooms.composePaused' : 'rooms.compose')} aria-label={t('rooms.compose')}
        inputRef={editorRef} value={draft.text} submitDisabled={sending || textTooLong}
        submitLabel={t('rooms.send')} aria-autocomplete="list" aria-controls={hasChoices ? listId : undefined}
        aria-activedescendant={hasChoices ? `${listId}-${option}` : undefined}
        onValueChange={(text) => {
          onChange(current => ({ ...current, text, requestId: undefined }))
          updateMatch()
        }}
        onKeyDown={handleKeys}
        onKeyUp={(event) => {
          if (!event.defaultPrevented && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) updateMatch()
        }}
        onClick={updateMatch} onBlur={() => setMatch(null)}
        onCompositionStart={() => { composing.current = true; setMatch(null); CSS.highlights?.delete('pith-room-mention') }}
        onCompositionEnd={() => { composing.current = false; updateMatch() }}
        onSubmit={(text) => { setMatch(null); onSend(text) }}
        draftPreview={draft.reply ? (
          <div className="flex w-full min-w-0 items-center gap-1.5 rounded-inner bg-muted px-2">
            <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
              {t('rooms.replyingTo', { name: draft.reply.author.id ? roomDisplayName(draft.reply.author, t) : t('rooms.me') })} · {draft.reply.text}
            </span>
            <Button type="button" size="icon" variant="ghost" className="size-6" aria-label={t('rooms.cancelReply')} onClick={() => {
              onChange(current => ({ ...current, reply: null, requestId: undefined }))
            }}><X className="size-3.5" aria-hidden="true" /></Button>
          </div>
        ) : null}
        beforeSubmit={active && !paused ? (
          <Tooltip content={t('rooms.stopAll')}>
            <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={t('rooms.stopAll')} disabled={stopDisabled}
              onClick={onStopAll} data-room-composer-stop>
              <Stop size={UI_ICON_SIZE.primary} aria-hidden="true" />
            </Button>
          </Tooltip>
        ) : null}
      />
      {textTooLong && <p role="alert" className="mt-1 text-caption text-destructive">{t('rooms.messageTooLong', { limit: ROOM_LIMITS.message })}</p>}
    </div>
  )
}
