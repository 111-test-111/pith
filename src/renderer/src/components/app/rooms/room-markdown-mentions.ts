import type { Element, ElementContent, Root, Text } from 'hast'
import type { Plugin } from 'unified'
import { roomMentionTextTokens } from '../../../../../shared/room-mentions'

const excluded = new Set(['a', 'blockquote', 'code', 'pre', 'script', 'style'])

function decorateText(node: Text, source: string, handles: ReadonlySet<string>): ElementContent[] | null {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start === undefined || end === undefined || !node.value.includes('@')) return null
  const tokens = roomMentionTextTokens(source, start, end).filter(token => handles.has(token.handle))
  if (!tokens.length) return null
  // The parser can remove escapes, indentation or entities before a mention.
  // Align literal at-signs by occurrence when those source offsets differ.
  const sourceAts = [...source.slice(start, end).matchAll(/@|&(?:commat|#0*64|#[xX]0*40);/g)]
  const displayAts = [...node.value.matchAll(/@/g)]
  if (sourceAts.length !== displayAts.length) return null
  const offsets = new Map(sourceAts.map((match, index) => [start + match.index, displayAts[index].index]))
  const children: ElementContent[] = []
  let cursor = 0
  for (const token of tokens) {
    const offset = offsets.get(token.start)
    if (offset === undefined || !node.value.slice(offset, offset + token.handle.length + 1).toLowerCase().endsWith(token.handle)) continue
    if (offset > cursor) children.push({ type: 'text', value: node.value.slice(cursor, offset) })
    cursor = offset + token.handle.length + 1
    children.push({ type: 'element', tagName: 'strong', properties: { 'data-room-mention': '' },
      children: [{ type: 'text', value: node.value.slice(offset, cursor) }] })
  }
  if (!children.length) return null
  if (cursor < node.value.length) children.push({ type: 'text', value: node.value.slice(cursor) })
  return children
}

function visit(parent: Root | Element, source: string, handles: ReadonlySet<string>) {
  for (let index = 0; index < parent.children.length; index++) {
    const child = parent.children[index]
    if (child.type === 'element' && !excluded.has(child.tagName) && !child.properties['data-math']) visit(child, source, handles)
    if (child.type !== 'text') continue
    const decorated = decorateText(child, source, handles)
    if (decorated) {
      parent.children.splice(index, 1, ...decorated)
      index += decorated.length - 1
    }
  }
}

/** Decorate text from the shared Markdown parser without parsing the source again. */
export const rehypeRoomMentions: Plugin<[ReadonlySet<string>], Root> = handles => (tree, file) => {
  if (typeof file.value === 'string') visit(tree, file.value, handles)
}
