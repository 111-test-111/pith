import type { AgentSession, CompactionModelOverride } from '@earendil-works/pi-coding-agent'
import { SAFETY_TOKENS } from './context-budget'

/** Keep the SDK's native cut points, paired tools and overflow handling. A
 * short-output model need not pay a 16K reply reserve, and on a small window
 * the SDK's default 20K recent tail can exceed the threshold itself. */
export function tuneCompaction(session: AgentSession | undefined): void {
  const model = session?.model
  if (!session || !model || model.api === 'pi-virtual') return
  const { contextWindow: window, maxTokens } = model
  if (!Number.isSafeInteger(window) || window <= SAFETY_TOKENS || !Number.isSafeInteger(maxTokens) || maxTokens <= 0) return
  const settings = session.settingsManager
  const current = settings.getCompactionSettings(model)
  if (!current.enabled) return
  // Avoid consuming more than half a small window with Pi's default
  // reserve. Leave at least a third of the threshold for history to fold.
  const reserve = Math.min(current.reserveTokens, maxTokens + SAFETY_TOKENS, Math.floor(window / 2))
  const tail = (reserved: number) => Math.floor(Math.max(0, window - reserved) * 2 / 3)
  if (reserve === current.reserveTokens && current.keepRecentTokens <= tail(reserve)) return

  // getSettings() includes trusted project and in-memory overrides. Explicit
  // values, even zero or values equal to Pi defaults, win independently.
  const config = settings.getSettings().compaction
  const key = `${model.provider}/${model.id}`
  const override = config?.modelOverrides?.[key]
  const patch: CompactionModelOverride = {}
  if (reserve < current.reserveTokens && override?.reserveTokens === undefined && config?.reserveTokens === undefined) {
    patch.reserveTokens = reserve
  }
  const keep = tail(patch.reserveTokens ?? current.reserveTokens)
  if (keep > 0 && keep < current.keepRecentTokens && override?.keepRecentTokens === undefined && config?.keepRecentTokens === undefined) {
    patch.keepRecentTokens = keep
  }
  if (Object.keys(patch).length) settings.applyOverrides({ compaction: { modelOverrides: { [key]: patch } } })
}
