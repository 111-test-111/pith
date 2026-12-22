import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(predicate, label) { for (let i = 0; i < 900; i++) { if (predicate()) return; await sleep(10) } assert.fail(`Timed out: ${label}`) }
const text = text => ({ type: 'text', text })
const tool = (name, args) => ({ type: 'toolCall', id: randomUUID(), name, arguments: args })
const usage = (n = 7) => ({ input: 2, output: n - 2, cacheRead: 0, cacheWrite: 0, totalTokens: n, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } })
const call = (f, action, data = {}, m = f.managed) => f.app.goalAction({ sessionPath: m.path, expectedSeq: m.goals.seq, goalId: m.goals.snapshot?.id ?? null, action, ...data })
const idle = m => m.session.isIdle && !m.goals.preparing
const fixtures = []
async function fixture() {
  const f = await createPlanFixture({ withRewind: true, prepareAgentDir: async dir => {
    await mkdir(join(dir, 'agents'), { recursive: true })
    await writeFile(join(dir, 'agents', 'billing-child.md'), '---\ndescription: Isolated billing child\ntools: read\n---\nBILLING_CHILD: report committed evidence.\n')
  } })
  fixtures.push(f)
  await f.managed.lifecyclePromise
  const modules = await import(pathToFileURL(join(f.temporary, 'modules.mjs')).href)
  // Only the destination directory changes: children still use PiManager's
  // real managed-session construction, run records, ceilings and teardown.
  const createChild = f.app.createSubagentChildSession.bind(f.app)
  f.app.createSubagentChildSession = options => {
    if (options.mode !== 'new') return createChild(options)
    const child = modules.SessionManager.create(options.cwd, join(f.temporary, 'sessions'), { parentSession: options.parentSessionPath })
    f.app.materializeSession(child)
    return createChild({ ...options, mode: 'reopen', sessionPath: child.getSessionFile() })
  }
  f.app.subagentReuseFlag = true
  return Object.assign(f, { modules })
}
async function records(f) {
  const dirs = join(f.userData, 'goals', 'charges')
  const directory = join(dirs, (await readdir(dirs)).find(asyncName => asyncName.length === 64))
  return Promise.all((await readdir(directory)).filter(name => name.endsWith('.charge.json')).map(async name => ({ path: join(directory, name), ...JSON.parse(await readFile(join(directory, name), 'utf8')) })))
}
try {
  const f = await fixture()
  await writeFile(join(f.project, 'owned.txt'), 'Fixture evidence.')
  let parentRounds = 0, childRounds = 0
  f.setRespond((_n, context) => {
    if (JSON.stringify(context.messages.find(m => m.role === 'system')).includes('BILLING_CHILD:')) return ++childRounds === 1 ? [tool('read', { path: 'owned.txt' })] : [text('Child verified the evidence.')]
    if (++parentRounds === 1) return [tool('agent', { subagent_type: 'billing-child', prompt: 'Verify the bounded fixture.', description: 'Verify fixture evidence', run_in_background: false })]
    return [text('More goal work remains.')]
  })
  assert.equal((await call(f, 'create', { objective: 'Account for owned work', acceptance: 'All owned usage is retained', limits: { maxAutoRuns: 1, tokenBudget: null } })).ok, true)
  try { await until(() => f.managed.goals.snapshot?.reason === 'runs' && idle(f.managed), 'managed child goal') }
  catch (error) { console.error(JSON.stringify({ goal: f.managed.goals.snapshot, rounds: { parentRounds, childRounds }, messages: f.session.messages.filter(m => m.role !== 'system'), events: f.events.filter(e => e.type === 'pi_error') })); throw error }
  const g = f.managed.goals.snapshot
  assert.equal(childRounds, 2, JSON.stringify(f.session.messages))
  assert.equal(g.tokens, parentRounds * 2 + childRounds * 2)
  assert.deepEqual(g.billing, { parentTokens: parentRounds * 2, subagentTokens: 4, unresolved: 0 })
  assert(f.events.filter(e => e.type === 'goal_update').every(e => e.eventSequence === undefined))
  const charges = await records(f)
  assert.equal(charges.filter(c => c.kind === 'subagent').length, 2, 'private response and committed SDK entries share request identity')
  const book = f.app.goalAccounting, owner = f.managed.goals.billingOwner()
  book.recover(owner); book.recover(owner); f.managed.goals.syncAccounting()
  assert.equal(f.managed.goals.snapshot.tokens, g.tokens, 'inspection/recovery is idempotent')

  // Human continuation after the parent pauses retains the originating pool.
  const child = [...f.managed.subagents.roster.values()][0]
  f.setRespond(() => [text('A fresh child continuation.')])
  await f.app.subagentAction({ childPath: child.sessionPath, expectedRunId: child.runId, action: 'send', message: 'Continue the owned child.' })
  await until(() => !f.managed.subagents.runs.size, 'resumed child settles')
  f.managed.goals.syncAccounting()
  assert.equal(f.managed.goals.snapshot.tokens, g.tokens + 2, 'a new run bills only its new SDK request')
  assert.equal(f.managed.goals.snapshot.billing.subagentTokens, 6)
  const retained = f.managed.goals.snapshot.tokens
  await unlink(child.sessionPath)
  book.recover(owner)
  f.managed.goals.syncAccounting()
  assert.equal(f.managed.goals.snapshot.tokens, retained, 'deleting a closed child cannot erase paid usage')

  const checkpoint = (await f.app.rewindList(f.managed.path)).value.checkpoints[0]
  const preview = await f.app.rewindPreview(f.managed.path, checkpoint.id)
  assert.equal((await f.app.rewindRestore({ sessionPath: f.managed.path, token: preview.value.token, mode: 'conversation', operationId: randomUUID() })).error, undefined)
  assert.equal(f.managed.goals.snapshot.tokens, retained, 'Rewind retains independent fees even after child deletion')
  f.app.activateSession(f.managed)
  const latestAssistant = f.manager.getBranch().findLast(e => e.type === 'message' && e.message.role === 'assistant')
  // Rewind may remove the final reply; use a fresh ordinary turn to fork.
  if (!latestAssistant) { const before = f.requests.length; f.app.prompt({ text: 'Establish a fork anchor.', images: [], files: [] }); await until(() => f.requests.length > before && idle(f.managed), 'fork anchor') }
  const anchor = f.manager.getBranch().findLast(e => e.type === 'message' && e.message.role === 'assistant')
  const fork = await f.app.forkFromMessage(anchor.message.timestamp)
  const forked = f.app.sessions.get(fork.snapshot.sessionPath)
  await forked.lifecyclePromise
  assert.deepEqual(forked.goals.snapshot.billing, f.managed.goals.snapshot.billing)
  assert.equal(forked.goals.snapshot.tokens, retained)
  const forkOwner = forked.goals.billingOwner()
  book.providerRequest(forkOwner, forked.session.sessionId, 'vision').record({ usage: usage(3), stopReason: 'stop' })
  await sleep(0)
  assert.equal(f.managed.goals.snapshot.tokens, retained + 3)
  assert.equal(forked.goals.snapshot.tokens, retained + 3)
  await call(f, 'limits', { limits: { maxAutoRuns: 8, tokenBudget: retained + 3 } }, forked)
  assert.throws(() => book.providerRequest(forked.goals.billingOwner(), forked.session.sessionId, 'vision'), e => e.code === 'quota')
  assert.equal((await call(f, 'resume', {}, forked)).code, 'quota')
  console.log('PASS goal-accounting: managed child attribution, child Resume/deletion, Rewind, Fork shared cap and idempotent recovery')

  // SDK standalone, summary, cache and tool billing uses component totals.
  const sdk = f.modules.SessionManager.create(f.project, join(f.temporary, 'sessions'), { parentSession: f.managed.path })
  f.app.materializeSession(sdk)
  const runId = randomUUID(), manualOwner = { ...owner, tokenBudget: null }
  const billing = book.child(manualOwner, sdk, runId)
  sdk.appendCustomEntry('pith_subagent_run', { runId })
  const components = { ...usage(5), cacheRead: 3, cacheWrite: 4, totalTokens: 999, reasoning: 2 }
  sdk.appendUsage('standalone', 'fixture', 'fixture', components)
  sdk.appendCompaction('summary', null, 42, undefined, false, usage(7))
  sdk.appendMessage({ role: 'toolResult', toolName: 'fixture', toolCallId: 'fixture', content: [text('billed independently')], isError: false, timestamp: Date.now(), usage: usage(4) })
  billing.close(); billing.close(); book.recover(manualOwner)
  f.managed.goals.syncAccounting()
  assert.equal(f.managed.goals.snapshot.tokens, retained + 3 + 12 + 7 + 4)
  assert.equal(f.managed.goals.snapshot.billing.subagentTokens, 6 + 23, 'reasoning and totalTokens are not double-added')
  console.log('PASS goal-accounting: cache, standalone, summary and tool costs without total/reasoning duplication')

  const beforeUnknown = new f.modules.GoalStorage(f.userData, owner.ownerSessionId).read(owner.goalId, true).tokens
  book.providerRequest(manualOwner, f.session.sessionId, 'vision').uncertain()
  f.managed.goals.syncAccounting()
  assert.equal(f.managed.goals.snapshot.tokens, beforeUnknown)
  assert.equal(f.managed.goals.snapshot.accountingAvailable, false)
  assert.equal(f.managed.goals.snapshot.billing.unresolved, 1)
  assert.equal((await call(f, 'resume')).code, 'accounting')
  assert.throws(() => book.check(manualOwner), e => e.code === 'unavailable')
  assert.equal((await call(f, 'limits', { limits: { maxAutoRuns: 99, tokenBudget: null } })).ok, true)
  assert.equal(f.managed.goals.snapshot.tokens, beforeUnknown)
  assert.equal(f.managed.goals.snapshot.billing.unresolved, 1, 'raising limits cannot clear unknown usage')
  console.log('PASS goal-accounting: unreported usage blocks dispatch instead of becoming zero')

  // A zero-usage aborted SDK placeholder cannot mask a lost child request.
  const q = await fixture()
  q.managed.goals.host.available = () => false
  await call(q, 'create', { objective: 'Unknown request ownership', acceptance: 'Retain unresolved usage', limits: { maxAutoRuns: 2, tokenBudget: null } })
  const qOwner = q.managed.goals.billingOwner(), qBook = q.app.goalAccounting
  const cm = q.modules.SessionManager.create(q.project, join(q.temporary, 'sessions'), { parentSession: q.managed.path }); q.app.materializeSession(cm)
  const r = randomUUID(), cb = qBook.child(qOwner, cm, r)
  cm.appendCustomEntry('pith_subagent_run', { runId: r })
  const lateTicket = cb.beforeRequest()
  lateTicket.finish(undefined)
  assert.throws(() => cb.check(), e => e.code === 'unavailable', 'an errored unreported response blocks the next request immediately')
  cm.appendMessage({ role: 'assistant', content: [], provider: 'fixture', model: 'fixture', api: 'openai-completions', timestamp: Date.now(), stopReason: 'aborted', usage: { ...usage(2), input: 0, output: 0, totalTokens: 0 } })
  cm.appendUsage('standalone', 'fixture', 'fixture', usage(7))
  cb.close(); qBook.recover(qOwner); q.managed.goals.syncAccounting()
  assert.equal(q.managed.goals.snapshot.tokens, 7)
  assert.equal(q.managed.goals.snapshot.billing.unresolved, 1, 'unrelated standalone usage does not settle the missing primary response')
  assert.equal(q.managed.goals.snapshot.accountingAvailable, false)
  console.log('PASS goal-accounting: abort placeholders and later standalone fees never conceal unknown primary usage')
  lateTicket.finish(usage(7)); cb.close(); qBook.recover(qOwner); q.managed.goals.syncAccounting()
  assert.equal(q.managed.goals.snapshot.tokens, 14, 'a verifiable late receipt reconciles the unknown request once')
  assert.equal(q.managed.goals.snapshot.billing.unresolved, 0)
  assert.equal(q.managed.goals.snapshot.status, 'paused', 'reconciled usage cannot grant automatic execution')
  assert.equal(q.requests.length, 0)

  for (const action of ['pause', 'stop']) {
    const p = await fixture()
    let started = false, release
    const gate = new Promise(resolve => { release = resolve })
    p.modules.setPlanFixtureStream((_model, context) => {
      started = true
      p.requests.push(context)
      const message = { role: 'assistant', content: [text('Late paid child result.')], api: 'openai-completions', provider: 'fixture', model: 'fixture', timestamp: Date.now(), stopReason: 'stop', usage: usage(7) }
      return { async *[Symbol.asyncIterator]() { await gate; yield { type: 'done', message } }, result: async () => { await gate; return message } }
    })
    p.setRespond(n => n === 1 ? [tool('agent', { subagent_type: 'billing-child', prompt: 'Verify an owned result.', description: 'Paid child response', run_in_background: true })] : [text('Parent progress.')])
    await call(p, 'create', { objective: 'Retain late child costs', acceptance: 'Stop and Resume retain once-only charges', limits: { maxAutoRuns: 1, tokenBudget: null } })
    await until(() => started, `${action} child dispatched`)
    if (action === 'stop') p.app.abort()
    else assert.equal((await call(p, 'pause')).ok, true)
    release()
    await until(() => idle(p.managed) && !p.managed.subagents.runs.size, `${action} child drained`)
    p.managed.goals.syncAccounting()
    assert.equal(p.managed.goals.snapshot.billing.subagentTokens, 7, 'late known response is durable even if SDK discards it after abort')
    assert.equal(p.managed.goals.snapshot.accountingAvailable, true)
    const before = p.managed.goals.snapshot.tokens, runCount = p.managed.goals.snapshot.autoRuns
    assert.equal((await p.app.setSessionMode({ sessionPath: p.managed.path, mode: 'plan' })).ok, true)
    assert.equal((await call(p, 'resume')).code, 'plan')
    assert.equal(p.managed.goals.snapshot.tokens, before)
    assert.equal((await p.app.setSessionMode({ sessionPath: p.managed.path, mode: 'normal' })).ok, true)
    await call(p, 'limits', { limits: { maxAutoRuns: runCount + 1, tokenBudget: null } })
    assert.equal((await call(p, 'resume')).ok, true)
    await until(() => p.managed.goals.snapshot.reason === 'runs' && idle(p.managed), `${action} explicit resume`)
    p.app.goalAccounting.recover(p.managed.goals.billingOwner())
    p.managed.goals.syncAccounting()
    assert.equal(p.managed.goals.snapshot.billing.subagentTokens, 7)
    assert(p.managed.goals.snapshot.tokens > before)
    console.log(`PASS goal-accounting: live background child ${action}, late response, Plan admission and explicit Resume retain one charge`)
  }

  const capped = await fixture()
  let childCalls = 0
  capped.setRespond((_n, context) => {
    if (JSON.stringify(context.messages.find(m => m.role === 'system')).includes('BILLING_CHILD:')) { childCalls++; return [text('Should not dispatch.')] }
    return [tool('agent', { subagent_type: 'billing-child', prompt: 'Verify a fixture.', description: 'Denied child quota', run_in_background: false })]
  })
  await call(capped, 'create', { objective: 'Bound shared costs', acceptance: 'No new child request after cap', limits: { maxAutoRuns: 2, tokenBudget: 2 } })
  await until(() => capped.managed.goals.snapshot?.reason === 'tokens' && idle(capped.managed), 'child budget refusal')
  assert.equal(childCalls, 0)
  assert.equal(capped.managed.goals.snapshot.tokens, 2)
  assert.equal(capped.managed.goals.snapshot.billing.subagentTokens, 0)
  console.log('PASS goal-accounting: primary spend checks the shared cap before child provider admission')

  // Reopening a previous profile must neither erase fees nor attribute them to a chat model.
  const historical = await fixture()
  const goals = historical.managed.goals
  goals.host.available = () => false
  await call(historical, 'create', { objective: 'Retain previous fees', acceptance: 'Preserve the pool', limits: { maxAutoRuns: 3, tokenBudget: 7 } })
  const oldOwner = goals.billingOwner(), sessionId = historical.session.sessionId
  const hash = text => createHash('sha256').update(text).digest('hex')
  const directory = join(historical.userData, 'goals', 'charges', hash(oldOwner.ownerSessionId + '\0' + oldOwner.goalId))
  await mkdir(directory, { recursive: true })
  const oldRun = randomUUID(), sourceId = hash('jev\0' + sessionId + '\0' + oldRun), chargeId = hash(sourceId + '\0' + oldRun)
  const common = { version: 1, kind: 'jev', sessionId, runId: oldRun }
  await writeFile(join(directory, sourceId + '.source.json'), JSON.stringify({ ...common, id: sourceId, owner: oldOwner }))
  await writeFile(join(directory, chargeId + '.charge.json'), JSON.stringify({ ...common, id: chargeId, sourceId, entryId: oldRun, usage: usage(7) }))
  const storage = new historical.modules.GoalStorage(historical.userData, sessionId)
  storage.update(oldOwner.goalId, ledger => {
    ledger.tokens = 7
    ledger.independent = { sources: [sourceId], billed: [chargeId], subagentTokens: 0, jevTokens: 7, unresolved: [] }
  })
  for (let i = 0; i < 2; i++) {
    goals.restore('interrupted')
    assert.deepEqual(goals.snapshot.billing, { parentTokens: 0, subagentTokens: 0, unresolved: 0 })
    assert.equal(goals.snapshot.tokens, 7)
    assert.equal((await call(historical, 'resume')).code, 'quota')
  }

  const broken = await fixture()
  broken.managed.goals.host.available = () => false
  await call(broken, 'create', { objective: 'Keep provenance', acceptance: 'Missing charge evidence fails closed', limits: { maxAutoRuns: 2, tokenBudget: null } })
  const brokenOwner = broken.managed.goals.billingOwner()
  broken.app.goalAccounting.providerRequest(brokenOwner, broken.session.sessionId, 'vision').record({ usage: usage(5), stopReason: 'stop' })
  broken.managed.goals.syncAccounting()
  const charged = (await records(broken))[0], leaf = broken.manager.getLeafId()
  await unlink(charged.path)
  broken.managed.goals.restore('interrupted')
  assert.equal(broken.managed.goals.snapshot.tokens, 5)
  assert.equal(broken.managed.goals.snapshot.accountingAvailable, false)
  assert.equal(broken.managed.goals.snapshot.reason, 'storage')
  assert.equal((await call(broken, 'resume')).code, 'storage')
  assert.equal(broken.manager.getLeafId(), leaf, 'corrupt accounting cannot append a replacement zero ledger/branch fact')
  console.log('PASS goal-accounting: deleted charge receipt retains spent amount and refuses further execution')

  const late = await fixture()
  let started = false, release
  const gate = new Promise(resolve => { release = resolve })
  late.modules.setPlanFixtureStream(() => {
    started = true
    const response = { role: 'assistant', content: [text('Paid primary provider response after Stop.')], api: 'openai-completions',
      provider: 'fixture', model: 'fixture', timestamp: Date.now(), stopReason: 'stop', usage: usage(7) }
    return { async *[Symbol.asyncIterator]() { await gate; yield { type: 'done', message: response } }, result: async () => { await gate; return response } }
  })
  const lateSession = late.modules.SessionManager.create(late.project, join(late.temporary, 'sessions'))
  const managed = await late.app.buildSession(lateSession)
  await managed.lifecyclePromise
  await call(late, 'create', { objective: 'Retain stopped primary usage', acceptance: 'Record the provider response once',
    limits: { maxAutoRuns: 1, tokenBudget: 7 } }, managed)
  try {
    await until(() => started, 'primary request dispatched')
    late.app.abort()
  } finally { release() }
  await until(() => idle(managed), 'stopped primary request drained')
  assert.equal(managed.goals.snapshot.reason, 'stopped')
  assert.deepEqual(managed.goals.snapshot.billing, { parentTokens: 7, subagentTokens: 0, unresolved: 0 })
  assert.equal((await call(late, 'resume', {}, managed)).code, 'quota')
  late.app.goalAccounting.recover(managed.goals.billingOwner())
  managed.goals.syncAccounting()
  assert.equal(managed.goals.snapshot.tokens, 7)
  console.log('PASS goal-accounting: a known primary reply arriving after Stop retains one charge')
} finally { for (const f of fixtures.reverse()) await f.close() }
