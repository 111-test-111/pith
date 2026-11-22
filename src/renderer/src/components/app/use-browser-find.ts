import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { BrowserFindResult } from '../../../../shared/browser.ts'

const FIND_DEBOUNCE_MS = 200

interface FindSession {
  enabled: boolean
  open: boolean
  query: string
  guestId: number | null
  revision: number
  submittedRevision: number | null
  debounce: number | null
  frame: number | null
  step: number
}

function clearHighlight(session: FindSession): void {
  const revision = ++session.revision
  if (session.guestId === null || session.submittedRevision === null) return
  session.submittedRevision = null
  window.pi.browserFind({ guestId: session.guestId, revision, query: '' })
}

function sendFind(session: FindSession): void {
  const { open, query, guestId, revision, step } = session
  if (!open || !query || guestId === null) return
  if (step === 0 && session.submittedRevision === revision) return
  session.submittedRevision = revision
  session.step = 0
  window.pi.browserFind({ guestId, revision, query, ...(step !== 0 && { step }) })
}

function cancelDebounce(session: FindSession): void {
  if (session.debounce === null) return
  window.clearTimeout(session.debounce)
  session.debounce = null
}

function debounceFind(session: FindSession): void {
  session.debounce = window.setTimeout(() => {
    session.debounce = null
    sendFind(session)
  }, FIND_DEBOUNCE_MS)
}

function cancelPendingFind(session: FindSession): void {
  cancelDebounce(session)
  if (session.frame !== null) window.cancelAnimationFrame(session.frame)
  session.frame = null
  session.step = 0
}

export function useBrowserFind(enabled: boolean, restart: number) {
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCount, setFindCount] = useState<BrowserFindResult | null>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  // Input events invalidate the live revision synchronously, before any IPC
  // result can arrive between the event and React's commit.
  const sessionRef = useRef<FindSession>({
    enabled, open: false, query: '', guestId: null, revision: 0,
    submittedRevision: null, debounce: null, frame: null, step: 0
  })

  const openFind = useCallback(() => {
    const session = sessionRef.current
    if (!session.enabled) return
    if (!session.open) {
      session.open = true
      setFindOpen(true)
      if (session.query) debounceFind(session)
    }
    findInputRef.current?.focus()
  }, [])

  const closeFind = useCallback(() => {
    const session = sessionRef.current
    if (!session.open) return
    session.open = false
    cancelPendingFind(session)
    clearHighlight(session)
    setFindOpen(false)
    setFindCount(null)
  }, [])

  const changeFindQuery = useCallback((query: string) => {
    const session = sessionRef.current
    if (!session.open || session.query === query) return
    session.query = query
    cancelPendingFind(session)
    if (query) {
      session.revision++
      debounceFind(session)
    } else {
      clearHighlight(session)
    }
    setFindQuery(query)
    setFindCount(null)
  }, [])

  const findStep = useCallback((direction: 1 | -1) => {
    const session = sessionRef.current
    if (!session.open || !session.query) return
    // Bypass the typing debounce; even the first request can carry the net
    // step, relative to the engine's initial match. No result round-trip gate.
    cancelDebounce(session)
    session.step += direction
    if (session.frame !== null) return
    session.frame = window.requestAnimationFrame(() => {
      session.frame = null
      sendFind(session)
    })
  }, [])

  const setFindGuestId = useCallback((guestId: number | null) => {
    const session = sessionRef.current
    if (session.guestId === guestId) return
    clearHighlight(session)
    session.guestId = guestId
    setFindCount(null)
    // The old document on the SAME guest is the main engine's responsibility.
    // A different guest needs the current query after its attachment handshake.
    if (session.debounce === null && session.frame === null) sendFind(session)
  }, [])

  useLayoutEffect(() => {
    const session = sessionRef.current
    setFindCount(null)
    return () => {
      // A changed key replaces the node; never address its old guest ID from
      // the new node while waiting for the new dom-ready. Also clears on unmount.
      clearHighlight(session)
      session.guestId = null
    }
  }, [restart])

  useLayoutEffect(() => {
    const session = sessionRef.current
    return () => cancelPendingFind(session)
  }, [])

  useLayoutEffect(() => {
    sessionRef.current.enabled = enabled
    if (!enabled) closeFind()
  }, [enabled, closeFind])

  useLayoutEffect(() => {
    if (!enabled || !findOpen) return
    const unsubscribe = window.pi.onBrowserFindResult((result) => {
      const { open, guestId, revision, submittedRevision } = sessionRef.current
      if (!open || result.guestId !== guestId || result.revision !== revision || submittedRevision !== revision) return
      setFindCount(result)
    })
    findInputRef.current?.focus()
    return unsubscribe
  }, [enabled, findOpen])

  return { findOpen: enabled && findOpen, findQuery, findCount, findInputRef, openFind, closeFind, changeFindQuery, findStep, setFindGuestId }
}
