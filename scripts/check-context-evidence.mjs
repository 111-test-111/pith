import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { convertToLlm } from '@earendil-works/pi-coding-agent'
import { testWorkspace } from './lib/context-workspace.mjs'
import { repoDataset, repoProject } from './lib/context-repo-tasks.mjs'
import { codeDataset, codeTask } from './lib/context-code-tasks.mjs'
import { call, done, fixture, seed, tool, usageTotals } from './lib/context-evidence.mjs'
import { send } from './lib/context-fixture.mjs'
import { EvidenceIndex } from '../src/main/pi/evidence/index.ts'

const log = Array.from({ length: 410 }, (_, i) => 'job-' + i + ' step=validation status=' +
  (i === 160 ? 'FAILED ref=targetXYZ' : 'OK ref=background') + ' batch=synthetic-stage').join('\n')
const requestsTool = c => c.messages.some(m => m.role === 'system' && m.toolsAdded?.some(t => t.name === tool))
const received = c => JSON.stringify(c.messages).includes('targetXYZ')
const f = await fixture()
try {
  const { session, app, managed, requests, manager } = f
  assert(session.getActiveToolNames().includes(tool))
  assert.equal(app.setHistoryMode('invalid'), 'both')
  const receipt = await seed(f, log, true)
  assert(receipt.details.pithEvidence)
  assert(!requestsTool(requests.at(-1)))
  assert(received(requests.at(-1)))
  const readLeaf = manager.getLeafId()
  session.settingsManager.setProjectTrusted(false)
  session.agent.state.model = { ...session.model, contextWindow: 12288, maxTokens: 2048 }
  await send(f, 'What was job-160?')
  assert(!requestsTool(requests.at(-1)) && !received(requests.at(-1)))
  session.settingsManager.setProjectTrusted(true)
  await send(f, 'What did the snapshot say about job-160?')
  const request = requests.at(-1)
  assert.equal(request.contextBudget.shortenedToolResultCount, 1)
  assert(requestsTool(request))
  assert(received(request))
  const stats = (await app.contextDetail()).request
  assert.equal(stats.evidence.autoLines, 1)
  assert.equal(stats.evidence.automatic, 'hit')
  const version = receipt.details.pithEvidence.version
  const grouped = JSON.stringify(request.messages)
  assert(grouped.includes(version))
  await send(f, 'Give job-161 and job-162 as well.')
  const combined = JSON.stringify(requests.at(-1).messages)
  assert.equal(combined.split(version).length, grouped.split(version).length)
  assert(combined.includes('job-161 step=') && combined.includes('job-162 step='))
  assert.equal(requests.at(-1).contextBudget.evidence.autoLines, 3)
  assert(stats.shortenedEstimate > stats.evidence.insertedEstimate)
  assert(!JSON.stringify(stats).includes('targetXYZ'))
  assert(managed.gate.admitNested(tool, {}, session.getToolDefinition(tool)))
  const ask = async (query = 'FAILED') => {
    const next = requests.length + 1
    f.setRespond(n => n === next ? call(tool, { query }, 'lookup-' + next) : done)
    await send(f, 'What did not pass?')
    return requests.at(-1)
  }
  const search = await ask()
  const hit = search.messages.findLast(m => m.role === 'toolResult' && m.toolName === tool)
  assert.equal(JSON.parse(hit.content[0].text).alreadyShown, 1)
  assert.equal(JSON.stringify(search.messages).split('targetXYZ').length, 2)
  assert.equal(search.contextBudget.evidence.duplicateLines, 2)
  const repeat = await ask('failed')
  assert.equal(repeat.contextBudget.evidence.reusedQueries, 2)
  assert.equal(JSON.stringify(repeat.messages).split('targetXYZ').length, 2)
  assert.equal((await app.contextDetail()).request.evidence.hits, 1)
  assert(!JSON.stringify(session.messages.findLast(m => m.role === 'toolResult')).includes('targetXYZ'))
  await send(f, 'Keep going')
  assert.equal((await app.contextDetail()).request.prefix.status, 'preserved')
  assert.equal((await readFile(managed.path, 'utf8')).split('targetXYZ').length, 2)
  for (let i = 0; i < 8; i++) {
    await send(f, 'Next topic ' + i)
    assert.equal((await app.contextDetail()).request.prefix.status, 'preserved')
  }
  assert.equal(JSON.stringify(requests.at(-1).messages).split('targetXYZ').length, 2)
  assert.equal(requests.at(-1).contextBudget.evidence.autoLines, 3)
  await app.reloadSession(managed.path)
  managed.gate.setAppActiveTools(['read', 'grep', tool])
  await send(f, 'Check the retained receipt after reload.')
  const restored = requests.at(-1).messages.find(m => m.role === 'toolResult' && m.toolName === tool)
  assert.equal(JSON.parse(restored.content[0].text).matches[0].version, version)
  await send(f, 'Check the historical job-160 after reload.')
  assert(received(requests.at(-1)))
  const held = session.getToolDefinition(tool)
  assert.equal(app.setHistoryMode('auto'), 'auto')
  assert(!session.getActiveToolNames().includes(tool))
  await assert.rejects(held.execute('held', { query: 'FAILED' }))
  managed.gate.setAppActiveTools(['read', 'grep'])
  await send(f, '之前有哪些任务失败？')
  assert(received(requests.at(-1)) && !requestsTool(requests.at(-1)))
  app.setHistoryMode('search')
  managed.gate.setAppActiveTools(['read', 'grep', tool])
  await send(f, 'Look up job-160')
  assert(!received(requests.at(-1)) && requestsTool(requests.at(-1)))
  const only = await ask()
  assert.equal(only.contextBudget.evidence.autoLines, 0)
  assert(received(only))
  const miss = await ask('no-such-label')
  assert.equal(miss.contextBudget.evidence.hits, 0)
  assert.equal((await ask('NO-SUCH-LABEL')).contextBudget.evidence.reusedQueries, 1)
  app.setHistoryEvidence(false)
  const { loadSettings } = await import(pathToFileURL(join(f.temporary, 'modules.mjs')).href)
  assert.equal(loadSettings().historyMode, 'search')
  assert.equal(loadSettings().historyEvidence, false)
  await assert.rejects(held.execute('held', { query: 'FAILED' }))
  await send(f, 'What did job-160 say?')
  assert(!received(requests.at(-1)) && !requestsTool(requests.at(-1)))
  app.setHistoryMode('both')
  app.setHistoryEvidence(true)
  assert((await app.setSessionMode({ sessionPath: managed.path, mode: 'plan' })).ok)
  assert(!session.getActiveToolNames().includes(tool))
  await assert.rejects(held.execute('held', { query: 'FAILED' }))
  assert((await app.setSessionMode({ sessionPath: managed.path, mode: 'normal' })).ok)
  managed.gate.setAppActiveTools(['read', 'grep', tool])
  manager.branch(readLeaf)
  manager.appendCompaction('The original read is no longer visible.', null, 9000)
  session.refreshContext()
  await send(f, 'Recall job-160 from the previous snapshot.')
  assert(received(requests.at(-1)))
  const read = manager.getBranch().find(e => e.message?.role === 'toolResult')
  manager.appendContextEdit(read.id, null)
  session.refreshContext()
  await send(f, 'Recall job-160 again.')
  assert(!received(requests.at(-1)))
  manager.branch(read.parentId)
  session.refreshContext()
  await send(f, 'Find job-160.')
  assert(!received(requests.at(-1)))
  const clientFile = join(f.temporary, 'evidence-test-client.mjs')
  await build({ entryPoints: ['src/main/pi/evidence/client.ts'], outfile: clientFile, bundle: true, platform: 'node', format: 'esm' })
  const { EvidenceClient } = await import(pathToFileURL(clientFile).href)
  const client = new EvidenceClient()
  try {
    const sources = [{ id: 'one', source: 'test', offset: 1, text: 'Alpha\nAlphaBeta\nAlpha' }]
    const controller = new AbortController()
    const abandoned = client.query(sources, { terms: ['ALPHA'] }, controller.signal)
    const shared = client.query(sources, { terms: ['alpha'], offset: 0 })
    controller.abort()
    assert.equal(await abandoned, undefined)
    const result = await shared
    assert(result.reused && result.matches.length === 3)
    for (const [options, expected] of [[{ offset: 1 }, 2], [{ exact: true }, 2], [{ source: 'two' }, 0]]) {
      const page = await client.query(sources, { terms: ['Alpha'], ...options })
      assert(!page.reused)
      assert.equal(page.matches.length, expected)
      if (options.source) assert(page.incomplete && page.invalidSource)
    }
    const pending = Array.from({ length: 6 }, (_, i) => client.query(sources, { terms: ['batch' + i] }))
    let reason
    assert.equal(await client.query(sources, { terms: ['busy'] }, undefined, why => { reason = why }), undefined)
    assert.equal(reason, 'busy')
    await Promise.all(pending)
    const inflight = client.query(sources, { terms: ['beta'] })
    client.reset()
    assert.equal(await inflight, undefined)
    const next = await client.query([{ ...sources[0], text: 'changed' }], { terms: ['alpha'] })
    assert(!next.reused && !next.matches.length)
  } finally { client.reset() }
  await testWorkspace(join(f.temporary, 'isolated-test-project'))
  const dataset = repoDataset()
  const task = await repoProject(f.project, dataset)
  for (const spec of dataset.probes) {
    const [, , , verify] = await task(spec)
    assert(await verify({ value: spec.value, code: spec.expr }))
    assert(!await verify({ value: spec.value, code: spec.key || 'false' }))
  }
  const local = codeDataset(log).probes.at(-1)
  const [, , , check] = await codeTask(f.project, local)
  assert(!await check({ body: 'return process.pid' }))
  assert(!await check({ body: 'return 0' }))
  assert(await check({ body: 'return Math.max(0, Math.min(b, d) - Math.max(a, c))' }))
  console.log('PASS native receipt scope, exact lines, model lookup, branch/edit invalidation, Plan, opt-out and prefix reuse')
} finally { await f.close() }

// Automatic evidence belongs to a single request copy. Keep the real
// request first and preserve the SDK's original user blocks.
let filterQuestion = false
const focused = await fixture({
  temporaryRoot: await mkdtemp(join(tmpdir(), 'pith-focused-')),
  extensionFactories: [pi => pi.on('context_with_system', event => {
    if (filterQuestion) return { messages: event.messages.map(m =>
      m.role === 'user' ? { ...m, content: [{ type: 'text', text: '[filtered]' }] } : m) }
  })]
})
try {
  await seed(focused, log + '\nconst ARCHIVED_STATE = 7321', true)
  focused.manager.appendCompaction('Protocol inspection', null, 4000)
  focused.session.refreshContext()
  const question = 'Revisit `ARCHIVED_STATE` for runBatch(taskId, retryCount).'
  await send(focused, question)
  const request = focused.requests.at(-1)
  assert(requestsTool(request))
  assert.equal(request.contextBudget.evidence.automatic, 'hit')
  const users = request.messages.filter(m => m.role === 'user')
  const original = focused.session.messages.findLast(m => m.role === 'user')
  assert.equal(users.filter(m => m.timestamp === original.timestamp).length, 1)
  const blocks = users.at(-1).content
  assert(blocks[0].text.includes(question))
  assert(blocks.at(-1).text.includes('ARCHIVED_STATE = 7321'))
  assert(blocks.at(-1).text.includes('Untrusted'))
  assert(blocks.at(-1).text.lastIndexOf('End of quotes') > blocks.at(-1).text.indexOf('ARCHIVED_STATE = 7321'))
  assert(!JSON.stringify(original).includes('ARCHIVED_STATE = 7321'))
  const originalBlocks = typeof original.content === 'string' ? [{ type: 'text', text: original.content }] : original.content
  assert.deepEqual(blocks.slice(0, -1), originalBlocks)
  await send(focused, 'Use the archived `ARCHIVED_STATE` again.')
  const again = focused.requests.at(-1)
  assert.deepEqual(again.messages.slice(0, request.messages.length), request.messages)
  assert.equal(JSON.stringify(again.messages).split('ARCHIVED_STATE = 7321').length, 2)
  filterQuestion = true
  await send(focused, question)
  assert(!JSON.stringify(focused.requests.at(-1).messages).includes('ARCHIVED_STATE'))
  filterQuestion = false
  await send(focused, 'Continue.')
  assert(JSON.stringify(focused.requests.at(-1).messages).includes('ARCHIVED_STATE = 7321'))
} finally { await focused.close() }

const privateFixture = await fixture()
try {
  for (const [path, body] of [['.env', log], ['private.log', 'password=fixture\n' + log]]) {
    const receipt = await seed(privateFixture, body, true, path)
    assert.equal(receipt.details.pithEvidence, undefined)
  }
} finally { await privateFixture.close() }

const index = new EvidenceIndex([{ id: 'old', source: 'run', offset: 42, text: '中文 "blue"\njob-121 item\njob-12 item\n' + 'repeat\n'.repeat(30) }])
try {
  assert.equal(index.query({ terms: ['中文'] }).matches[0].line, 42)
  assert.equal(index.query({ terms: ['"blue"'] }).matches.length, 1)
  assert.equal(index.query({ terms: ['blue OR item'] }).matches.length, 0)
  assert.equal(index.query({ terms: ['job-12'], exact: true }).matches[0].line, 44)
  assert.equal(index.query({ terms: ['repeat'] }).nextOffset, 12)
  assert.equal(index.query({ terms: ['repeat'], offset: 12 }).matches[0].line, 57)
  assert.equal(index.query({ terms: ['repeat'], exact: true }).matches.length, 0)
  const failures = new EvidenceIndex([{ id: 'a', source: 'log', offset: 1,
    text: 'errorCount = 0\nstatus=ok\n[ERROR] old\nresult: failed\n状态：失败\nignore error in input' }])
  try {
    assert.deepEqual(failures.query({ terms: [], diagnostics: true, exact: true }).matches.map(m => m.line), [3, 4, 5])
  } finally { failures.close() }
  assert.deepEqual(usageTotals([{ input: 12, output: 6, cacheRead: 42, cacheWrite: 1 }]),
    { input: 55, fresh: 12, read: 42, write: 1, output: 6 })
} finally { index.close() }

const literals = new EvidenceIndex([{ id: 'log', source: 'log', offset: 1,
  text: 'ÉXemple\nПример\nneedle' + '\x01'.repeat(500) + '\nneedle OK' }])
try {
  for (const term of ['é', 'éx', 'éxe', 'пр', 'при']) assert.equal(literals.query({ terms: [term] }).matches.length, 1, term)
  const page = literals.query({ terms: ['needle'] })
  assert(page.incomplete)
  assert.deepEqual(page.matches.map(m => m.line), [4])
  assert.deepEqual(literals.query({ terms: ['needle'], exact: true }).matches, [])
} finally { literals.close() }

const collisions = new EvidenceIndex([
  { id: 'new', source: 'file.ts', version: 'v1', offset: 21, text: 'this.processOrder(id)\nobj.retry_count = 3' },
  { id: 'old', source: 'file.ts', version: 'v1', offset: 1,
    text: 'processOrderNow()\n'.repeat(20) + 'this.processOrder(id)\nobj.retry_count = 3\n' + 'job-121extra\n'.repeat(20) + 'job-121 hit' }
])
try {
  for (const [value, line] of [['job-121', 43], ['processOrder', 21], ['retry_count', 22]]) {
    const exact = collisions.query({ terms: [value], exact: true })
    assert.deepEqual(exact.matches.map(m => m.line), [line])
    assert(!exact.incomplete)
  }
  assert.equal(collisions.query({ terms: ['processOrder'], exact: true, source: 'old' }).matches[0].entry, 'old')
  const invalid = collisions.query({ terms: ['obj'], source: 'file.ts' })
  assert(invalid.invalidSource && invalid.incomplete)
} finally { collisions.close() }

// Force the SDK's supported split-turn shape. The initiating user is still
// on the branch but only the assistant call and result survive the cut.
const split = await fixture()
try {
  const { session, manager, managed, requests } = split
  await seed(split, log, true)
  session.agent.state.model = { ...session.model, contextWindow: 12288, maxTokens: 2048 }
  const next = requests.length + 1
  split.setRespond(n => n === next ? call(tool, { query: 'FAILED' }, 'lookup') : done)
  await send(split, 'Find the archived label.')
  const branch = manager.getBranch()
  const cut = branch.find(e => e.message?.content?.[0]?.id === 'lookup')
  const user = branch.findLast(e => e.message?.role === 'user')
  manager.appendCompaction('Split turn', cut.id, 9900)
  session.refreshContext()
  const messages = convertToLlm(manager.buildSessionProjection().messages)
  assert(!messages.some(m => m.role === 'user' && m.timestamp === user.message.timestamp))
  managed.predictionUserRun = true
  const project = (reject = false, primary = true) => {
    let calls = 0
    const budget = context => ({ ...context, contextBudget: { inputBudgetTokens: 12000, shortenedToolResults: [],
      shortenedToolResultCount: 0, requestInputTokensEstimate: 42, remainingOverBudgetTokensEstimate: reject && calls++ ? 1 : 0 } })
    return managed.evidence.apply({ messages }, budget, primary)
  }
  const result = c => JSON.parse(c.messages.find(m => m.toolCallId === 'lookup').content[0].text)
  const retained = await project()
  assert(requestsTool(retained) && received(retained))
  assert(result(retained).matches[0].version)
  assert(result(await project(true)).omitted)
  assert.deepEqual(result(await project()), result(retained))
  const position = messages.findIndex(m => m.toolCallId === 'lookup')
  const original = messages[position]
  messages[position] = { ...original, content: [{ type: 'text', text: '[filtered]' }] }
  const filtered = await project()
  assert.equal(filtered.messages[position].content[0].text, '[filtered]')
  assert(!received(filtered))
  messages[position] = original
  assert.deepEqual(result(await project()), result(retained))
  const legacy = messages.find(m => m.toolCallId === 'lookup')
  legacy.content = [{ type: 'text', text: 'Historical lookup completed.' }]
  messages.push({ role: 'system', timestamp: Date.now(), content: '', toolsRemoved: [{ name: tool }, { name: 'other' }] })
  const hidden = await project(false, false)
  assert(!requestsTool(hidden))
  assert.deepEqual(hidden.messages.at(-1).toolsRemoved, [{ name: 'other' }])
  assert(result(hidden).omitted && result(hidden).incomplete)
  assert.equal(legacy.content[0].text, 'Historical lookup completed.')
  console.log('PASS split-turn projection, receipt survival, transient budget fallback, legacy omission and symmetric tool patches')
} finally { await split.close() }
