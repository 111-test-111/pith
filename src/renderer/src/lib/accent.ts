import { useSyncExternalStore } from 'react'

const ACCENT_KEY = 'pi-app:accent'
const DEFAULT_ACCENT = 'indigo'

/** Swatch colors: the light-mode `--primary` of each preset, lifted a touch so
 * the dot reads as a paint chip rather than a filled button. Keep the chroma in
 * step with `styles.css` — the swatches are the presets' visual identity. The
 * row walks the hue wheel starting from the default. */
export const ACCENT_PRESETS = [
  { id: 'indigo', color: 'oklch(0.59 0.18 275)' },
  { id: 'violet', color: 'oklch(0.59 0.2 300)' },
  { id: 'pink', color: 'oklch(0.62 0.17 345)' },
  { id: 'rose', color: 'oklch(0.61 0.165 15)' },
  { id: 'orange', color: 'oklch(0.64 0.15 50)' },
  { id: 'amber', color: 'oklch(0.67 0.13 68)' },
  { id: 'green', color: 'oklch(0.6 0.12 148)' },
  { id: 'emerald', color: 'oklch(0.59 0.12 163)' },
  { id: 'teal', color: 'oklch(0.6 0.1 190)' },
  { id: 'cyan', color: 'oklch(0.61 0.105 215)' },
  { id: 'sky', color: 'oklch(0.62 0.12 235)' },
  { id: 'blue', color: 'oklch(0.59 0.16 255)' }
] as const

export function applyAccent(accent: string): void {
  document.documentElement.dataset.accent = accent
}

function isAccentId(value: string | null): value is string {
  return ACCENT_PRESETS.some(preset => preset.id === value)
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
