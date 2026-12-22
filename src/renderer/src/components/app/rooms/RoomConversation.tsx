import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Message, MessageAvatar, MessageBubble, MessageBubbleContent, MessageContent, MessageHeader, MessageScroller } from '@/components/agents/message'
import { Button } from '@/components/motion/button'
import { Tooltip } from '@/components/motion/tooltip'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { useI18n } from '@/i18n'
import { FileNavigationProvider, type FileTarget } from '@/lib/file-navigation'
import type { PromptEditorHandle } from '@/lib/hooks/use-prompt-editor'
import { Archive, Brain, ChevronLeft, Folder, MessageOutgoing, PanelRightClose, PanelRightOpen, RefreshCw, RotateCcw, Trash2 } from '@/lib/icons'
import { Markdown } from '@/lib/markdown'
import { roomDisplayName } from '@/lib/room-bot-name'
import { cn } from '@/lib/utils'
import type { RoomAuthor, RoomClearAction, RoomError, RoomMessage, RoomResult, RoomRun, RoomSnapshot, RoomSummary, RoomTranscriptEntry } from '../../../../../shared/rooms'
import type { ModelDTO } from '../../../../../shared/types'
import type { PluggableList } from 'unified'
import { PanelResizeHandle } from '../PanelResizeHandle'
import { EMPTY_ROOM_DRAFT, RoomComposer, type RoomDraft } from './RoomComposer'
import { RoomBotFilter } from './RoomBotFilter'
import { hasRoomWork, roomColor, RoomMembers } from './RoomMembers'
import { rehypeRoomMentions } from './room-markdown-mentions'
import { roomMemberPanelStyle, useRoomMemberPanel } from './use-room-member-panel'

function mergeMessages(previous: RoomTranscriptEntry[], next: readonly RoomTranscriptEntry[]): RoomTranscriptEntry[] {
  const byId = new Map(previous.map(message => [message.id, message]))
  for (const message of next) {
    if (!byId.has(message.id)) byId.set(message.id, message)
  }
  return byId.size === previous.length ? previous : [...byId.values()].sort((first, second) => first.seq - second.seq)
}

function initial(name: string): string {
  return Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '·'
}

function openRoomFile(target: FileTarget) {
  void window.pi.openPath(target.path).catch(() => {})
}

const CONTINUATION_WINDOW_MS = 5 * 60 * 1000
const CLEAR_ACTIONS = [
  { action: 'context', Icon: Brain },
  { action: 'history', Icon: Trash2 },
  { action: 'reset', Icon: RotateCcw }
] as const

const RoomBubble = memo(function RoomBubble({ message, cite, continuation, markdownPlugins, onReply }: {
  message: RoomMessage
  cite?: RoomMessage
  continuation: boolean
  markdownPlugins: PluggableList
  onReply?: (message: RoomMessage) => void
}) {
  const { t, locale } = useI18n()
  const human = message.author.id === null
  const name = human ? t('rooms.me') : roomDisplayName(message.author, t)
  const time = useMemo(() => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: 'numeric' })
    .format(new Date(message.createdAt)), [locale, message.createdAt])
  return (
    <Message from={human ? 'user' : 'assistant'} aria-label={name} data-room-message={message.id}
      className="relative" data-room-kind={message.kind} data-room-continuation={continuation || undefined}
      data-room-author={message.author.id ?? 'human'} data-room-color={roomColor(message.author)}>
      <MessageAvatar aria-hidden="true" placeholder={continuation} className={cn('room-avatar', !continuation && 'mt-5')}>{initial(name)}</MessageAvatar>
      <MessageContent>
        <MessageHeader className={cn('min-h-4', continuation && 'absolute start-0 top-0')}>
          <span className={continuation ? 'sr-only' : 'font-medium text-foreground'}>{name}</span>
          <time dateTime={new Date(message.createdAt).toISOString()} className={continuation ? 'sr-only' : 'tabular-nums'}>{time}</time>
          {onReply && <Button variant="ghost" size={continuation ? 'icon' : 'sm'}
            className={cn('opacity-0 group-hover/message:opacity-100 focus-visible:opacity-100',
              continuation ? 'size-7' : 'h-5 px-1.5 text-caption')}
            aria-label={t('rooms.replyTo', { name })} onClick={() => onReply(message)}>
            {continuation ? <MessageOutgoing className="size-4" aria-hidden="true" /> : t('rooms.reply')}
          </Button>}
        </MessageHeader>
        <MessageBubble>
          <MessageBubbleContent className="room-bubble max-w-[86%] rounded-item">
            {message.replyTo !== null && (
              <div className="mb-1.5 border-s-2 border-current/20 ps-2 text-caption text-muted-foreground">
                <span className="line-clamp-2">{cite ? `${cite.author.id === null ? t('rooms.me') : roomDisplayName(cite.author, t)} · ${cite.text}` : t('rooms.quoteUnavailable')}</span>
              </div>
            )}
            <Markdown preserveLineBreaks={human} rehypePlugins={markdownPlugins}>{message.text}</Markdown>
          </MessageBubbleContent>
        </MessageBubble>
      </MessageContent>
    </Message>
  )
})

export function RoomConversation({
  room, models, draft, onDraftChange, botFilter, onBotFilterChange, listToggle, onBack, onEdit, onArchive, onOpenBots, onCatalogChanged
}: {
  room: RoomSummary
  models: readonly ModelDTO[]
  draft: RoomDraft
  onDraftChange: (update: (current: RoomDraft) => RoomDraft) => void
  botFilter: readonly string[] | null
  onBotFilterChange: (ids: string[] | null) => void
  listToggle: ReactNode
  onBack: () => void
  onEdit: () => void
  onArchive: (trigger: HTMLButtonElement) => void
  onOpenBots: () => void
  onCatalogChanged: () => void
}) {
  const { t } = useI18n()
  const roomId = room.id
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null)
  const [messages, setMessages] = useState<RoomTranscriptEntry[]>([])
  const [loadError, setLoadError] = useState<RoomError | null>(null)
  const [error, setError] = useState<RoomError | null>(null)
  const [sending, setSending] = useState(false)
  const [changing, setChanging] = useState(false)
  const [clearAction, setClearAction] = useState<RoomClearAction | null>(null)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [hasOlder, setHasOlder] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [desktopMembersOpen, setDesktopMembersOpen] = useState(true)
  const memberPanel = useRoomMemberPanel(Boolean(snapshot) && desktopMembersOpen)
  const [editedMemberId, setEditedMemberId] = useState<string | null>(null)
  const [activity, setActivity] = useState<ReadonlyMap<string, NonNullable<RoomRun['activity']>>>(() => new Map())
  const mounted = useRef(false)
  const loadVersion = useRef(0)
  const inFlightSend = useRef(false)
  const inFlightCommand = useRef(false)
  const loadingEarlierFor = useRef<number | null>(null)
  const historyAfterSeq = useRef(0)
  const oldestLoaded = useRef<number | null>(null)
  const editor = useRef<PromptEditorHandle>(null)
  const scrollport = useRef<HTMLElement>(null)
  const earlierAnchor = useRef<{ id: string; top: number } | null>(null)
  const clearCancel = useRef<HTMLButtonElement>(null)
  const clearTrigger = useRef<HTMLButtonElement | null>(null)

  const refresh = useCallback(async () => {
    const version = ++loadVersion.current
    try {
      const result = await window.pi.roomsSnapshot(roomId)
      if (version !== loadVersion.current || !mounted.current) return
      if (!result.ok) { setLoadError(result.code); return }
      const { messages: page, hasOlder, historyAfterSeq: afterSeq, contextAfterSeq } = result.value
      const replace = historyAfterSeq.current !== afterSeq
      if (replace) {
        earlierAnchor.current = null
        loadingEarlierFor.current = null
        setLoadingEarlier(false)
      }
      historyAfterSeq.current = afterSeq
      setLoadError(null)
      setSnapshot(result.value)
      setMessages(current => replace ? page : mergeMessages(current, page))
      if (replace || oldestLoaded.current === null) {
        oldestLoaded.current = page[0]?.seq ?? null
        setHasOlder(hasOlder)
      }
      const replyAfterSeq = Math.max(afterSeq, contextAfterSeq)
      if (replyAfterSeq) onDraftChange(current => current.reply && current.reply.seq <= replyAfterSeq
        ? { ...current, reply: null, requestId: undefined } : current)
    } catch {
      if (version === loadVersion.current && mounted.current) setLoadError('storage')
    }
  }, [roomId, onDraftChange])

  useEffect(() => {
    mounted.current = true
    const off = window.pi.onRoomsEvent(event => {
      if (event.type === 'activity') {
        if (event.roomId !== roomId) return
        setActivity((current) => {
          const next = new Map(current)
          next.delete(event.runId)
          next.set(event.runId, event.activity)
          if (next.size > 12) next.delete(next.keys().next().value!)
          return next
        })
        return
      }
      if (event.type === 'catalog' || event.roomId === roomId) void refresh()
    })
    void refresh()
    return () => {
      mounted.current = false
      ++loadVersion.current
      off()
    }
  }, [roomId, refresh])

  useLayoutEffect(() => {
    const anchor = earlierAnchor.current
    const viewport = scrollport.current
    if (!anchor || !viewport) return
    const el = viewport.querySelector<HTMLElement>(`[data-room-message="${CSS.escape(anchor.id)}"]`)
    if (el) viewport.scrollTop += el.getBoundingClientRect().top - anchor.top
    earlierAnchor.current = null
  }, [messages])

  const loadEarlier = async () => {
    const before = oldestLoaded.current
    const afterSeq = historyAfterSeq.current
    if (loadingEarlierFor.current !== null || before === null) return
    loadingEarlierFor.current = afterSeq
    setLoadingEarlier(true)
    setError(null)
    try {
      const result = await window.pi.roomsSnapshot(roomId, before)
      if (!mounted.current || afterSeq !== historyAfterSeq.current) return
      if (!result.ok) { setError(result.code); return }
      if (result.value.historyAfterSeq !== afterSeq) return
      const anchor = scrollport.current?.querySelector<HTMLElement>('[data-room-message]')
      const start = anchor?.dataset.roomMessage
      if (start && anchor) earlierAnchor.current = { id: start, top: anchor.getBoundingClientRect().top }
      oldestLoaded.current = result.value.messages[0]?.seq ?? before
      setMessages(current => mergeMessages(current, result.value.messages))
      setHasOlder(result.value.hasOlder)
    } catch { if (mounted.current && afterSeq === historyAfterSeq.current) setError('storage') }
    finally {
      if (loadingEarlierFor.current === afterSeq) {
        loadingEarlierFor.current = null
        if (mounted.current) setLoadingEarlier(false)
      }
    }
  }

  const send = async (text: string) => {
    if (inFlightSend.current || inFlightCommand.current) return
    inFlightSend.current = true
    setSending(true)
    setError(null)
    const requestId = draft.requestId ?? crypto.randomUUID()
    onDraftChange(current => ({ ...current, requestId }))
    try {
      const result = await window.pi.roomsSend({ roomId, requestId, text, ...(draft.reply ? { replyTo: draft.reply.id } : {}) })
      if (!result.ok) { if (mounted.current) setError(result.code); return }
      onDraftChange(current => current.requestId === requestId ? { text: '', reply: null } : current)
      if (mounted.current) {
        if (result.value.seq > historyAfterSeq.current) setMessages(current => mergeMessages(current, [result.value]))
        void refresh()
      }
    } catch { if (mounted.current) setError('storage') }
    finally {
      inFlightSend.current = false
      if (mounted.current) setSending(false)
    }
  }

  const command = async (work: () => Promise<RoomResult<null>>, onSuccess?: () => void) => {
    if (inFlightCommand.current) return
    inFlightCommand.current = true
    setChanging(true)
    setError(null)
    try {
      const result = await work()
      if (result.ok) onSuccess?.()
      else if (mounted.current) setError(result.code)
    } catch { if (mounted.current) setError('storage') }
    finally {
      if (mounted.current) await refresh()
      inFlightCommand.current = false
      if (mounted.current) setChanging(false)
    }
  }

  const reply = useCallback((message: RoomMessage) => {
    onDraftChange(current => ({ ...current, reply: message, requestId: undefined }))
    editor.current?.focusAtEnd()
  }, [onDraftChange])
  const availableBots = useMemo(() => {
    const bots = new Map<string, RoomAuthor>((snapshot?.members ?? []).map(member => [member.id, member]))
    for (const entry of messages) {
      if (entry.kind !== 'context-cleared' && entry.author.id && !bots.has(entry.author.id)) bots.set(entry.author.id, entry.author)
    }
    return bots
  }, [snapshot?.members, messages])
  const selectedBots = useMemo(() => {
    const ids = botFilter?.filter(id => availableBots.has(id))
    return ids?.length && ids.length < availableBots.size ? new Set(ids) : null
  }, [botFilter, availableBots])
  const visibleEntries = useMemo(() => messages.filter(entry => entry.kind === 'context-cleared' ||
    (entry.text.trim() && (entry.author.id === null || selectedBots === null || selectedBots.has(entry.author.id)))), [messages, selectedBots])
  const byId = useMemo(() => new Map(visibleEntries.flatMap(entry => entry.kind === 'context-cleared' ? [] : [[entry.id, entry] as const])), [visibleEntries])
  const handleList = [...new Set(['all', 'me', ...(snapshot?.members ?? []).map(member => member.handle),
    ...messages.flatMap(entry => entry.kind !== 'context-cleared' && entry.author.handle ? [entry.author.handle] : [])])].sort().join('\n')
  const markdownPlugins = useMemo<PluggableList>(() => [[rehypeRoomMentions, new Set(handleList.split('\n'))]], [handleList])
  const active = snapshot?.runs.some(hasRoomWork) ?? false
  const restoreClearFocus = () => {
    const trigger = clearTrigger.current
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }))
  }
  const closeClear = () => { setClearAction(null); restoreClearFocus() }
  const confirmClear = (action: RoomClearAction) => {
    if (inFlightSend.current || inFlightCommand.current) return
    setClearAction(null)
    void command(() => window.pi.roomsClear({ roomId, action }), () => {
      if (action === 'reset') {
        onDraftChange(() => EMPTY_ROOM_DRAFT)
        onBotFilterChange(null)
      } else {
        onDraftChange(current => current.requestId ? { ...current, requestId: undefined } : current)
      }
    }).finally(restoreClearFocus)
  }
  const clearTitle = t(`rooms.clear.${clearAction ?? 'reset'}`)
  const showTranscript = visibleEntries.length > 0 || hasOlder
  const noMessages = selectedBots && messages.some(entry => entry.kind !== 'context-cleared' && entry.text.trim())
    ? 'rooms.noFilteredMessages' : 'rooms.noMessages'
  const stopAll = () => void command(() => window.pi.roomsSetPaused({ roomId, paused: true }))
  const memberProps = snapshot && {
    snapshot, activity, models, disabled: changing, onStopAll: stopAll,
    onResume: () => void command(() => window.pi.roomsSetPaused({ roomId, paused: false })),
    onStop: (memberId: string) => void command(() => window.pi.roomsStopMember({ roomId, memberId })),
    onRetry: (runId: string) => void command(() => window.pi.roomsRetry({ roomId, runId })),
    onEdit: setEditedMemberId,
    onEditRoom: () => { setShowMembers(false); onEdit() },
    onSaved: () => { setEditedMemberId(null); onCatalogChanged(); void refresh() }
  }

  return (
    <section className={cn('rooms-conversation min-h-0 min-w-0 flex-1', desktopMembersOpen && 'rooms-panel-open')}
      data-room-conversation={roomId} aria-labelledby="room-title">
      <header className="rooms-conversation-header flex min-w-0 items-center gap-2 border-b border-border/60 px-4 py-3 sm:px-5">
        {listToggle}
        <Button variant="ghost" size="icon" aria-label={t('rooms.backToList')} className="rooms-back size-8 shrink-0" onClick={onBack}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 id="room-title" className="truncate text-base font-medium text-foreground" title={room.name}>{room.name}</h2>
          <div className="flex min-w-0 items-center gap-2 text-caption text-muted-foreground">
            <span className="shrink-0">{t('rooms.memberCount', { count: room.botIds.length })}</span>
            {room.projectPath && <span className="flex min-w-0 items-center gap-1" title={room.projectPath}>
              <Folder className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{room.projectPath}</span>
            </span>}
          </div>
        </div>
        {snapshot && <>
          <RoomBotFilter bots={availableBots} selected={selectedBots} onChange={onBotFilterChange} />
          <div className="flex shrink-0 items-center gap-0.5 border-s border-border/60 ps-2">
            {CLEAR_ACTIONS.map(({ action, Icon }) => {
              const label = t(`rooms.clear.${action}`)
              return <Tooltip key={action} content={label}>
                <Button variant="ghost" size="icon" className="size-8" aria-label={label} aria-haspopup="dialog"
                  disabled={sending || changing} onClick={event => {
                    clearTrigger.current = event.currentTarget
                    setClearAction(action)
                  }}>
                  <Icon className="size-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            })}
          </div>
          <Tooltip content={t('rooms.members')} wrapperClassName="rooms-members-mobile-button">
            <Button variant="ghost" size="icon" className="size-8" aria-label={t('rooms.members')} aria-expanded={showMembers}
              onClick={() => setShowMembers(true)}>
              <PanelRightOpen className="size-4" aria-hidden="true" />
            </Button>
          </Tooltip>
          <Tooltip content={t('rooms.members')} wrapperClassName="rooms-members-desktop-button">
            <Button variant="ghost" size="icon" className="size-8" aria-label={t('rooms.members')} aria-expanded={desktopMembersOpen}
              aria-controls={desktopMembersOpen ? 'room-members-panel' : undefined} onClick={() => setDesktopMembersOpen(open => !open)}>
              {desktopMembersOpen ? <PanelRightClose className="size-4" aria-hidden="true" /> : <PanelRightOpen className="size-4" aria-hidden="true" />}
            </Button>
          </Tooltip>
        </>}
        <Tooltip content={t('rooms.archive')}>
          <Button variant="ghost" size="icon" className="size-8" aria-label={t('rooms.archive')}
            onClick={event => onArchive(event.currentTarget)}>
            <Archive className="size-4" aria-hidden="true" />
          </Button>
        </Tooltip>
      </header>
      <div className="rooms-messages flex min-h-0 min-w-0 flex-col">
        {(!snapshot || !showTranscript) && (
          <div className="grid flex-1 place-items-center px-5 text-center" role={snapshot ? undefined : 'status'}>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t(snapshot ? noMessages : loadError ? `rooms.error.${loadError}` : 'rooms.loading')}</p>
              {!snapshot && loadError && (
                <Button variant="outline" size="sm" onClick={() => { setLoadError(null); void refresh() }}>
                  <RefreshCw className="size-3.5" aria-hidden="true" />{t('rooms.retry')}
                </Button>
              )}
              {snapshot && !room.botIds.length && <Button variant="outline" size="sm" onClick={onEdit}>{t('rooms.edit')}</Button>}
              {snapshot && !room.botIds.length && <Button variant="ghost" size="sm" onClick={onOpenBots}>{t('rooms.manageBots')}</Button>}
            </div>
          </div>
        )}
        {showTranscript && (
          <FileNavigationProvider cwd={room.projectPath ?? ''} openFile={openRoomFile}>
            <MessageScroller className="min-w-0 flex-1" initialScrollKey={`${roomId}:${snapshot?.contextAfterSeq}:${snapshot?.historyAfterSeq}`} viewportRef={scrollport}
              label={t('rooms.transcript', { room: room.name })} followOutput={!loadingEarlier} smooth={false}
              viewportProps={{ tabIndex: 0 }} contentClassName="room-transcript mx-auto flex w-full max-w-3xl flex-col px-3 pb-5 pt-4 sm:px-5">
              {hasOlder && <div className="flex justify-center"><Button variant="outline" size="sm" disabled={loadingEarlier}
                onClick={() => void loadEarlier()}>{t(loadingEarlier ? 'rooms.loading' : 'rooms.older')}</Button></div>}
              {!visibleEntries.length && <p className="text-center text-sm text-muted-foreground">{t(noMessages)}</p>}
              {visibleEntries.map((message, index) => {
                if (message.kind === 'context-cleared') return (
                  <div key={message.id} role="separator" aria-label={t('rooms.contextCleared')}
                    className="room-context-divider flex items-center gap-3 py-2 text-caption text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Brain className="size-3.5" aria-hidden="true" />{t('rooms.contextCleared')}
                    </span>
                  </div>
                )
                const previous = visibleEntries[index - 1]
                const continuation = !!message.author.id && previous?.kind !== 'context-cleared' && previous?.author.id === message.author.id &&
                  (message.kind === 'progress' || previous.kind === 'progress') &&
                  Math.abs(message.createdAt - previous.createdAt) < CONTINUATION_WINDOW_MS
                return <RoomBubble key={message.id} message={message} continuation={continuation}
                  cite={message.replyTo ? byId.get(message.replyTo) : undefined} markdownPlugins={markdownPlugins}
                  onReply={snapshot && message.seq > snapshot.contextAfterSeq ? reply : undefined} />
              })}
            </MessageScroller>
          </FileNavigationProvider>
        )}
        {snapshot && (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-3 pb-3 sm:px-5">
            {(snapshot.paused || error || loadError) && (
              <div className="mb-1.5 flex items-center justify-between gap-2 px-1 text-caption">
                {(error || loadError) && <p role="alert" className="text-destructive">{t(`rooms.error.${error ?? loadError!}`)}</p>}
                {snapshot.paused && <p className="text-muted-foreground">{t('rooms.paused')}</p>}
                {snapshot.paused && (
                  <Button variant="ghost" size="sm" disabled={changing} onClick={() => memberProps?.onResume()}>{t('rooms.resume')}</Button>
                )}
              </div>
            )}
            <RoomComposer draft={draft} members={snapshot.members} paused={snapshot.paused} sending={sending || changing} active={active}
              stopDisabled={changing} editorRef={editor} onChange={onDraftChange} onSend={text => void send(text)} onStopAll={stopAll} />
          </div>
        )}
      </div>
      {memberProps && desktopMembersOpen && (
        <div ref={memberPanel.panel} id="room-members-panel" style={roomMemberPanelStyle}
          className="rooms-members-desktop relative min-h-0 border-s border-border/70 bg-card/45">
          <PanelResizeHandle {...memberPanel.handleProps} label={t('rooms.resizeMembers')} />
          <RoomMembers {...memberProps} editedMemberId={showMembers ? null : editedMemberId} className="min-w-0 flex-1 p-3.5" />
        </div>
      )}
      {memberProps && showMembers && (
        <CenterMorphModal open onOpenChange={(open) => { if (!open) setShowMembers(false) }}>
          <CenterMorphModalContent ariaLabel={t('rooms.members')} closeButtonLabel={t('common.close')} showCloseButton={false}
            className="w-[min(22rem,calc(100vw-2rem))] p-4">
            <RoomMembers {...memberProps} editedMemberId={editedMemberId} className="max-h-[65vh]" />
            <div className="mt-3 flex justify-end"><Button variant="outline" size="sm" onClick={() => setShowMembers(false)}>{t('common.close')}</Button></div>
          </CenterMorphModalContent>
        </CenterMorphModal>
      )}
      <CenterMorphModal open={clearAction !== null} onOpenChange={open => { if (!open) closeClear() }}>
        <CenterMorphModalContent ariaLabel={clearTitle} ariaDescribedBy="room-clear-description" initialFocusRef={clearCancel}
          showCloseButton={false} className="w-[min(23rem,calc(100vw-2rem))] p-5">
          <h2 className="text-base font-medium">{clearTitle}</h2>
          {clearAction && <div id="room-clear-description" className="mt-1.5 space-y-1 text-sm text-muted-foreground">
            <p>{t(`rooms.clearConfirm.${clearAction}`)}</p>
            {active && clearAction !== 'history' && <p>{t('rooms.clearStopsWork')}</p>}
          </div>}
          <div className="mt-5 flex justify-end gap-2">
            <Button ref={clearCancel} variant="outline" size="sm" onClick={closeClear}>{t('common.cancel')}</Button>
            <Button variant="destructive" size="sm" onClick={() => { if (clearAction) confirmClear(clearAction) }}>{clearTitle}</Button>
          </div>
        </CenterMorphModalContent>
      </CenterMorphModal>
    </section>
  )
}
