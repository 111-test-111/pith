/** Provider-reported subsets of output. Missing fields remain unknown.
 * Totals already include both, even when only some requests report a split. */
export interface OutputUsage {
  reasoning?: number
  imageOutput?: number
}

export function addReportedOutput(target: OutputUsage, source: unknown): OutputUsage {
  if (!source || typeof source !== 'object') return target
  for (const key of ['reasoning', 'imageOutput'] as const) {
    const count = (source as Record<string, unknown>)[key]
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) {
      target[key] = (target[key] ?? 0) + count
    }
  }
  return target
}
