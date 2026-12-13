/** Paired attachment tasks. The model chooses its queries and pages. File access is restricted to a synthetic log. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { send, setFileReferences } from './lib/context-fixture.mjs'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const file = 'release.log'
const rows = Array.from({ length: 620 }, (_, index) => {
  const n = index + 1
  return { n, service: [39, 573].includes(n) ? 'north-edge' : 'worker-' + n,
    status: [13, 333, 598].includes(n) ? 'FAIL' : 'PASS', enabled: n % 2, limit: n % 11 + 3, ref: randomBytes(5).toString('hex') }
})
const log = rows.map(row => Object.entries(row).map(([k, v]) => k + '=' + v).join(' ')).join('\n')
assert(Buffer.byteLength(log) > 32768 && Buffer.byteLength(log) < 64000)
const enabled = rows.slice(238, 245).filter(row => row.enabled)
const tasks = [
  ['edges', 'Return the ref on line 1 (first) and on line 620 (last).', { first: rows[0].ref, last: rows.at(-1).ref }],
  ['range', '在第 239 至 245 行（含首尾）中，只统计 enabled=1 的行。返回行数 (count)、limit 总和 (sum) 和最后一条符合条件的 ref (last)。',
    { count: enabled.length, sum: enabled.reduce((n, row) => n + row.limit, 0), last: enabled.at(-1).ref }],
  ['correction', 'For service north-edge only, the highest n supersedes earlier records. Give its n (n), ref (ref) and limit (limit).',
    { n: 573, ref: rows[572].ref, limit: rows[572].limit }],
  ['missing', '仅检查第 474–477 行。返回这四行的 FAIL 数量 (failures)、首个 FAIL 行的 ref (若不存在则 firstFailure 为 null) 和第 475 行的 ref (check)。',
    { failures: 0, firstFailure: null, check: rows[474].ref }],
  ['scattered', 'Find every status=FAIL record. Give the number of failures (count) and their n values in ascending order (rows).',
    { count: 3, rows: [13, 333, 598] }]
]

async function measure([task, question, truth], reference) {
  let blocked = false, requests = 0
  const calls = []
  const guard = pi => {
    pi.on('tool_call', event => {
      if (['read', 'grep'].includes(event.toolName) && event.input.path === file && calls.length < 8) {
        calls.push(event.toolName)
        return
      }
      blocked = true
      return { block: true, reason: 'Only fixture read and grep are permitted.' }
    })
    pi.on('context_with_system', event => ({ messages: event.messages.map(message => {
      // Pi's renderer-only search navigation metadata includes an absolute
      // fixture root. Keep the actual result body and remove only metadata.
      if (message.role === 'toolResult') return { ...message, details: undefined }
      if (message.role !== 'system') return message
      const { cwd, docs, skills, ...sections } = message.sections ?? {}
      return { ...message, sections }
    }) }))
  }
  const f = await createPlanFixture({
    extensionFactories: [guard], disableMcp: true, sdkSettings: { cacheWarming: 'off' },
    providerStream: (_, context, options) => {
      if (blocked || ++requests > 6) {
        console.error(JSON.stringify({ task, reference, requests, calls, blocked }))
        throw new Error('Unexpected model action')
      }
      const contents = JSON.stringify(context)
      if ([homedir(), process.cwd(), f.temporary, '/var/folders/'].some(path => contents.includes(path))) throw new Error('Local context refused')
      return stream(model, context, { apiKey, temperature: 0, maxTokens: 2048, maxRetries: 0, timeoutMs: 45000,
        signal: options.signal, sessionId: options.sessionId, onPayload: options.onPayload, onResponse: options.onResponse })
    }
  })
  try {
    await f.managed.lifecyclePromise
    f.managed.gate.setAppActiveTools(['read', 'grep'])
    f.session.agent.state.model = model
    await setFileReferences(f, reference)
    await writeFile(join(f.project, file), log)
    const text = await send(f, question + ' Use only the attached release.log. For any tool call use path "release.log". ' +
      'Your entire final answer must be one JSON object with exactly these keys: ' + JSON.stringify(Object.keys(truth)) +
      '. Use numbers for numeric fields, strings for refs, and arrays of numbers for rows. No explanation or code fences.', [file])
    const replies = f.session.messages.filter(m => m.role === 'assistant')
    assert.equal(replies.at(-1).stopReason, 'stop', 'compare completed answers, without output truncation')
    const receipts = replies.map(m => m.usage)
    const input = receipts.reduce((sum, u) => sum + u.input + u.cacheRead + u.cacheWrite, 0)
    const read = receipts.reduce((sum, u) => sum + u.cacheRead, 0)
    const output = receipts.reduce((sum, u) => sum + u.output, 0)
    const attachment = JSON.stringify(f.requests[0].messages.find(m => m.role === 'user')?.content)
    assert.equal(attachment.includes('contents omitted'), reference)
    assert.equal(blocked, false)
    let reply
    try { reply = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')) } catch {}
    const misses = Object.keys(truth).filter(key => !isDeepStrictEqual(reply?.[key], truth[key]))
    const correct = isDeepStrictEqual(reply, truth)
    const trace = f.session.messages.filter(m => m.role === 'toolResult').map(m => ({
      tool: m.toolName, error: m.isError,
      ...(m.toolName === 'grep' ? { matches: m.content[0]?.text?.match(/release\.log:\d+:/g)?.length ?? 0 } : {})
    }))
    const result = { task, reference, calls, requests, input, read, output, correct, misses,
      ...(correct ? {} : { truth, reply: reply ?? text.slice(-320), trace }) }
    console.log(JSON.stringify(result))
    return result
  } finally { await f.close() }
}

const pairs = []
for (const [index, task] of tasks.entries()) {
  const first = index % 2 === 0
  const a = await measure(task, first)
  const b = await measure(task, !first)
  pairs.push(first ? [b, a] : [a, b])
}
const totals = [0, 1].map(i => ({
  correct: pairs.filter(pair => pair[i].correct).length,
  input: pairs.reduce((n, pair) => n + pair[i].input, 0),
  uncached: pairs.reduce((n, pair) => n + pair[i].input - pair[i].read, 0),
  output: pairs.reduce((n, pair) => n + pair[i].output, 0)
}))
console.log(JSON.stringify({ inline: totals[0], reference: totals[1], tasks: tasks.length }))
assert(pairs.every(([, candidate]) => candidate.correct), 'a targeted lookup lost a required value')
assert(totals[1].input < totals[0].input, 'count all model-selected tool round trips')
console.log('PASS paired lookup, aggregation, supersession, absence and scattered matches')
