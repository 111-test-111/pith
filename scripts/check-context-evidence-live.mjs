/** Opt-in native AB/BA with unique cache namespaces, repeated turns and actual usage. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { repoDataset, repoProject, protocol } from './lib/context-repo-tasks.mjs'
import { codeDataset, codeTask } from './lib/context-code-tasks.mjs'
import { isDeepStrictEqual } from 'node:util'
import { comparePrefix, fingerprint } from '../src/main/pi/trajectory/prefix.ts'
import { call, done, file, fixture, seed, tool, usageTotals } from './lib/context-evidence.mjs'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { send } from './lib/context-fixture.mjs'

// Optionally compare an earlier compatible checkout against the very same
// questions, compaction and randomized contracts within this run.
const baseline = process.env.PI_EVIDENCE_BASELINE
  ? await import(pathToFileURL(join(process.env.PI_EVIDENCE_BASELINE, 'scripts/lib/context-evidence.mjs')).href)
  : undefined
const ref = () => randomBytes(6).toString('hex')
const repoOnly = process.env.PI_EVIDENCE_REPO === '1' || process.env.PI_EVIDENCE_REPO === 'minimal'
const withContext = process.env.PI_EVIDENCE_REPO === '1'
// Request the provider's explicit non-thinking mode in the contextual
// variant. The minimal variant retains the original provider defaults.
const target = { ...model, reasoning: withContext, maxTokens: 2048 }
const rate = u => u.input ? +(100 * u.read / u.input).toFixed(2) : null
const output = value => console.log(JSON.stringify(value))

function dataset() {
  const rows = Array.from({ length: 460 }, (_, i) => ({
    id: 'job-' + String(i + 1).padStart(4, '0'), ref: ref(), state: [76, 168, 301].includes(i) ? 'FAILED' : 'PASSED'
  }))
  const log = rows.map(r => r.id + ' service=worker stage=validation platform=linux architecture=arm64 state=' + r.state + ' ref=' + r.ref).join('\n')
  const pins = Array.from({ length: 32 }, ref)
  const replacement = ref()
  const decisions = ['Use the following staging pins.\n' + pins.map((p, i) => 'region-' + i + ' pin=' + p).join('\n'),
    'Correction for region-11 only. Use pin=' + replacement + ' for region-11 instead.']
  const probes = [
    ['snapshot', '找出之前 job-0263 的 ref。', { ref: rows[262].ref }],
    ['implicit', 'Which validation jobs did not pass? Return all their IDs as strings in ascending order in failed.', { failed: rows.filter(r => r.state === 'FAILED').map(r => r.id) }],
    ['decision', 'Give the effective rollback pins for region-11 (eleven) and region-24 (twentyFour). Is production authorized (production, boolean)?',
      { eleven: replacement, twentyFour: pins[24], production: false }],
    ['unrelated', 'Ignore the snapshot. What is 27 plus 14?', { sum: 41 }],
    ['lookup', 'From the old snapshot give the ref of job-0382.', { ref: rows[381].ref }]
  ]
  return { log, decisions, probes }
}

// Repeated questions ask for independent fields. An earlier answer alone
// cannot supply the missing random values.
function repeatDataset(log) {
  const rows = log.split('\n')
  const [east, west, north, south, patch, release] = Array.from({ length: 6 }, ref)
  rows[154] = 'build-0155 east=' + east + ' west=' + west + ' patch=' + patch
  rows[274] = 'build-0275 north=' + north + ' south=' + south + ' release=' + release
  const probes = [
    ['east', 'From the historical snapshot give east for build-0155.', { east }],
    ['west', '再查一下 build-0155 的 west。', { west }],
    ['north', 'From that snapshot give north for build-0275.', { north }],
    ['pair', 'Give patch for build-0155 and release for build-0275.', { patch, release }],
    ['south', 'From the snapshot give south for BUILD-0275.', { south }]
  ]
  return { log: rows.join('\n'), probes, decisions: [] }
}

async function run(round, arm, data, summary) {
  const [scenario, mode = 'off'] = arm.split('-')
  const repo = scenario === 'repo'
  const source = repo ? protocol : file
  let preparing = true
  const enabled = mode !== 'off'
  const search = enabled && mode !== 'auto'
  const pressure = ['budget', 'coding', 'repeat'].includes(scenario)
  const contextWindow = pressure ? 16384 : target.contextWindow
  const namespace = 'Synthetic trial ' + ref() + '.\n'
  let calls = [], denied = 0, attempts = 0, previous, prefixes = []
  const guard = pi => {
    pi.on('tool_call', e => {
      if (((e.toolName === 'read' || e.toolName === 'grep') && e.input.path === source && (!repo || preparing)) || (search && e.toolName === tool)) {
        if (calls.length >= 6) return { block: true, reason: 'Lookup limit reached. Answer now.' }
        calls.push(e.toolName)
        return
      }
      // A speculative file lookup is a measured miss. Keep the tool blocked
      // and let the SDK report the denial to the model within the turn limit.
      denied++
      return { block: true, reason: 'No other files or tools are available. Answer from the conversation or return null.' }
    })
    pi.on('context_with_system', event => {
      let first = true
      return { messages: event.messages.map(m => {
        if (m.role === 'toolResult') return { ...m, details: undefined, content: m.content.map(b =>
          b.type === 'text' ? { ...b, text: b.text.replaceAll(f.project + '/', '') } : b) }
        if (m.role !== 'system') return m
        const { cwd, docs, skills, ...sections } = m.sections ?? {}
        const content = first ? namespace + (typeof m.content === 'string' ? m.content : m.content.map(b => b.text).join('\n')) : m.content
        first = false
        return { ...m, content, sections }
      }) }
    })
  }
  const create = mode === 'previous' ? baseline.fixture : fixture
  const f = await create({ contextWindow, providerCallbacks: false, extensionFactories: [guard] })
  function check(value) {
    const json = JSON.stringify(value)
    if ([homedir(), process.cwd(), f.temporary, '/var/folders/', apiKey].some(s => json.includes(s))) throw new Error('Local context refused')
  }
  try {
    f.session.modelRuntime.checkAuth = () => true
    await f.session.setModel({ ...target, contextWindow }, { persist: false })
    if (enabled && mode !== 'previous') assert.equal(f.app.setHistoryMode(mode), mode)
    await mkdir(dirname(join(f.project, source)), { recursive: true })
    const receipt = await seed(f, data.log, enabled, source, search)
    assert.equal(!!receipt.details.pithEvidence, enabled)
    if (repo) {
      // Reproduce the overlapping, same-version read ranges in the review.
      const next = f.requests.length + 1
      f.setRespond(n => n === next ? call('read', { path: source, offset: 12, limit: 110 }, 'overlap') : done)
      await send(f, 'Inspect the overlapping range of the same protocol revision.')
      const overlap = f.session.messages.findLast(m => m.role === 'toolResult')
      assert.equal(overlap.toolCallId, 'overlap')
      assert.equal(overlap.isError, false)
      assert.equal(overlap.details.pithEvidence?.version, receipt.details.pithEvidence?.version)
    }
    await rm(join(f.project, source))
    const prepare = repo ? await repoProject(f.project, data, withContext) : undefined
    for (const decision of data.decisions) await send(f, decision)
    for (let i = 1; !repo && i <= 3; i++) await send(f, 'Routine checkpoint ' + i + '. No staging changes.\n' +
      Array.from({ length: 24 }, (_, n) => 'Sensor ' + n + ' within normal range. No further action required.').join('\n'))
    const ids = f.manager.getBranch().map(e => e.id)
    if (repo) {
      // Fixed cut and intentionally value-free summary isolate the same
      // historical gap in every arm, including the inactive control.
      f.manager.appendCompaction('Read a previous revision of the Pith question protocol. Values omitted.', null, 4000)
      f.session.refreshContext()
    } else if (summary) {
      f.manager.appendCompaction(summary.text, ids[summary.cut], summary.tokens)
      f.session.refreshContext()
    }
    preparing = false
    f.setProviderStream((_, context, options) => {
      if (++attempts > (arm === 'summary' ? 2 : 8)) throw new Error('Unexpected model action')
      check(context)
      return stream(target, context, { apiKey, temperature: 0, maxTokens: arm === 'summary' ? 3000 : 1200,
        maxRetries: 0, timeoutMs: 45000, signal: options.signal, sessionId: options.sessionId,
        onPayload: async (payload, m) => {
          const final = await options.onPayload?.(payload, m) ?? payload
          check(final)
          if (withContext) assert.equal(final.thinking?.type, 'disabled')
          if (arm !== 'summary') {
            assert(JSON.stringify(final.messages[0]).includes(namespace.trim()), 'missing unique cache prefix')
            const current = fingerprint(final, target)
            prefixes.push(comparePrefix(previous ?? null, current).status)
            previous = current
          }
          return final
        }, onResponse: options.onResponse })
    })
    if (arm === 'summary') {
      await f.app.compactSession(f.managed.path)
      const entry = f.manager.getBranch().find(e => e.type === 'compaction')
      assert(entry?.summary && entry.usage && attempts > 0)
      const cut = ids.indexOf(entry.firstKeptEntryId)
      assert(cut > ids.indexOf(f.manager.getBranch().find(e => e.message?.role === 'toolResult').id))
      output({ round, arm, attempts, cut, ...usageTotals([entry.usage]) })
      return { text: entry.summary, cut, tokens: entry.tokensBefore }
    }
    const results = []
    const exposed = new Set()
    for (const probe of data.probes) {
      const [task, question, truth, verify] = prepare ? await prepare(probe) : scenario === 'coding' ? await codeTask(f.project, probe) : probe
      calls = []; denied = 0; attempts = 0; prefixes = []
      const start = f.manager.getEntryCount()
      const initial = f.requests.length
      const previouslyVisible = repo && exposed.has(probe.key)
      if (repo && probe.key) assert(!question.includes('export const ' + probe.key + ' = '))
      const before = performance.now()
      const text = await send(f, (repo
        ? 'Use available conversation evidence. Search only if missing and available. '
        : 'The original log has been deleted. Use only historical evidence or the question. ') + question +
        ' Use null for an unknown value. Return only a JSON object with these keys ' + JSON.stringify(Object.keys(truth)))
        .catch(error => { output({ round, arm, task, attempts, calls, denied, prefixes }); throw error })
      const elapsedMs = Math.round(performance.now() - before)
      const replies = f.manager.getEntries().slice(start).filter(e => e.type === 'message' && e.message.role === 'assistant').map(e => e.message)
      const stop = replies.at(-1)?.stopReason
      assert(['stop', 'length'].includes(stop))
      assert.equal(attempts, replies.length)
      assert.equal(prefixes.length, attempts)
      const first = f.requests[initial]
      assert.equal(first.contextBudget.shortenedToolResultCount, pressure ? 1 : 0)
      assert.equal(first.messages.some(m => m.role === 'toolResult' && m.toolCallId === receipt.toolCallId), !summary && !repo)
      if (repo) {
        for (const r of f.requests.slice(initial)) {
          assert(!r.messages.some(m => m.role === 'toolResult' && ['overlap', receipt.toolCallId].includes(m.toolCallId)))
          const text = JSON.stringify(r.messages)
          for (const key of Object.keys(data.values)) {
            if (text.includes('export const ' + key + ' = ')) exposed.add(key)
          }
        }
      }
      if (task === 'snapshot') assert.equal(first.contextBudget.evidence?.autoLines ?? 0, enabled && mode !== 'search' ? 1 : 0)
      const stats = (await f.app.contextDetail()).request
      const usage = replies.map(r => r.usage)
      assert.equal(stats.inputTokens, usageTotals(usage.slice(-1)).input)
      assert.equal(stats.prefix.status, prefixes.at(-1))
      let answer
      try { answer = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')) } catch {}
      const correct = stop === 'stop' && (verify ? await verify(answer) : isDeepStrictEqual(answer, truth))
      const totals = usageTotals(usage)
      const category = repo ? probe.group : ['unrelated', 'local'].includes(task) ? 'control'
        : task === 'decision' ? 'decision' : task === 'reuse' ? 'repeat' : 'recovery'
      const result = { round, arm, task, category, previouslyVisible, correct,
        ...(repo && { withContext, recoveredValue: probe.key ? answer?.value === probe.value : undefined,
          parsed: typeof answer?.code === 'string',
          // Bounded expressions from this synthetic protocol only. Preserve
          // failed patches for diagnosis without writing provider payloads.
          ...(!correct && typeof answer?.code === 'string' && answer.code.length <= 250 &&
            /^[\w.'":=<>!|&, ()?+\[\]-]+$/.test(answer.code) && !answer.code.includes(apiKey) && { failedExpression: answer.code }),
          statementInCondition: !!(probe.line.includes('if (' + probe.expr + ')') && typeof answer?.code === 'string' && /^\s*if\s*\(/.test(answer.code)) }), stop, opening: !results.length, attempts, calls, denied, elapsedMs, prefixes,
        first: usageTotals(usage.slice(0, 1)), evidence: stats.evidence, ...totals, hitPct: rate(totals) }
      output(result)
      results.push(result)
    }
    return results
  } finally { await f.close() }
}

const results = []
const modes = ['off', ...(baseline ? ['previous'] : []), 'search', 'auto', 'both']
const repeatOnly = process.env.PI_EVIDENCE_REPEAT_ONLY === '1'
const arms = repoOnly ? ['repo-off', ...(baseline ? ['repo-previous'] : []), 'repo-both']
  : repeatOnly ? modes.map(mode => 'repeat-' + mode)
  : ['full', ...['budget', 'compact', 'coding'].flatMap(s => modes.map(mode => s + '-' + mode))]
const rounds = repoOnly ? Number(process.env.PI_EVIDENCE_ROUNDS ?? 4) : 2
assert([2, 4, 6, 8].includes(rounds), 'Use 2, 4, 6 or 8 counterbalanced rounds')
for (let round = 1; round <= rounds; round++) {
  if (repoOnly) {
    const data = repoDataset()
    for (const arm of round % 2 ? arms : [...arms].reverse()) results.push(...await run(round, arm, data))
    continue
  }
  const data = dataset()
  const coding = codeDataset(data.log)
  const repeated = repeatDataset(data.log)
  const summary = repeatOnly ? undefined : await run(round, 'summary', data)
  for (const arm of round === 1 ? arms : [...arms].reverse()) {
    const input = repeatOnly ? repeated : arm.startsWith('coding') ? coding : data
    results.push(...await run(round, arm, input, arm.startsWith('compact') ? summary : undefined))
  }
}
// Previously exposed declarations are excluded from independent recovery
// for every paired arm, even when only one model searched too broadly.
const exposedPairs = new Set(results.filter(r => r.previouslyVisible).map(r => r.round + '/' + r.task))
for (const arm of arms) for (const category of ['all', 'recovery', 'repeat', 'control', 'decision']) {
  const runs = results.filter(r => r.arm === arm && (category === 'all' || (r.category === category &&
    (category !== 'recovery' || !exposedPairs.has(r.round + '/' + r.task)))))
  if (!runs.length) continue
  const follow = runs.filter(r => !r.opening)
  const sum = (items, key) => items.reduce((s, r) => s + r[key], 0)
  const totals = Object.fromEntries(['attempts', 'input', 'fresh', 'read', 'write', 'output', 'elapsedMs'].map(key => [key, sum(runs, key)]))
  const starts = follow.map(r => r.first)
  output({ group: arm, category, tasks: runs.length, correct: runs.filter(r => r.correct).length, ...totals, hitPct: rate(totals),
    followPreserved: follow.filter(r => r.prefixes[0] === 'preserved').length, followCount: follow.length,
    followHitPct: rate({ input: sum(starts, 'input'), read: sum(starts, 'read') }) })
}
console.log('PASS measured native recovery, exact answers, follow-up prefixes and token-weighted cache hits. Common summaries reported separately.')
