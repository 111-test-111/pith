import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'

/** The workspace drains link requests into its browser store, where they wait for pane mount and consent. */
export const BROWSER_OPEN_LINK_EVENT = 'pith:browser-open-link'

const pendingUrls: string[] = []

export function requestBrowserOpenLink(url: string): void {
  pendingUrls.push(url)
  window.dispatchEvent(new CustomEvent(BROWSER_OPEN_LINK_EVENT))
}

/** Drain queued links on pane mount and event delivery. */
export function drainPendingBrowserOpenLinks(): string[] {
  return pendingUrls.splice(0, pendingUrls.length)
}

export const LINK_OPEN_MODES = ['embedded', 'system', 'contextual'] as const
type LinkOpenMode = typeof LINK_OPEN_MODES[number]
type WebLinkView = 'conversation' | 'other'
export type LinkModifiers = Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>
export const WebLinkViewContext = createContext<WebLinkView>('other')

const OPEN_LINKS_PREF_KEY = 'pi-app:open-links-in-browser'
const listeners = new Set<() => void>()
let linkOpenMode: LinkOpenMode | undefined

function isLinkOpenMode(value: string | null): value is LinkOpenMode {
  return LINK_OPEN_MODES.some((mode) => mode === value)
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function getLinkOpenMode(): LinkOpenMode {
  if (linkOpenMode === undefined) {
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(OPEN_LINKS_PREF_KEY)
    } catch { /* use the default if storage is unavailable */ }
    // Migrate an explicit choice from the old boolean switch.
    if (stored === 'true') stored = 'embedded'
    else if (stored === 'false') stored = 'system'
    linkOpenMode = isLinkOpenMode(stored) ? stored : 'contextual'
  }
  return linkOpenMode
}

export function setLinkOpenMode(value: string): void {
  if (!isLinkOpenMode(value) || value === getLinkOpenMode()) return
  linkOpenMode = value
  try {
    window.localStorage.setItem(OPEN_LINKS_PREF_KEY, value)
  } catch { /* retain the in-memory setting */ }
  for (const cb of listeners) cb()
}

export function useLinkOpenMode() {
  return { linkOpenMode: useSyncExternalStore(subscribe, getLinkOpenMode), setLinkOpenMode }
}

export async function openWebLink(url: string, view: WebLinkView, modifiers?: LinkModifiers): Promise<void> {
  const mode = getLinkOpenMode()
  const modified = modifiers?.metaKey || modifiers?.ctrlKey || modifiers?.shiftKey || modifiers?.altKey
  if (/^https?:\/\//i.test(url) && !modified && (mode === 'embedded' || (mode === 'contextual' && view === 'conversation'))) {
    requestBrowserOpenLink(url)
    return
  }
  await window.pi.openExternal(url)
}

export function useOpenWebLink() {
  const view = useContext(WebLinkViewContext)
  return useCallback((url: string, modifiers?: LinkModifiers) => openWebLink(url, view, modifiers), [view])
}
