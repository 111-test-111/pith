import type { Paragraph, Root, RootContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { VISUALIZATION_REFERENCE_PREFIX, type VisualizationRef } from '../../../shared/visualization'

const MARKER = /^\[pith-view:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\]$/
const MARKER_DRAFT = /^\[pith-view:[a-f0-9-]*\]?$/
const FOLLOWING_BLANK_LINE = /^[ \t]*(?:\r\n|\r(?!\n)|\n)[ \t]*(?:\r\n|\r(?!\n)|\n)/

function standaloneText(node: RootContent, source: string): string | undefined {
  const start = node.position?.start.offset, end = node.position?.end.offset
  if (node.type !== 'paragraph' || node.children.length !== 1 || node.children[0].type !== 'text' ||
      start === undefined || end === undefined) return
  // Check the original spelling and the parsed node. Escapes, entities and
  // shortcut reference links must keep their Markdown meaning.
  return source.slice(start, end).trim()
}

function precedingBreak(source: string, offset: number): number | undefined {
  while (source[offset - 1] === ' ' || source[offset - 1] === '\t') offset--
  if (offset === 0) return 0
  if (source[offset - 1] === '\n') return offset - (source[offset - 2] === '\r' ? 2 : 1)
  if (source[offset - 1] === '\r') return offset - 1
}

function closedMarker(node: RootContent, source: string): boolean {
  const start = node.position?.start.offset, end = node.position?.end.offset
  if (start === undefined || end === undefined) return false
  const before = precedingBreak(source, start)
  return before !== undefined && precedingBreak(source, before) !== undefined && FOLLOWING_BLANK_LINE.test(source.slice(end))
}

/** ReactMarkdown keys siblings by tag and occurrence. A private tag per
 * receipt carries its identity across parses even if siblings are inserted. */
export function visualizationTag(id: string): string {
  return `pith-receipt-${id}`
}

function viewNode(id: string, caption: boolean): Paragraph {
  return { type: 'paragraph', children: [], data: { hName: visualizationTag(id), hProperties: {
    'data-pith-view': id, ...(caption ? { 'data-pith-view-caption': true } : {})
  } } }
}

/** Only the assistant reply opts in. A marker is a top-level Markdown
 * paragraph, and resolves exclusively to one of this turn's committed views. */
export function remarkVisualizations(options: { references: readonly VisualizationRef[]; streaming: boolean }) {
  return (tree: Root, file: { value: string | Uint8Array }) => {
    const source = String(file.value)
    const available = new Map(options.references.map(view => [view.id, view]))
    tree.children = tree.children.flatMap<RootContent>(node => {
      const text = standaloneText(node, source)
      const marker = text && MARKER.exec(text)
      if (marker) {
        if (options.streaming && !closedMarker(node, source)) return []
        if (!available.delete(marker[1])) return []
        return [viewNode(marker[1], false)]
      }
      if (options.streaming && text && (MARKER_DRAFT.test(text) || (
        VISUALIZATION_REFERENCE_PREFIX.startsWith(text) &&
        (text.startsWith('[pith-') || !source.slice(node.position?.end.offset).trim())
      ))) return []
      return [node]
    })
    // Historical responses have no anchors. Keep those views in the answer
    // body, ahead of completion actions and delivered files.
    if (!options.streaming) for (const view of available.values()) {
      if (!view.inline) tree.children.push(viewNode(view.id, true))
    }
  }
}

/** Clipboard and navigation previews keep the reply prose and fenced examples. */
export function stripVisualizationReferences(source: string): string {
  if (!source.includes(VISUALIZATION_REFERENCE_PREFIX)) return source
  const markers = fromMarkdown(source).children.flatMap(node => {
    const start = node.position?.start.offset, end = node.position?.end.offset
    return start !== undefined && end !== undefined && MARKER.test(standaloneText(node, source) ?? '') ? [{ start, end }] : []
  })
  if (!markers.length) return source
  const prose: string[] = []
  let offset = 0
  for (const marker of markers) {
    const text = source.slice(offset, marker.start).replace(/^[\r\n]+|[\r\n]+$/g, '')
    if (text.trim()) prose.push(text)
    offset = marker.end
  }
  const tail = source.slice(offset).replace(/^[\r\n]+/, '')
  if (tail.trim()) prose.push(tail)
  return prose.join('\n\n')
}
