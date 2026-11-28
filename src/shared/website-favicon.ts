/** A bounded HTML prefix and the final URL used to resolve its icon links. */
export interface WebsiteFaviconPage {
  url: string
  html: string
}

export const WEBSITE_FAVICON_IMAGE_LIMIT = 128 * 1024
export const WEBSITE_FAVICON_MIME = /^image\/(?:avif|bmp|gif|jpeg|png|svg\+xml|webp|x-icon|vnd\.microsoft\.icon)$/i
const WEBSITE_FAVICON_DATA = /^data:image\/(?:avif|bmp|gif|jpeg|png|svg\+xml|webp|x-icon|vnd\.microsoft\.icon)[;,]/i

export function isWebsiteFaviconData(value: unknown): value is string {
  return typeof value === 'string' && value.length <= Math.ceil(WEBSITE_FAVICON_IMAGE_LIMIT / 3) * 4 + 64 && WEBSITE_FAVICON_DATA.test(value)
}

export function faviconWebUrl(value: string, base?: string): URL | null {
  const url = URL.parse(value, base)
  if (!url || url.username || url.password) return null
  return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
}
