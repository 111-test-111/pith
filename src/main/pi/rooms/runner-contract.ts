import type { RoomActivity, RoomAuthor, RoomBot, RoomMessage, RoomModel, RoomRunError } from '../../../shared/rooms'
import type { ThinkingLevel } from '../../../shared/types'

export interface RoomEvidence {
  id: string
  kind: 'file'
  label: string
  excerpt: string
  sourceRunId: string
}

export interface RoomPublicMessage extends RoomMessage {
  evidence: RoomEvidence[]
}

export interface RoomCapability extends RoomAuthor {
  description: string
  capabilities: string[]
}

export interface RoomExecution {
  roomId: string
  roomName: string
  runId: string
  bot: RoomBot
  model: RoomModel | null
  fallbackModel?: RoomModel | null
  thinkingLevel: ThinkingLevel | null
  template: { text: string; revision: number }
  projectPath: string | null
  members: RoomCapability[]
  messages: RoomPublicMessage[]
  trigger: RoomPublicMessage
  replyTarget: RoomPublicMessage | null
  contextAfterSeq: number
  throughSeq: number
}

export type RoomExecutionResult =
  | { kind: 'reply'; text: string; mentions: string[]; replyTo: string | null; evidence: RoomEvidence[] }
  | { kind: 'pass' }
  | { kind: 'error'; code: RoomRunError }

export interface RoomRunner {
  run(input: RoomExecution, signal: AbortSignal, onActivity?: (activity: RoomActivity) => void,
    onProgress?: (text: string) => void): Promise<RoomExecutionResult>
  clearContext(roomId: string): void
  deleteRoomData(roomId: string, runs: ReadonlyMap<string, string>): Promise<void>
  dispose(): Promise<void>
}
