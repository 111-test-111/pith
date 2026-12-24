import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'pi-app:corner-style'
type CornerStyle = 'squircle' | 'round'
const listeners = new Set<() => void>()

function read(): CornerStyle {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'round' ? 'round' : 'squircle'
  } catch {
    return 'squircle'
  }
}

export function getCornerStyle(): CornerStyle {
  return document.documentElement.dataset.cornerStyle === 'round' ? 'round' : 'squircle'
}

function apply(style: CornerStyle): void {
  const root = document.documentElement
  if (root.dataset.cornerStyle === style) return
  root.dataset.cornerStyle = style
  for (const listener of listeners) listener()
}

function onStorage(event: StorageEvent): void {
  if (event.storageArea === window.localStorage && (event.key === STORAGE_KEY || event.key === null)) apply(read())
}

/** Apply before first render and keep other windows in sync even with Settings closed. */
export function initCornerStyle(): void {
  apply(read())
  window.addEventListener('storage', onStorage)
}

export function setCornerStyle(next: string): void {
  if (next !== 'squircle' && next !== 'round') return
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // The current window can still use the selected style.
  }
  apply(next)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useCornerStyle(): CornerStyle {
  return useSyncExternalStore(subscribe, getCornerStyle)
}
