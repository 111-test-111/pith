import { useSyncExternalStore } from 'react'
import type { UsageStatsDTO } from '../../../shared/types'

let snapshot: UsageStatsDTO | null = null
let stop: (() => void) | undefined
const listeners = new Set<() => void>()

function publish(next: UsageStatsDTO): void {
  snapshot = next
  for (const listener of listeners) listener()
}

/** Connect once at shell startup. Opening a Settings section only reads memory. */
export function initUsageStats(): void {
  if (stop) return
  let active = true
  let updated = false
  const unsubscribe = window.pi.onUsageStatsUpdated(stats => {
    updated = true
    publish(stats)
  })
  stop = () => {
    active = false
    unsubscribe()
  }
  // Subscribe before asking for the current snapshot, so bootstrap cannot
  // miss a refresh. A push that arrived meanwhile wins over the IPC reply.
  void window.pi.usageStats().then(stats => {
    if (active && !updated && stats) publish(stats)
  }).catch(() => { /* keep the latest snapshot and accept future pushes */ })
}

if (import.meta.hot) {
  if (import.meta.hot.data.connected) initUsageStats()
  import.meta.hot.dispose(data => {
    data.connected = !!stop
    stop?.()
  })
}

const getSnapshot = () => snapshot
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useUsageStats(): UsageStatsDTO | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
