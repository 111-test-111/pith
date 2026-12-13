/** A new-chat default. Each ordinary chat keeps its original selection. */
export const TOOL_PRESETS = ['general', 'coding', 'remote', 'browser'] as const
export type ToolPreset = typeof TOOL_PRESETS[number]

export function isToolPreset(value: unknown): value is ToolPreset {
  return TOOL_PRESETS.some(preset => preset === value)
}
