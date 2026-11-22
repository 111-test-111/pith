/**
 * models.dev publishes what a model can reason at, not whether pi can drive
 * it: its `reasoning_options` list the provider's own vocabulary (`toggle`,
 * an `effort` ladder, a `budget_tokens` range). models.json expresses the same
 * thing as a `thinkingLevelMap` — pi level → provider value, `null` for a
 * level the model does not offer — so the catalog has to be translated before
 * it can be written into a model entry.
 */

/** pi's thinking ladder, in the order the app and the SDK share. */
export const THINKING_LADDER = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const

export type LadderLevel = (typeof THINKING_LADDER)[number]

/**
 * Effort tokens that name one of those levels. `default` names none of them
 * (it asks for the provider's own default), so it is skipped.
 */
const EFFORT_LEVELS: Record<string, LadderLevel> = {
  none: 'off',
  off: 'off',
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max'
}

/** Same shape models.json carries (see `ThinkingLevelMap` in the SDK). */
export type CatalogThinkingLevelMap = Record<string, string | null>

/**
 * Derive a `thinkingLevelMap` from one models.dev entry: the published effort
 * ladder becomes the supported pi levels (mapped to the provider's own token)
 * and every other level is ruled out with `null`, which is what overrides the
 * provider default. A `toggle` option leaves `off` at the provider default —
 * thinking can be switched off — while a ladder with neither `none` nor
 * `toggle` means the model always reasons, so `off` is ruled out too.
 *
 * Returns undefined when the listing publishes no usable ladder: a
 * non-reasoning model, a toggle-only model, budget-token ranges only, or an
 * effort list of tokens pi has no level for.
 */
export function catalogThinkingLevelMap(rawModel: {
  reasoning?: unknown
  reasoning_options?: unknown
}): CatalogThinkingLevelMap | undefined {
  if (rawModel.reasoning !== true) return undefined
  const options = Array.isArray(rawModel.reasoning_options) ? rawModel.reasoning_options : []
  const efforts = new Map<LadderLevel, string>()
  let toggle = false
  for (const option of options) {
    if (typeof option !== 'object' || option === null) continue
    const record = option as Record<string, unknown>
    if (record.type === 'toggle') {
      toggle = true
      continue
    }
    if (record.type !== 'effort' || !Array.isArray(record.values)) continue
    for (const value of record.values) {
      if (typeof value !== 'string') continue
      const token = value.trim().toLocaleLowerCase()
      const level = EFFORT_LEVELS[token]
      if (level && !efforts.has(level)) efforts.set(level, token)
    }
  }
  if (efforts.size === 0) return undefined
  const map: CatalogThinkingLevelMap = {}
  for (const level of THINKING_LADDER) {
    const value = efforts.get(level)
    if (value) map[level] = value
    else if (level === 'off' && toggle) continue
    else map[level] = null
  }
  return map
}
