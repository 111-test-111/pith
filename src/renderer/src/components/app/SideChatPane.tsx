import { memo, useMemo, useSyncExternalStore } from 'react'
import { ChatAdd } from '@/lib/icons'
import { RunningLoader } from './RunningLoader'
import { MessageGroup, Message, MessageBubble, MessageBubbleContent } from '@/components/agents/message'
import { MessageScroller } from '@/components/agents/message-scroller'
import { Markdown } from '@/lib/markdown'
import { StreamingResponse } from '@/components/agents/streaming-response'
import { formatTime } from '@/lib/format'
import type { SideChatExchange, SideChatStore } from '@/state/side-chat-store'
import type { PiStore } from '@/state/pi-store'
import type { ModelDTO, UserMsg } from '../../../../shared/types'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { Composer } from './Composer'
import { UserItem } from './MessageItems'

/**
 * Side chat (`/btw`): a thread of quick questions answered from this session's
 * context, which never writes back into it and has no tools. The pane renders
 * one exchange per question — the app's own user bubble over a markdown answer —
 * and reuses the transcript's message components so it reads as the same
 * product, minus the session-level affordances (edit/resend/fork) that belong to
 * the real conversation.
 */
export const SideChatPane = memo(function SideChatPane({ store, owner, models }: {
  store: SideChatStore
  owner: PiStore
  models: readonly ModelDTO[]
}) {
  const { t } = useI18n()
  const state = useSyncExternalStore(store.subscribe, store.getState)
  const shell = useSyncExternalStore(owner.subscribe, owner.getShell)
  const busy = state.activeId !== null
  const empty = state.exchanges.length === 0
  const selection = state.model ?? shell.model
  const modelKey = selection ? `${selection.providerId}/${selection.id}` : null
  const model = (selection && models.find(entry => entry.providerId === selection.providerId && entry.id === selection.id)) ?? null

  return (
    <div data-side-chat-pane className="chat-layout flex h-full min-h-0 min-w-0 flex-col">
      <MessageScroller
        busy={busy}
        label={t('sidebar.chatTranscript')}
        className="min-h-0 flex-1"
        viewportClassName="chat-gutter py-4"
        contentClassName={cn('chat-column min-h-full overflow-x-clip', empty && 'grid place-items-center')}
      >
        {empty ? <SideChatEmpty /> : (
          <MessageGroup spacing="default">
            {state.exchanges.map((exchange, index) => (
              <SideChatExchangeRow key={exchange.id} exchange={exchange} spaced={index > 0} />
            ))}
          </MessageGroup>
        )}
      </MessageScroller>

      <Composer
        auxiliary={{ kind: 'sideChat', modelKey, draft: store.draft, onStop: store.abort }}
        sessionPath={store.boundSessionPath}
        models={models}
        model={model}
        thinkingLevel={shell.thinkingLevel}
        availableThinkingLevels={shell.availableThinkingLevels}
        initializing={shell.initializing}
        busy={busy}
        approval={state.admissionError ? (
          <p role="alert" className="mb-2 text-xs text-destructive">{t(`sidebar.chatError.${state.admissionError}`)}</p>
        ) : undefined}
        onSend={store.ask}
        onModelChange={store.setModel}
      />
    </div>
  )
})

/** One question and its answer, as two transcript-style rows. */
function SideChatExchangeRow({ exchange, spaced }: { exchange: SideChatExchange; spaced: boolean }) {
  const { t } = useI18n()
  const streaming = exchange.status === 'streaming'
  // The question is rendered through the transcript's own user bubble; a
  // synthetic message keeps the two views pixel-identical.
  const question = useMemo<UserMsg>(() => ({
    role: 'user',
    content: exchange.images.length ? [{ type: 'text', text: exchange.question }, ...exchange.images] : exchange.question,
    timestamp: exchange.timestamp
  }), [exchange.question, exchange.images, exchange.timestamp])

  return (
    <>
      <UserItem message={question} attachedFiles={exchange.files} spaced={spaced} showActions actionsAlwaysVisible />

      {streaming && !exchange.answer ? (
        <Message from="assistant" className="flex h-6 items-center">
          <RunningLoader
            variant="spinner"
            size={16}
            label={t('sidebar.chatAsking')}
            className="shrink-0 text-primary"
          />
        </Message>
      ) : exchange.answer ? (
        <Message from="assistant" className="w-full">
          <MessageBubble variant="ghost" className="w-full">
            <MessageBubbleContent>
              <StreamingResponse
                status={streaming ? 'streaming' : 'complete'}
                copyText={exchange.answer}
                showActions={!streaming}
                meta={formatTime(exchange.timestamp)}
              >
                <Markdown streaming={streaming}>{exchange.answer}</Markdown>
              </StreamingResponse>
            </MessageBubbleContent>
          </MessageBubble>
        </Message>
      ) : null}

      {exchange.status === 'error' ? (
        <p className="text-xs text-destructive [overflow-wrap:anywhere]">
          {t('sidebar.chatAnswerFailed')}
          {exchange.error ? ` · ${exchange.error}` : ''}
        </p>
      ) : null}

      {exchange.status === 'aborted' ? (
        <p className="text-xs text-muted-foreground">{t('sidebar.chatAborted')}</p>
      ) : null}
    </>
  )
}

function SideChatEmpty() {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center gap-2 px-4 text-center">
      <ChatAdd aria-hidden="true" className="size-5 text-muted-foreground/70" />
      <p className="text-sm font-medium text-foreground">{t('sidebar.chatEmptyTitle')}</p>
    </div>
  )
}
