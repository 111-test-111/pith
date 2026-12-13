/** Opt-in. Real model calls, isolated SDK tools, only a synthetic log and a pinned filter. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { send } from './lib/context-fixture.mjs'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const file = 'records.txt'
const value = () => randomBytes(16).toString('hex')
const answer = value()
const log = Array.from({ length: 208 }, (_, n) =>
  (n === 128 ? 'FAIL ' + answer : 'PASS ' + value()) + ' batch=' + (n + 1)).join('\n')
const script = 'const r = await tools.read({path:"records.txt"}); if (!r.ok || !r.data.eof) throw Error("read"); text(r.data.text.match(/FAIL .+/)[0])'
const question = 'Find the only FAIL line in records.txt. Return only its 32-character hexadecimal value. '
const usage = session => session.messages.filter(m => m.role === 'assistant').map(({ usage: u }) => ({
  input: u.input + u.cacheRead + u.cacheWrite, read: u.cacheRead, write: u.cacheWrite
}))

async function measure(preset, filter) {
  let calls = 0, denied = false, requests = 0
  const guard = pi => {
    pi.on('tool_call', event => {
      const args = event.input
      // Pi emits the nested read through the same boundary as a direct read.
      calls++
      if (filter && calls === 1 && event.toolName === 'codemode' && args.code?.trim() === script) return
      if (calls === (filter ? 2 : 1) && event.toolName === 'read' && args.path === file && Object.keys(args).length === 1) return
      denied = true
      return { block: true, reason: 'Only one exact fixture operation is permitted.' }
    })
    // Strip machine paths, retaining Pi's real tool roster, rules and schemas.
    pi.on('context_with_system', event => ({ messages: event.messages.map(message => {
      if (message.role !== 'system') return message
      const sections = { ...message.sections }
      delete sections.docs
      delete sections.cwd
      return { ...message, sections, toolsAdded: message.toolsAdded?.map(tool => tool.name === 'codemode'
        ? { ...tool, description: tool.description.replaceAll(process.cwd(), '/fixture') } : tool) }
    }) }))
  }
  const f = await createPlanFixture({
    extensionFactories: [guard], disableMcp: true, sdkSettings: { defaultTools: ['+codemode'] },
    imageSkillPath: '/fixture/skills/openrouter-image/SKILL.md',
    prepareAgentDir: dir => writeFile(join(dir, '../userData/app-settings.json'), JSON.stringify({ newChatToolPreset: preset })),
    providerStream: (_, context, options) => {
      if (++requests > 3 || denied) throw new Error('Unexpected model action')
      const request = JSON.stringify(context)
      if ([homedir(), f.temporary, process.cwd(), '/var/folders/'].some(path => request.includes(path))) {
        throw new Error('Unexpected local context')
      }
      return stream(model, context, { apiKey, temperature: 0, maxTokens: 384, maxRetries: 0,
        timeoutMs: 45000, signal: options.signal, sessionId: options.sessionId,
        onPayload: options.onPayload, onResponse: options.onResponse })
    }
  })
  try {
    await f.managed.lifecyclePromise
    f.session.agent.state.model = model
    await writeFile(join(f.project, file), log)
    const reply = await send(f, question + (filter
      ? 'Call codemode once, setting description to "Find the failure" and code exactly to this one line (copy literally):\n' + script
      : 'Call read once with just path "records.txt".'))
    assert.equal(calls, filter ? 2 : 1)
    assert.equal(denied, false)
    assert(reply.includes(answer), 'model must recover the random value')
    const first = usage(f.session)
    assert.equal(first.length, 2)
    const result = f.session.messages.find(m => m.role === 'toolResult')
    assert(result && !result.isError)
    const bytes = Buffer.byteLength(JSON.stringify(result.content))
    const total = first.reduce((sum, m) => sum + m.input, 0)
    await delay(2000)
    assert((await send(f, 'Repeat just the same value without calling any tool.')).includes(answer))
    const detail = await f.app.contextDetail(f.managed.path)
    const followup = usage(f.session).at(-1)
    assert.equal(detail.request.prefix.status, 'preserved')
    assert.equal(detail.request.cache.read, followup.read)
    assert.equal(calls, filter ? 2 : 1)
    console.log(JSON.stringify({ preset, filter, first, total, bytes, followup, prefix: detail.request.prefix }))
    return { total, first, followup, bytes }
  } finally { await f.close() }
}

const general = await measure('general', false)
const coding = await measure('coding', false)
const filtered = await measure('coding', true)
assert(coding.first[0].input < general.first[0].input)
assert(coding.total < general.total)
assert(filtered.bytes < coding.bytes / 10)
assert(filtered.total < coding.total, 'count both calls including script input')
assert(filtered.followup.read > 0, 'expected provider-reported cached input')
console.log('PASS DeepSeek Flash with real read and QuickJS filter, correct answers and preserved prefixes')
