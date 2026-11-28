/** Clone SDK data for IPC, dropping functions and symbols and encoding dates. */
export function serialize(value: unknown): unknown {
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, val) => {
        if (typeof val === 'function' || typeof val === 'symbol') return undefined
        if (val instanceof Date) return val.toISOString()
        return val
      })
    )
  } catch (error) {
    throw new Error('Failed to serialize IPC payload', { cause: error })
  }
}
