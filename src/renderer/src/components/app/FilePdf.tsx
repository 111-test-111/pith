import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Tooltip } from '@/components/motion/tooltip'
import { ChevronLeft, ChevronRight, FileText, LoaderCircle, Maximize2, Minimize2, PanelLeftOpen, Search, ZoomIn, ZoomOut, type IconComponent } from '@/lib/icons'
import { useI18n } from '@/i18n'
import { useOpenWebLink } from '@/lib/browser/open-link'
import { FileFindBar } from './FileFindBar'
import { PdfThumbnails, usePdfThumbnailPanel } from './PdfThumbnails'
import { useFilePreviewActive } from '@/lib/file-preview-activity'
import { MAX_FILE_MATCHES, type FileSearchOptions } from '@/lib/file-search'
import { cn } from '@/lib/utils'
import { loadPdfEngine, openPdfDocument, type GeneratedPdf } from '@/lib/pdf-document'
import { escapeFileWildcards, textWildcardMatcher, unescapeFileWildcards } from '../../../../shared/file-search'
import { opensInFilePane } from '../../../../shared/preview'
import type { FileTab } from '@/state/file-browser-store'
import type { PdfStatDTO } from '../../../../shared/types'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { PDFViewer as PdfViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'

/**
 * PDF preview. pdf.js does the work — parsing in its own worker, laying pages
 * out, building the text layer — and it is loaded lazily, so a session that
 * never opens a PDF never pays for it. The bytes come from the main process one
 * range at a time; see `shared/pdf.ts` for the exclusive-end
 * contract those ranges have to honour.
 *
 * Everything the user sees around the pages (prev/next, zoom, fit) is a beUI
 * control on theme tokens; page and scale are read-only labels. pdf.js only
 * owns the page containers.
 */

const ZOOM_MIN = 0.25
const ZOOM_MAX = 8
const ZOOM_STEP = 1.25

const FIND_MODES = ['matchCase', 'wholeWord'] as const
const FIND_QUERY_LIMIT = 500
const FIND_DELAY_MS = 250
const DEFAULT_FIND_OPTIONS: FileSearchOptions = { matchCase: false, wholeWord: false, regex: false }
const NO_MATCHES = { current: 0, total: 0 }

type PdfStatus = 'loading' | 'password' | 'ready' | 'error'
type FindCountEvent = { matchesCount: typeof NO_MATCHES }

function ToolButton({ label, icon: Icon, onClick, disabled, pressed }: { label: string; icon: IconComponent; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return <Tooltip content={label}><Button variant="ghost" size="icon" className={cn('size-7 shrink-0', pressed && 'bg-action-soft text-action-selected')} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Icon aria-hidden className="size-3.5" /></Button></Tooltip>
}

function PdfNotice({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  return <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/90 p-6 text-center text-xs leading-ui text-muted-foreground">
    {loading ? <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" /> : <FileText aria-hidden className="size-5 text-muted-foreground/60" />}{children}
  </div>
}

export function FilePdf({ tab, source, onOpenFile }: { tab: FileTab; source?: GeneratedPdf; /** Opens a linked workspace file in the app instead of leaving it. */ onOpenFile?: (path: string) => void }) {
  const { t } = useI18n()
  const openWebLink = useOpenWebLink()
  const active = useFilePreviewActive()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<PdfViewer | null>(null)
  const passwordRef = useRef<((password: string) => void) | null>(null)
  const [status, setStatus] = useState<PdfStatus>('loading')
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; aspect: number }>()
  const [painted, setPainted] = useState(false)
  const pages = pdf?.document.numPages ?? 0
  const thumbnails = usePdfThumbnailPanel(!!pdf && status === 'ready', active)
  const [page, setPage] = useState(1)
  const [scale, setScale] = useState(1)
  const [password, setPassword] = useState('')
  const [wrongPassword, setWrongPassword] = useState(false)
  /** Why the viewer gave up; surfaced on the root for diagnostics. */
  const [failure, setFailure] = useState('')
  const [fileError, setFileError] = useState<PdfStatDTO['error']>()
  const findInputRef = useRef<HTMLInputElement>(null)
  const findButtonRef = useRef<HTMLDivElement>(null)
  const [findReady, setFindReady] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [findOptions, setFindOptions] = useState(DEFAULT_FIND_OPTIONS)
  const dispatchedFindOptions = useRef(DEFAULT_FIND_OPTIONS)
  const [count, setCount] = useState(NO_MATCHES)
  const [searching, setSearching] = useState(false)
  const findTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const finding = useRef(false)

  const stopFind = useCallback(() => {
    clearTimeout(findTimer.current)
    findTimer.current = undefined
    if (finding.current) {
      finding.current = false
      runtimeRef.current?.eventBus.dispatch('findbarclose', { source: null })
    }
  }, [])

  const resetFind = useCallback(() => {
    stopFind()
    setFindOpen(false)
    setQuery('')
    setCount(NO_MATCHES)
    setSearching(false)
  }, [stopFind])

  useLayoutEffect(() => { if (!active) resetFind() }, [active, resetFind])
  const focusFindInput = useCallback(() => {
    findInputRef.current?.focus({ preventScroll: true })
    findInputRef.current?.select()
  }, [])
  useLayoutEffect(() => { if (active && findOpen) focusFindInput() }, [active, findOpen, focusFindInput])

  useEffect(() => {
    const scroller = scrollerRef.current
    const viewerEl = viewerRef.current
    if (!scroller || !viewerEl) return
    const controller = new AbortController()
    const { signal } = controller
    let loadingTask: PDFDocumentLoadingTask | undefined
    const request = { cwd: tab.cwd, path: tab.path }
    setStatus('loading')
    setFailure('')
    setFileError(undefined)
    setPassword('')
    setWrongPassword(false)
    setPdf(undefined)
    setPainted(false)
    setPage(1)
    setScale(1)
    setFindReady(false)
    resetFind()

    void (async () => {
      try {
        // `build/pdf.mjs` publishes the API on `globalThis.pdfjsLib` and
        // `web/pdf_viewer.mjs` destructures that global at module scope, so the
        // two have to load in order — importing them concurrently is a race.
        const pdfjs = await loadPdfEngine()
        ;(globalThis as { pdfjsLib?: unknown }).pdfjsLib ??= pdfjs
        // The stylesheet rides along in the same lazy chunk as the viewer.
        const [viewerModule] = await Promise.all([
          import('pdfjs-dist/web/pdf_viewer.mjs'),
          import('./pdf-viewer.css')
        ])
        if (signal.aborted) return

        const stat: Pick<PdfStatDTO, 'error' | 'size'> = source ?? await window.pi.pdfStat(request)
        if (signal.aborted) return
        if (stat.error || !stat.size) {
          setFileError(stat.error)
          setFailure(stat.error ?? 'empty')
          setStatus('error')
          return
        }
        const { task, interrupted } = await openPdfDocument(pdfjs, source ?? request, stat.size, signal)
        loadingTask = task
        if (signal.aborted) { void task.destroy().catch(() => {}); return }
        loadingTask.onPassword = (updatePassword: (password: string) => void, reason: number) => {
          if (signal.aborted) return
          passwordRef.current = updatePassword
          setWrongPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD)
          setStatus('password')
        }
        const doc = await Promise.race([task.promise, interrupted])
        if (signal.aborted) return

        const eventBus = new viewerModule.EventBus()
        const linkService = new viewerModule.PDFLinkService({ eventBus })
        // The native text highlighter calls this hook after inserting a match,
        // including on lazily painted pages. Its stock scrollIntoView scrolls
        // every ancestor, which can hide the rail chrome outside this PDF.
        class PreviewFindController extends viewerModule.PDFFindController {
          override match(query: string | string[], pageContent: string, pageIndex: number) {
            if (typeof query !== 'string') return super.match(query, pageContent, pageIndex)
            const wildcard = textWildcardMatcher(query, dispatchedFindOptions.current)
            if (!wildcard) return super.match(unescapeFileWildcards(query), pageContent, pageIndex)
            // pdf.js maps offsets in its normalized page text back to the text layer.
            const matches: { index: number; length: number }[] = []
            for (const { start, end } of wildcard(pageContent)) {
              if (matches.length === MAX_FILE_MATCHES) break
              matches.push({ index: start, length: end - start })
            }
            return matches
          }

          override scrollMatchIntoView({ element, pageIndex, matchIndex }: Parameters<InstanceType<typeof viewerModule.PDFFindController>['scrollMatchIntoView']>[0]) {
            if (!this._scrollMatches || this.selected?.pageIdx !== pageIndex || this.selected.matchIdx !== matchIndex) return
            this._scrollMatches = false
            if (!finding.current || !scroller?.contains(element)) return
            const options: ScrollIntoViewOptions & { container: 'nearest' } = { block: 'start', inline: 'center', container: 'nearest' }
            element.scrollIntoView(options)
          }
        }
        const findController = new PreviewFindController({ eventBus, linkService })
        // A link to the outside world must leave the app: the window-open handler
        // routes it to the system browser instead of replacing our UI.
        linkService.externalLinkTarget = viewerModule.LinkTarget.BLANK
        // The viewer's abort signal detaches its observers and listeners even
        // when the document has already been detached from the viewer.
        const viewerOptions = {
          container: scroller,
          viewer: viewerEl,
          eventBus,
          linkService,
          findController,
          abortSignal: signal,
          // Links and annotation appearance render; form fields stay read-only.
          annotationMode: pdfjs.AnnotationMode.ENABLE,
          textLayerMode: 1
        }
        const viewer = new viewerModule.PDFViewer(viewerOptions)
        runtimeRef.current = viewer
        // An in-document link (a table of contents entry, a cross-reference) only
        // navigates once the link service holds both the viewer and the document.
        linkService.setViewer(viewer)
        // The scale can only be applied once the viewer has built its first page:
        // setting it right after setDocument is silently dropped, which leaves
        // every page at zero height and nothing ever renders.
        eventBus.on('pagesinit', () => {
          viewer.currentScaleValue = 'page-width'
          const firstPage: PDFPageProxy = viewer.getPageView(0).pdfPage
          const { width, height } = firstPage.getViewport({ scale: 1 })
          setPdf({ document: doc, aspect: width / height })
        }, { signal })
        eventBus.on('pagerendered', () => setPainted(true), { once: true, signal })
        eventBus.on('pagechanging', (event: { pageNumber: number }) => setPage(event.pageNumber), { signal })
        eventBus.on('scalechanging', (event: { scale: number }) => setScale(event.scale), { signal })
        // PDFViewer attaches the document to PDFFindController before it emits
        // pagesloaded. The controller extracts other pages only upon searching.
        eventBus.on('pagesloaded', () => setFindReady(true), { signal })
        eventBus.on('updatefindmatchescount', ({ matchesCount }: FindCountEvent) => {
          if (finding.current) setCount(matchesCount)
        }, { signal })
        eventBus.on('updatefindcontrolstate', ({ state, matchesCount }: FindCountEvent & { state: number }) => {
          if (!finding.current) return
          const pending = state === viewerModule.FindState.PENDING
          setSearching(pending)
          if (!pending) setCount(matchesCount)
        }, { signal })
        linkService.setDocument(doc, null)
        viewer.setDocument(doc)
        setStatus('ready')
      } catch (error) {
        if (!signal.aborted) {
          setFailure(String(error)); setStatus('error')
          void loadingTask?.destroy().catch(() => {})
          loadingTask = undefined
        }
      }
    })()

    return () => {
      passwordRef.current = null
      stopFind()
      const viewer = runtimeRef.current
      runtimeRef.current = null
      // pdf.js accepts null here to detach the document and cancel page renders.
      try { viewer?.setDocument(null as unknown as PDFDocumentProxy) } catch { /* already gone */ }
      controller.abort()
      // A pending load, including a password prompt, owns a worker too.
      void loadingTask?.destroy().catch(() => { /* already destroyed */ })
    }
  }, [tab.cwd, tab.path, source, resetFind, stopFind])

  const dispatchFind = (value: string, options: FileSearchOptions, type: 'querychange' | 'again', direction = 1) => {
    const bus = runtimeRef.current?.eventBus
    if (!bus) return
    finding.current = true
    dispatchedFindOptions.current = options
    // An explicit change type processes immediately; the input debounce is
    // ours so closing or replacing a query cannot leave native typing timers.
    bus.dispatch('find', { source: null, type, query: value, caseSensitive: options.matchCase,
      entireWord: options.wholeWord, highlightAll: true, findPrevious: direction < 0, matchDiacritics: false })
  }

  const updateFind = (value: string, options: FileSearchOptions) => {
    const bounded = value.slice(0, FIND_QUERY_LIMIT)
    setQuery(bounded)
    setFindOptions(options)
    // Hide stale native highlights immediately, not at the end of the debounce.
    stopFind()
    setCount(NO_MATCHES)
    const term = bounded.trim()
    setSearching(!!term)
    if (!term) return
    findTimer.current = setTimeout(() => {
      findTimer.current = undefined
      dispatchFind(term, options, 'querychange')
    }, FIND_DELAY_MS)
  }

  const moveMatch = (direction: number) => {
    if (findTimer.current !== undefined) {
      clearTimeout(findTimer.current)
      findTimer.current = undefined
      dispatchFind(query.trim(), findOptions, 'querychange', direction)
    } else if (!searching && count.total > 0) {
      dispatchFind(query.trim(), findOptions, 'again', direction)
    }
  }

  const openFind = () => {
    if (!active || !findReady || status !== 'ready') return
    if (findOpen) { focusFindInput(); return }
    setFindOpen(true)
    const selection = window.getSelection()
    const selectedText = selection?.toString().trim()
    if (selectedText && selectedText.length <= FIND_QUERY_LIMIT && !/[\r\n]/.test(selectedText) &&
      scrollerRef.current?.contains(selection?.anchorNode ?? null) && scrollerRef.current.contains(selection?.focusNode ?? null)) {
      const term = escapeFileWildcards(selectedText)
      if (term.length <= FIND_QUERY_LIMIT) updateFind(term, findOptions)
    }
  }

  const closeFind = () => {
    resetFind()
    findButtonRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }

  const onFindKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active || event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return
    if (findReady && status === 'ready' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      event.stopPropagation()
      openFind()
    } else if (findOpen && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeFind()
    }
  }

  const zoom = useCallback((factor: number) => {
    const viewer = runtimeRef.current
    if (!viewer) return
    viewer.currentScale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, viewer.currentScale * factor))
  }, [])

  const fit = useCallback((value: 'page-width' | 'page-fit') => {
    const viewer = runtimeRef.current
    if (viewer) viewer.currentScaleValue = value
  }, [])

  const refit = useCallback(() => {
    const viewer = runtimeRef.current
    if (!viewer) return
    const preset = viewer.currentScaleValue
    if (preset === 'page-width' || preset === 'page-fit') viewer.currentScaleValue = preset
    else viewer.update()
  }, [])

  useLayoutEffect(refit, [refit, thumbnails.pinned])
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!active || !thumbnails.pinned || !scroller) return
    // Refit beside pinned thumbnails after a rail resize settles. Pinning itself refits before paint.
    let timer = 0
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(refit, 80)
    })
    observer.observe(scroller)
    return () => { observer.disconnect(); window.clearTimeout(timer) }
  }, [active, thumbnails.pinned, refit])

  const turn = useCallback((delta: number) => {
    const viewer = runtimeRef.current
    if (!viewer) return
    viewer.currentPageNumber = Math.min(Math.max(1, viewer.currentPageNumber + delta), viewer.pagesCount)
  }, [])

  const goTo = useCallback((target: number) => {
    const viewer = runtimeRef.current
    if (!viewer || !Number.isFinite(target)) return
    viewer.currentPageNumber = Math.min(Math.max(Math.round(target), 1), viewer.pagesCount)
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const modifier = event.metaKey || event.ctrlKey
    if (modifier && (event.key === '=' || event.key === '+')) { event.preventDefault(); zoom(ZOOM_STEP); return }
    if (modifier && event.key === '-') { event.preventDefault(); zoom(1 / ZOOM_STEP); return }
    if (modifier && event.key === '0') { event.preventDefault(); fit('page-width'); return }
    if (modifier) return
    if (event.key === 'Home') { event.preventDefault(); goTo(1); return }
    if (event.key === 'End') { event.preventDefault(); goTo(pages); return }
  }

  /**
   * pdf.js renders link annotations as real anchors, and a click on one used to
   * navigate the whole window — a linked PDF replaced the app until a restart.
   * Files the app can preview open in their own panes. Web links follow
   * the browser preference.
   */
  const onLinkClick = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement | null)?.closest('a')
    const href = anchor?.getAttribute('href')
    // An in-document destination stays with pdf.js: it scrolls the viewer there.
    if (!href || href.startsWith('#')) return
    event.preventDefault()
    const base = `file://${tab.path.startsWith('/') ? '' : '/'}${tab.path.replaceAll('\\', '/')}`
    let target: URL
    try { target = new URL(href, base) } catch { void openWebLink(href, event); return }
    if (target.protocol !== 'file:') { void openWebLink(href, event); return }
    // `file:///C:/…` carries a leading slash a Windows path cannot use.
    const path = decodeURIComponent(target.pathname).replace(/^\/([a-zA-Z]:\/)/, '$1')
    if (onOpenFile && opensInFilePane(path)) onOpenFile(path)
    else void window.pi.openPath(path)
  }

  const submitPassword = (event: { preventDefault: () => void }) => {    event.preventDefault()
    if (!password) return
    const update = passwordRef.current
    passwordRef.current = null
    setStatus('loading')
    update?.(password)
  }

  return <div data-file-pdf data-pdf-error={failure || undefined} className="flex min-h-0 min-w-0 flex-1 flex-col" onKeyDown={onFindKeyDown}>
    <div data-file-pdf-toolbar className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b app-divider px-2 py-1">
      <div className="flex items-center gap-0.5">
        <Tooltip content={t('files.pdf.thumbnails')}>
          <Button {...thumbnails.trigger} data-pdf-thumbnail-toggle variant="ghost" size="icon" disabled={!pdf || status !== 'ready'} aria-label={t('files.pdf.thumbnails')}
            className={cn('size-7 shrink-0', thumbnails.open && 'bg-action-soft text-action-selected')}><PanelLeftOpen aria-hidden className="size-3.5" /></Button>
        </Tooltip>
        <ToolButton label={t('files.pdf.previousPage')} icon={ChevronLeft} disabled={status !== 'ready' || page <= 1} onClick={() => turn(-1)} />
        <span aria-label={t('files.pdf.page')} className="select-none px-0.5 text-caption leading-ui-loose tabular-nums"><span data-pdf-page>{page}</span><span className="text-muted-foreground"> / {pages || '—'}</span></span>
        <ToolButton label={t('files.pdf.nextPage')} icon={ChevronRight} disabled={status !== 'ready' || (pages > 0 && page >= pages)} onClick={() => turn(1)} />
      </div>
      <div className="ml-auto flex items-center gap-0.5">
        <div ref={findButtonRef}><ToolButton label={t('files.find')} icon={Search} pressed={findOpen} disabled={!findReady || status !== 'ready'} onClick={openFind} /></div>
        <ToolButton label={t('imagePreview.zoomOut')} icon={ZoomOut} disabled={status !== 'ready' || scale <= ZOOM_MIN + 0.001} onClick={() => zoom(1 / ZOOM_STEP)} />
        <span data-pdf-scale className="select-none px-0.5 text-caption leading-ui-loose tabular-nums">{Math.round(scale * 100)}%</span>
        <ToolButton label={t('imagePreview.zoomIn')} icon={ZoomIn} disabled={status !== 'ready' || scale >= ZOOM_MAX - 0.001} onClick={() => zoom(ZOOM_STEP)} />
        <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
        <ToolButton label={t('files.pdf.fitWidth')} icon={Maximize2} disabled={status !== 'ready'} onClick={() => fit('page-width')} />
        <ToolButton label={t('files.pdf.fitPage')} icon={Minimize2} disabled={status !== 'ready'} onClick={() => fit('page-fit')} />
      </div>
    </div>
    {active && findOpen && <FileFindBar inputRef={findInputRef} query={query} options={findOptions}
      matchCount={count.total} current={count.current - 1} searching={searching} supportedModes={FIND_MODES}
      onQuery={value => updateFind(value, findOptions)} onOptions={value => updateFind(query, value)} onMove={moveMatch} onClose={closeFind} />}
    <div data-pdf-body className="relative flex min-h-0 flex-1 bg-muted/30">
      {pdf && <PdfThumbnails key={pdf.document.loadingTask.docId} pdf={pdf.document} aspect={pdf.aspect} page={page} active={active} prewarm={painted} panel={thumbnails} onSelect={goTo} />}
      <div data-pdf-page-area className="relative isolate min-w-0 flex-1">
        {/* pdf.js owns this scroller: its container must be absolutely positioned
            and the page host must carry the `pdfViewer` class. */}
        <div ref={scrollerRef} data-pdf-scroller tabIndex={0} aria-label={t('files.pdf.viewerAria')} onKeyDown={onKeyDown} onClickCapture={onLinkClick} className="absolute inset-0 overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset">
          <div ref={viewerRef} className="pdfViewer" />
        </div>
        {status === 'loading' ? <PdfNotice loading>{t(source ? 'files.office.preparing' : 'files.loading')}</PdfNotice> : null}
        {status === 'error' ? <PdfNotice>{t(fileError === 'missing' ? 'files.error.missing' : fileError === 'unreadable' ? 'files.error.unreadable' : 'files.pdf.failed')}</PdfNotice> : null}
        {status === 'password' ? <div className="absolute inset-0 flex items-center justify-center bg-background/90 p-6">
          <form onSubmit={submitPassword} className="flex w-full max-w-xs flex-col gap-3 rounded-card border border-transparent bg-background p-4 shadow-floating">
            <p className="text-xs leading-ui text-muted-foreground">{t('files.pdf.passwordPrompt')}</p>
            <Input type="password" value={password} onChange={setPassword} aria-label={t('files.pdf.password')} autoComplete="off" error={wrongPassword}  />
            <Button variant="primary" size="sm" type="submit" disabled={!password}>{t('files.pdf.passwordSubmit')}</Button>
          </form>
        </div> : null}
      </div>
    </div>
  </div>
}
