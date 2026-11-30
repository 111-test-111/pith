export const MEMORY_SEARCH_TOOL = 'pith_memory_search'
export const MEMORY_TITLE_LIMIT = 80
export const MEMORY_BODY_LIMIT = 800
export const MEMORY_ALIAS_COUNT_LIMIT = 8
export const MEMORY_ALIAS_LENGTH_LIMIT = 40
export const MEMORY_QUERY_LIMIT = 256
export const MEMORY_PAGE_SIZE = 30
export const MEMORY_TOOL_SEARCH_LIMIT = 3
export const MEMORY_TOOL_LIST_LIMIT = 10

export interface MemoryRef {
  id: string
  revision: number
}

/** The version of a memory's text that reached a prepared model request. */
export interface MemoryExcerpt {
  id: string
  title: string
  excerpt: string
}

export interface MemorySource {
  sessionId: string
  sessionPath: string
  entryId: string
}

export interface MemorySourceTarget {
  sessionId: string
  sessionPath: string
  role: 'user' | 'assistant'
  entryId?: string
  timestamp: number
}

export interface MemorySourceLocation extends MemorySource {
  role: MemorySourceTarget['role']
  timestamp: number
}

export interface MemoryDraft {
  title: string
  body: string
  pinned: boolean
  aliases?: string[]
}

export interface MemoryRecord extends MemoryRef, MemoryDraft {
  aliases: string[]
  source?: MemorySource
  createdAt: number
  updatedAt: number
}

export interface MemorySaveRequest extends MemoryDraft {
  expected?: MemoryRef
  source?: MemorySourceTarget
}

export interface MemoryListRequest {
  query: string
  offset: number
}

export interface MemoryList {
  records: MemoryRecord[]
  total: number
  enabled: boolean
  pinned: MemoryRef | null
}

export interface MemoryFileLocation {
  filePath: string
  directoryPath: string
}

export type MemoryOrganizationFolder = 'backup' | 'logs'
export type MemoryOrganizationError = 'empty' | 'backupFailed' | 'modelUnavailable' | 'modelFailed' | 'incomplete' | 'conflict' | 'saveFailed' | 'timeout'

export interface MemoryOrganizationState {
  revision: number
  running: boolean
  lastCompletedAt: number | null
  error: MemoryOrganizationError | null
}

export type MemoryError = 'invalid' | 'conflict' | 'unavailable' | 'sourceUnavailable'
export type MemoryResult<T> = { ok: true; value: T } | { ok: false; error: MemoryError; current?: MemoryRecord }

export type MemoryToolUnavailableReason = 'disabled' | 'empty' | 'unavailable'

export function memoryLength(text: string): number {
  return Array.from(text).length
}
