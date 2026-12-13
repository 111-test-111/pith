/** Pi owns the model catalog, credentials, endpoint adapters, references and
 * response decoding. Pith constrains the request and validates file receipts. */
import { parseOpenRouterImageUsage } from '@earendil-works/pi-ai/api/openrouter-images-shared'
import type { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { IMAGE_MAX_COUNT, IMAGE_RESOLUTIONS, type ResolvedImageProtocol } from '../../shared/image'

type Generate = ModelRuntime['generateImages']
type ImageModel = Parameters<Generate>[0]
export type ImageRequestContent = Parameters<Generate>[1]['input'][number]
export type ImageGenerationResult = Awaited<ReturnType<Generate>>

const NATIVE_FIELDS = ['n', 'size', 'quality', 'output_format', 'background', 'output_compression', 'seed'] as const
const ROUTING_FIELDS = ['allow_fallbacks', 'require_parameters', 'data_collection', 'only', 'order', 'ignore'] as const

/** Only forward explicitly permitted wire fields. File destinations, local
 * reference paths and replay state never belong in the provider payload. */
export function imageControls(args: Record<string, unknown>) {
  const native: Record<string, unknown> = {}
  const provider: Record<string, unknown> = {}
  for (const key of NATIVE_FIELDS) {
    if (args[key] !== undefined && !(key === 'n' && args.n === 1)) native[key] = args[key]
  }
  for (const key of ROUTING_FIELDS) {
    const value = args[key]
    if (value !== undefined && !(Array.isArray(value) && !value.length)) provider[key] = value
  }
  const routing = Object.keys(provider).length ? { provider } : {}
  const resolution = typeof args.resolution === 'string' ? args.resolution : undefined
  const shorthand = IMAGE_RESOLUTIONS.find(value => value === args.size)
  const tier = resolution ?? shorthand
  // The chat gateway rejects 512 and the image backend rejects its 0.5K
  // spelling. Only pass tiers shared by both. Never round a requested size.
  const chatSize = tier === '1K' || tier === '2K' || tier === '4K' ? tier : undefined
  const nativeTier = chatSize ? undefined : tier
  const ignored = Object.keys(native).filter(key => key !== 'size' || !chatSize || shorthand !== chatSize)
  if (nativeTier && resolution) ignored.push('resolution')
  return {
    nativeTier,
    ignored,
    svg: args.output_format === 'svg',
    options(protocol: ResolvedImageProtocol) {
      const size = protocol === 'native' ? resolution : chatSize
      return {
        ...(typeof args.aspect_ratio === 'string' ? { aspectRatio: args.aspect_ratio } : {}),
        ...(size ? { size } : {}),
        onPayload: (payload: unknown) => ({
          ...(payload as Record<string, unknown>),
          ...(protocol === 'native' ? native : {}),
          ...routing
        })
      }
    }
  }
}

export const IMAGE_REQUEST_TIMEOUT_MS = 180_000
/** Bound the response before JSON/base64 decoding, on both protocols. */
const MAX_RESPONSE_BYTES = 128 * 1024 * 1024

/** Pi reads successes via json() and HTTP errors via text(). Inspect the
 * decoded object in place to avoid serializing and parsing large images twice. */
class ImageResponse extends Response {
  constructor(response: Response, private readonly inspect: (payload: Record<string, unknown>) => void) {
    let size = 0
    const body = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength
        if (size > MAX_RESPONSE_BYTES) throw new Error('Image response exceeds the 128 MiB limit.')
        controller.enqueue(chunk)
      }
    }))
    super(body, response)
  }

  override async json(): Promise<unknown> {
    const value: unknown = await super.json()
    const payload = record(value)
    if (payload) this.inspect(payload)
    return value
  }

  override async text(): Promise<string> {
    const text = await super.text()
    if (!this.ok) {
      let payload: Record<string, unknown> | undefined
      try { payload = record(JSON.parse(text)) } catch { /* Pi reports non-JSON HTTP errors. */ }
      if (payload) this.inspect(payload)
    }
    return text
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

/** One Pi request, with a bounded body and no automatic provider retries.
 * Only a replacement credential can retry a rejected, unbilled request. */
export async function requestImages(
  runtime: ModelRuntime, source: ImageModel, protocol: ResolvedImageProtocol, input: ImageRequestContent[],
  controls: ReturnType<typeof imageControls>, signal: AbortSignal, timeoutMs: number, assertAdmitted: () => void
) {
  const api = protocol === 'native' ? 'openrouter-images' : 'openrouter-chat-images'
  const model = source.api === api ? source : { ...source, api }
  let status: number | undefined
  let rejectedAuthorization: string | null = null
  const send = async () => {
    assertAdmitted()
    signal.throwIfAborted()
    let billed: ImageGenerationResult['usage']
    let batchSize: number | undefined
    const revisions: string[] = []
    const result = await runtime.generateImages(model, { input }, {
      ...controls.options(protocol), signal, ...(timeoutMs > 0 ? { timeoutMs } : {}), maxRetries: 0,
      fetch: async (url, init) => {
        assertAdmitted()
        signal.throwIfAborted()
        const authorization = new Headers(init?.headers).get('authorization')
        if (rejectedAuthorization && rejectedAuthorization === authorization) throw new Error('OpenRouter credential rejected.')
        const response = await fetch(url, init)
        status = response.status
        if (status === 401) rejectedAuthorization = authorization
        if (Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES) {
          await response.body?.cancel()
          throw new Error('Image response exceeds the 128 MiB limit.')
        }
        return new ImageResponse(response, payload => {
          // HTTP failures and direct chat charges without is_byok need
          // the same usage parser as Pi's ordinary native success path.
          const usage = record(payload.usage)
          if (usage && (!response.ok || (protocol === 'chat' && usage.is_byok === undefined))) {
            billed = parseOpenRouterImageUsage(usage, model, { allowDirectCostWithoutByok: true })
          }
          if (!response.ok) return
          // Both Pi decoders skip malformed members. Compare their output
          // with the original count before allowing any file to be written.
          const choice = Array.isArray(payload.choices) ? record(payload.choices[0]) : undefined
          const batch = protocol === 'chat' ? record(choice?.message)?.images : payload.data
          if (!Array.isArray(batch)) return
          batchSize = batch.length
          if (batchSize > IMAGE_MAX_COUNT) {
            billed = parseOpenRouterImageUsage(usage, model, { allowDirectCostWithoutByok: true })
            throw new Error('OpenRouter returned too many images.')
          }
          if (protocol !== 'native') return
          for (const item of batch) {
            const entry = record(item)
            if (!entry) continue
            if (typeof entry.revised_prompt === 'string') revisions.push(entry.revised_prompt.slice(0, 32000))
            if (typeof entry.media_type !== 'string' || !entry.media_type.trim()) {
              // validateGeneratedImage detects the encoding from the actual bytes.
              entry.media_type = controls.svg ? 'image/svg+xml' : 'application/octet-stream'
            }
          }
        })
      }
    })
    if (billed && (!result.usage || billed.cost.totalFromProvider)) result.usage = billed
    if (result.stopReason === 'stop') {
      if (batchSize !== undefined && batchSize !== result.output.filter(block => block.type === 'image').length) {
        return { ...result, output: [], stopReason: 'error' as const, errorMessage: 'OpenRouter returned an invalid image batch.' }
      }
      for (const text of revisions) result.output.push({ type: 'text', text })
    }
    return result
  }
  let attempt = await send()
  if (status === 401 && rejectedAuthorization && !attempt.usage && !signal.aborted) {
    const fresh = (await runtime.getAuth(model, { signal }))?.auth?.apiKey
    if (fresh && rejectedAuthorization !== `Bearer ${fresh}`) attempt = await send()
  }
  return { attempt, status }
}

export function isProtocolMismatch(message: string): boolean {
  return /chat\/completions endpoint|images endpoint|does not support image generation|not a valid model ID/i.test(message)
}
