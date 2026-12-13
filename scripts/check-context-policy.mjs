/** Isolated Pi sessions, real threshold checks, summary generation and cache warmer. */
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { DEFAULT_COMPACTION_SETTINGS, shouldCompact } from '@earendil-works/pi-coding-agent'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const usage = (input, total = 0, provider = true) => ({
  input, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: input + 1,
  cost: { input: total, output: 0, cacheRead: 0, cacheWrite: 0, total, totalFromProvider: provider }
})
function seed(f, tokens) {
  const time = Date.now() - 120000
  for (let i = 0; i < 12; i++) {
    f.manager.appendMessage({ role: 'user', content: 'Task ' + i + '. ' + 'Synthetic context. '.repeat(400), timestamp: time + 2 * i })
    f.manager.appendMessage({ role: 'assistant', content: [{ type: 'text', text: 'Done ' + i }], provider: 'fixture', model: 'fixture',
      api: 'openai-completions', timestamp: time + 2 * i + 1, stopReason: 'stop', usage: usage(Math.floor(tokens * (i + 1) / 12) - 1) })
  }
  f.session.refreshContext()
}

async function session(compaction, check, contextWindow = 32768) {
  const f = await createPlanFixture({ disableMcp: true, contextWindow, sdkSettings: { compaction } })
  try {
    await f.managed.lifecyclePromise
    const policy = () => f.session.settingsManager.getCompactionSettings(f.session.model)
    await check(f, policy)
    assert.deepEqual(f.session.settingsManager.getGlobalSettings().compaction, compaction, 'never change stored settings')
  } finally { await f.close() }
}

await session({ enabled: true }, async (f, policy) => {
  const expected = { enabled: true, reserveTokens: 8192, keepRecentTokens: 16384 }
  assert.deepEqual(policy(), expected)
  assert(shouldCompact(23000, 32768, DEFAULT_COMPACTION_SETTINGS))
  assert(!shouldCompact(23000, 32768, policy()))
  // Saving an unrelated preference resets Pi's in-memory overrides. The
  // next input must restore them before the pre-prompt compaction check.
  f.session.setCacheWarmingMode('off')
  seed(f, 23000)
  await f.session.prompt('Can we continue?')
  assert.equal(f.requests.length, 1, 'avoid an early summary on a short-output model')
  assert.equal(f.manager.getBranch().filter(e => e.type === 'compaction').length, 0)
  await f.app.reloadSession(f.managed.path)
  assert.deepEqual(policy(), expected, 'reload re-applies defaults')
  assert.deepEqual((await f.app.contextDetail()).compaction, { enabled: true, threshold: 24576, keepRecentTokens: 16384 })
  f.session.modelRuntime.checkAuth = () => true
  await f.session.setModel({ ...f.session.model, id: 'large', contextWindow: 200000, maxTokens: 32000 })
  assert.deepEqual(policy(), DEFAULT_COMPACTION_SETTINGS, 'a different model keeps its own policy')
  await f.session.setModel({ ...f.session.model, id: 'tiny', contextWindow: 16384, maxTokens: 2048 })
  assert.deepEqual(policy(), { enabled: true, reserveTokens: 6144, keepRecentTokens: 6826 })
})
await session({ enabled: true }, async f => {
  seed(f, 26000)
  f.setRespond(n => [{ type: 'text', text: n === 1 ? 'Synthetic summary of earlier work' : 'Continuation complete' }])
  await f.session.prompt('Now continue after the boundary')
  assert.equal(f.requests.length, 2)
  assert.equal(f.events.filter(e => e.type === 'compaction_start' && e.reason === 'threshold').length, 1)
  assert.equal(f.manager.getBranch().filter(e => e.type === 'compaction').length, 1)
  const after = JSON.stringify(f.requests.at(-1).messages)
  assert(after.includes('Synthetic summary of earlier work') && after.includes('Task 11.') && !after.includes('Task 0.'))
  assert.equal(f.manager.getBranch().filter(e => e.message?.role === 'user').length, 13, 'full history survives')
})
await session({ enabled: false }, async (_, policy) => assert.deepEqual(policy(), { ...DEFAULT_COMPACTION_SETTINGS, enabled: false }))
await session({ enabled: true, reserveTokens: 16384, modelOverrides: { 'fixture/fixture': { keepRecentTokens: 0 } } },
  async (_, policy) => assert.deepEqual(policy(), { enabled: true, reserveTokens: 16384, keepRecentTokens: 0 }))
await session({ enabled: true, modelOverrides: { 'fixture/fixture': { reserveTokens: 11264 } } },
  async (_, policy) => assert.deepEqual(policy(), { enabled: true, reserveTokens: 11264, keepRecentTokens: 14336 }))
console.log('PASS SDK compaction threshold, retained history, model switching, reload and explicit settings')

await session({ enabled: false }, async f => {
  const read = () => f.app.contextDetail(f.managed.path)
  assert.equal((await read()).warming.live.reason, 'waiting')
  const warmer = f.session._cacheWarmer
  seed(f, 24000)
  const model = { ...f.session.model, promptCache: { short: 300 }, cost: { input: 50, output: 10, cacheRead: 1, cacheWrite: 0 } }
  const request = { model, context: { messages: [] }, options: { cacheRetention: 'short' } }
  // Keep all refresh transport local even if a timer advances unexpectedly.
  let calls = 0
  let complete
  const result = new Promise(resolve => { complete = resolve })
  warmer.models.streamSimple = (_, __, options) => {
    calls++
    assert.equal(options.maxTokens, 1)
    return { result: () => result }
  }
  warmer.start(request, () => true)
  const queued = (await read()).warming
  assert.equal(queued.live.state, 'scheduled')
  assert(queued.live.nextWarmAt > Date.now())
  assert(queued.live.estimatedCost > 0 && queued.live.expectedSavings > 0)
  assert.equal(queued.calls, 0)
  assert.equal(queued.cost, 0, 'forecasts never add to the bill')
  assert.equal(calls, 0, 'looking at status never triggers a request')
  warmer.start({ ...request, model: { ...model, promptCache: { short: 10.05 } } }, () => true)
  for (let i = 0; calls === 0 && i < 100; i++) await delay(10)
  assert.equal(calls, 1)
  assert.equal((await read()).warming.live.state, 'refreshing')
  const before = f.manager.getLeafId()
  complete({ provider: 'fixture', model: 'fixture', stopReason: 'stop', usage: usage(1000, 0.0123) })
  await delay(0)
  warmer.cancel()
  f.session.setCacheWarmingMode('off')
  const warmed = await read()
  assert.equal(warmed.warming.live.reason, 'disabled')
  assert.equal(warmed.warming.calls, 1)
  assert.equal(warmed.warming.cost, 0.0123)
  assert.equal(warmed.warming.totalFromProvider, true)
  assert.equal(warmed.cost, 0.0123, 'SDK totals already include the receipt')
  f.manager.appendUsage('cache_warm', 'fixture', 'fixture', usage(3, 0.001, false))
  f.manager.branch(before)
  const mixed = await read()
  assert.equal(mixed.warming.calls, 2, 'billing spans branches')
  assert.equal(mixed.warming.totalFromProvider, false)
  assert.equal(mixed.warming.cost, mixed.cost)
  assert.equal(calls, 1)
})
console.log('PASS native warming state, schedule, refresh, recorded charges and no extra provider calls')
