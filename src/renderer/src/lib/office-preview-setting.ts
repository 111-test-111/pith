import { useSyncExternalStore } from 'react'

let enabled: boolean | undefined
let revision = 0
let unsubscribe: (() => void) | undefined
const listeners = new Set<() => void>()

function apply(value: boolean): void {
  revision++
  if (enabled === value) return
  enabled = value
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    unsubscribe = window.pi.onOfficePreviewEnabledChanged?.(apply)
    const requested = revision
    void window.pi.officePreviewEnabled?.().then(value => {
      if (revision === requested) apply(value)
    }, () => {
      if (revision === requested) apply(false)
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      unsubscribe?.()
      unsubscribe = undefined
      enabled = undefined
      revision++
    }
  }
}

export function useOfficePreviewEnabled(): boolean | undefined {
  return useSyncExternalStore(subscribe, () => enabled)
}

export async function setOfficePreviewEnabled(value: boolean): Promise<void> {
  const requested = revision
  const saved = await window.pi.setOfficePreviewEnabled(value)
  if (revision === requested) apply(saved)
}
