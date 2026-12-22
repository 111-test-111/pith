import { useLayoutEffect, useState, useSyncExternalStore } from 'react'

function subscribeToVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

function isVisible(): boolean { return document.visibilityState === 'visible' }

export function useComposerPrediction(sessionPath: string | null, turnId: string | null, blank: boolean, restored: string | null): string | null {
  const visible = useSyncExternalStore(subscribeToVisibility, isVisible)
  const [reply, setReply] = useState<{ sessionPath: string; turnId: string; text: string } | null>(null)
  // The snapshot already knows the saved suggestion, including when a draft
  // hides it. Clearing that draft should not need the generation debounce.
  const text = restored ?? (reply?.sessionPath === sessionPath && reply.turnId === turnId ? reply.text : null)
  useLayoutEffect(() => {
    if (!sessionPath || !turnId) return
    const report = (reason: string) => console.debug('[Pith] composer-prediction', turnId, reason)
    if (!visible || !blank) {
      report(!visible ? 'background' : 'composer-busy')
      return
    }
    if (text) return
    const request = { sessionPath, turnId, requestId: crypto.randomUUID() }
    let pending = false
    let active = true
    // Let normal prompt admission finish and give an immediate keystroke,
    // session switch or paste time to disarm the generation before it starts.
    const timer = window.setTimeout(() => {
      pending = true
      void window.pi.composerPrediction(request).then(text => {
        pending = false
        // Main can refuse temporarily. Don't retry in a loop or memoize a
        // refusal across the next genuine eligibility change.
        if (!active) return
        if (text) setReply({ sessionPath, turnId, text })
        else report('no-suggestion')
      }, () => {
        pending = false
        if (active) report('request-failed')
      })
    }, 200)
    return () => {
      active = false
      window.clearTimeout(timer)
      if (pending) void window.pi.cancelComposerPrediction(request).catch(() => report('cancel-failed'))
    }
  }, [sessionPath, turnId, blank, visible, text])

  return visible && blank && sessionPath && turnId ? text : null
}
