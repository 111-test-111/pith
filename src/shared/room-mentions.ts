import { fromMarkdown } from 'mdast-util-from-markdown'

export interface RoomMentionToken {
  handle: string
  start: number
  end: number
}

const ignored = new Set(['blockquote', 'code', 'inlineCode', 'link', 'linkReference', 'image', 'imageReference', 'html', 'definition'])

/** Scan a text node's original source. Parsed display text can lose escape markers. */
export function roomMentionTextTokens(text: string, start: number, end: number): RoomMentionToken[] {
  const result: RoomMentionToken[] = []
  for (const match of text.slice(start, end).matchAll(/(?<![a-z0-9_/@.\\-])@([a-z][a-z0-9_-]{0,31})(?![a-z0-9_/@-]|\.[a-z0-9_])/gi)) {
    const offset = start + match.index
    if (offset > 0 && text[offset - 1] === '\\') continue
    result.push({ handle: match[1].toLowerCase(), start: offset, end: offset + match[0].length })
  }
  return result
}

/** Offsets refer to the source text. Routing uses these same tokens as the UI. */
export function roomMentionTokens(text: string): RoomMentionToken[] {
  if (!text.includes('@')) return []
  const result: RoomMentionToken[] = []
  const nodes = [fromMarkdown(text)] as Array<{
    type: string
    position?: { start: { offset?: number }; end: { offset?: number } }
    children?: Array<{ type: string }>
  }>
  while (nodes.length) {
    const node = nodes.pop()!
    if (ignored.has(node.type)) continue
    if (node.children) {
      for (let n = node.children.length - 1; n >= 0; n--) nodes.push(node.children[n])
      continue
    }
    if (node.type !== 'text') continue
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) continue
    for (const token of roomMentionTextTokens(text, start, end)) result.push(token)
  }
  return result
}
