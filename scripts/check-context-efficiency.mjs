/** Exercise Pith's real session, tool, Plan and trajectory boundaries offline. */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fingerprint, comparePrefix } from '../src/main/pi/trajectory/prefix.ts'
import { createPlanFixture, submitFixturePlan } from './lib/plan-fixture.mjs'
import { send, setFileReferences } from './lib/context-fixture.mjs'

const model = { provider: 'test', id: 'fixture', api: 'anthropic-messages', baseUrl: 'https://example.invalid' }
const ephemeral = { type: 'ephemeral' }
const message = { role: 'user', content: [{ type: 'text', text: 'sensitive value' }] }
const payload = { system: 'instructions', tools: [{ name: 'read' }], messages: [message] }
const prior = fingerprint({ ...payload, messages: [{ ...message, content: [{ ...message.content[0], cache_control: ephemeral }] }] }, model)
assert(!JSON.stringify(prior).includes('sensitive'))
const compare = patch => comparePrefix(prior, fingerprint({ ...payload, ...patch }, model))
assert.deepEqual(compare({ messages: [message, message] }), { status: 'preserved', matched: 1, previous: 1 })
assert.equal(compare({ tools: [] }).status, 'tools')
assert.equal(compare({ system: 'changed' }).status, 'system')
assert.equal(compare({ prompt_cache_key: 'changed' }).status, 'settings')
assert.equal(compare({ messages: [{ ...message, content: 'changed' }] }).status, 'messages')
assert.equal(compare({ previous_response_id: 'delta' }).status, 'unknown')
assert.equal(compare({ messages: Array(8193).fill(message) }).status, 'unknown')
const use = input => fingerprint({ input: [{ type: 'tool_use', input }] }, model)
assert.equal(comparePrefix(use({}), use({ cache_control: ephemeral })).status, 'messages')
assert.equal(comparePrefix(prior, fingerprint(payload, { ...model, id: 'other' })).status, 'model')
assert.equal(comparePrefix(fingerprint({ contents: [message] }, model), fingerprint({ contents: [message, message] }, model)).status, 'preserved')

let hidePrevious = false
const f = await createPlanFixture({ providerCallbacks: true, disableMcp: true, extensionFactories: [pi => {
  pi.on('context_with_system', event => {
    if (hidePrevious) return { messages: event.messages.filter(m => m.role !== 'toolResult' && m.role !== 'assistant') }
  })
}] })
try {
  const { app, session, managed, requests, project } = f
  await managed.lifecyclePromise
  const large = 'measurements.txt'
  const body = Array.from({ length: 700 }, (_, i) => `ID-${i + 1} ${'文'.repeat(22)}`).join('\n')
  await writeFile(join(project, large), body)
  await writeFile(join(project, 'small.txt'), 'visible small file')
  await writeFile(join(project, 'run.log'), body)
  assert((await app.readFileBlocks(['run.log'], project, managed)).includes('contents omitted'), 'text logs support versioned references')
  assert((await app.readFileBlocks(['run.log'], project)).includes('ID-700'), 'inline logs retain the last line')
  await send(f, 'Read the chosen files', [large, 'small.txt'])
  const saved = JSON.stringify(session.messages.find(m => m.role === 'user').content)
  assert(saved.includes('visible small file') && saved.includes('contents omitted') && !saved.includes('ID-1'))
  const version = saved.match(/v1-[0-9a-f]{24}/)?.[0]
  assert(version)
  assert.equal(managed.trajectory.contextStats().prefix.status, 'baseline')
  assert((await app.readFileBlocks([large], project)).includes('ID-700'), 'side questions retain the file')
  await setFileReferences(f, false)
  assert((await app.readFileBlocks([large], project, managed)).includes('ID-700'), 'the user can opt into inline text')
  await send(f, 'Continue with the same attachment')
  assert.equal(managed.trajectory.contextStats().prefix.status, 'preserved')
  await setFileReferences(f, true)
  const active = managed.gate.activeToolNames()
  managed.gate.setAppActiveTools(active.filter(name => name !== 'read'))
  assert((await app.readFileBlocks([large], project, managed)).includes('ID-700'), 'no reference when the reader is inactive')
  managed.gate.setAppActiveTools(active)
  const run = async (name, args) => {
    const index = requests.length + 1
    f.setRespond(n => n === index ? [{ type: 'toolCall', id: 'call-' + index, name, arguments: args }] : [{ type: 'text', text: 'ok' }])
    await session.prompt('Test ' + name)
    return session.messages.findLast(m => m.role === 'toolResult')
  }
  const partial = await run('read', { path: large, version })
  assert(!partial.isError && Buffer.byteLength(partial.content[0].text) < 13000)
  const range = partial.details.piAppRead
  assert(range.endLine > 1 && range.endLine < 240)
  assert(partial.content[0].text.includes('offset=' + (range.endLine + 1)))
  assert(partial.content[0].text.includes(version))
  const targeted = await run('read', { path: large, version, offset: 499, limit: 1 })
  assert(targeted.content[0].text.startsWith('ID-499 ') && !targeted.content[0].text.includes('ID-500'))
  assert.equal(managed.trajectory.contextStats().prefix.status, 'preserved')
  await writeFile(join(project, large), 'replacement not to disclose')
  const stale = await run('read', { path: large, version })
  assert(stale.isError && !stale.content[0].text.includes('replacement'))
  assert.match(stale.content[0].text, /FILE_CHANGED/)
  assert.equal(JSON.stringify(session.messages.find(m => m.role === 'user').content), saved)
  await writeFile(join(project, 'long.txt'), '界😀'.repeat(5000))
  const long = await run('read', { path: 'long.txt' })
  assert.match(long.content[0].text, /byteOffset=1228\d/)
  assert(!long.content[0].text.includes('\uFFFD'))
  app.setSessionSandboxMode(managed.path, 'danger-full-access')
  const command = 'printf "start"; printf "%09000d" 0; printf "end"'
  const result = await run('bash', { command })
  const value = JSON.parse(result.content[0].text)
  assert.equal(value.status, 'succeeded')
  assert(value.truncated && value.output.length === 4096 && value.output.endsWith('end') && value.earlierOutput.includes('bash_task'))
  const log = await run('bash_task', { action: 'log', taskId: value.id, byteOffset: 0 })
  assert(JSON.parse(log.content[0].text).output.startsWith('start'))
  const failed = await run('bash', { command: command + '; exit 7' })
  assert(failed.isError && JSON.parse(failed.content[0].text).output.startsWith('start'))
  console.log('PASS attachment references, opt-out, file changes, bounded reads, successful and failed bash receipts and retained logs')

  const marker = 'PLAN-DOCUMENT-MARKER'
  const markdown = '# Fixture\n' + marker + 'x'.repeat(4096)
  const reference = await submitFixturePlan(f, markdown)
  const initial = requests.at(-1)
  assert((await app.readFileBlocks(['long.txt'], project, managed)).includes('contents omitted'), 'trusted Plan read supports versioned files')
  await session.prompt('Revise the second paragraph')
  const revised = requests.at(-1)
  assert.deepEqual(revised.messages.slice(0, initial.messages.length), initial.messages)
  assert.equal(revised.messages.filter(m => m.role === 'system' && JSON.stringify(m).includes(marker)).length, 0)
  assert.equal(revised.messages.filter(m => m.role === 'toolResult' && m.toolName === 'submit_plan' && m.content[0].text === markdown).length, 1)
  assert.equal(app.getPlanState(managed.path).revisionPending, true)

  // Exercise actual Pi adapter serialization without sending any data. Stop
  // synchronously at onPayload, with a second guard at the HTTP boundary.
  for (const [api, provider, id] of [
    ['anthropic-messages', 'anthropic', 'claude-sonnet-4-5'],
    ['openai-responses', 'openai', 'gpt-5'],
    ['openai-completions', 'deepseek', 'deepseek-flash']
  ]) {
    const { stream } = await import(new URL('./api/' + api + '.js', import.meta.resolve('@earendil-works/pi-ai')))
    const target = { ...session.model, id, api, provider, baseUrl: 'http://127.0.0.1:1' }
    const capture = async request => {
      let digest
      await stream(target, request, { apiKey: 'fixture', cacheRetention: 'short', sessionId: session.sessionId, maxRetries: 0,
        onPayload(payload) { digest = fingerprint(payload, target); throw new Error('Offline serialization complete') },
        fetch: async () => { throw new Error('Offline fixture') } }).result()
      assert(digest, api + ' did not produce a comparable payload')
      return digest
    }
    assert.equal(comparePrefix(await capture(requests[0]), await capture(requests[1])).status, 'preserved', api + ' ordinary prefix')
    assert.equal(comparePrefix(await capture(initial), await capture(revised)).status, 'preserved', api + ' revision prefix')
  }
  console.log('PASS Pi Anthropic, OpenAI Responses and DeepSeek adapter prefixes on ordinary and Plan requests')
  hidePrevious = true
  await session.prompt('Revise it again')
  const restored = requests.at(-1).messages.filter(m => m.role === 'user' && JSON.stringify(m.content).includes(marker))
  assert.equal(restored.length, 1)
  assert.equal(session.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes(marker)), false)
  assert.deepEqual(app.getPlanState(managed.path).latest, reference)
  console.log('PASS stable Plan prefix, request-only recovery after filtering, unchanged submission and approval state')
} finally { await f.close() }
