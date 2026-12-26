export const HISTORY_MODES = ['both', 'auto', 'search'] as const
export type HistoryMode = typeof HISTORY_MODES[number]
export const DEFAULT_HISTORY_MODE: HistoryMode = 'both'
export const DEFAULT_HISTORY_EVIDENCE = true

export function isHistoryMode(value: unknown): value is HistoryMode {
  return HISTORY_MODES.some(mode => value === mode)
}
