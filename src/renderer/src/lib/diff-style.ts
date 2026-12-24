import { useState, useSyncExternalStore } from 'react'
import type { DiffLayout } from './diff-layout'

/** Renderer appearance preferences shared by all diff surfaces and windows. */
function diffPreference<T extends string>(key: string, fallback: T, alternative: T) {
  const listeners = new Set<() => void>()
  let snapshot: { value: T } | undefined
  let watchingStorage = false

  function read(): T {
    try { return window.localStorage.getItem(key) === alternative ? alternative : fallback }
    catch { return fallback }
  }

  function getSnapshot() {
    return snapshot ??= { value: read() }
  }

  function publish(value: T) {
    if (snapshot?.value === value) return
    snapshot = { value }
    for (const listener of listeners) listener()
  }

  function set(value: string) {
    if (value !== fallback && value !== alternative) return
    try { window.localStorage.setItem(key, value) }
    catch { /* The preference still applies to this window. */ }
    publish(value === alternative ? alternative : fallback)
  }

  function subscribe(listener: () => void) {
    listeners.add(listener)
    if (!watchingStorage) {
      watchingStorage = true
      window.addEventListener('storage', event => {
        if (event.storageArea === window.localStorage && (event.key === key || event.key === null)) publish(read())
      })
    }
    return () => { listeners.delete(listener) }
  }

  function useSnapshot() {
    return useSyncExternalStore(subscribe, getSnapshot)
  }

  return { set, useSnapshot }
}

const style = diffPreference('pi-app:diff-style', 'detailed', 'simple')
const layout = diffPreference<DiffLayout>('pi-app:diff-layout', 'stacked', 'side-by-side')

export const setDiffStyle = style.set
export const setDefaultDiffLayout = layout.set
export function useDiffStyle() { return style.useSnapshot().value }
export function useDefaultDiffLayout() { return layout.useSnapshot().value }

/** A toolbar override lasts only until the next change to the global default. */
export function useDiffLayout() {
  const preference = layout.useSnapshot()
  const [override, setOverride] = useState<{ preference: typeof preference; value: DiffLayout }>()
  const current = override?.preference === preference ? override.value : preference.value
  return [current, (value: DiffLayout) => setOverride({ preference, value })] as const
}
