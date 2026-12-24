import { createContext, memo, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/motion/button'
import { useI18n } from '@/i18n'
import { getCornerStyle } from '@/lib/corner-style'
import { wheelPixels } from '@/lib/wheel-gesture'
import { VisualizationSelectMenu } from './VisualizationSelectMenu'
import { observeVisualization } from './visualization-viewport'
import {
  VISUALIZATION_PALETTE, VISUALIZATION_PARTITION, VISUALIZATION_TYPOGRAPHY, visualizationUrl,
  type VisualizationOpenResult, type VisualizationRef, type VisualizationRequest, type VisualizationSelectEvent,
  type VisualizationSelectReply, type VisualizationTheme
} from '../../../../shared/visualization'

export const VisualizationSession = createContext<(Pick<VisualizationRequest, 'sessionPath' | 'sessionId'> & {
  viewport: RefObject<HTMLElement | null>
}) | null>(null)
const INITIAL_VIEW_HEIGHT = 120
const RECOVERY_DELAYS = [180, 650] as const
type LoadFailure = 'unavailable' | 'startup' | 'capacity'

function readTheme(locale: VisualizationTheme['locale'], labels: VisualizationTheme['labels']): VisualizationTheme {
  const root = document.documentElement, styles = getComputedStyle(root)
  return {
    locale, labels, dark: root.classList.contains('dark'), reduceMotion: root.dataset.reduceMotion === 'true',
    cornerStyle: getCornerStyle(),
    palette: Object.fromEntries(VISUALIZATION_PALETTE.map(key => [key, styles.getPropertyValue(key).trim()])),
    typography: Object.fromEntries(Object.keys(VISUALIZATION_TYPOGRAPHY).map(key => [key, styles.getPropertyValue(key).trim()]))
  }
}

interface GuestProps {
  request: VisualizationRequest
  title: string
  height: number
  viewport?: RefObject<HTMLElement | null>
  onHeight(height: number): void
  onFailure(reason: LoadFailure): void
}

function GuestAttempt({ request, title, height, viewport, onHeight, onFailure }: GuestProps) {
  const { t, locale } = useI18n()
  const [lease, setLease] = useState<Extract<VisualizationOpenResult, { ok: true }> | null>(null)
  const [ready, setReady] = useState(false)
  const [picker, setPicker] = useState<VisualizationSelectEvent | null>(null)
  const guest = useRef<HTMLWebViewElement>(null)
  const failureReported = useRef(false)
  const theme = () => readTheme(locale, {
    empty: t('chat.visualizationEmpty'), missing: t('chat.visualizationMissing'), gridArea: t('chat.visualizationGridArea'),
    chartTotal: t('chat.visualizationChartTotal'), chartSize: t('chat.visualizationChartSize'),
    mapPointMagnitude: t('chat.visualizationMapPointMagnitude'),
    chartUnavailable: t('chat.visualizationChartUnavailable'),
    previousStep: t('chat.visualizationPreviousStep'), nextStep: t('chat.visualizationNextStep'),
    advancedChart: {
      chartMinimum: t('chat.visualizationChartMinimum'),
      chartLowerQuartile: t('chat.visualizationChartLowerQuartile'),
      chartMedian: t('chat.visualizationChartMedian'),
      chartUpperQuartile: t('chat.visualizationChartUpperQuartile'),
      chartMaximum: t('chat.visualizationChartMaximum'),
      chartLowerWhisker: t('chat.visualizationChartLowerWhisker'),
      chartUpperWhisker: t('chat.visualizationChartUpperWhisker'),
      chartOutlier: t('chat.visualizationChartOutlier'),
      chartShowMore: t('chat.visualizationChartShowMore'),
      chartShowLess: t('chat.visualizationChartShowLess'),
    }
  })
  const createLease = useEffectEvent((location: VisualizationRequest) => window.pi.openVisualization(location, { title, theme: theme() }))
  const failed = useEffectEvent((reason: LoadFailure) => {
    if (failureReported.current) return
    failureReported.current = true
    onFailure(reason)
  })
  const resized = useEffectEvent(onHeight)
  const sendTheme = useEffectEvent((mountId: string) => { void window.pi.updateVisualizationTheme(mountId, theme()).catch(() => {}) })
  const selectReported = useEffectEvent((event: VisualizationSelectEvent, mountId: string) => {
    if (event.mountId === mountId && event.menu) {
      setPicker(event)
    } else if (picker && event.mountId === mountId && event.requestId === picker.requestId) {
      setPicker(null)
    } else if (picker && event.mountId !== mountId && event.menu) {
      setPicker(null)
      void window.pi.replyToVisualizationSelect(mountId, { requestId: picker.requestId, restoreFocus: false }).catch(() => {})
    }
  })
  const replyToSelect = useCallback((reply: VisualizationSelectReply) => {
    if (!lease) return
    setPicker(current => current?.requestId === reply.requestId ? null : current)
    if (reply.restoreFocus) guest.current?.focus({ preventScroll: true })
    void window.pi.replyToVisualizationSelect(lease.mountId, reply).catch(() => {})
  }, [lease])

  useEffect(() => {
    let closed = false, id: string | undefined
    const revoke = (mountId: string) => void window.pi.closeVisualization(mountId).catch(() => {})
    // StrictMode replays effects before the microtask. Only the retained
    // attempt should request a lease for this receipt.
    queueMicrotask(() => {
      if (closed) return
      void createLease(request).then(result => {
        if (!result.ok) { if (!closed) failed(result.retry ?? 'unavailable'); return }
        if (closed || result.url !== visualizationUrl(result.mountId, 'shell.html')) {
          revoke(result.mountId)
          if (!closed) failed('unavailable')
          return
        }
        id = result.mountId
        setLease(result)
      }).catch(() => { if (!closed) failed('startup') })
    })
    return () => { closed = true; if (id) revoke(id) }
  }, [request])

  useEffect(() => {
    const element = guest.current
    if (!lease || !element) return
    let closed = false
    const wait = window.setTimeout(() => { if (!closed) failed('startup') }, 10_000)
    const unsubscribe = window.pi.onVisualizationFrame(event => {
      if (closed || event.mountId !== lease.mountId) return
      clearTimeout(wait)
      setReady(true)
      resized(event.height)
    })
    const unsubscribeSelect = window.pi.onVisualizationSelect(event => { if (!closed) selectReported(event, lease.mountId) })
    const unsubscribeScroll = window.pi.onVisualizationScroll(event => {
      const scrollport = viewport?.current
      if (closed || event.mountId !== lease.mountId || !scrollport) return
      for (const wheel of event.wheels) {
        const { deltaY } = wheelPixels({ ...wheel, deltaX: 0, ctrlKey: false, shiftKey: false }, scrollport)
        // Notify the transcript's wheel handler before changing its scroll
        // position, just as a gesture directly over the reply does.
        if (scrollport.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }))) {
          scrollport.scrollTop += deltaY
        }
      }
    })
    const viewUrl = visualizationUrl(lease.mountId, 'visualization.html')
    const ownsFrame = (url: string) => url === lease.url || url === viewUrl
    const onLoadFail = (event: Event) => {
      const load = event as Electron.DidFailLoadEvent
      // These two app-owned frames each have a single destination. An aborted
      // load of that destination can leave the first attachment half open.
      if (!closed && (ownsFrame(load.validatedURL) || (load.isMainFrame && load.errorCode !== -3))) failed('startup')
    }
    const onNavigate = (event: Event) => {
      const navigation = event as Electron.DidFrameNavigateEvent
      if (!closed && navigation.httpResponseCode >= 400 && ownsFrame(navigation.url)) failed('startup')
    }
    const onCrash = () => { if (!closed) failed('startup') }
    element.addEventListener('did-fail-load', onLoadFail)
    element.addEventListener('did-frame-navigate', onNavigate)
    element.addEventListener('render-process-gone', onCrash)
    if (element.getAttribute('src') !== lease.url) element.setAttribute('src', lease.url)
    return () => {
      closed = true
      clearTimeout(wait)
      unsubscribe()
      unsubscribeSelect()
      unsubscribeScroll()
      element.removeEventListener('did-fail-load', onLoadFail)
      element.removeEventListener('did-frame-navigate', onNavigate)
      element.removeEventListener('render-process-gone', onCrash)
    }
  }, [lease, viewport])

  useEffect(() => {
    if (!lease) return
    const update = () => sendTheme(lease.mountId)
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ['class', 'style', 'data-accent', 'data-corner-style', 'data-reduce-motion']
    })
    update()
    return () => observer.disconnect()
  }, [lease, locale])

  return <div className="relative w-full" style={{ height }}>
    {lease ? <webview ref={guest} partition={VISUALIZATION_PARTITION}
      webpreferences="contextIsolation=yes,sandbox=yes,nodeIntegration=no,webSecurity=yes"
      aria-label={title} aria-hidden={!ready} tabIndex={ready ? 0 : -1} data-visualization-ready={ready ? '' : undefined}
      className="absolute inset-0 flex h-full w-full"
      style={{ opacity: ready ? 1 : 0, pointerEvents: ready ? 'auto' : 'none', backgroundColor: 'transparent' }} /> : null}
    {!ready ? <Loading /> : null}
    {ready && picker?.menu ? <VisualizationSelectMenu key={picker.requestId} requestId={picker.requestId}
      menu={picker.menu} guest={guest} viewport={viewport} onReply={replyToSelect} /> : null}
  </div>
}

function Loading() {
  const { t } = useI18n()
  return <p role="status" className="text-sm text-muted-foreground">{t('chat.visualizationLoading')}</p>
}

function Guest({ onFailure, ...props }: Omit<GuestProps, 'onFailure'> & { onFailure(): void }) {
  const [attempt, setAttempt] = useState(0)
  const [waitFor, setWaitFor] = useState<LoadFailure | null>(null)
  const failures = useRef(0)

  useEffect(() => {
    if (!waitFor) return
    let resumed = false
    const resume = () => {
      if (resumed) return
      resumed = true
      setWaitFor(null)
      setAttempt(index => index + 1)
    }
    const unsubscribe = waitFor === 'capacity' ? window.pi.onVisualizationAvailable(resume) : undefined
    // The capacity notification and the response may cross in flight. Check
    // once more even if the event won.
    const timer = window.setTimeout(resume, waitFor === 'capacity' ? 1200 : RECOVERY_DELAYS[failures.current - 1])
    return () => { resumed = true; clearTimeout(timer); unsubscribe?.() }
  }, [waitFor])

  function recover(reason: LoadFailure) {
    if (reason === 'unavailable' || (reason !== 'capacity' && failures.current++ >= RECOVERY_DELAYS.length)) onFailure()
    else setWaitFor(reason)
  }

  if (waitFor) return <div style={{ height: props.height }}><Loading /></div>
  return <GuestAttempt key={attempt} {...props} onFailure={recover} />
}

function Card({ reference, request, viewport, caption }: {
  reference: VisualizationRef; request: VisualizationRequest | null; viewport?: RefObject<HTMLElement | null>; caption: boolean
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const [started, setStarted] = useState(false)
  const [height, setHeight] = useState(INITIAL_VIEW_HEIGHT)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (request && !started && ref.current) {
      // After its first approach, this card owns the guest for its lifetime.
      return observeVisualization(ref.current, viewport?.current ?? null, () => setStarted(true))
    }
  }, [request, viewport, started])
  return <section ref={ref} data-inline-visualization={reference.entryId} aria-label={reference.title} className="w-full min-w-0">
    {caption ? <p className="mb-2 font-medium">{reference.title}</p> : null}
    {!request || failed ? <p className="text-muted-foreground">{reference.summary}</p> : null}
    {request && !failed ? started ? <Guest request={request} title={t('chat.visualizationFrame', { name: reference.title })}
      height={height} viewport={viewport} onHeight={setHeight} onFailure={() => setFailed(true)} /> : <div aria-hidden style={{ height }} /> : null}
    {failed ? <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <p role="status">{t('chat.visualizationFailed')}</p>
      <Button variant="ghost" size="sm" onClick={() => setFailed(false)}>{t('chat.visualizationRetry')}</Button>
    </div> : null}
  </section>
}

export const VisualizationCard = memo(function VisualizationCard({ reference, interactive, caption = false }: {
  reference: VisualizationRef; interactive: boolean; caption?: boolean
}) {
  const session = useContext(VisualizationSession)
  const sessionPath = session?.sessionPath, sessionId = session?.sessionId
  const { entryId, id, version } = reference
  // Session and receipt ids also fence the size, error and mount state: a fork
  // can contain the same receipt while owning a separate view instance.
  const request = useMemo(() => sessionPath && sessionId && interactive && version === 1
    ? { sessionPath, sessionId, entryId, id } : null, [sessionPath, sessionId, interactive, version, entryId, id])
  return <Card key={`${sessionPath ?? ''}:${sessionId ?? ''}:${entryId}:${!!request}`}
    reference={reference} request={request} viewport={session?.viewport} caption={caption} />
})
