import { useSyncExternalStore } from 'react'

const ACCENT_KEY = 'pi-app:accent'
const DEFAULT_ACCENT = 'indigo'

/** Settings follows the hue wheel from the default. Colors live in styles.css. */
export const ACCENT_PRESETS = [
  'indigo', 'violet', 'pink', 'rose', 'orange', 'amber',
  'green', 'emerald', 'teal', 'cyan', 'sky', 'blue'
] as const

export function applyAccent(accent: string): void {
  document.documentElement.dataset.accent = accent
}

function isAccentId(value: string | null): value is string {
  return ACCENT_PRESETS.some(preset => preset === value)
}

let currentAccent: string = DEFAULT_ACCENT
/** Lazily initialized on first read so module import never touches storage. */
let initialized = false

const listeners = new Set<() => void>()

function init(): void {
  if (initialized) return
  initialized = true
  try {
    const storedAccent = window.localStorage.getItem(ACCENT_KEY)
    if (isAccentId(storedAccent)) currentAccent = storedAccent
  } catch {
    /* storage can be unavailable; the defaults still apply */
  }
}

function getAccent(): string {
  init()
  return currentAccent
}

function persist(value: string): void {
  try {
    window.localStorage.setItem(ACCENT_KEY, value)
  } catch {
    /* persistence is best-effort; the in-memory value still applies */
  }
}

export function setAccent(next: string): void {
  if (!isAccentId(next) || getAccent() === next) return
  currentAccent = next
  persist(next)
  applyAccent(next)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Subscribable accent preference shared by the app shell and Settings. */
export function useAccent(): [string, typeof setAccent] {
  const accent = useSyncExternalStore(subscribe, getAccent)
  return [accent, setAccent]
}
