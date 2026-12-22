/** The SDK publishes the same retired models through multiple gateways.
 * Match model IDs, never display names or unrelated custom models. */
export function retiredModel(provider: string, id: string, type = 'chat'): boolean {
  if (/^~?typesafe(?:-ai)?\/jev(?:$|[-:])/i.test(id)) return true
  return (type === 'classifier' || provider === 'typesafe') && /^jev(?:$|[-:])/i.test(id)
}
