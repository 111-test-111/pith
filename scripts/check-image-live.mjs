/** Opt-in, billed OpenRouter test. Only synthetic pixels travel between the two requests. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ModelRuntime, readStoredCredential } from '@earendil-works/pi-coding-agent'
import { build } from 'esbuild'

const repo = fileURLToPath(new URL('..', import.meta.url))
const cache = join(repo, 'node_modules', '.cache')
await mkdir(cache, { recursive: true })
const bundle = await mkdtemp(join(cache, 'pith-image-live-'))
const root = await realpath(await mkdtemp(join(tmpdir(), 'pith-image-live-')))
try {
  const cwd = join(root, 'project')
  await mkdir(cwd)
  const outfile = join(bundle, 'image.mjs')
  await build({ entryPoints: [join(repo, 'src/main/pi/image.ts')], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile })
  const { createImageTool } = await import(pathToFileURL(outfile))
  const authPath = join(root, 'auth.json')
  const openrouter = readStoredCredential('openrouter')
  if (openrouter) await writeFile(authPath, JSON.stringify({ openrouter }), { mode: 0o600 })
  const runtime = await ModelRuntime.create({ authPath, modelsPath: null, modelsStorePath: join(root, 'models-store.json'),
    allowModelNetwork: false, refreshOnCreate: false })
  const receipts = []
  const tool = createImageTool({ cwd, runtime, getMode: () => 'workspace-write', canStart: () => true,
    recordGeneration: receipt => receipts.push(receipt) })

  async function run(protocol, args) {
    const model = runtime.getModelOfType('image', 'openrouter', args.model)
    assert(model, 'expected a built-in OpenRouter model')
    assert.equal(new URL(model.baseUrl).hostname, 'openrouter.ai')
    const before = receipts.length
    const result = await tool.execute('probe-' + protocol, { protocol, n: 1, aspect_ratio: '1:1', ...args }, AbortSignal.timeout(120_000))
    if (result.isError) {
      const status = result.details.error?.match(/\b[45]\d\d\b/)?.[0] ?? 'unknown status'
      const reason = /blocked|flagged/i.test(result.details.error) ? 'provider declined the prompt'
        : /image_size|resolution/i.test(result.details.error) ? 'incompatible image tier' : 'check endpoint parameters and access'
      throw new Error(`OpenRouter ${protocol} image failed (${status}), ${reason}. No automatic retry.`)
    }
    assert.equal(result.details.protocol, protocol)
    assert.equal(result.details.files.length, 1)
    assert.equal(receipts.length, before + 1)
    const [file] = result.details.files
    assert.equal(dirname(file.path), join(cwd, 'images'))
    const bytes = await readFile(file.path)
    assert.equal(bytes.length, file.size)
    assert(file.width > 0 && file.height > 0)
    assert.equal(file.width, file.height, 'square output')
    assert.equal(result.details.ignoredParameters, undefined)
    assert.equal(receipts.at(-1).fileHashes[file.path], createHash('sha256').update(bytes).digest('hex'))
    assert.equal(result.usage.cost.total, result.details.usage.costUsd)
    assert(result.usage.cost.totalFromProvider, 'live charges should use reported prices')
    console.log(`PASS ${protocol} ${model.id} ${file.width}×${file.height} ${file.mimeType} USD ${result.usage.cost.total}`)
    return file.path
  }

  const reference = await run('native', { action: 'generate', model: 'google/gemini-3.1-flash-image', protocol: 'auto',
    prompt: 'A spring garden pond, a small white water lily among green lily pads, original watercolor on textured paper.', resolution: '512' })
  await run('chat', { action: 'edit', model: 'google/gemini-3.1-flash-image', input_images: [reference],
    prompt: 'Paint the same pond in autumn colors, adding a few golden fallen leaves to the water. Return the edited image.', resolution: '1K' })
} finally {
  await rm(root, { recursive: true, force: true })
  await rm(bundle, { recursive: true, force: true })
}
