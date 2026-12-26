import type { AgentSession } from '@earendil-works/pi-coding-agent'
import type { ReadRangeDTO, ToolSearchRootDTO } from '../../shared/types'

type Context = Parameters<AgentSession['agent']['streamFunction']>[1]
type Result = Extract<Context['messages'][number], { role: 'toolResult' }>
type Args = Record<string, unknown>
type ReadPage = ReadRangeDTO & { version: string; length: number }
type Metadata = { piAppRead?: ReadPage; piAppSearchRoot?: ToolSearchRootDTO }
const MIN_PAGE = 512
const GREP_PREVIEW = 4096

// Only optimize unmodified live receipts issued by these first-party tools.
// A persisted entry or a tool override with the same fields is insufficient.
const receipts = new WeakMap<object, string>()
export function inspectionReceipt<T extends object>(metadata: T, text: string): T {
  if (text.length >= MIN_PAGE) receipts.set(metadata, text)
  return metadata
}

/** Only group the pinned SDK's path:line: and path-line- rows. Keep its
 * notices verbatim. Unknown formats and explicit context retain all text. */
function grepPage(text: string, preview: boolean) {
  const split = text.indexOf('\n\n')
  const body = split < 0 ? text : text.slice(0, split)
  const rows: string[] = []
  let path = '', used = 0, omitted = 0
  for (const row of body.split('\n')) {
    const match = /^(.+?)([:-])(\d+)\2 (.*)$/s.exec(row)
    if (!match) return text
    const [, file, marker, line, code] = match
    // A filename such as "draft-12- revision.ts" can itself look like
    // a context row. With two possible delimiters keep the SDK page.
    if (/([:-])\d+\1 /.test(code)) return text
    const first = file !== path
    if (first) rows.push(path = file)
    // Keep the first match in each file and a location for every other
    // hit. A second identical search or explicit context expands the page.
    if (preview && !first && used >= GREP_PREVIEW && code.length > 16) {
      rows.push(line + ': …')
      omitted++
    } else {
      rows.push(line + marker + ' ' + code)
      used += code.length
    }
  }
  if (omitted) rows.push('[… = ' + omitted + ' match texts hidden. Read those lines or repeat grep with context=0 for all text.]')
  return rows.join('\n') + text.slice(body.length)
}

/** Match the actual selected lines, including whitespace. A version alone
 * cannot prove equality. No disk read, access check or tool call is skipped. */
function readPage(text: string, page: ReadPage, seen: Map<number, string>, repeat: boolean) {
  const { offset, endLine, length } = page
  if (!Number.isSafeInteger(offset) || offset < 1 || !Number.isSafeInteger(endLine) ||
      !Number.isSafeInteger(length) || length < MIN_PAGE || length > text.length) return text
  const lines = text.slice(0, length).split('\n')
  if (lines.length !== endLine - offset + 1) return text
  const entries: string[] = []
  let start = -1
  function flush(end: number) {
    if (start < 0) return
    entries.push('[Lines ' + start + '-' + end + ' unchanged from earlier read. Use repeat=true for text.]')
    start = -1
  }
  for (const [i, line] of lines.entries()) {
    const n = offset + i
    if (!repeat && seen.get(n) === line) {
      if (start < 0) start = n
    } else {
      flush(n - 1)
      entries.push(line)
      seen.set(n, line)
    }
  }
  flush(endLine)
  return entries.join('\n') + text.slice(length)
}

/** Rebuild from the visible prefix on each primary request. Omitted, edited,
 * failed, multi-block and unpaired receipts cannot become reference targets.
 * Forward traversal keeps an earlier page stable when a new one is appended. */
export function inspectionPages(context: Context, history: AgentSession['messages']): Context {
  const originals = new Map<string, Result>()
  for (const m of history) {
    if (m.role === 'toolResult' && (m.toolName === 'read' || m.toolName === 'grep') && !m.isError &&
        m.content.length === 1 && m.content[0].type === 'text' && m.content[0].text.length >= MIN_PAGE) {
      originals.set(m.toolCallId, m)
    }
  }
  if (!originals.size) return context
  const calls = new Map<string, { name: string; arguments: Args }>()
  const reads = new Map<string, Map<number, string>>()
  const searches = new Map<string, { text: string; preview: boolean }>()
  let messages = context.messages
  for (const [i, m] of context.messages.entries()) {
    if (m.role === 'assistant') {
      for (const block of m.content) if (block.type === 'toolCall') calls.set(block.id, block)
      continue
    }
    if (m.role !== 'toolResult' || m.isError || m.content.length !== 1 || m.content[0].type !== 'text') continue
    const call = calls.get(m.toolCallId)
    const original = originals.get(m.toolCallId)
    const text = m.content[0].text
    if (!original || original.toolName !== m.toolName || original.timestamp !== m.timestamp ||
        original.content[0].type !== 'text' || original.content[0].text !== text ||
        call?.name !== m.toolName || !call.arguments) continue
    calls.delete(m.toolCallId)
    const args = call.arguments
    const details = original.details as Metadata | undefined
    let projected = text
    if (m.toolName === 'read' && typeof args.path === 'string' && details?.piAppRead?.version &&
        receipts.get(details.piAppRead) === text) {
      const page = details.piAppRead
      const key = JSON.stringify([args.path, page.version])
      const seen = reads.get(key) ?? new Map<number, string>()
      reads.set(key, seen)
      projected = readPage(text, page, seen, args.repeat === true)
    }
    if (m.toolName === 'grep' && details?.piAppSearchRoot && typeof args.pattern === 'string' &&
        args.context !== 0 && receipts.get(details.piAppSearchRoot) === text) {
      const key = JSON.stringify([details.piAppSearchRoot.path, args.pattern, args.glob, args.ignoreCase, args.literal, args.limit, args.context])
      const prior = searches.get(key)
      const same = prior?.text === text
      const preview = args.context === undefined && !same && text.length > 6144
      if (same && !prior.preview && args.context === undefined) {
        projected = '[Same grep results as earlier in this request. Use context=0 to show the page again.]'
      } else {
        projected = grepPage(text, preview)
        searches.set(key, { text, preview })
      }
    }
    if (projected.length >= text.length) continue
    if (messages === context.messages) messages = [...messages]
    messages[i] = { ...m, content: [{ ...m.content[0], text: projected }] }
  }
  return messages === context.messages ? context : { ...context, messages }
}
