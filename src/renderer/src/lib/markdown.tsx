import {
  Component,
  createContext,
  memo,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode
} from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import { CodeBlock } from '@/components/agents/code-block'
import { MarkdownDiff } from '@/components/app/MarkdownDiff'
import { FileTypeIcon } from '@/components/app/FileTypeIcon'
import { ImagePreviewGroup, PreviewThumb } from '@/components/app/ImagePreview'
import { MarkdownMath } from '@/components/app/MarkdownMath'
import { MarkdownMermaid } from '@/components/app/MarkdownMermaid'
import { FILE_REMARK_PLUGINS, REMARK_PLUGINS } from '@/lib/markdown-plugins'
import { splitMarkdownBlocks } from '@/lib/markdown-blocks'
import { rehypeTextArrivals, STREAM_TEXT_FADE_MS, type TextArrival } from '@/lib/stream-text-arrivals'
import { useReduceMotion, useSystemReducedMotion } from '@/lib/reduce-motion'
import { normalizeQuotedMath } from '@/lib/markdown-quoted-math'
import { normalizeLinkSpaces } from '@/lib/markdown-link-spaces'
import { localFileTarget, useFileNavigation } from '@/lib/file-navigation'
import { codeLanguage } from '@/lib/file-language'
import { FILE_ICON_SIZE } from '@/lib/icon-metrics'
import { getOpenLinksInBrowserPref, requestBrowserOpenLink } from '@/lib/browser/open-link'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { useWebsiteFavicon } from '@/lib/hooks/use-website-favicon'
import { useWheelScroll } from '@/lib/hooks/use-wheel-scroll'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { Check, CircleAlert, CircleX, Info, Lightbulb } from '@/lib/icons'
import type { MarkdownAlertKind } from '@/lib/remark-alerts'

/**
 * Assistant markdown renderer: react-markdown + GFM (tables, task lists,
 * strikethrough), math and the CJK emphasis/autolink fixes in `markdown-plugins`,
 * with output styled through beUI theme tokens. Fenced code
 * renders with beUI's CodeBlock; everything else maps to token-styled elements.
 *
 * While `streaming`, the text is split at blank-line boundaries OUTSIDE code
 * and math fences into stable leading blocks plus a live tail: blocks render through a
 * memoized component, so each delta only re-parses the trailing block, and
 * fenced code skips shiki highlighting until the turn completes. Block-level
 * structures that legitimately span a blank line (loose lists, link
 * reference definitions) may render split while streaming; the completed
 * message always re-parses the full text in one piece.
 */

/** True while the surrounding Markdown is streaming — CodeBlock renders its
 * streaming state (live tail, no highlighting) instead of "complete". */
const StreamingMarkdownContext = createContext(false)
const StreamingLinkSourceContext = createContext<string | null>(null)
const PreserveLineBreaksContext = createContext(false)
const FootnoteLabelContext = createContext('footnote-label')

export function MarkdownAlert({ kind, children }: { kind: MarkdownAlertKind | 'error'; children: ReactNode }) {
  const { t } = useI18n()
  const Icon = kind === 'error' ? CircleX
    : kind === 'warning' || kind === 'caution' ? CircleAlert : kind === 'tip' ? Lightbulb : Info
  return (
    <blockquote data-markdown-alert={kind} className="border-l-2 pl-3 text-foreground">
      <p data-markdown-alert-title className="mb-1 flex items-center gap-1.5 font-medium">
        <Icon className="size-4 shrink-0" aria-hidden="true" />{t(`markdown.alert.${kind}`)}
      </p>
      {children}
    </blockquote>
  )
}

/**
 * Markdown image sources are usually WORKSPACE paths (`output/cat.png`), not
 * browser URLs: the renderer is served from its own origin (dev server, or the
 * packaged `file://` page), so a raw `src` resolves next to the renderer bundle
 * and 404s. Resolve them through the main process the same way @mentions are
 * resolved (relative to the active workspace, absolute paths as-is) and hand
 * the image a data URL — plus its absolute path, so the preview overlay can
 * offer "open in default app".
 *
 * Only successful reads are cached (10s TTL, bounded) so a streaming turn that
 * references a file a later tool call still has to write can retry, and a
 * regenerated file under the same name is not served from a stale cache.
 */
const IMAGE_SRC_TTL_MS = 10_000
const IMAGE_SRC_CACHE_MAX = 32
interface ResolvedImage {
  url: string
  /** Absolute local path, when the source was a workspace file. */
  path?: string
}
const imageSrcCache = new Map<string, { image: ResolvedImage; at: number }>()
const imageSrcPending = new Map<string, Promise<ResolvedImage | null>>()

/** `data:`/`blob:`/`http(s):` sources the browser can load on its own. */
function inlineImageSrc(src: string): string | null {
  return /^(data:|blob:|https?:)/i.test(src) ? src : null
}

/** Local path behind a source — a plain path, or the pathname of a `file:` URL. */
function filePathOf(src: string): string | null {
  if (!/^file:/i.test(src)) return src
  try {
    return decodeURIComponent(new URL(src).pathname)
  } catch {
    return null
  }
}

function resolveImage(src: string): Promise<ResolvedImage | null> {
  const cached = imageSrcCache.get(src)
  if (cached && Date.now() - cached.at < IMAGE_SRC_TTL_MS) return Promise.resolve(cached.image)
  const pending = imageSrcPending.get(src)
  if (pending) return pending
  const localPath = filePathOf(src)
  if (!localPath) return Promise.resolve(null)
  const promise = window.pi
    .readFile(localPath)
    .then((preview) => {
      if (!preview.base64 || !preview.mimeType) return null
      const image: ResolvedImage = {
        url: `data:${preview.mimeType};base64,${preview.base64}`,
        path: preview.path
      }
      imageSrcCache.set(src, { image, at: Date.now() })
      if (imageSrcCache.size > IMAGE_SRC_CACHE_MAX) {
        // Map iterates in insertion order — drop the oldest entry.
        const oldest = imageSrcCache.keys().next().value
        if (oldest) imageSrcCache.delete(oldest)
      }
      return image
    })
    .catch(() => null)
    .finally(() => {
      imageSrcPending.delete(src)
    })
  imageSrcPending.set(src, promise)
  return promise
}

/** Shared thumbnail for Markdown images and saved notebook outputs. */
export function MarkdownImageThumb(props: Pick<ComponentPropsWithoutRef<typeof PreviewThumb>, 'src' | 'alt' | 'title' | 'path'>) {
  return <PreviewThumb {...props} className="w-fit max-w-full rounded-item" imageClassName="max-h-72 max-w-full object-contain" />
}

function MarkdownImage({ src, alt, title }: ComponentPropsWithoutRef<'img'>) {
  const navigation = useFileNavigation()
  const source = typeof src === 'string' && !inlineImageSrc(src) && navigation.cwd ? localFileTarget(src, navigation.cwd)?.path ?? src : src
  const streaming = useContext(StreamingMarkdownContext)
  const direct = typeof src === 'string' ? inlineImageSrc(src) : null
  const [resolved, setResolved] = useState<ResolvedImage | null>(direct ? { url: direct } : null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (typeof src !== 'string' || !src) {
      setResolved(null)
      setFailed(false)
      return
    }
    const inline = inlineImageSrc(src)
    if (inline) {
      setResolved({ url: inline })
      setFailed(false)
      return
    }
    let cancelled = false
    void resolveImage(typeof source === 'string' ? source : src).then((image) => {
      if (cancelled) return
      setResolved(image)
      setFailed(!image)
    })
    return () => {
      cancelled = true
    }
    // `streaming` is a dependency on purpose: a reference that cannot be read
    // mid-turn (the file appears later in the same turn) is retried once the
    // completed message re-renders with `streaming: false`.
  }, [src, source, streaming])

  if (resolved) {
    return (
      <MarkdownImageThumb
        src={resolved.url}
        alt={alt ?? ''}
        title={title}
        path={resolved.path}
      />
    )
  }
  // Unreadable source: show its alt text instead of Chromium's broken-image
  // glyph. Nothing while a read is merely in flight (no placeholder flash).
  return failed && alt ? <span className="text-muted-foreground">{alt}</span> : null
}

export const normalizeLanguage = codeLanguage

function extractCodeBlock(children: ReactNode): { code: string; language?: string } {
  const child = (Array.isArray(children) ? children[0] : children) as
    | { props?: { className?: string; children?: ReactNode } }
    | undefined
  const props = child?.props ?? {}
  const match = /language-([\w-]+)/.exec(props.className ?? '')
  const code = typeof props.children === 'string' ? props.children : ''
  return { code: code.replace(/\n$/, ''), language: match?.[1] }
}

/** Route ordinary unmodified HTTP(S) clicks from every Markdown surface into the embedded browser when enabled. Preserve modifier-key intent and other schemes (files use FileNavigationProvider, others open externally). Read the preference synchronously outside hook context. */
function isBrowserOpenLinkClick(href: string, event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false
  if (!/^https?:\/\//i.test(href)) return false
  return getOpenLinksInBrowserPref()
}

type MarkdownComponents = ComponentPropsWithoutRef<typeof ReactMarkdown>['components']

function ArrivingText({ at, id, children }: { at: number; id: string; children: ReactNode }) {
  // A remounted inline node resumes the same arrival; an existing span keeps
  // its original delay rather than restarting on every streaming delta.
  const [delay] = useState(() => Math.min(STREAM_TEXT_FADE_MS, Math.max(0, performance.now() - at)))
  return <span data-stream-text={id} className="stream-text-arrival" style={{ animationDelay: `-${delay}ms` }}>{children}</span>
}

const components: MarkdownComponents = {
  span({ node, children }) {
    const props = node?.properties
    if (props?.['data-math']) return <MarkdownMath
      source={String(props['data-math-source'] ?? '')}
      raw={String(props['data-math-raw'] ?? '')}
      display={props['data-math'] === 'display'}
      incomplete={props['data-math-incomplete'] === true}
    />
    if (props?.['data-stream-text-at'] !== undefined) return <ArrivingText
      key={String(props['data-stream-text-id'])}
      at={Number(props['data-stream-text-at'])}
      id={String(props['data-stream-text-id'])}
    >{children}</ArrivingText>
    return <span>{children}</span>
  },
  pre({ children }) {
    const { code, language } = extractCodeBlock(children)
    const streaming = useContext(StreamingMarkdownContext)
    if (language?.toLowerCase() === 'mermaid') return <MarkdownMermaid code={code} streaming={streaming} />
    const syntax = normalizeLanguage(language)
    if (syntax === 'diff') return <MarkdownDiff code={code} streaming={streaming} />
    return (
      <CodeBlock
        code={code}
        language={syntax}
        status={streaming ? 'streaming' : 'complete'}
      />
    )
  },
  code({ children }) {
    // Only inline code reaches this override — fenced code is consumed by `pre`.
    return (
      <code data-inline-code className="rounded-inner bg-muted px-1.5 py-0.5 font-mono text-code-inline text-foreground">
        {children}
      </code>
    )
  },
  a({ node, href, title, children, className, ...props }) {
    const navigation = useFileNavigation()
    const fileTarget = href ? localFileTarget(href, navigation.cwd) : null
    const footnoteLabel = useContext(FootnoteLabelContext)
    const liveSource = useContext(StreamingLinkSourceContext)
    const start = node?.position?.start.offset
    const end = node?.position?.end.offset
    // Parsed delimited links are complete. A bare URL can still grow until
    // whitespace closes it, so defer a network lookup for that prefix.
    const incomplete = liveSource !== null && (start === undefined || end === undefined || (
      liveSource[start] !== '[' && liveSource[start] !== '<' && !/^\s/.test(liveSource.slice(end))
    ))
    const favicon = useWebsiteFavicon(fileTarget ? undefined : href, incomplete)
    const icon = fileTarget ? <FileTypeIcon path={fileTarget.path} /> : favicon.src && (
      <img
        src={favicon.src}
        alt=""
        draggable={false}
        referrerPolicy="no-referrer"
        width={FILE_ICON_SIZE.tree}
        height={FILE_ICON_SIZE.tree}
      />
    )
    const link = (
      <a
        {...props}
        ref={favicon.ref}
        href={href}
        title={title}
        aria-describedby={props['aria-describedby'] === 'footnote-label' ? footnoteLabel : props['aria-describedby']}
        onClick={(event) => {
          if (!href) return
          event.preventDefault()
          if (href.startsWith('#')) {
            const scope = event.currentTarget.closest<HTMLElement>('[data-markdown]')
            const page = event.currentTarget.closest<HTMLElement>('[data-file-markdown]')
            const fragment = href.slice(1)
            let anchor = fragment
            try { anchor = decodeURIComponent(anchor) } catch { /* literal fragment */ }
            const target = [...(scope?.querySelectorAll<HTMLElement>('[id]') ?? [])].find(element => element.id === fragment || element.id === anchor)
              ?? [...((page ?? scope)?.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6') ?? [])].find(element =>
                element.textContent?.toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, '').replace(/\s/g, '-') === anchor)
            if (target) {
              if (page) page.scrollTop += target.getBoundingClientRect().top - page.getBoundingClientRect().top
              else target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              if (!target.hasAttribute('tabindex') && target.tagName !== 'A') target.tabIndex = -1
              target.focus({ preventScroll: true })
            }
          } else if (isBrowserOpenLinkClick(href, event)) {
            // Queue and dispatch pith:browser-open-link. Mounted panes drain immediately; otherwise Workspace opens the pane and mount drains. preventDefault already ran above.
            requestBrowserOpenLink(href)
          } else navigation.open(href)
        }}
        className={cn('font-medium text-primary hover:opacity-80', className)}
      >
        {icon && <span data-markdown-link-icon aria-hidden="true">{icon}</span>}
        {children}
      </a>
    )
    // A selectable space merges with any existing prose space before the link.
    return <>{icon && ' '}{link}</>
  },
  table: function MarkdownTable({ node, ...props }) {
    const { t } = useI18n()
    const viewport = useRef<HTMLDivElement>(null)
    useWheelScroll(viewport)
    const { maskImage } = useScrollFade(viewport, { axis: 'horizontal' })
    const scrollable = Boolean(maskImage)
    return (
      <div
        ref={viewport}
        data-markdown-table
        role={scrollable ? 'region' : undefined}
        aria-label={scrollable ? t('markdown.scrollTable') : undefined}
        tabIndex={scrollable ? 0 : undefined}
        style={{ maskImage }}
      >
        <table {...props} />
      </div>
    )
  },
  th({ node, children, ...props }) {
    return <th scope="col" {...props}><div>{children}</div></th>
  },
  td({ node, children, ...props }) {
    return <td {...props}><div>{children}</div></td>
  },
  ul({ node, children, className, ...props }) {
    return <ul {...props} className={cn('ml-5 list-disc space-y-1 marker:text-muted-foreground', className)}>{children}</ul>
  },
  ol({ node, children, className, ...props }) {
    return <ol {...props} className={cn('ml-5 list-decimal space-y-1 marker:text-muted-foreground', className)}>{children}</ol>
  },
  li({ node, children, className, ...props }) {
    return <li {...props} className={cn('pl-1 [>&]:min-w-0', className, className?.split(' ').includes('task-list-item') && 'list-none')}>{children}</li>
  },
  input({ node, checked, ...props }) {
    return (
      <span data-markdown-task-checkbox>
        <input {...props} checked={checked} />
        {checked && <Check strokeWidth={2} aria-hidden="true" />}
      </span>
    )
  },
  h1({ node, children, className, ...props }) {
    return <h1 {...props} className={cn('text-content-heading font-bold text-foreground', className)}>{children}</h1>
  },
  h2({ node, children, className, id, ...props }) {
    const footnoteLabel = useContext(FootnoteLabelContext)
    return <h2 {...props} id={id === 'footnote-label' ? footnoteLabel : id} className={cn('text-content-heading font-semibold text-foreground', className)}>{children}</h2>
  },
  h3({ node, children, className, ...props }) {
    return <h3 {...props} className={cn('text-content-tight font-semibold text-foreground', className)}>{children}</h3>
  },
  h4({ node, children, className, ...props }) {
    return <h4 {...props} className={cn('text-content-tight font-semibold text-foreground', className)}>{children}</h4>
  },
  blockquote({ node, children }) {
    const kind = node?.properties?.['data-markdown-alert'] as MarkdownAlertKind | undefined
    if (kind) return <MarkdownAlert kind={kind}>{children}</MarkdownAlert>
    return (
      <blockquote className="border-l border-border pl-3 text-foreground">
        {children}
      </blockquote>
    )
  },
  img: MarkdownImage
}

function markdownUrlTransform(url: string): string {
  return /^file:/i.test(url) || /^[a-z]:[\\/]/i.test(url) || /^[^?#:]+\.[\w-]+:\d+(?::\d+)?(?:-\d+)?$/.test(url) ? url : defaultUrlTransform(url)
}

/** A parser/component/chunk failure belongs to this block, never the app.
 * Preserve readable source and retry on the next edit or streaming delta,
 * without remounting healthy blocks (and their formula/code caches). */
class MarkdownBlockBoundary extends Component<{ source: string; children: ReactNode }, { source: string; failed: boolean }> {
  state = { source: this.props.source, failed: false }

  static getDerivedStateFromProps(props: { source: string }, state: { source: string }) {
    return props.source !== state.source ? { source: props.source, failed: false } : null
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed
      ? <div data-markdown-fallback className="whitespace-pre-wrap">{this.props.source}</div>
      : this.props.children
  }
}

function ParsedMarkdown({ source, offset = 0, arrivals }: { source: string; offset?: number; arrivals?: TextArrival[] }) {
  const { t } = useI18n()
  const preserveLineBreaks = useContext(PreserveLineBreaksContext)
  const streaming = useContext(StreamingMarkdownContext)
  const idPrefix = `markdown-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-`
  // Both normalizers only rewrite rendering input, before the parser sees it:
  // quoted math keeps a Jupyter formula's quote structure, and link spaces
  // wrap a destination CommonMark would otherwise refuse as literal text.
  const text = normalizeLinkSpaces(normalizeQuotedMath(source))
  const localArrivals = arrivals?.flatMap((arrival) => {
    const start = Math.max(0, arrival.start - offset)
    const end = Math.min(source.length, arrival.end - offset)
    if (end <= start) return []
    if (text === source) return [{ ...arrival, start, end }]
    const before = normalizeLinkSpaces(normalizeQuotedMath(source.slice(0, start)))
    const through = normalizeLinkSpaces(normalizeQuotedMath(source.slice(0, end)))
    return text.startsWith(before) && text.startsWith(through)
      ? [{ ...arrival, start: before.length, end: through.length }] : []
  })
  return (
    <StreamingLinkSourceContext.Provider value={streaming ? text : null}>
      <FootnoteLabelContext.Provider value={`${idPrefix}footnote-label`}>
        <ReactMarkdown
          remarkPlugins={preserveLineBreaks ? FILE_REMARK_PLUGINS : REMARK_PLUGINS}
          rehypePlugins={localArrivals?.length ? [[rehypeTextArrivals, { source: text, arrivals: localArrivals, now: performance.now() }]] : undefined}
          remarkRehypeOptions={{
            clobberPrefix: idPrefix,
            footnoteLabel: t('markdown.footnotes'),
            footnoteBackLabel: (index, occurrence) => t('markdown.backToReference', { number: `${index + 1}${occurrence > 1 ? `-${occurrence}` : ''}` })
          }}
          components={components}
          urlTransform={markdownUrlTransform}
        >
          {text}
        </ReactMarkdown>
      </FootnoteLabelContext.Provider>
    </StreamingLinkSourceContext.Provider>
  )
}

/** One already-final markdown block — memoized so stable blocks never
 * re-parse while the tail streams. */
const MarkdownBlock = memo(function MarkdownBlock({ children, offset, arrivals }: { children: string; offset?: number; arrivals?: TextArrival[] }) {
  return <MarkdownBlockBoundary source={children}><ParsedMarkdown source={children} offset={offset} arrivals={arrivals} /></MarkdownBlockBoundary>
})

/** Only the live renderer owns arrival metadata and motion subscriptions.
 * Mounting/restoring a message adopts its existing source without animating it.
 * A short bounded history preserves overlapping deltas; CSS finishes the fade
 * without timers, layout animation or a frame loop. */
function StreamingMarkdown({ source }: { source: string }) {
  const appReduce = useReduceMotion()
  const osReduce = useSystemReducedMotion()
  const reduce = appReduce || osReduce
  const [record, setRecord] = useState<{ source: string; arrivals: TextArrival[] }>(() => ({ source, arrivals: [] }))
  let current = record
  if (source !== record.source || (reduce && record.arrivals.length > 0)) {
    const now = performance.now()
    const arrivals = !reduce && source.length > record.source.length && source.startsWith(record.source)
      ? [...record.arrivals.filter((arrival) => now - arrival.at < STREAM_TEXT_FADE_MS), { start: record.source.length, end: source.length, at: now }].slice(-16)
      : []
    current = { source, arrivals }
    setRecord(current)
  }
  const blocks = splitMarkdownBlocks(source)
  let offset = 0
  return [...blocks.stable, blocks.tail].map((block) => {
    const start = offset
    offset += block.length
    if (!block) return null
    const arrivals = current.arrivals.some((arrival) => arrival.start < offset && arrival.end > start) ? current.arrivals : undefined
    return <MarkdownBlock key={start} offset={start} arrivals={arrivals}>{block}</MarkdownBlock>
  })
}

export const Markdown = memo(function Markdown({
  children,
  streaming = false,
  preserveLineBreaks = false
}: {
  children: string
  streaming?: boolean
  preserveLineBreaks?: boolean
}) {
  return (
    <StreamingMarkdownContext.Provider value={streaming}>
      <PreserveLineBreaksContext.Provider value={preserveLineBreaks}>
        <ImagePreviewGroup>
          {/* `overflow-wrap: anywhere` keeps unbroken tokens (long paths, URLs)
              from widening the bubble; code blocks opt out via their own
              whitespace-pre. Stacked streaming blocks keep single-parse spacing
              through this wrapper's own `space-y-3`. */}
          <div data-markdown className="space-y-3 text-content text-foreground [overflow-wrap:anywhere]">
            {streaming ? <StreamingMarkdown source={children} /> : (
              <MarkdownBlock>{children}</MarkdownBlock>
            )}
          </div>
        </ImagePreviewGroup>
      </PreserveLineBreaksContext.Provider>
    </StreamingMarkdownContext.Provider>
  )
})
