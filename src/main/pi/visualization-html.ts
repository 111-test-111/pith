import type { DefaultTreeAdapterTypes as HTML } from 'parse5'

export function attributes(element: HTML.Element, allowed: readonly string[]): Record<string, string> {
  const result = Object.fromEntries(element.attrs.map(attr => [attr.name, attr.value]))
  if (Object.keys(result).some(key => !allowed.includes(key))) throw new Error('Unexpected field in the visualization.')
  return result
}

export function isElement(node: HTML.ChildNode): node is HTML.Element {
  return 'tagName' in node && node.namespaceURI === 'http://www.w3.org/1999/xhtml'
}

export function children(element: HTML.Element): HTML.ChildNode[] {
  return element.childNodes.filter(node => node.nodeName !== '#text' || Boolean((node as HTML.TextNode).value.trim()))
}

export function requireEmpty(element: HTML.Element): void {
  if (children(element).length) throw new Error(`${element.tagName} has no child content.`)
}
