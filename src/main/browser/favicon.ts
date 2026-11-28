import { ipcMain } from 'electron'
import { faviconWebUrl, WEBSITE_FAVICON_IMAGE_LIMIT, WEBSITE_FAVICON_MIME, type WebsiteFaviconPage } from '../../shared/website-favicon'

const MAX_HTML_BYTES = 128 * 1024
const REQUEST_TIMEOUT_MS = 4_000

async function readBody(response: Response, limit: number, prefix = false): Promise<Buffer | null> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const bytes = Buffer.allocUnsafe(limit)
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return bytes.subarray(0, size)
      if (!prefix && size + value.length > limit) return null
      const chunk = value.subarray(0, limit - size)
      bytes.set(chunk, size)
      size += chunk.length
      if (prefix && size === limit) return bytes
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function faviconRequest(url: URL, accept: string): Promise<Response> {
  return fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: accept },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })
}

async function readFaviconPage(value: unknown): Promise<WebsiteFaviconPage | null> {
  if (typeof value !== 'string' || value.length > 8_192) return null
  const url = faviconWebUrl(value)
  if (!url) return null
  url.hash = ''

  let finalUrl = url.href
  try {
    const response = await faviconRequest(url, 'text/html,application/xhtml+xml')
    finalUrl = response.url || finalUrl
    if (response.ok && /^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type') ?? '')) {
      return { url: finalUrl, html: (await readBody(response, MAX_HTML_BYTES, true))?.toString('utf8') ?? '' }
    }
    void response.body?.cancel().catch(() => {})
  } catch {
    // The host may still serve its conventional favicon even if the page fails.
  }
  return { url: finalUrl, html: '' }
}

async function readFaviconImage(value: unknown): Promise<string | null> {
  if (typeof value !== 'string' || value.length > 32_768) return null
  const url = faviconWebUrl(value)
  if (!url) return null
  try {
    const response = await faviconRequest(url, 'image/*')
    const mime = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? ''
    if (response.ok && WEBSITE_FAVICON_MIME.test(mime) && Number(response.headers.get('content-length')) <= WEBSITE_FAVICON_IMAGE_LIMIT) {
      const bytes = await readBody(response, WEBSITE_FAVICON_IMAGE_LIMIT)
      return bytes ? (bytes.length ? `data:${mime};base64,${bytes.toString('base64')}` : null) : url.href
    }
    void response.body?.cancel().catch(() => {})
    // Chromium can still display large icons and sniff legacy MIME types.
    return response.ok ? url.href : null
  } catch {
    return url.href
  }
}

export function registerBrowserFaviconIpc(): void {
  ipcMain.handle('browser:favicon-page', (_event, url: unknown) => readFaviconPage(url))
  ipcMain.handle('browser:favicon-image', (_event, url: unknown) => readFaviconImage(url))
}
