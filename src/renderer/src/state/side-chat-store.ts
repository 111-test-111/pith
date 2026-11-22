import type { ImageContent, ModelRefDTO, PromptPayload, SideChatAskResult, SideChatEvent, SideChatHistoryEntry } from '../../../shared/types'
import { ComposerDraft } from './composer-draft'

export type SideChatStatus = 'streaming' | 'done' | 'error' | 'aborted'

/** One side question and the answer it drew. */
export interface SideChatExchange {
  id: string
  question: string
  images: ImageContent[]
  files: string[]
  /** Answer text so far — final once `status` is no longer `streaming`. */
  answer: string
  status: SideChatStatus
  /** Provider/SDK error text when the answer failed. */
  error: string | null
  timestamp: number
}

export interface SideChatState {
  exchanges: SideChatExchange[]
  model: Pick<ModelRefDTO, 'providerId' | 'id'> | null
  admissionError: Extract<SideChatAskResult, { accepted: false }>['code'] | null
  /** The exchange currently streaming, if any. */
  activeId: string | null
}

type Listener = () => void

/**
 * The side chat's exchanges, owned entirely by the renderer.
 *
 * Main holds no side-chat state (each question is a stateless no-tools
 * completion), so closing the tab discards the draft, model and exchanges.
 *
 * Streaming deltas churn this store up to ~20×/s. Only the pane subscribes, so
 * an answering side question never re-renders the workspace or the transcript.
 */
export class SideChatStore {
  readonly draft = new ComposerDraft()
  private state: SideChatState = { exchanges: [], activeId: null, model: null, admissionError: null }
  private listeners = new Set<Listener>()
  private unsubscribe?: () => void
  /**
   * The conversation that owns this pane and supplies its answer context.
   */
  readonly boundSessionPath: string | null

  constructor(boundSessionPath: string | null) {
    this.boundSessionPath = boundSessionPath
  }

  getState = (): SideChatState => this.state

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<SideChatState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  setModel = ({ providerId, id }: ModelRefDTO): void => {
    if (this.state.activeId) return
    this.set({ model: { providerId, id }, admissionError: null })
  }

  private patch(id: string, patch: Partial<SideChatExchange>): void {
    const exchanges = this.state.exchanges.map((exchange) =>
      exchange.id === id ? { ...exchange, ...patch } : exchange
    )
    this.set({ exchanges })
  }

  /** Settle an exchange and stop treating it as the running one. */
  private finish(id: string, patch: Partial<SideChatExchange>): void {
    if (this.state.activeId !== id) return
    this.set({
      exchanges: this.state.exchanges.map(exchange => exchange.id === id ? { ...exchange, ...patch } : exchange),
      activeId: null
    })
  }

  /** Ask a side question. Ignored while another answer is still streaming. */
  ask = async ({ text, images, files }: Pick<PromptPayload, 'text' | 'images' | 'files'>): Promise<boolean> => {
    const question = text.trim()
    if ((!question && !images.length && !files.length) || this.state.activeId) return false
    this.unsubscribe ??= window.pi.onSideChatEvent(event => this.dispatch(event))
    const id = `btw-${crypto.randomUUID()}`
    // Only settled exchanges replay into the next prompt: a failed or stopped
    // answer has no answer text worth quoting back to the model.
    const history: SideChatHistoryEntry[] = this.state.exchanges
      .filter((exchange) => exchange.status === 'done')
      .map((exchange) => ({ question: exchange.question, answer: exchange.answer }))
    this.set({
      exchanges: [
        ...this.state.exchanges,
        {
          id,
          question,
          images,
          files,
          answer: '',
          status: 'streaming',
          error: null,
          timestamp: Date.now()
        }
      ],
      activeId: id,
      admissionError: null
    })
    try {
      const result = await window.pi.sideChatAsk({
        exchangeId: id, sessionPath: this.boundSessionPath, question, history,
        ...(images.length ? { images } : {}),
        ...(files.length ? { files } : {}),
        ...(this.state.model ? { model: this.state.model } : {})
      })
      if (result.accepted || this.state.activeId !== id) return true
      this.set({
        exchanges: this.state.exchanges.filter(exchange => exchange.id !== id),
        activeId: null,
        admissionError: result.code
      })
      return false
    } catch (error) {
      if (this.state.activeId !== id) return true
      this.finish(id, { status: 'error', error: error instanceof Error ? error.message : String(error) })
      return false
    }
  }

  /** Stop the running answer; the text already streamed stays on screen. */
  abort = (): void => {
    const id = this.state.activeId
    if (!id) return
    void window.pi.sideChatAbort(id).catch(() => {})
    // Settle locally too, so the composer unlocks without waiting for the
    // stream's own end event.
    this.finish(id, { status: 'aborted' })
  }

  /** Destroy the side chat: stop its answer and stop listening for events. */
  dispose(): void {
    this.abort()
    this.unsubscribe?.()
    this.unsubscribe = undefined
  }

  dispatch(event: SideChatEvent): void {
    if (event.exchangeId !== this.state.activeId) return
    switch (event.type) {
      case 'delta':
        this.patch(event.exchangeId, {
          answer: `${
            this.state.exchanges.find((exchange) => exchange.id === event.exchangeId)?.answer ?? ''
          }${event.text}`
        })
        break
      case 'done':
        this.finish(event.exchangeId, { status: 'done' })
        break
      case 'error':
        this.finish(event.exchangeId, { status: 'error', error: event.message })
        break
      case 'aborted':
        this.finish(event.exchangeId, { status: 'aborted' })
        break
    }
  }
}
