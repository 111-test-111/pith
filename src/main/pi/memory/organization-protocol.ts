import type { MemoryDraft, MemoryRecord, MemoryRef } from '../../../shared/memory'

export const MEMORY_ORGANIZATION_LOG_LIMIT = 2000

export interface MemoryOrganizationArchive {
  archive: string
  completedAt: number
}

export interface MemoryOrganizationSnapshot {
  records: MemoryRecord[]
  previousArchive: string | null
}

export interface MemoryOrganizationUpdate extends Pick<MemoryDraft, 'title' | 'body'> {
  id: string
  aliases: string[]
}

export interface MemoryOrganizationMerge {
  id: string
  into: string
}

export interface MemoryOrganizationPlan {
  updates: MemoryOrganizationUpdate[]
  merges: MemoryOrganizationMerge[]
  log: string
}

export interface MemoryOrganizationCommit {
  archive: string
  previousArchive: string | null
  expected: MemoryRef[]
  logPath: string
  plan: MemoryOrganizationPlan
}

export type MemoryOrganizationCommitResult =
  | { ok: true; completedAt: number }
  | { ok: false; error: 'conflict' | 'invalid' }
