import {
  MEMORY_ALIAS_COUNT_LIMIT, MEMORY_ALIAS_LENGTH_LIMIT, MEMORY_BODY_LIMIT, MEMORY_TITLE_LIMIT, memoryLength, type MemoryDraft
} from '../../../shared/memory'
import { normalizeSearchText } from '../session-search-text'

function cleanAliases(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MEMORY_ALIAS_COUNT_LIMIT) return null
  const unique = new Map<string, string>()
  for (const value of input) {
    if (typeof value !== 'string' || value.length > MEMORY_ALIAS_LENGTH_LIMIT * 2 || /[\r\n\0,，、]/u.test(value)) return null
    const alias = value.trim()
    const length = memoryLength(alias)
    if (length < 2 || length > MEMORY_ALIAS_LENGTH_LIMIT) return null
    const normalized = normalizeSearchText(alias)
    if (!unique.has(normalized)) unique.set(normalized, alias)
  }
  return [...unique.values()]
}

export function prepareMemoryContent(draft: Pick<MemoryDraft, 'title' | 'body' | 'aliases'>) {
  const title = typeof draft.title === 'string' ? draft.title.trim() : ''
  const body = typeof draft.body === 'string' ? draft.body.trim().replace(/\r\n?/g, '\n') : ''
  if (!title || !body || /[\r\n\0]/u.test(title) || body.includes('\0') ||
      memoryLength(title) > MEMORY_TITLE_LIMIT || memoryLength(body) > MEMORY_BODY_LIMIT) return null
  const normalizedTitle = normalizeSearchText(title)
  const normalizedBody = normalizeSearchText(body)
  const aliases = draft.aliases === undefined ? undefined : cleanAliases(draft.aliases)
  if (!normalizedTitle || !normalizedBody || aliases === null) return null
  return { title, body, normalizedTitle, normalizedBody, aliases, normalizedAliases: aliases?.map(normalizeSearchText).join('\n') }
}
