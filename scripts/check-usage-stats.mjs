/** SDK billing records must survive cross-session aggregation, including non-chat requests. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import threads from 'node:worker_threads'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { SessionManager } from '@earendil-works/pi-coding-agent'

const entry = name => fileURLToPath(new URL(`../src/main/pi/${name}.ts`, import.meta.url))

async function checkAggregator(temporary, sessionText) {
  await build({
    entryPoints: [entry('usage'), entry('usage-worker')], bundle: true, platform: 'node', format: 'esm',
    outdir: temporary, outExtension: { '.js': '.mjs' },
    plugins: [{ name: 'use-installed-sdk', setup(builder) {
      builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, () => ({
        path: fileURLToPath(import.meta.resolve('@earendil-works/pi-coding-agent')), external: true
      }))
    } }]
  })
  const profile = join(temporary, 'profile')
  const sessions = join(profile, 'sessions')
  const folder = join(sessions, 'project')
  const session = join(folder, 'billing.jsonl')
  const cachePath = join(temporary, 'user-data', 'usage.json')
  await mkdir(folder, { recursive: true })
  await writeFile(session, sessionText)

  // Use real isolated workers and advance the service's poll clock manually.
  const NativeWorker = threads.Worker
  const nativeSetInterval = globalThis.setInterval
  const nativeClearInterval = globalThis.clearInterval
  const originalProfile = process.env.PI_CODING_AGENT_DIR
  const jobs = []
  const timers = new Map()
  const services = []
  threads.Worker = class extends NativeWorker {
    constructor(...args) {
      super(...args)
      jobs.push({ worker: this, done: new Promise(resolve => this.once('exit', resolve)) })
    }

    terminate() {
      this.terminationRequested = true
      return super.terminate()
    }
  }
  syncBuiltinESMExports()
  globalThis.setInterval = (callback, delay) => {
    assert.equal(delay, 5 * 60_000)
    const handle = { unref() {} }
    timers.set(handle, callback)
    return handle
  }
  globalThis.clearInterval = handle => timers.delete(handle)
  const latestJob = () => {
    const { worker, done } = jobs.at(-1)
    worker.ref()
    return done
  }
  const readCache = async () => JSON.parse(await readFile(cachePath, 'utf8'))
  try {
    const { UsageAggregator } = await import(pathToFileURL(join(temporary, 'usage.mjs')).href)
    const start = (agentDir = profile, path = cachePath) => {
      const service = new UsageAggregator()
      services.push(service)
      const updates = []
      process.env.PI_CODING_AGENT_DIR = agentDir
      service.start(path, stats => updates.push(stats))
      return { service, updates }
    }

    const idle = new UsageAggregator()
    assert.equal(idle.getSnapshot(), null)
    assert.equal(idle.getSnapshot(), null)
    assert.equal(jobs.length, 0, 'snapshot reads must not start aggregation')
    assert.equal(timers.size, 0)
    idle.dispose()

    const { service, updates } = start()
    assert.equal(service.getSnapshot(), null, 'start must not wait for disk')
    service.start(cachePath, () => assert.fail('start must be idempotent'))
    assert.equal(timers.size, 1)
    const tick = [...timers.values()][0]
    tick()
    assert.equal(jobs.length, 1, 'the interval must not overlap a running scan')
    assert.equal(await latestJob(), 0)
    assert.deepEqual(updates.map(stats => stats.totalTokens), [112])
    assert.strictEqual(service.getSnapshot(), updates[0])
    assert.deepEqual((await readCache()).stats, updates[0])
    assert.deepEqual(await readdir(join(temporary, 'user-data')), ['usage.json'])

    await writeFile(session, `${sessionText}\n${sessionText}`)
    tick()
    assert.equal(await latestJob(), 0)
    assert.deepEqual(updates.map(stats => stats.totalTokens), [112, 224], 'periodic refresh must pick up edits to an existing file')
    const good = service.getSnapshot()
    const saved = await readCache()

    await rename(sessions, `${sessions}.saved`)
    await writeFile(sessions, 'not a directory')
    tick()
    assert.notEqual(await latestJob(), 0)
    assert.strictEqual(service.getSnapshot(), good, 'failed worker must retain the last good memory snapshot')
    assert.equal(updates.length, 2)
    assert.deepEqual(await readCache(), saved, 'failed worker must not replace the persistent snapshot')
    const warmWithFailure = start()
    assert.notEqual(await latestJob(), 0)
    assert.deepEqual(warmWithFailure.updates, [saved.stats], 'a relaunch can use the cache even if its startup scan fails')
    warmWithFailure.service.dispose()
    await rm(sessions)
    await rename(`${sessions}.saved`, sessions)
    await writeFile(session, sessionText)
    tick()
    assert.equal(await latestJob(), 0)
    assert.deepEqual(updates.map(stats => stats.totalTokens), [112, 224, 112], 'the next tick must recover after a worker error')
    service.dispose()
    assert.equal(timers.size, 0)

    await writeFile(session, `${sessionText}\n${sessionText}`)
    const warm = start()
    assert.equal(await latestJob(), 0)
    assert.deepEqual(warm.updates.map(stats => stats.totalTokens), [112, 224], 'relaunch publishes the persisted result before a genuine fresh scan')
    warm.service.dispose()
    const latest = await readCache()

    const otherProfile = start(join(temporary, 'other-profile'))
    assert.equal(await latestJob(), 0)
    assert.deepEqual(otherProfile.updates.map(stats => stats.totalTokens), [0], 'do not publish another profile’s cache')
    otherProfile.service.dispose()

    for (const invalid of [JSON.stringify({ ...latest, version: latest.version + 1 }),
      JSON.stringify({ ...latest, stats: { ...latest.stats, models: [null] } }), '{']) {
      await writeFile(cachePath, invalid)
      const cold = start()
      assert.equal(await latestJob(), 0)
      assert.deepEqual(cold.updates.map(stats => stats.totalTokens), [224], 'ignore incompatible or malformed snapshots')
      cold.service.dispose()
    }

    const unusablePath = join(temporary, 'user-data', 'cache-is-a-directory')
    await mkdir(unusablePath)
    const unwritable = start(profile, unusablePath)
    assert.equal(await latestJob(), 0)
    assert.deepEqual(unwritable.updates.map(stats => stats.totalTokens), [224], 'cache read/write errors must not stop publication')
    assert.deepEqual((await readdir(join(temporary, 'user-data'))).sort(), ['cache-is-a-directory', 'usage.json'])
    unwritable.service.dispose()

    const disposed = start()
    const active = jobs.at(-1).worker
    disposed.service.dispose()
    active.emit('message', good) // A message already in flight must not publish after disposal.
    assert.equal(active.terminationRequested, true, 'dispose must terminate an active worker')
    await latestJob()
    assert.equal(disposed.service.getSnapshot(), null)
    assert.deepEqual(disposed.updates, [])
    assert.equal(timers.size, 0)
    console.log('PASS: Startup and 5-minute worker refresh, memory-only reads, atomic profile-scoped cache, failure recovery and disposal.')
  } finally {
    for (const service of services) service.dispose()
    await Promise.all(jobs.map(job => job.done))
    threads.Worker = NativeWorker
    syncBuiltinESMExports()
    globalThis.setInterval = nativeSetInterval
    globalThis.clearInterval = nativeClearInterval
    if (originalProfile === undefined) delete process.env.PI_CODING_AGENT_DIR
    else process.env.PI_CODING_AGENT_DIR = originalProfile
  }
}

const temporary = await mkdtemp(join(tmpdir(), 'pith-usage-stats-'))
try {
  const outfile = join(temporary, 'usage-stats.mjs')
  await build({ entryPoints: [entry('usage-stats')],
    bundle: true, platform: 'node', format: 'esm', outfile })
  const { createUsageAccumulator, accumulateSessionFile, finalizeUsage } = await import(pathToFileURL(outfile).href)
  const usage = n => ({ input: n, output: n, cacheRead: n, cacheWrite: n, totalTokens: n * 4,
    cost: { input: n, output: n, cacheRead: n, cacheWrite: n, total: n * 4, ...(n === 6 ? {} : { totalFromProvider: true }) } })
  const manager = SessionManager.inMemory(temporary)
  manager.appendModelChange('chat-provider', 'chat-model')
  const user = manager.appendMessage({ role: 'user', content: 'First turn', timestamp: Date.now() })
  manager.appendMessage({ role: 'assistant', content: [{ type: 'text', text: 'Answer' }],
    provider: 'chat-provider', model: 'chat-model', api: 'openai-completions', stopReason: 'stop',
    timestamp: Date.now(), usage: { ...usage(1), reasoning: 0 } })
  manager.appendUsage('cache_warm', 'warm-provider', 'warm-model', usage(2))
  manager.appendCompaction('Summary', user, 100, undefined, false, usage(3))
  manager.branchWithSummary(user, 'Branch summary', undefined, false, usage(4))
  manager.appendMessage({ role: 'user', content: 'Second turn', timestamp: Date.now() })
  manager.appendMessage({ role: 'toolResult', toolName: 'classifier', toolCallId: 'nested-usage',
    content: [{ type: 'text', text: 'Judged' }], isError: false, timestamp: Date.now(), usage: { ...usage(5), reasoning: 1, imageOutput: 4 } })
  manager.appendMessage({ role: 'toolResult', toolName: 'vision_analyze', toolCallId: 'legacy',
    content: [{ type: 'text', text: 'Image read' }], isError: false, timestamp: Date.now(), usage: usage(6),
    details: { kind: 'pi-web-vision', provider: 'vision-provider', modelId: 'vision-model' } })
  manager.appendCustomEntry('pi-web:model-space-usage', { provider: 'space-provider', modelId: 'space-model', usage: usage(7) })
  // Persisted source usage counts exactly once: metadata and nested summaries
  // can carry copies, which are not additional billed requests.
  manager.appendCustomEntry('copied-usage', { usage: usage(100) })
  const text = manager.getEntries().map(e => JSON.stringify(e)).join('\n') + '\n{"type":"usage"'
  const acc = createUsageAccumulator(123)
  accumulateSessionFile(acc, text)
  const result = finalizeUsage(acc, 100)
  assert.equal(result.totalTokens, 112)
  assert.equal(result.totalCost, 112)
  assert.equal(result.totalRequests, 7)
  assert.deepEqual(result.records.map(r => r.tokens).sort((a, b) => a - b), [40, 72])
  const bucket = key => result.models.find(m => m.key === key)
  const firstTurn = result.records.find(r=>r.tokens===40)
  assert.equal(firstTurn.reasoning,0)
  assert.equal(firstTurn.imageOutput,undefined)
  assert.equal(result.records.find(r=>r.tokens===72).imageOutput,4)
  assert.equal(Object.values(bucket('unknown/unknown').days)[0].imageOutput,4)
  assert.equal(bucket('warm-provider/warm-model').totalTokens, 8)
  assert.equal(bucket('chat-provider/chat-model').totalTokens, 32)
  assert.equal(bucket('vision-provider/vision-model').totalTokens, 24)
  assert.equal(bucket('unknown/unknown').totalTokens, 20, 'unattributed tool usage must not be charged to the chat model')
  assert.equal(result.totalFromProvider, false)
  assert.equal(bucket('warm-provider/warm-model').totalFromProvider, true)
  assert.equal(bucket('vision-provider/vision-model').totalFromProvider, false)
  assert(result.records.some(record => record.totalFromProvider) && result.records.some(record => !record.totalFromProvider))
  console.log('PASS: SDK cache-warming, compaction, branch summaries, tool usage and legacy records count once with correct turn/model attribution; torn lines are ignored.')
  await checkAggregator(temporary, text)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
