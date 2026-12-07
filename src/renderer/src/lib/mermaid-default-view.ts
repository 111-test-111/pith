import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'pi-app:mermaid-default-view'
type MermaidView = 'preview' | 'source'
let current: MermaidView | undefined
let watchingStorage = false
const listeners = new Set<() => void>()

function readView(): MermaidView {
  try { return window.localStorage.getItem(STORAGE_KEY) === 'source' ? 'source' : 'preview' }
  catch { return 'preview' }
}

function getView(): MermaidView {
  return current ??= readView()
}

function publish(next: MermaidView): void {
  if (next === getView()) return
  current = next
  for (const listener of listeners) listener()
}

export function setMermaidDefaultView(value: string): void {
  if (value !== 'preview' && value !== 'source') return
  try { window.localStorage.setItem(STORAGE_KEY, value) }
  catch { /* The preference still applies to this window. */ }
  publish(value)
}

function onStorage(event: StorageEvent): void {
  if (event.storageArea === window.localStorage && (event.key === STORAGE_KEY || event.key === null)) publish(readView())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!watchingStorage) {
    watchingStorage = true
    window.addEventListener('storage', onStorage)
  }
  return () => { listeners.delete(listener) }
}

/** A renderer preference shared by Mermaid blocks in every Markdown surface. */
export function useMermaidDefaultView(): MermaidView {
  return useSyncExternalStore(subscribe, getView)
}
