import { createHash } from 'node:crypto'
import type { RequestPrefixDTO } from '../../../shared/types'

interface InputItem { hash: string; system: boolean }
export interface RequestFingerprint {
  model: string
  tools: string
  system: string
  settings: string
  items: InputItem[]
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('base64')
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

// Anthropic moves its ephemeral cache breakpoint with the request tail. Never
// remove similarly named data inside tool arguments, schemas or JSON strings.
function block(value: unknown): unknown {
  if (!object(value) || !object(value.cache_control) || value.cache_control.type !== 'ephemeral') return value
  const { cache_control: _, ...rest } = value
  return rest
}
const blocks = (value: unknown) => Array.isArray(value) ? value.map(block) : value

/** Compare the actual adapter payload, keeping only bounded, session-local
 * digests. Unsupported transports (including deltas) have no comparable prefix. */
export function fingerprint(payload: unknown, model: { provider: string; id: string; api: string; baseUrl: string }): RequestFingerprint | null {
  try {
    if (!object(payload) || payload.previous_response_id) return null
    const body = object(payload.request) ? payload.request : payload
    const items = body.messages ?? body.input ?? body.contents
    if (!Array.isArray(items) || items.length > 8192 || !items.length || body.previous_response_id) return null
    const ephemeralBlocks = model.api === 'anthropic-messages' || model.api === 'openai-completions'
    return {
      model: hash([model.provider, model.id, model.api, model.baseUrl, payload.model, body.model]),
      tools: hash([ephemeralBlocks ? blocks(body.tools) : body.tools, body.functions, body.tool_choice, body.toolConfig]),
      system: hash([ephemeralBlocks ? blocks(body.system) : body.system, body.instructions, body.systemInstruction]),
      settings: hash([body.prompt_cache_key, body.prompt_cache_retention, body.cachedContent, body.response_format,
        body.text, body.reasoning, body.thinking, body.reasoning_effort]),
      items: items.map(item => ({
        system: object(item) && (item.role === 'system' || item.role === 'developer'),
        hash: hash(ephemeralBlocks && object(item) && Array.isArray(item.content) ? { ...item, content: blocks(item.content) } : item)
      }))
    }
  } catch { return null } // A diagnostic must never block the adapter.
}

export function comparePrefix(previous: RequestFingerprint | null, current: RequestFingerprint | null): RequestPrefixDTO {
  if (!current || !previous) return { status: current ? 'baseline' : 'unknown', matched: 0, previous: 0 }
  const count = previous.items.length
  for (const key of ['model', 'tools', 'system', 'settings'] as const) {
    if (previous[key] !== current[key]) return { status: key, matched: 0, previous: count }
  }
  let matched = 0
  while (matched < count && previous.items[matched].hash === current.items[matched]?.hash) matched++
  const system = previous.items[matched]?.system || current.items[matched]?.system
  return { status: matched === count ? 'preserved' : system ? 'system' : 'messages', matched, previous: count }
}
