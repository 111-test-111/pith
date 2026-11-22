import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const f = await createPlanFixture()
try {
  await f.managed.lifecyclePromise
  await f.session.prompt('Parent context')
  const model = f.session.model
  const runtime = await f.app.runtime()
  const vision = { ...model, id: 'fixture-vision', input: ['text', 'image'] }
  runtime.getModel = (provider, id) => provider === vision.provider && id === vision.id ? vision : undefined
  const image = {
    type: 'image', mimeType: 'image/png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
  }
  const path = join(f.project, 'notes.txt')
  await writeFile(path, 'An attached file')
  const saved = await readFile(f.session.sessionFile, 'utf8')
  const calls = []
  const events = []
  const emit = f.app.emit
  f.app.emit = (channel, event) => {
    if (channel === 'pi:side-chat') events.push(event)
    else emit(channel, event)
  }
  runtime.streamSimple = (model, context) => {
    calls.push({ model, context })
    return (async function* () {
      yield { type: 'text_delta', delta: 'Side answer' }
      yield { type: 'done' }
    })()
  }
  const ask = (exchangeId, fields) => f.app.sideChatAsk({
    exchangeId, sessionPath: f.session.sessionFile, question: '', history: [], ...fields
  })
  const untilDone = async (exchangeId) => {
    const deadline = Date.now() + 5000
    while (!events.some(event => event.exchangeId === exchangeId && event.type === 'done')) {
      assert(Date.now() < deadline, 'the side exchange should finish')
      await delay(10)
    }
  }

  assert.deepEqual(await ask('text-model-image', { images: [image] }), { accepted: false, code: 'model-text-only' })
  assert.deepEqual(await ask('missing-model', { question: 'Answer this', model: { providerId: 'fixture', id: 'unknown' } }),
    { accepted: false, code: 'model-unavailable' })
  assert.equal(calls.length, 0, 'a refusal does not reach the provider')

  assert.deepEqual(await ask('file-only', { files: [path] }), { accepted: true, exchangeId: 'file-only' })
  await untilDone('file-only')
  assert.equal(calls[0].model, model)
  assert.equal(calls[0].context.messages.at(-1).content, '<file path="notes.txt">\nAn attached file\n</file>')

  assert.deepEqual(await ask('multimodal', {
    question: 'Compare these',
    model: { providerId: vision.provider, id: vision.id },
    images: [image], files: [path],
    history: [{ question: '', answer: 'Earlier file-only answer' }]
  }), { accepted: true, exchangeId: 'multimodal' })
  await untilDone('multimodal')
  const { model: used, context } = calls[1]
  assert.equal(used, vision)
  assert.deepEqual(context.tools ?? [], [], 'the model receives no tools')
  assert.deepEqual(context.messages[0].content, [{ type: 'text', text: 'Parent context' }])
  assert.deepEqual(context.messages.at(-2).content, [{ type: 'text', text: 'Earlier file-only answer' }])
  assert.deepEqual(context.messages.at(-1).content, [
    { type: 'text', text: 'Compare these\n\n<file path="notes.txt">\nAn attached file\n</file>' },
    image
  ])
  assert.deepEqual(events.filter(event => event.exchangeId === 'multimodal').map(event => event.type), ['delta', 'done'])

  let startReading, finishReading
  const reading = new Promise(resolve => { startReading = resolve })
  const finish = new Promise(resolve => { finishReading = resolve })
  f.app.readFileBlocks = async () => {
    startReading()
    await finish
    return 'Attached content'
  }
  const cancelled = assert.rejects(ask('cancelled', { files: [path] }), { name: 'AbortError' })
  await reading
  f.app.sideChatAbort('cancelled')
  finishReading()
  await cancelled
  assert.equal(calls.length, 2, 'cancelling during attachment intake prevents provider work')
  assert.equal(f.session.model, model)
  assert.equal(await readFile(f.session.sessionFile, 'utf8'), saved, 'side exchanges leave the parent session file intact')
  console.log('PASS: side chat admits attachments, uses its own model, retains parent context, and cancels pending intake.')
} finally {
  await f.close()
}
