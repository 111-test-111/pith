/** Opt-in provider A/B. Only synthetic text is sent, only a pinned fixture read is permitted. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { createPlanFixture } from './lib/plan-fixture.mjs'
import { send, setFileReferences } from './lib/context-fixture.mjs'

const token = randomBytes(8).toString('hex')
const file = 'measurements.txt'
const body = Array.from({ length: 900 }, (_, n) =>
  `record ${n + 1} synthetic observation for batch comparison, code=${n === 498 ? token : 'unspecified'}`).join('\n')
const question = 'Return only the exact code from line 499 of the attached measurements.txt. If its contents are omitted, call read once with the exact supplied version, offset 499 and limit 1. If included, use them directly.'

async function measure(reference) {
  let version, calls = 0, denied = false
  const guard = pi => {
    pi.on('tool_call', event => {
      const args = event.input
      if (reference && event.toolName === 'read' && args.path === file && args.version === version && version &&
          args.offset === 499 && args.limit === 1 && ++calls === 1) return
      denied = true
      return { block: true, reason: 'Only one versioned fixture read is permitted.' }
    })
    // Keep the real read definition and all dialogue, without exposing host
    // paths, local guidance or unrelated tools to the external provider.
    pi.on('context_with_system', event => ({ messages: event.messages.map(message => {
      if (message.role !== 'system') return message
      const sections = { ...message.sections }
      for (const name of ['docs', 'cwd', 'codemode']) delete sections[name]
      return { ...message, sections, toolsAdded: message.toolsAdded?.filter(tool => tool.name === 'read') }
    }) }))
  }
  let requests = 0
  const f = await createPlanFixture({ disableMcp: true, extensionFactories: [guard], providerStream: (_, context, options) => {
    if (++requests > 3 || denied) throw new Error('Unexpected model round')
    if (JSON.stringify(context.messages).includes(homedir())) throw new Error('Unexpected local context')
    const attachment = JSON.stringify(context.messages.find(m => m.role === 'user')?.content)
    if (reference) version = attachment.match(/v1-[0-9a-f]{24}/)?.[0]
    return stream(model, context, { apiKey, temperature: 0, maxTokens: 256, maxRetries: 0,
      timeoutMs: 45000, signal: options.signal, sessionId: options.sessionId,
      onPayload: options.onPayload, onResponse: options.onResponse })
  } })
  try {
    await f.managed.lifecyclePromise
    f.managed.gate.setAppActiveTools(['read'])
    f.session.agent.state.model = model
    await setFileReferences(f, reference)
    await writeFile(join(f.project, file), body)
    const answer = await send(f, question, [file])
    assert(answer.includes(token), 'model must return the unknown random value')
    assert.equal(calls, reference ? 1 : 0)
    const usage = () => f.session.messages.filter(m => m.role === 'assistant').map(m => ({
      input: m.usage.input + m.usage.cacheRead + m.usage.cacheWrite, read: m.usage.cacheRead, write: m.usage.cacheWrite
    }))
    const first = usage()
    const total = first.reduce((sum, item) => sum + item.input, 0)
    await delay(1500)
    assert((await send(f, 'Copy only the 16 lowercase hexadecimal characters from your previous answer (the code on line 499). Do not call tools.')).includes(token))
    const detail = await f.app.contextDetail(f.managed.path)
    const followup = usage().at(-1)
    assert.equal(detail.request.prefix.status, 'preserved')
    assert.equal(detail.request.cache.read, followup.read)
    if (reference) assert(followup.read > 0, 'the provider must report actual cached input on the follow-up')
    assert.equal(denied, false)
    assert(total > 0 && followup.input > 0)
    console.log(JSON.stringify({ reference, bytes: Buffer.byteLength(body), first, total, followup, prefix: detail.request.prefix }))
    return { total, followup }
  } finally { await f.close() }
}

const inline = await measure(false)
const reference = await measure(true)
assert(reference.total < inline.total * 0.5, 'include all tool round trips in the comparison')
assert(reference.followup.input < inline.followup.input)
console.log(`PASS DeepSeek Flash, ${(100 * (1 - reference.total / inline.total)).toFixed(1)}% fewer input tokens through the first correct answer`)
