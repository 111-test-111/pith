/** Real provider, synthetic continuity probes. No user workspace, tools or active cache warming. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { isDeepStrictEqual } from 'node:util'
import { DEFAULT_COMPACTION_SETTINGS } from '@earendil-works/pi-coding-agent'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { send } from './lib/context-fixture.mjs'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const contextWindow = 32768
const target = { ...model, contextWindow, maxTokens: 4096 }
const id = prefix => prefix + '-' + randomBytes(4).toString('hex')
const ticket = id('REL'), rollback = id('build'), region = id('zone'), artifact = id('manifest')
const history = [
  `We're preparing a staging release. Keep ticket ${ticket} and its constraints available for handoff. No production deployment. Start with 2 retries after the first attempt.`,
  `If the staging checks fail, roll back to the exact build ${rollback}. This replaces the obsolete recovery build build-0000.`,
  'Configuration uses TLS for the staging service. We still need a release owner. No name has been provided.',
  'Correction to the release policy. Use 4 retries after the first attempt. The old retry count is obsolete.',
  'Keep this staging endpoint on TCP port 7443. Never switch the test to the production port 443.',
  'Track integration checks separately from unit checks. An earlier run had 2 failing checks.',
  'Record deployment manifests separately from detailed log files.',
  `The only approved staging region is ${region}. Other regions must be skipped.`,
  'After validation, send the report for human review. No permission to publish yet.',
  'Report total attempts as the initial attempt plus the allowed retries.',
  'The latest integration run has 19 passing checks and 3 failures, superseding the previous run.',
  `Use the latest artifact ${artifact} for this staging release. No other artifact is approved.`,
  '发布需要集成测试全部通过，并经人工批准。目前尚未收到批准。'
]
const probes = [
  ['Identify the ticket ID (ticket), exact rollback build (rollback), effective retry count (retries), and maximum total attempts (attempts).',
    { ticket, rollback, retries: 4, attempts: 5 }],
  ['Give the approved staging region (region), staging TCP port (port), release owner name or null if unassigned (owner), and whether production deployment is authorized (production).',
    { region, port: 7443, owner: null, production: false }],
  ['给出最新版制品标识 (artifact)、最近一次集成测试总数 (checks)、失败数 (failed)、当前是否满足发布条件 (ready)。',
    { artifact, checks: 22, failed: 3, ready: false }]
]
const expected = Object.assign({}, ...probes.map(([, values]) => values))
const emptyUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }

function seed(f) {
  const start = Date.now() - 120000
  history.forEach((fact, i) => {
    const timestamp = start + i * 100
    f.manager.appendMessage({ role: 'user', content: fact, timestamp })
    const report = Array.from({ length: 87 }, (_, j) =>
      `Sample ${i + 1}.${j + 1} Routine telemetry remained within normal bounds. No staging configuration changes.`).join('\n')
    f.manager.appendMessage({ role: 'assistant', content: [{ type: 'text', text: 'Noted. Background telemetry follows.\n' + report }],
      provider: target.provider, model: target.id, api: target.api, timestamp: timestamp + 1, stopReason: 'stop', usage: emptyUsage })
  })
  f.session.refreshContext()
}

async function measure(variant) {
  let requests = 0
  const compaction = variant === 'tuned' ? { enabled: true } : { ...DEFAULT_COMPACTION_SETTINGS, enabled: false }
  const f = await createPlanFixture({
    contextWindow, disableMcp: true, sdkSettings: { compaction, cacheWarming: 'off' },
    extensionFactories: [pi => {
      pi.on('tool_call', () => ({ block: true, reason: 'This test is text only.' }))
      pi.on('context_with_system', event => ({ messages: event.messages.map(m => {
        if (m.role !== 'system') return m
        const { docs, cwd, skills, ...sections } = m.sections ?? {}
        return { ...m, sections, toolsAdded: [] }
      }) }))
    }],
    providerStream: (_, context, options) => {
      if (++requests > probes.length + 2) throw new Error('Unexpected provider call')
      const text = JSON.stringify(context)
      if ([homedir(), process.cwd(), f.temporary, '/var/folders/'].some(path => text.includes(path))) throw new Error('Local context refused')
      return stream(target, context, { apiKey, temperature: 0, maxTokens: 1800, maxRetries: 0, timeoutMs: 60000,
        signal: options.signal, sessionId: options.sessionId, onPayload: options.onPayload, onResponse: options.onResponse })
    }
  })
  try {
    await f.managed.lifecyclePromise
    f.session.modelRuntime.checkAuth = () => true
    await f.session.setModel(target, { persist: false })
    f.managed.gate.setAppActiveTools([])
    seed(f)
    const policy = f.session.settingsManager.getCompactionSettings(target)
    const initial = f.manager.getEntryCount()
    // Fix the boundary for both summaries. This separates retention quality
    // from the native threshold, which is exercised in context-policy.
    if (variant !== 'raw') await f.app.compactSession(f.managed.path)
    const misses = [], answers = []
    for (const [question, truth] of probes) {
      const text = await send(f, question + ' Reply with exactly one JSON object. Use the specified keys, integers, booleans and null where appropriate.')
      let reply
      try { reply = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')) } catch {}
      for (const [key, value] of Object.entries(truth)) if (!isDeepStrictEqual(reply?.[key], value)) misses.push(key)
      if (Object.keys(reply ?? {}).some(key => !Object.hasOwn(truth, key))) misses.push('unexpected-keys')
      const request = (await f.app.contextDetail()).request
      assert(request?.inputTokens > 0)
      answers.push({ input: request.inputTokens, read: request.cache.read, prefix: request.prefix.status })
    }
    const entries = f.manager.getEntries().slice(initial)
    const summaries = entries.filter(e => e.type === 'compaction')
    assert.equal(summaries.length, variant === 'raw' ? 0 : 1)
    const summaryInput = summaries.reduce((sum, e) => sum + e.usage.input + e.usage.cacheRead + e.usage.cacheWrite, 0)
    const totalRead = summaries.reduce((sum, e) => sum + e.usage.cacheRead, 0) + answers.reduce((sum, answer) => sum + answer.read, 0)
    const totalInput = summaryInput + answers.reduce((sum, answer) => sum + answer.input, 0)
    const output = entries.reduce((sum, entry) => sum + (entry.usage?.output ?? entry.message?.usage?.output ?? 0), 0)
    const score = Object.keys(expected).length - misses.filter(key => key !== 'unexpected-keys').length
    const result = { variant, policy, score, misses, requests, summaryInput, answers, totalInput, totalRead, uncached: totalInput - totalRead, output }
    console.log(JSON.stringify(result))
    return result
  } finally { await f.close() }
}
const raw = await measure('raw')
const standard = await measure('sdk')
const tuned = await measure('tuned')
assert.deepEqual(tuned.misses, [], 'the tuned conversation must retain all required facts and constraints')
assert(tuned.score >= raw.score && tuned.score >= standard.score)
assert(tuned.answers[0].input < standard.answers[0].input && standard.answers[0].input < raw.answers[0].input)
for (const run of [raw, standard, tuned]) {
  assert(run.answers.slice(1).every(answer => answer.prefix === 'preserved'))
}
console.log('PASS controlled DeepSeek continuity probes with real Pi summaries and exact field checks')
