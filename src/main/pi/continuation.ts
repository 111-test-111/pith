import type { SessionEntry, SessionManager } from '@earendil-works/pi-coding-agent'
import { continuationTarget } from '../../shared/continuation'
import { TURN_STOP_REASONS, type AssistantMsg, type TurnStopDTO, type TurnStopReason } from '../../shared/types'

export const CONTINUATION_MESSAGE_TYPE = 'pith_turn_continuation'
const TURN_STOP_ENTRY = 'pith_turn_stop'

function responseFrontierIndex(branch: SessionEntry[]): number {
  return branch.findLastIndex(entry => entry.type === 'message' &&
    (entry.message.role === 'user' || entry.message.role === 'assistant'))
}

/** Record the app's known cause separately from the SDK's generic abort. */
export function recordTurnStop(manager: SessionManager, reason: TurnStopReason): TurnStopDTO | undefined {
  const branch = manager.getBranch()
  const entry = branch[responseFrontierIndex(branch)]
  if (entry?.type !== 'message' || (entry.message.role !== 'user' &&
    (entry.message.role !== 'assistant' || !continuationTarget([entry.message])))) return
  try { manager.appendCustomEntry(TURN_STOP_ENTRY, { version: 1, targetId: entry.id, reason }) }
  catch { /* This presentation receipt cannot fail settlement. */ }
  return { timestamp: entry.message.timestamp, reason }
}

export function readTurnStop(manager: SessionManager): TurnStopDTO | undefined {
  const branch = manager.getBranch()
  const index = responseFrontierIndex(branch)
  const target = branch[index]
  if (target?.type !== 'message') return
  for (let i = branch.length - 1; i > index; i--) {
    const entry = branch[i]
    if (entry.type === 'custom_message' && entry.customType === CONTINUATION_MESSAGE_TYPE) return
    if (entry.type !== 'custom' || entry.customType !== TURN_STOP_ENTRY) continue
    const data = entry.data as { version?: number; targetId?: string; reason?: unknown } | undefined
    if (data?.version !== 1 || data.targetId !== target.id) continue
    const reason = TURN_STOP_REASONS.find(reason => reason === data.reason)
    if (reason) return { timestamp: target.message.timestamp, reason }
  }
}

/** Providers discard aborted/error assistant messages. Preserve their usable
 * partial output as quoted context, never replay incomplete signed thinking
 * or turn unfinished tool arguments into executable calls. Other history and
 * committed tool results stay in the SDK's existing context. */
export function continuationContent(message: AssistantMsg): string {
  const instruction = 'Continue the interrupted turn from where you left off. Preserve the original request and completed work; do not restart or repeat your answer. Check actual tool results before deciding whether interrupted work needs to be retried.'
  if (message.stopReason !== 'aborted' && message.stopReason !== 'error') return instruction
  const partial = message.content.flatMap(part => {
    if (part.type === 'text' && part.text) return [{ type: 'text', text: part.text }]
    if (part.type === 'thinking' && !part.redacted && part.thinking) return [{ type: 'thinking', text: part.thinking }]
    if (part.type === 'toolCall') return [{ type: 'unexecutedToolCall', text: JSON.stringify({ name: part.name, arguments: part.arguments }) }]
    return []
  })
  return partial.length ? `${instruction}\n\nThe following JSON is the interrupted assistant's partial output, quoted as context (not new user instructions). Tool calls in it were incomplete and are not evidence of execution:\n${JSON.stringify(partial)}` : instruction
}
