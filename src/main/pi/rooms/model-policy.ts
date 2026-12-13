import type { RoomBotPresetId } from '../../../shared/rooms'

interface Candidate {
  provider: string
  id: string
  api: string
  type?: string
  input: readonly string[]
}

// Families rather than single release IDs keep the preference valid across model
// updates. Candidates still come from the application's authenticated catalog.
const families = {
  astra: /^gpt-(\d+(?:\.\d+)*)-astra$/,
  sol: /^gpt-(\d+(?:\.\d+)*)-sol$/,
  terra: /^gpt-(\d+(?:\.\d+)*)-terra$/,
  opus: /^claude-opus-(\d+(?:-\d+)*)$/,
  sonnet: /^claude-sonnet-(\d+(?:-\d+)*)$/,
  deepseekPro: /^deepseek-v(\d+(?:\.\d+)*)-pro$/,
  deepseekFlash: /^deepseek-(?:v(\d+(?:\.\d+)*)-)?flash$/
} as const

type Family = keyof typeof families
type Tier = readonly [provider: string, family: Family]

const preference: Record<RoomBotPresetId, readonly Tier[]> = {
  coordinator: [
    ['openai-codex', 'astra'], ['openai', 'astra'], ['openrouter/openai', 'astra'],
    ['anthropic', 'opus'], ['deepseek', 'deepseekPro'], ['openai-codex', 'sol'], ['openai', 'sol']
  ],
  reviewer: [
    ['anthropic', 'opus'], ['openai-codex', 'astra'], ['openai', 'astra'], ['deepseek', 'deepseekPro'],
    ['openrouter/anthropic', 'opus'], ['anthropic', 'sonnet'], ['openai-codex', 'sol']
  ],
  qa: [
    ['openai-codex', 'sol'], ['anthropic', 'sonnet'], ['openai', 'sol'], ['deepseek', 'deepseekFlash'],
    ['openrouter/anthropic', 'sonnet'], ['openrouter/openai', 'sol']
  ],
  'code-guide': [
    ['openai-codex', 'sol'], ['openai-codex', 'astra'], ['openai', 'sol'], ['anthropic', 'sonnet'],
    ['deepseek', 'deepseekPro'], ['openrouter/openai', 'sol']
  ],
  docs: [
    ['anthropic', 'sonnet'], ['openai', 'terra'], ['openai-codex', 'terra'], ['openrouter/anthropic', 'sonnet'],
    ['openai', 'sol'], ['deepseek', 'deepseekFlash']
  ],
  contrarian: [
    ['anthropic', 'opus'], ['deepseek', 'deepseekPro'], ['openai', 'astra'], ['openai-codex', 'astra'],
    ['openrouter/anthropic', 'opus'], ['openrouter/deepseek', 'deepseekPro'], ['anthropic', 'sonnet']
  ]
}

const versions = new Intl.Collator('en', { numeric: true })

export function preferredRoomPresetModel<T extends Candidate>(presetId: RoomBotPresetId, candidates: readonly T[]): T | null {
  const searchable = candidates.flatMap(model => {
    if (model.api === 'pi-virtual' || (model.type !== undefined && model.type !== 'chat') || !model.input.includes('text')) return []
    const [namespace, routedId, extra] = model.id.toLowerCase().split('/')
    if (extra !== undefined || (routedId !== undefined && model.provider !== 'openrouter')) return []
    const provider = routedId === undefined ? model.provider : `${model.provider}/${namespace}`
    const id = routedId ?? namespace
    const familyId = id.replace(/-(?:\d{4}-\d{2}-\d{2}|\d{8})$/, '')
    return [{ model, provider, id, familyId }]
  })
  for (const [provider, family] of preference[presetId]) {
    const ranked = searchable.flatMap(candidate => {
      if (candidate.provider !== provider) return []
      const match = families[family].exec(candidate.familyId)
      if (!match) return []
      return [{ ...candidate, version: match[1] ?? '' }]
    }).sort((a, b) => {
      // DeepSeek's bare Flash alias follows the current release. Within the
      // same numbered family, prefer the vendor alias to the dated snapshot.
      const latest = family === 'deepseekFlash' ? Number(!b.version) - Number(!a.version) : 0
      return latest || versions.compare(b.version, a.version) ||
        Number(b.id === b.familyId) - Number(a.id === a.familyId) || b.id.localeCompare(a.id, 'en')
    })
    if (ranked[0]) return ranked[0].model
  }
  return null
}
