/**
 * The app's `image` tool: generate and edit images through OpenRouter.
 *
 * Pi handles both OpenRouter protocols through the source provider. Pith
 * selects controls and keeps file effects inside the session's policy.
 *
 * Bytes land on disk. Every target is resolved through the session's file
 * policy first (`writableTarget`) and the target is validated *before* the
 * request is sent, so a denied path never costs an image generation.
 */
import { defineTool, detectSupportedImageMimeTypeFromFile, getAgentDir, type ModelRuntime } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import { createHash } from 'node:crypto'
import type { ImageGenerationRecord } from '../../shared/image-replay'
import { mkdir, open, stat, lstat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { writableTarget } from './file-tools'
import { commitImageFile } from './image-files'
import { MAX_IMAGE_BYTES, validateGeneratedImage } from './image-output'
import type { SandboxMode } from '../sandbox/types'
import {
  imageControls, requestImages, IMAGE_REQUEST_TIMEOUT_MS, isProtocolMismatch,
  type ImageGenerationResult, type ImageRequestContent
} from './image-protocol'
import {
  IMAGE_ASPECT_RATIOS, IMAGE_BACKGROUNDS, IMAGE_DATA_COLLECTIONS, IMAGE_MAX_COUNT,
  IMAGE_OUTPUT_FORMATS, IMAGE_QUALITIES, IMAGE_RESOLUTIONS, IMAGE_TOOL_KIND, IMAGE_TOOL_NAME,
  imageExtension, type GeneratedImageFile, type ImageToolAction,
  type ImageToolProtocol, type ImageToolResult, type ResolvedImageProtocol
} from '../../shared/image'

/** Tool-result content block, taken from the SDK so the shape cannot drift. */
type ContentBlock = Parameters<ModelRuntime['generateImages']>[1]['input'][number]

/**
 * Default model. Chosen for availability rather than peak quality: it answered
 * on both protocols and from both a restricted and an unrestricted region in
 * testing, and it is inexpensive. Callers override it with `model`.
 */
const DEFAULT_MODEL = 'black-forest-labs/flux.2-klein-4b'
/** Subdirectory generated images go to when the caller names no path. */
const DEFAULT_DIRECTORY = 'images'
const MAX_INPUT_IMAGES = 8
const MAX_INPUT_IMAGE_BYTES = MAX_IMAGE_BYTES

function stringEnum<T extends string[]>(values: readonly [...T], description?: string) {
  return Type.Enum<T>(values, { type: 'string', description })
}

const parameters = Type.Object({
  action: stringEnum(['generate', 'edit'] as const,
    'Edit for any reference image.'),
  prompt: Type.String({ minLength: 1, maxLength: 32000, description: 'Image or change, including style and composition.' }),
  model: Type.Optional(Type.String({ minLength: 1, maxLength: 256, description: `OpenRouter slug, default ${DEFAULT_MODEL}.` })),
  protocol: Type.Optional(stringEnum(['auto', 'native', 'chat'] as const,
    'auto switches on mismatch. native for controls, chat for data_collection.')),
  input_images: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 4096 }), {
    minItems: 1, maxItems: MAX_INPUT_IMAGES,
    description: 'Edit requires local PNG/JPEG/GIF/WebP paths.'
  })),
  n: Type.Optional(Type.Integer({ minimum: 1, maximum: IMAGE_MAX_COUNT, description: 'Default 1. Single-image models require 1.' })),
  resolution: Type.Optional(stringEnum(IMAGE_RESOLUTIONS, 'Resolution tier.')),
  aspect_ratio: Type.Optional(stringEnum(IMAGE_ASPECT_RATIOS)),
  size: Type.Optional(Type.String({ minLength: 2, maxLength: 32, description: 'Dimensions or tier.' })),
  quality: Type.Optional(stringEnum(IMAGE_QUALITIES)),
  output_format: Type.Optional(stringEnum(IMAGE_OUTPUT_FORMATS)),
  background: Type.Optional(stringEnum(IMAGE_BACKGROUNDS)),
  output_compression: Type.Optional(Type.Integer({ minimum: 0, maximum: 100, description: 'Supported formats only.' })),
  seed: Type.Optional(Type.Integer({ minimum: 0, description: 'If supported.' })),
  allow_fallbacks: Type.Optional(Type.Boolean({ description: 'Allow provider fallback.' })),
  require_parameters: Type.Optional(Type.Boolean({ description: 'Reject dropped chat controls. Native filtering unverified.' })),
  data_collection: Type.Optional(stringEnum(IMAGE_DATA_COLLECTIONS, 'Chat policy. Native enforcement unverified.')),
  only: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 128 }), { maxItems: 16, description: 'Allowed provider slugs.' })),
  order: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 128 }), { maxItems: 16, description: 'Preferred providers.' })),
  ignore: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 128 }), { maxItems: 16, description: 'Excluded providers.' })),
  output_path: Type.Optional(Type.String({ minLength: 1, maxLength: 4096, description: `File or directory (required for batches). Defaults under ${DEFAULT_DIRECTORY}/.` })),
  overwrite: Type.Optional(Type.Boolean({ description: 'Replace explicit file, default false.' }))
})

export interface ImageToolOptions {
  cwd: string
  runtime: ModelRuntime
  /** Defaults to the global Pi skill; also readable when automatic discovery is disabled. */
  skillPath?: string
  getMode: () => SandboxMode
  /** Live Plan read: writing generated bytes is a file effect, so Plan refuses it. */
  isPlanRestricted?: () => boolean
  canStart: () => boolean
  getTimeoutMs?: () => number
  /** Main-owned UI replay destination; absent from the model tool schema. */
  replayFile?: string
  recordGeneration?: (record: ImageGenerationRecord) => void
}

// Cache the successful route only while the catalog still advertises the same API.
const proven = new Map<string, ResolvedImageProtocol>()

/** A short fallback; explicit content names remain preferable. */
function imageName(prompt: string): string {
  const words = prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 5).join('-')
  return Array.from(words).slice(0, 40).join('').replace(/-+$/, '') || 'image'
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/**
 * Replace, or add, the extension so the name describes the bytes on disk.
 *
 * The provider picks the encoding, so a request for a `.png` name can come back
 * as JPEG. Mislabelled bytes are not cosmetic here: the app's file preview
 * chooses a decoder from the extension, so a PNG name over JPEG data fails to
 * open.
 */
function withExtension(path: string, extension: string): string {
  const current = extname(path)
  if (current.slice(1).toLowerCase() === extension) return path
  return `${current ? path.slice(0, -current.length) : path}.${extension}`
}

/**
 * Where the bytes will go, decided before the request is sent.
 *
 * `output_path` may name a file (one image only) or a directory. Everything is
 * funnelled through `writableTarget`, so an illegal target fails here — cheaply
 * — instead of after the generation has been paid for.
 */
async function resolveTargets(
  args: Record<string, unknown>,
  count: number,
  options: ImageToolOptions
): Promise<{ directory: string; base: string; fixed?: string; overwrite: boolean }> {
  const mode = options.getMode()
  if (options.replayFile) {
    const source = writableTarget(options.replayFile, options.cwd, mode)
    const directory = writableTarget(dirname(source), options.cwd, mode)
    await mkdir(directory, { recursive: true })
    return { directory, base: basename(source, extname(source)), overwrite: false }
  }
  const overwrite = args.overwrite === true
  const requested = typeof args.output_path === 'string' ? args.output_path.trim() : ''
  const base = imageName(typeof args.prompt === 'string' ? args.prompt : '')

  if (!requested) {
    const directory = writableTarget(join(options.cwd, DEFAULT_DIRECTORY), options.cwd, mode)
    await mkdir(directory, { recursive: true })
    return { directory, base, overwrite }
  }

  const target = resolve(options.cwd, requested)
  const directoryHint = requested.endsWith('/') || requested.endsWith(sep)
  const info = await stat(target).catch(error => { if (error.code === 'ENOENT') return null; throw error })
  const isDirectory = directoryHint || (info ? info.isDirectory() : !extname(target))
  if (isDirectory) {
    const directory = writableTarget(target, options.cwd, mode)
    await mkdir(directory, { recursive: true })
    return { directory, base, overwrite }
  }
  if (count > 1) {
    throw new Error(`output_path ${requested} names one file, but ${count} images were requested. Pass a directory instead.`)
  }
  const fixed = writableTarget(target, options.cwd, mode)
  // An explicit path is the one case where a name can already be taken, so the
  // overwrite contract is enforced here — before the request is sent, not after
  // the generation has been paid for.
  if (!overwrite && await exists(fixed)) {
    throw new Error(`output_path ${requested} already exists. Pass overwrite: true to replace it, or choose another path.`)
  }
  await mkdir(dirname(fixed), { recursive: true })
  return { directory: dirname(fixed), base, fixed, overwrite }
}

/** Read the edit sources. Reads are unrestricted, exactly like the SDK's own. */
async function readInputImages(paths: readonly string[], cwd: string): Promise<ImageRequestContent[]> {
  const blocks: ImageRequestContent[] = []
  let total = 0
  for (const entry of paths) {
    if (entry.includes('\0')) throw new Error('input_images contains an invalid path')
    const path = resolve(cwd, entry)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) throw new Error(`input_images entry is not an existing file: ${entry}`)
    if (info.size > MAX_INPUT_IMAGE_BYTES) {
      throw new Error(`input_images entry is too large (${Math.round(info.size / 1024 / 1024)} MB): ${entry}`)
    }
    const mimeType = await detectSupportedImageMimeTypeFromFile(path)
    if (!mimeType) throw new Error(`input_images entry is not a supported image (png, jpeg, gif or webp): ${entry}`)
    const handle = await open(path, 'r')
    const chunks: Buffer[] = []
    let size = 0
    try {
      // Bound the actual read as well as the earlier stat: an input may grow
      // while the image request is being prepared.
      for await (const chunk of handle.createReadStream()) {
        size += chunk.length
        total += chunk.length
        if (size > MAX_INPUT_IMAGE_BYTES || total > 64 * 1024 * 1024) throw new Error('Input images exceed the size limit.')
        chunks.push(chunk)
      }
    } finally { await handle.close() }
    const bytes = Buffer.concat(chunks)
    const block = { type: 'image' as const, data: bytes.toString('base64'), mimeType }
    await validateGeneratedImage(block)
    blocks.push(block)
  }
  return blocks
}

/** Model ids worth suggesting when the requested one does not resolve. */
async function suggestions(runtime: ModelRuntime, modelId: string): Promise<string[]> {
  const available = await runtime.getAvailableOfType('image', 'openrouter').catch(() => [])
  const [head, tail] = modelId.split('/')
  const tokens = [tail ?? head, head].filter((token): token is string => Boolean(token)).map((token) => token.toLowerCase())
  const matching = available.filter(model => tokens.some((token) => model.id.toLowerCase().includes(token)))
  return (matching.length > 0 ? matching : available).slice(0, 12).map(model => model.id)
}

function failureText(result: ImageGenerationResult, modelId: string, protocol: ResolvedImageProtocol): string {
  const detail = result.errorMessage ?? 'no reason reported'
  const aborted = result.stopReason === 'aborted' ? ' (the call was cancelled)' : ''
  return `${modelId} did not produce an image over the ${protocol} protocol${aborted}: ${detail}`
}

export function createImageTool(options: ImageToolOptions) {
  const skillPath = options.skillPath ?? join(getAgentDir(), 'skills', 'openrouter-image', 'SKILL.md')
  return defineTool<typeof parameters, ImageToolResult>({
    name: IMAGE_TOOL_NAME,
    label: 'Generate or edit image',
    promptSnippet: 'Generate or edit images with OpenRouter',
    description: [
      'Generate or edit via OpenRouter. Paths use session cwd.',
      `First read openrouter-image at ${JSON.stringify(skillPath)} and relevant skill-relative references. Reuse loaded guidance.`,
      'Honor requested model and supported controls. Call present for every saved path, including partial successes.'
    ].join(' '),
    parameters,
    executionMode: 'sequential',
    async execute(_toolCallId, args, signal) {
      if (!options.canStart()) throw new Error('image-admission-closed')
      // Generating bytes is a file effect; under Plan it is refused before any
      // request is sent, matching the app's edit/write behaviour.
      if (options.isPlanRestricted?.()) throw new Error('image-file-effect-refused-in-plan-mode')

      const action = args.action as ImageToolAction
      const prompt = args.prompt.trim()
      const modelId = (args.model ?? DEFAULT_MODEL).trim()
      const requested = (args.protocol ?? 'auto') as ImageToolProtocol
      const inputPaths = args.input_images ?? []
      if (action === 'edit' && inputPaths.length === 0) {
        throw new Error('action "edit" needs at least one input_images entry to modify or reference.')
      }

      if (!prompt || !modelId) throw new Error('prompt and model must not be blank.')
      const assertAdmitted = () => {
        signal?.throwIfAborted()
        if (!options.canStart()) throw new Error('image-admission-closed')
        if (options.isPlanRestricted?.()) throw new Error('image-file-effect-refused-in-plan-mode')
      }
      assertAdmitted()
      const source = options.runtime.getModelOfType('image', 'openrouter', modelId)
      if (!source) {
        const hints = await suggestions(options.runtime, modelId)
        throw new Error(`No OpenRouter image model named "${modelId}". Available models include: ${hints.join(', ')}`)
      }
      const input: ImageRequestContent[] = [{ type: 'text', text: prompt }, ...await readInputImages(inputPaths, options.cwd)]
      const controls = imageControls(args)
      const count = args.n ?? 1
      assertAdmitted()
      const plan = await resolveTargets(args as Record<string, unknown>, count, options)
      const { ignored } = controls
      const routeKey = JSON.stringify([modelId, source.api])
      const preferred = ignored.length ? 'native'
        : proven.get(routeKey) ?? (source.api === 'openrouter-chat-images' ? 'chat' : 'native')
      let order: ResolvedImageProtocol[]
      if (requested !== 'auto') order = [requested]
      else if (controls.nativeTier) order = [args.data_collection === 'deny' ? 'chat' : 'native']
      else order = [preferred, preferred === 'native' ? 'chat' : 'native']
      const files: GeneratedImageFile[] = []
      const fileHashes: Record<string, string> = {}
      let remembered = false
      const remember = (result: ImageToolResult) => {
        if (remembered || !files.length) return
        remembered = true
        options.recordGeneration?.({ version: 1, id: _toolCallId, arguments: structuredClone(args), result: structuredClone(result), fileHashes })
      }
      const previews: ContentBlock[] = []
      let used: ResolvedImageProtocol = order[0]
      let renamed = false
      let usage: ImageGenerationResult['usage']
      const addUsage = (next: ImageGenerationResult['usage']) => {
        if (!next) return
        if (!usage) { usage = { ...next, cost: { ...next.cost } }; return }
        // These are subsets of output. Preserve an unknown split across retries.
        for (const key of ['reasoning', 'imageOutput'] as const) {
          if ((usage.output && usage[key] === undefined) || (next.output && next[key] === undefined)) delete usage[key]
          else if (usage[key] !== undefined || next[key] !== undefined) usage[key] = (usage[key] ?? 0) + (next[key] ?? 0)
        }
        for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'] as const) usage[key] += next[key]
        usage.cost.totalFromProvider = usage.cost.totalFromProvider === true && next.cost.totalFromProvider === true
        for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'total'] as const) usage.cost[key] += next.cost[key]
      }
      const details = (error?: string, text?: string): ImageToolResult => ({
        kind: IMAGE_TOOL_KIND, action, model: modelId, protocol: used, prompt, files,
        ...(error ? { error } : {}), ...(text ? { text } : {}), ...(renamed ? { renamed: true } : {}),
        ...(used === 'chat' && ignored.length ? { ignoredParameters: ignored } : {}),
        ...(usage ? { usage: { inputTokens: usage.input + usage.cacheRead + usage.cacheWrite,
          outputTokens: usage.output, totalTokens: usage.totalTokens, costUsd: usage.cost.total, ...(usage.cost.totalFromProvider ? { totalFromProvider: true } : {}) } } : {})
      })
      const timeoutMs = options.getTimeoutMs?.() ?? IMAGE_REQUEST_TIMEOUT_MS
      const deadline = new AbortController()
      const timer = timeoutMs > 0 ? setTimeout(() => deadline.abort(), timeoutMs) : undefined
      timer?.unref()
      const requestSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal
      try {
        let result: ImageGenerationResult | undefined
        const failures: string[] = []
        for (const protocol of order) {
          assertAdmitted()
          requestSignal.throwIfAborted()
          used = protocol
          if (protocol === 'chat' && controls.nativeTier) {
            const privacy = args.data_collection === 'deny' ? ' The data_collection restriction requires chat.' : ''
            throw new Error(`The ${controls.nativeTier} tier requires the native image endpoint.${privacy} Chat supports 1K, 2K or 4K on compatible models.`)
          }
          if (protocol === 'chat' && ignored.length && args.require_parameters === true) {
            throw new Error(`The chat protocol cannot apply required parameters: ${ignored.join(', ')}. Use the native protocol or another model.`)
          }
          const { attempt, status } = await requestImages(options.runtime, source, protocol, input, controls, requestSignal, timeoutMs, assertAdmitted)
          addUsage(attempt.usage)
          requestSignal.throwIfAborted()
          if (attempt.stopReason === 'stop' && attempt.output.some(block => block.type === 'image')) {
            result = attempt
            if (requested === 'auto' && !ignored.length) {
              proven.set(routeKey, protocol)
              if (proven.size > 256) proven.delete(proven.keys().next().value!)
            }
            break
          }
          failures.push(failureText(attempt, modelId, protocol))
          // Rate limits, authentication and server errors can also mention
          // the endpoint. Their HTTP status rules out a protocol probe.
          if (status !== undefined && ![200, 400, 404, 422].includes(status)) break
          if (requested !== 'auto' || !isProtocolMismatch(attempt.errorMessage ?? '')) break
        }
        if (!result) throw new Error(`Could not generate with "${modelId}". ${failures.join(' | ')}`)
        if (timer) clearTimeout(timer)
        const images = result.output.filter(block => block.type === 'image')
        if (images.length > count || images.length > IMAGE_MAX_COUNT) throw new Error(`Provider returned ${images.length} images; at most ${count} were requested.`)
        // Validate the entire batch before the first write. A malformed second
        // image must not silently leave a successful first write behind.
        const validated = []
        let bytes = 0
        for (const image of images) {
          assertAdmitted()
          bytes += Math.ceil(image.data.length * 3 / 4)
          if (bytes > 64 * 1024 * 1024) throw new Error('Generated image batch exceeds the 64 MiB limit.')
          validated.push(await validateGeneratedImage(image))
        }
        for (let index = 0; index < validated.length; index++) {
          const image = validated[index]
          const extension = imageExtension(image.mimeType)
          const fixed = plan.fixed ? withExtension(plan.fixed, extension) : undefined
          if (fixed && fixed !== plan.fixed) renamed = true
          let saved: string | undefined
          for (let suffix = 0; suffix < 1000; suffix++) {
            const base = index === 0 ? plan.base : `${plan.base}-${index + 1}`
            const target = fixed ?? join(plan.directory, `${base}${suffix ? `-${suffix + 1}` : ''}.${extension}`)
            try {
              saved = await commitImageFile(target, image.bytes, { ...options,
                overwrite: Boolean(fixed && plan.overwrite), assertAdmitted })
              break
            } catch (error) {
              if (!fixed && (error as NodeJS.ErrnoException).code === 'EEXIST') continue
              throw error
            }
          }
          if (!saved) throw new Error('Cannot find a free image filename.')
          files.push({ path: saved, mimeType: image.mimeType, size: image.bytes.length, width: image.width, height: image.height })
          fileHashes[saved] = createHash('sha256').update(image.bytes).digest('hex')
          previews.push(image.preview)
        }
        const text = result.output.filter(block => block.type === 'text').map(block => block.text).join('\n').trim().slice(0, 32000)
        const summary = [
          `${action === 'edit' ? 'Edited' : 'Generated'} ${files.length} image(s) with ${modelId} over the ${used} protocol.`,
          ...files.map(file => `Saved ${file.path} (${file.mimeType}, ${file.width}x${file.height}, ${file.size} bytes)`),
          ...(usage ? [`Cost: $${usage.cost.total.toFixed(4)}`] : []),
          ...(renamed ? ['The saved extension follows the returned encoding.'] : []),
          ...(used === 'chat' && ignored.length ? [`Not applied on the chat protocol: ${ignored.join(', ')}.`] : []),
          ...(text ? [`Model text: ${text}`] : [])
        ].join('\n')
        const receipt = details(undefined, text)
        remember(receipt)
        return { content: [{ type: 'text', text: summary }, ...previews], details: receipt, ...(usage ? { usage } : {}) }
      } catch (error) {
        const message = (signal?.aborted ? 'Image generation was cancelled.' : deadline.signal.aborted
          ? `Image generation timed out after ${timeoutMs} ms.` : error instanceof Error ? error.message : String(error)).slice(0, 8000)
        // A paid request and already committed files remain evidence even when
        // a later validation/save fails. The SDK persists failed result details.
        const receipt = details(message)
        remember(receipt)
        return { isError: true, content: [{ type: 'text', text: message }, ...previews],
          details: receipt, ...(usage ? { usage } : {}) }
      } finally { if (timer) clearTimeout(timer) }
    }
  })
}
