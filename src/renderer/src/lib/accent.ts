import { useSyncExternalStore } from 'react'

const ACCENT_KEY = 'pi-app:accent'

/** Keep persisted IDs stable. Each well samples the same tones as the composer. */
export const ACCENT_PRESETS = [
  'blue', 'indigo', 'violet', 'pink', 'rose', 'orange',
  'amber', 'green', 'emerald', 'teal', 'cyan', 'sky'
] as const

type Accent = typeof ACCENT_PRESETS[number]
const DEFAULT_ACCENT = ACCENT_PRESETS[0]
const listeners = new Set<() => void>()
let current: Accent | undefined

function readAccent(): Accent {
  try {
    const id = window.localStorage.getItem(ACCENT_KEY)
    return ACCENT_PRESETS.find(preset => preset === id) ?? DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

function getAccent(): Accent {
  return current ??= readAccent()
}

/** Called before mounting React, including on a fresh or legacy profile. */
export function initAccent(): void {
  document.documentElement.dataset.accent = getAccent()
}

function publish(value: Accent): void {
  if (current === value) return
  current = value
  document.documentElement.dataset.accent = value
  for (const listener of listeners) listener()
}

export function setAccent(next: string): void {
  const value = ACCENT_PRESETS.find(preset => preset === next)
  if (!value || getAccent() === value) return
  try {
    window.localStorage.setItem(ACCENT_KEY, value)
  } catch {
    // The current window can still use the new preset without persistence.
  }
  publish(value)
}

function onStorage(event: StorageEvent): void {
  if (event.storageArea === window.localStorage && (event.key === ACCENT_KEY || event.key === null)) {
    publish(readAccent())
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) window.removeEventListener('storage', onStorage)
  }
}

export function useAccent(): [Accent, typeof setAccent] {
  return [useSyncExternalStore(subscribe, getAccent), setAccent]
}
