import { roomMentionTokens } from '../../../../../shared/room-mentions'

const HIGHLIGHT_NAME = 'pith-room-mention'

// A browser highlight adds color to the native plaintext editor without
// changing its content, selection, IME composition or undo records.
export function highlightRoomMentions(editor: HTMLElement, value: string, handles: ReadonlySet<string>): () => void {
  if (!globalThis.CSS?.highlights || !globalThis.Highlight) return () => {}
  const tokens = roomMentionTokens(value).filter((token) => handles.has(token.handle))
  const ranges: Range[] = []
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  let offset = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent
    if (!text) continue
    const start = value.indexOf(text, offset)
    if (start < 0) continue
    offset = start + text.length
    for (const token of tokens) {
      const from = Math.max(start, token.start)
      const to = Math.min(offset, token.end)
      if (to <= from) continue
      const range = document.createRange()
      range.setStart(node, from - start)
      range.setEnd(node, to - start)
      ranges.push(range)
    }
  }
  const highlight = new Highlight(...ranges)
  CSS.highlights.set(HIGHLIGHT_NAME, highlight)
  return () => { if (CSS.highlights.get(HIGHLIGHT_NAME) === highlight) CSS.highlights.delete(HIGHLIGHT_NAME) }
}
