import { useMemo } from 'react'
import { CodeBlock } from '@/components/agents/code-block'
import { fileDirname, FileBaseDirectory, FileNavigationProvider } from '@/lib/file-navigation'
import { codeLanguage } from '@/lib/file-language'
import { Markdown, MarkdownImageThumb } from '@/lib/markdown'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import type { FileBrowserStore, FileTab } from '@/state/file-browser-store'
import { ImagePreviewGroup } from './ImagePreview'

/**
 * Preview for a Jupyter notebook (`.ipynb`): the cells it is made of, rendered
 * with the app's own Markdown and code components — so a notebook reads like
 * the transcript does, and nothing new has to be highlighted or themed.
 *
 * `files:document` reads the notebook JSON up to its cap in `shared/preview.ts`.
 * Outputs are inline, and a truncated JSON object cannot be parsed.
 */

/** Cells rendered. Beyond this the notebook is a document to open elsewhere. */
const MAX_CELLS = 300
/** Characters one text output keeps. */
const MAX_OUTPUT_CHARS = 20_000
/** Base64 characters one inline image may carry (~4 MB of bytes). */
const MAX_IMAGE_CHARS = 4 * 1024 * 1024
/** Code longer than this is not worth highlighting as a preview. */
const MAX_HIGHLIGHT_CHARS = 20_000

interface NotebookOutput {
  output_type?: string
  name?: string
  text?: string | string[]
  data?: Record<string, unknown>
  ename?: string
  evalue?: string
  traceback?: string[]
}

interface NotebookCell {
  cell_type?: string
  source?: string | string[]
  outputs?: NotebookOutput[]
}

interface Notebook {
  cells: NotebookCell[]
  language: string
}

export function parseNotebook(text: string): Notebook | null {
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  const cells = (parsed as { cells?: unknown }).cells
  if (!Array.isArray(cells)) return null
  const metadata = (parsed as { metadata?: { kernelspec?: { language?: unknown }, language_info?: { name?: unknown } } }).metadata
  const language = metadata?.kernelspec?.language ?? metadata?.language_info?.name
  return { cells: cells.slice(0, MAX_CELLS) as NotebookCell[], language: typeof language === 'string' ? language : 'python' }
}

/** `source` is a list of lines in the format, a single string in files that
 * were written by hand. */
function join(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join('')
  return typeof value === 'string' ? value : ''
}

/** An inline image output as a `data:` URL — the base64 is already in the JSON,
 * so no blob has to be created or revoked. */
function inlineImage(mime: string, value: unknown): string | null {
  const data = Array.isArray(value) ? value.join('') : value
  if (typeof data !== 'string' || !data || data.length > MAX_IMAGE_CHARS) return null
  return `data:${mime};base64,${data}`
}

function TextOutput({ kind, text }: { kind: 'stream' | 'error' | 'text'; text: string }) {
  const content = text.length > MAX_OUTPUT_CHARS ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n…` : text
  return <pre data-notebook-output={kind} className={cn(
    'm-0 rounded-card px-4 py-2 font-mono text-code whitespace-pre-wrap [overflow-wrap:anywhere]',
    kind === 'error' ? 'border border-destructive/30 bg-destructive/5 text-destructive' : 'bg-muted/80 text-foreground'
  )}>{content}</pre>
}

function OutputView({ output }: { output: NotebookOutput }) {
  // A stream is stdout/stderr text, and an error is its traceback: both are
  // plain text, and only the error is worth colouring.
  if (output.output_type === 'stream' || output.output_type === 'error') {
    const text = output.output_type === 'error'
      ? (output.traceback?.length ? output.traceback.join('\n') : `${output.ename ?? ''}: ${output.evalue ?? ''}`)
      : join(output.text)
    return text ? <TextOutput kind={output.output_type} text={text} /> : null
  }
  const data = output.data ?? {}
  const images = Object.entries(data)
    .filter(([mime]) => mime.startsWith('image/'))
    .map(([mime, value]) => inlineImage(mime, value))
    .filter((src): src is string => src !== null)
  const text = join(data['text/plain'] as string | string[] | undefined)
  if (!images.length && !text) return null
  return <>
    {images.map((src, index) => <MarkdownImageThumb key={index} src={src} />)}
    {text ? <TextOutput kind="text" text={text} /> : null}
  </>
}

function CellView({ cell, language, index }: { cell: NotebookCell; language: string; index: number }) {
  const { t } = useI18n()
  const source = join(cell.source)
  if (cell.cell_type === 'markdown') return <div data-notebook-cell={index} data-notebook-markdown>
    <Markdown>{source}</Markdown>
  </div>
  return <div data-notebook-cell={index} className="flex flex-col gap-2">
    {source ? <div data-notebook-code>
      <CodeBlock
        code={source}
        language={codeLanguage(language)}
        languageLabel={language}
        showLineNumbers={false}
        maxHeight={null}
        highlight={source.length <= MAX_HIGHLIGHT_CHARS}
        wrapLabel={t('files.wrap')}
        copyLabel={t('files.copy')}
        copiedLabel={t('files.copied')}
      />
    </div> : <span className="truncate text-micro text-muted-foreground">{language}</span>}
    {cell.cell_type === 'code' && cell.outputs?.length
      ? <ImagePreviewGroup><div data-notebook-outputs className="flex flex-col gap-2">{cell.outputs.map((output, position) => <OutputView key={position} output={output} />)}</div></ImagePreviewGroup>
      : null}
  </div>
}

export function FileNotebook({ text, truncated, tab, store }: { text: string; truncated: boolean; tab: FileTab; store: FileBrowserStore }) {
  const { t } = useI18n()
  const notebook = useMemo(() => parseNotebook(text), [text])
  // A truncated notebook is a JSON document cut mid-object: `JSON.parse` cannot
  // read it, so the honest answer is "this one is too large to render here"
  // rather than a parse error the user cannot act on.
  if (!notebook) return <div role="status" data-file-notebook-invalid className="flex min-h-0 flex-1 items-center justify-center p-5 text-center text-xs leading-ui text-muted-foreground">{t(truncated ? 'files.notebook.tooLarge' : 'files.notebook.invalid')}</div>
  if (notebook.cells.length === 0) return <div role="status" className="flex min-h-0 flex-1 items-center justify-center p-5 text-center text-xs leading-ui text-muted-foreground">{t('files.notebook.empty')}</div>
  return <div data-file-notebook data-notebook-cells={notebook.cells.length} className="min-h-0 flex-1 overflow-auto p-5">
    <FileNavigationProvider cwd={tab.cwd} openFile={(target, view) => store.open(tab.cwd, target, view, { expandTree: tab.treeOpen })}>
      <FileBaseDirectory.Provider value={fileDirname(tab.path)}>
        <div className="pane-readable flex flex-col gap-4">
          {notebook.cells.map((cell, index) => <CellView key={index} cell={cell} language={notebook.language} index={index} />)}
          {truncated || notebook.cells.length >= MAX_CELLS ? <p role="status" className="text-center text-xs text-muted-foreground">{t('files.notebook.truncated', { count: notebook.cells.length })}</p> : null}
        </div>
      </FileBaseDirectory.Provider>
    </FileNavigationProvider>
  </div>
}
