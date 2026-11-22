import type { FileMatch } from './file-search'

interface TextRun {
  node: Text
  start: number
  end: number
  from: number
  to: number
}

interface TextIndex {
  text: string
  runs: TextRun[]
}

const blocks = 'address, blockquote, dd, div, dt, h1, h2, h3, h4, h5, h6, li, p, pre, section, summary, td, th, [data-code-block-pre] > code > span'
const excluded = '[hidden], [aria-hidden="true"], .sr-only, svg, button, [role="status"], [data-code-block-pre] .select-none'
const breaks = 'br, hr, img, input, math'

/** Index rendered prose, keeping adjacent inline formatting in the same text
 * stream. Block/line breaks keep adjacent paragraphs and table cells from
 * creating false words. Preserve preformatted text and ignore generated gutters. */
export function indexMarkdownPreview(root: HTMLElement): TextIndex {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
      const element = node as Element
      if (element.matches(excluded)) return NodeFilter.FILTER_REJECT
      return element.matches(breaks) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    }
  })
  const parts: string[] = [], runs: TextRun[] = []
  let offset = 0, block: Element | undefined
  let whitespace: { node: Text; from: number; to: number } | undefined
  const append = (text: string, node: Text, from: number, to: number) => {
    const previous = runs.at(-1)
    const end = offset + text.length
    // Most words and their single spaces map directly onto the same DOM node.
    if (previous?.node === node && previous.end === offset && previous.to === from &&
      previous.end - previous.start === previous.to - previous.from && text.length === to - from) {
      previous.end = end
      previous.to = to
    } else runs.push({ node, start: offset, end, from, to })
    parts.push(text)
    offset = end
  }
  const startBlock = (next: Element) => {
    if (block === next) return
    if (offset) { parts.push('\n'); offset++ }
    whitespace = undefined
    block = next
  }
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType !== Node.TEXT_NODE) {
      // Don't index the internals of replaced/atomic elements such as MathML.
      // Its subtree is skipped below via the text node's nearest ancestor.
      block = undefined
      whitespace = undefined
      continue
    }
    const textNode = node as Text, parent = textNode.parentElement!, text = textNode.data
    if (!text || parent.closest('math')) continue
    const next = parent.closest(blocks) ?? root
    if (parent.closest('pre, [data-math-fallback]')) {
      startBlock(next)
      if (whitespace) { append(' ', whitespace.node, whitespace.from, whitespace.to); whitespace = undefined }
      append(text, textNode, 0, text.length)
      continue
    }
    const appendProse = (from: number, to: number) => {
      if (from === to) return
      startBlock(next)
      if (whitespace) { append(' ', whitespace.node, whitespace.from, whitespace.to); whitespace = undefined }
      append(text.slice(from, to), textNode, from, to)
    }
    // Collapse whitespace the same way ordinary inline prose does, while
    // retaining raw DOM offsets for Range endpoints and native selection.
    let from = 0
    for (const gap of text.matchAll(/[ \t\n\f\r]{2,}|[\t\n\f\r]|^ | $/g)) {
      appendProse(from, gap.index)
      from = gap.index + gap[0].length
      if (block === next && !whitespace) whitespace = { node: textNode, from: gap.index, to: from }
    }
    appendProse(from, text.length)
  }
  return { text: parts.join(''), runs }
}

function lowerBound(length: number, before: (index: number) => boolean) {
  let low = 0, high = length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (before(mid)) low = mid + 1
    else high = mid
  }
  return low
}

export function markdownMatchRange({ runs }: TextIndex, match: FileMatch): Range | undefined {
  const first = runs[lowerBound(runs.length, i => runs[i].end <= match.start)]
  const last = runs[lowerBound(runs.length, i => runs[i].end < match.end)] ?? runs.at(-1)
  // Regex can hit a synthetic separator without matching any visible text.
  if (!first || !last || first.start >= match.end) return
  const start = first.from + Math.max(0, match.start - first.start)
  const end = match.end >= last.end ? last.to : last.from + match.end - last.start
  if (start > first.node.length || end < last.from || end > last.node.length) return
  const range = first.node.ownerDocument.createRange()
  range.setStart(first.node, start)
  range.setEnd(last.node, end)
  return range
}

/** Reveal the first visible glyph of a result, from a nested code/table
 * scrollport outward. Never scroll the surrounding workspace or select text. */
export function revealMarkdownMatch(range: Range, root: HTMLElement) {
  const scrollport = root.closest<HTMLElement>('[data-file-markdown]') ?? root
  const scrollable = /^(auto|scroll|overlay)$/
  for (let host = range.startContainer.parentElement; host && scrollport.contains(host); host = host.parentElement) {
    const wider = host.scrollWidth > host.clientWidth, taller = host.scrollHeight > host.clientHeight
    if (!wider && !taller) continue
    const style = getComputedStyle(host)
    const x = wider && scrollable.test(style.overflowX), y = taller && scrollable.test(style.overflowY)
    if (!x && !y) continue
    const rect = Array.from(range.getClientRects()).find(value => value.width && value.height)
    if (!rect) return
    const bounds = host.getBoundingClientRect()
    const left = bounds.left + host.clientLeft, top = bounds.top + host.clientTop
    if (x) {
      const margin = Math.min(12, host.clientWidth / 4), right = left + host.clientWidth
      if (rect.left < left + margin || rect.width > host.clientWidth - 2 * margin) host.scrollLeft += rect.left - left - margin
      else if (rect.right > right - margin) host.scrollLeft += rect.right - right + margin
    }
    if (y && (rect.top < top + 8 || rect.bottom > top + host.clientHeight - 8)) {
      host.scrollTop += rect.top - top - (host.clientHeight - rect.height) / 2
    }
  }
}
