import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'pi-app:show-file-changes'
const listeners = new Set<() => void>()
let current: boolean | undefined
let watchingStorage = false

function read(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) !== 'off' }
  catch { return true }
}

function get(): boolean {
  return current ??= read()
}

function publish(next: boolean): void {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

function set(next: boolean): void {
  try { window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off') }
  catch { /* Keep the live preference if storage is unavailable. */ }
  publish(next)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!watchingStorage) {
    watchingStorage = true
    window.addEventListener('storage', (event) => {
      if (event.storageArea === window.localStorage && (event.key === STORAGE_KEY || event.key === null)) publish(read())
    })
  }
  return () => { listeners.delete(listener) }
}

/** Visibility of the transcript's changed-file cards. */
export function useShowFileChanges(): [boolean, (next: boolean) => void] {
  return [useSyncExternalStore(subscribe, get), set]
}
