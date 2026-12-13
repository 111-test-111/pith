export const ROOM_LIMITS = {
  bots: 4,
  name: 64,
  handle: 32,
  description: 500,
  prompt: 8000,
  message: 12000,
  page: 60
} as const

export type RoomModel = { providerId: string; id: string }

export const ROOM_BOT_PRESET_IDS = ['coordinator', 'reviewer', 'qa', 'code-guide', 'docs', 'contrarian'] as const
export type RoomBotPresetId = (typeof ROOM_BOT_PRESET_IDS)[number]

export interface RoomInstallPresetInput {
  presetId: RoomBotPresetId
}

export type RoomSuggestedModels = Partial<Record<RoomBotPresetId, RoomModel>>

export interface RoomBotInput {
  id?: string
  expectedRevision?: number
  name: string
  /** The localized display name was edited, even if it now matches the stored fallback. */
  nameChanged?: true
  handle: string
  description: string
  prompt: string
  model: RoomModel | null
  thinkingLevel: ThinkingLevel | null
}

export interface RoomBot extends Omit<RoomBotInput, 'id' | 'expectedRevision' | 'nameChanged'> {
  id: string
  revision: number
  presetId?: RoomBotPresetId
  namePresetId?: RoomBotPresetId | null
}

export interface RoomInput {
  id?: string
  expectedRevision?: number
  name: string
  botIds: string[]
  projectPath?: string | null
}

export interface RoomSummary {
  id: string
  revision: number
  name: string
  botIds: string[]
  projectPath: string | null
  updatedAt: number
}

export interface RoomsCatalog {
  bots: RoomBot[]
  rooms: RoomSummary[]
  template: { text: string; revision: number }
}

export interface RoomAuthor {
  id: string | null
  name: string
  namePresetId?: RoomBotPresetId | null
  handle: string
  color: number
}

export interface RoomMember extends RoomAuthor {
  id: string
  presetId?: RoomBotPresetId
  description?: string
  defaultModel: RoomModel | null
  defaultThinkingLevel: ThinkingLevel | null
  model: RoomModel | null
  thinkingLevel: ThinkingLevel | null
}

export interface RoomMemberInput {
  roomId: string
  memberId: string
  expectedRevision: number
  model: RoomModel | null
  thinkingLevel: ThinkingLevel | null
}

export interface RoomMessage {
  id: string
  seq: number
  author: RoomAuthor
  kind?: 'progress'
  text: string
  mentionIds: string[]
  replyTo: string | null
  createdAt: number
}

export interface RoomContextDivider {
  id: string
  seq: number
  kind: 'context-cleared'
  createdAt: number
}

export type RoomTranscriptEntry = RoomMessage | RoomContextDivider

export type RoomRunStatus = 'queued' | 'running' | 'stopping' | 'completed' | 'failed' | 'cancelled' | 'interrupted'
export type RoomRunError = 'model-unavailable' | 'timeout' | 'invalid-reply' | 'storage' | 'provider' | 'work'
export type RoomActivityPhase = 'preparing' | 'writing' | 'reading-file' | 'reading-evidence' |
  'looking-up-members' | 'publishing' | 'running-command' | 'editing-file' | 'codemode'
export interface RoomCommandActivity {
  taskId: string
  label: string
  status: 'running' | 'stopping'
  background: boolean
  startedAt: number
  outputChars: number
}
export interface RoomActivity {
  phase: RoomActivityPhase
  detail?: string
  editTarget?: string
  codemodeDescription?: string
  commands?: RoomCommandActivity[]
}

export interface RoomRun {
  id: string
  memberId: string
  triggerId: string
  status: RoomRunStatus
  error?: RoomRunError
  activity?: RoomActivity
}

export interface RoomSnapshot {
  room: RoomSummary
  members: RoomMember[]
  messages: RoomTranscriptEntry[]
  runs: RoomRun[]
  hasOlder: boolean
  historyAfterSeq: number
  contextAfterSeq: number
  paused: boolean
  stoppedMemberIds: string[]
}

export type RoomClearAction = 'context' | 'history' | 'reset'

export interface RoomClearInput {
  roomId: string
  action: RoomClearAction
}

export interface RoomSendInput {
  roomId: string
  requestId: string
  text: string
  replyTo?: string
}

export type RoomError = 'invalid' | 'not-found' | 'conflict' | 'handle-taken' | 'in-use' | 'paused' | 'busy' | 'storage'
export type RoomResult<T> = { ok: true; value: T } | { ok: false; code: RoomError }
export type RoomsEvent = { type: 'catalog' } | { type: 'room'; roomId: string } |
  { type: 'activity'; roomId: string; runId: string; activity: RoomActivity }
import type { ThinkingLevel } from './types'

