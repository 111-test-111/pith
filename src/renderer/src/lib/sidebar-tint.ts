import { useSyncExternalStore } from 'react'

// Missing is the platform material. An explicit legacy 'off' requests a
// solid sidebar, while only 'on' opts into the user's accent on top.
const STORAGE_KEY = 'pi-app:sidebar-glass'
type SidebarTint = 'default' | 'on' | 'off'
let current: SidebarTint | undefined
const listeners = new Set<() => void>()

function get(): SidebarTint {
  if (current === undefined) {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY)
      current = value === 'on' || value === 'off' ? value : 'default'
    } catch {
      current = 'default'
    }
  }
  return current
}

function set(enabled: boolean): void {
  const next = enabled ? 'on' : 'off'
  if (get() === next) return
  current = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    /* persistence is best-effort; the in-memory value still applies */
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSidebarTintMode(): SidebarTint {
  return useSyncExternalStore(subscribe, get)
}

export function useSidebarTint(): [boolean, (next: boolean) => void] {
  return [useSidebarTintMode() === 'on', set]
}
