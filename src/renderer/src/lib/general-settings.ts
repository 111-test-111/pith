import { useEffect, useState, useSyncExternalStore } from 'react'
import type { AppInfoDTO } from '../../../shared/types'

// General unmounts on exit. Seed it at boot and retain only values confirmed
// by main, never a draft or an optimistic toggle.
let current: Partial<AppInfoDTO> | undefined
const listeners = new Set<() => void>()

export function applyGeneralSettings(values: Partial<AppInfoDTO>): void {
  current = { ...current, ...values }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useGeneralSettings() {
  const settings = useSyncExternalStore(subscribe, () => current)
  const [loading, setLoading] = useState(settings === undefined)

  useEffect(() => {
    let active = true
    const requested = current
    void window.pi.appInfo().then(info => {
      // A save can finish while the opening read is still in flight.
      if (active && current === requested) applyGeneralSettings(info)
    }).catch(() => {}).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return { settings: settings ?? {}, loading }
}
