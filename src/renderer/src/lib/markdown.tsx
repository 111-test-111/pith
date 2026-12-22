import {
  cloneElement,
  Component,
  createContext,
  isValidElement,
  memo,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode
} from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import { CodeBlock } from '@/components/agents/code-block'
import { MarkdownDiff } from '@/components/app/MarkdownDiff'
import { FaviconImage } from '@/components/app/WebsiteFavicon'
import { FileTypeIcon } from '@/components/app/FileTypeIcon'
import { ImagePreviewGroup, PreviewThumb } from '@/components/app/ImagePreview'
import { MarkdownMath } from '@/components/app/MarkdownMath'
import { MarkdownMermaid } from '@/components/app/MarkdownMermaid'
import { VisualizationCard } from '@/components/app/VisualizationCard'
import { remarkVisualizations, visualizationTag } from '@/lib/remark-visualizations'
import { FILE_REMARK_PLUGINS, REMARK_PLUGINS } from '@/lib/markdown-plugins'
import { splitMarkdownBlocks } from '@/lib/markdown-blocks'
import { rehypeTextArrivals, STREAM_TEXT_FADE_MS, type TextArrival } from '@/lib/stream-text-arrivals'
import { useReduceMotion, useSystemReducedMotion } from '@/lib/reduce-motion'
import { normalizeQuotedMath } from '@/lib/markdown-quoted-math'
import { normalizeLinkSpaces } from '@/lib/markdown-link-spaces'
import { localFileTarget, useFileNavigation, type FileTarget } from '@/lib/file-navigation'
import { useFilePathKind } from '@/lib/hooks/use-file-path-kind'
import { codeLanguage } from '@/lib/file-language'
import { FILE_ICON_SIZE } from '@/lib/icon-metrics'
import { useScrollFade } from '@/lib/hooks/use-scroll-fade'
import { useWebsiteFavicon } from '@/lib/hooks/use-website-favicon'
import { useWheelScroll } from '@/lib/hooks/use-wheel-scroll'
import { useI18n } from '@/i18n'
import { AlertTriangle, Check, CircleAlert, CircleX, Folder, Info, Lightbulb, Zap } from '@/lib/icons'
import type { MarkdownAlertKind } from '@/lib/remark-alerts'
import type { PluggableList } from 'unified'
import type { Element } from 'hast'
import type { VisualizationRef } from '../../../shared/visualization'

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

export type MarkdownVisualizations = { references: readonly VisualizationRef[]; interactive: boolean }
const MarkdownVisualizationsContext = createContext<MarkdownVisualizations | undefined>(undefined)
const StreamingLinkSourceContext = createContext<string | null>(null)
const PreserveLineBreaksContext = createContext(false)
const FootnoteLabelContext = createContext('footnote-label')
const RehypePluginsContext = createContext<PluggableList | undefined>(undefined)

const alertIcons = {
  note: Info,
  tip: Lightbulb,
  important: Zap,
  warning: AlertTriangle,
  caution: CircleAlert,
  error: CircleX
}

export function MarkdownAlert({ kind, children, ...props }: ComponentPropsWithoutRef<'blockquote'> & { kind: MarkdownAlertKind | 'error' }) {
  const { t } = useI18n()
  const Icon = alertIcons[kind]
  return (
    <blockquote {...props} data-markdown-alert={kind}>
      <p data-markdown-alert-title>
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

type MarkdownComponents = ComponentPropsWithoutRef<typeof ReactMarkdown>['components']

function ArrivingText({ at, id, children }: { at: number; id: string; children: ReactNode }) {
  // A remounted inline node resumes the same arrival; an existing span keeps
  // its original delay rather than restarting on every streaming delta.
  const [delay] = useState(() => Math.min(STREAM_TEXT_FADE_MS, Math.max(0, performance.now() - at)))
  return <span data-stream-text={id} className="stream-text-arrival" style={{ animationDelay: `-${delay}ms` }}>{children}</span>
}

function MarkdownView({ node }: { node?: Element }) {
  const scope = useContext(MarkdownVisualizationsContext)
  const id = node?.properties['data-pith-view']
  const view = scope?.references.find(reference => reference.id === id)
  return view && scope ? <VisualizationCard reference={view} interactive={scope.interactive}
    caption={node?.properties['data-pith-view-caption'] === true} /> : null
}

function linkText(node: Element): string {
  return node.children.map(child =>
    child.type === 'text' ? child.value : child.type === 'element' ? linkText(child) : ''
  ).join('')
}

// Retain the markup of the filename when a location spans code, emphasis or
// streaming text nodes. The display suffix sits outside that formatting.
function linkPrefix(children: ReactNode, length: number): ReactNode {
  function take(child: ReactNode): ReactNode {
    if (length <= 0) return null
    if (typeof child === 'string') {
      const prefix = child.slice(0, length)
      length -= prefix.length
      return prefix
    }
    if (Array.isArray(child)) return child.map(take)
    if (isValidElement<{ children?: ReactNode }>(child) && child.props.children != null) {
      return cloneElement(child, undefined, take(child.props.children))
    }
    return child
  }
  return take(children)
}

// The destination can specify a wider range than the label. Use the same
// English source notation in every locale, without changing the click target.
const lineInLabel = /(?:[:：#]\s*L?|\bL|[（(]lines?\s+)(\d+)(?:[:C]\d+)?(?:\s*[-–—]\s*L?(\d+)(?:C\d+)?)?[)）]?\s*$/i

function fileLinkLabel(children: ReactNode, node: Element, target: FileTarget) {
  const text = typeof children === 'string' ? children : linkText(node)
  const suffix = lineInLabel.exec(text)
  const name = suffix ? text.slice(0, suffix.index).trimEnd() : text
  // Without an anchor only infer a location on the filename itself. Numbers
  // in ordinary labels such as "Issue #12" or "Meeting 10:30" are prose.
  if (!target.line && (!suffix || !target.path.endsWith('/' + name))) return children
  const start = target.line ?? Number(suffix?.[1])
  if (!text.trim() || !Number.isSafeInteger(start) || start < 1) return children
  const end = target.line ? target.endLine : Number(suffix?.[2])
  const location = end && Number.isSafeInteger(end) && end > start ? `(lines ${start}-${end})` : `(line ${start})`
  if (!suffix) return <>{children} {location}</>
  return name ? <>{linkPrefix(children, name.length)} {location}</> : location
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
    return <code data-inline-code>{children}</code>
  },
  a({ node, href, title, children, ...props }) {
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
    const pathKind = useFilePathKind(fileTarget?.path, navigation.cwd)
    const icon = fileTarget ? pathKind === 'directory'
      ? <Folder data-markdown-link-directory className="size-4 shrink-0 text-muted-foreground" />
      : <FileTypeIcon path={fileTarget.path} />
      : favicon.src && (
        <FaviconImage src={favicon.src} mask={favicon.mask} size={FILE_ICON_SIZE.tree} />
      )
    const link = (
      <a
        {...props}
        data-markdown-link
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
          } else navigation.open(href, undefined, event)
        }}
      >
        {icon && <span data-markdown-link-icon aria-hidden="true">{icon}</span>}
        {icon ? <span data-markdown-link-label>
          {fileTarget && node ? fileLinkLabel(children, node, fileTarget) : children}
        </span> : children}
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
  input({ node, checked, ...props }) {
    return (
      <span data-markdown-task-checkbox>
        <input {...props} checked={checked} />
        {checked && <Check strokeWidth={2} aria-hidden="true" />}
      </span>
    )
  },
  h2({ node, id, ...props }) {
    const footnoteLabel = useContext(FootnoteLabelContext)
    return <h2 {...props} id={id === 'footnote-label' ? footnoteLabel : id} />
  },
  blockquote({ node, ...props }) {
    const kind = node?.properties?.['data-markdown-alert'] as MarkdownAlertKind | undefined
    return kind ? <MarkdownAlert {...props} kind={kind} /> : <blockquote {...props} />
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
  const visualizations = useContext(MarkdownVisualizationsContext)
  const references = visualizations?.references
  const renderers = useMemo(() => references?.length ? {
    ...components,
    ...Object.fromEntries(references.map(view => [visualizationTag(view.id), MarkdownView]))
  } : components, [references])
  const idPrefix = `markdown-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-`
  const extraRehypePlugins = useContext(RehypePluginsContext)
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
  const rehypePlugins: PluggableList | undefined = localArrivals?.length
    ? [[rehypeTextArrivals, { source: text, arrivals: localArrivals, now: performance.now() }], ...(extraRehypePlugins ?? [])]
    : extraRehypePlugins
  return (
    <StreamingLinkSourceContext.Provider value={streaming ? text : null}>
      <FootnoteLabelContext.Provider value={`${idPrefix}footnote-label`}>
        <ReactMarkdown
          remarkPlugins={visualizations
            ? [...REMARK_PLUGINS, [remarkVisualizations, { references: visualizations.references, streaming }]]
            : preserveLineBreaks ? FILE_REMARK_PLUGINS : REMARK_PLUGINS}
          rehypePlugins={rehypePlugins}
          remarkRehypeOptions={{
            clobberPrefix: idPrefix,
            footnoteLabel: t('markdown.footnotes'),
            footnoteBackLabel: (index, occurrence) => t('markdown.backToReference', { number: `${index + 1}${occurrence > 1 ? `-${occurrence}` : ''}` })
          }}
          components={renderers}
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
function useTextArrivals(source: string, streaming: boolean) {
  const appReduce = useReduceMotion()
  const osReduce = useSystemReducedMotion()
  const reduce = appReduce || osReduce
  const [record, setRecord] = useState<{ source: string; arrivals: TextArrival[] }>(() => ({ source, arrivals: [] }))
  let current = record
  if (streaming && (source !== record.source || (reduce && record.arrivals.length > 0))) {
    const now = performance.now()
    const arrivals = !reduce && source.length > record.source.length && source.startsWith(record.source)
      ? [...record.arrivals.filter((arrival) => now - arrival.at < STREAM_TEXT_FADE_MS), { start: record.source.length, end: source.length, at: now }].slice(-16)
      : []
    current = { source, arrivals }
    setRecord(current)
  }
  return streaming ? current.arrivals : undefined
}

function StreamingMarkdown({ source }: { source: string }) {
  const activeArrivals = useTextArrivals(source, true)
  const blocks = splitMarkdownBlocks(source)
  let offset = 0
  return [...blocks.stable, blocks.tail].map((block) => {
    const start = offset
    offset += block.length
    if (!block) return null
    const arrivals = activeArrivals?.some((arrival) => arrival.start < offset && arrival.end > start) ? activeArrivals : undefined
    return <MarkdownBlock key={start} offset={start} arrivals={arrivals}>{block}</MarkdownBlock>
  })
}

/** A receipt-bearing reply keeps the same parsed tree and guest positions as
 * it settles. Parsing the full reply also gives all anchors one dedupe scope. */
function VisualizationMarkdown({ source, streaming }: { source: string; streaming: boolean }) {
  const arrivals = useTextArrivals(source, streaming)
  return <MarkdownBlock arrivals={arrivals}>{source}</MarkdownBlock>
}

export const Markdown = memo(function Markdown({
  children,
  streaming = false,
  preserveLineBreaks = false,
  rehypePlugins,
  visualizations
}: {
  children: string
  streaming?: boolean
  preserveLineBreaks?: boolean
  rehypePlugins?: PluggableList
  visualizations?: MarkdownVisualizations
}) {
  return (
    <StreamingMarkdownContext.Provider value={streaming}>
      <PreserveLineBreaksContext.Provider value={preserveLineBreaks}>
        <RehypePluginsContext.Provider value={rehypePlugins}>
          <MarkdownVisualizationsContext.Provider value={visualizations}>
            <ImagePreviewGroup>
              <div data-markdown className="text-content text-foreground [overflow-wrap:anywhere]">
                {visualizations?.references.length ? <VisualizationMarkdown source={children} streaming={streaming} />
                  : streaming ? <StreamingMarkdown source={children} /> : <MarkdownBlock>{children}</MarkdownBlock>}
              </div>
            </ImagePreviewGroup>
          </MarkdownVisualizationsContext.Provider>
        </RehypePluginsContext.Provider>
      </PreserveLineBreaksContext.Provider>
    </StreamingMarkdownContext.Provider>
  )
})
