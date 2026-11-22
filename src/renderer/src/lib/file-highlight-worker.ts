import { createHighlighter, type GrammarState } from 'shiki'
import type { AgentCodeTokenLines } from '@/components/agents/agent-code'
import { normalizeCodeThemes } from './code-themes'
import type { FileHighlightRequest, FileHighlightResponse, FileHighlightSource } from './file-highlight'

interface Checkpoint {
  offset: number
  grammarState?: GrammarState
}

async function loadSource({ code, language, lineCount, themes: requestedThemes }: FileHighlightSource) {
  const themes = normalizeCodeThemes(requestedThemes)
  const highlighter = await createHighlighter({ themes: [themes.light, themes.dark], langs: [language] })
  const checkpoints: Checkpoint[] = [{ offset: 0 }]
  return { code, highlighter, options: { lang: language, themes: { ...themes } }, checkpoints, stride: Math.max(128, Math.ceil(lineCount / 1024)) }
}

function offsetAfterLines(code: string, offset: number, count: number) {
  for (let line = 0; line < count && offset < code.length; line++) {
    const newline = code.indexOf('\n', offset)
    offset = newline === -1 ? code.length : newline + 1
  }
  return offset
}

let source: ReturnType<typeof loadSource> | undefined
let pending: FileHighlightRequest | null = null
let running = false
const { port1, port2 } = new MessageChannel()

function yieldToRequests() {
  return new Promise<void>(resolve => {
    port1.onmessage = () => resolve()
    port2.postMessage(null)
  })
}

async function highlightWindow({ code, highlighter, options, checkpoints, stride }: Awaited<ReturnType<typeof loadSource>>, request: FileHighlightRequest) {
  const lines: AgentCodeTokenLines = []
  let block = Math.min(Math.floor(request.start / stride), checkpoints.length - 1)
  let lastYield = performance.now()
  for (let first = block * stride; first < request.end; first += stride, block++) {
    const end = Math.min(first + stride, request.end)
    const { offset, grammarState } = checkpoints[block]
    const nextOffset = end === first + stride && checkpoints[block + 1]
      ? checkpoints[block + 1].offset : offsetAfterLines(code, offset, end - first)
    const tokens = highlighter.codeToTokensWithThemes(code.slice(offset, nextOffset), { ...options, grammarState })
    if (end === first + stride && block + 1 === checkpoints.length) {
      checkpoints.push({ offset: nextOffset, grammarState: highlighter.getLastGrammarState(tokens) })
    }

    // Advance the grammar through preceding lines. Send tokens only for rows
    // the pane can paint, with offsets relative to the whole file.
    const visible = Math.min(end, Math.max(first, request.start))
    let lineOffset = visible === end ? nextOffset : offsetAfterLines(code, offset, visible - first)
    for (let line = visible; line < end; line++) {
      const row = tokens[line - first].map(token => ({
        content: token.content,
        offset: offset + token.offset,
        light: token.variants.light?.color,
        dark: token.variants.dark?.color
      }))
      const nextLineOffset = offsetAfterLines(code, lineOffset, 1)
      // Shiki consumes CRLF as one separator. Source rows are split on LF
      // and keep the CR in their text and character offsets.
      if (nextLineOffset > lineOffset && code.slice(nextLineOffset - 2, nextLineOffset) === '\r\n') {
        row.push({ content: '\r', offset: nextLineOffset - 2, light: undefined, dark: undefined })
      }
      lines.push(row)
      lineOffset = nextLineOffset
    }
    if (end < request.end && performance.now() - lastYield >= 16) {
      await yieldToRequests()
      if (pending !== request) return lines
      lastYield = performance.now()
    }
  }
  return lines
}

async function run(loading: ReturnType<typeof loadSource>) {
  running = true
  try {
    const loaded = await loading
    while (pending) {
      const request = pending
      const lines = await highlightWindow(loaded, request)
      if (pending !== request) continue
      pending = null
      self.postMessage({ id: request.id, start: request.start, lines } satisfies FileHighlightResponse)
    }
  } catch {
    pending = null
    self.postMessage(null satisfies FileHighlightResponse)
  } finally {
    running = false
  }
}

/** The pane owns this worker. Scrolling replaces the pending window while
 * keeping grammar checkpoints for this exact text and theme pair. */
self.onmessage = (event: MessageEvent<FileHighlightRequest | null>) => {
  const request = event.data
  if (request?.source) source = loadSource(request.source)
  pending = request
  if (source && pending && !running) void run(source)
}
