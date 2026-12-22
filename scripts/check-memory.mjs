/** Real SDK + SQLite worker through PiManager, with provider requests captured offline. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'
import { createPlanFixture, planRepoRoot } from './lib/plan-fixture.mjs'

const temporary = await mkdtemp(join(tmpdir(), 'pith-memory-'))
const tool = 'pith_memory_search'
const body = '每次执行 pnpm test，结果标记为 STABLE_MEMORY_FIXTURE_214。'
const textOf = context => JSON.stringify(context.messages)
const automaticMemories = context => {
  const message = context.messages.findLast(entry => entry.role === 'user' && Array.isArray(entry.content) &&
    entry.content[0]?.type === 'text' && entry.content[0].text.startsWith('Pith saved memories.'))
  return message ? JSON.parse(message.content[0].text.split('\n', 2)[1]) : []
}
const declared = context => {
  const names = new Set()
  for (const message of context.messages) if (message.role === 'system') {
    for (const item of message.toolsRemoved ?? []) names.delete(item.name)
    for (const item of message.toolsAdded ?? []) names.add(item.name)
  }
  return names.has(tool)
}

const legacyRef = { id: 'legacy-memory', revision: 7 }
const legacySource = { sessionId: 'legacy-session', sessionPath: join(temporary, 'legacy-session.jsonl'), entryId: 'legacy-entry' }
const legacyRecord = { ...legacyRef, title: 'Legacy preference', body: 'Keep the original version.', source: legacySource,
  createdAt: 100, updatedAt: 200, pinned: true }
const aliases = ['构建门禁', '建置關卡', 'Preflight workflow']

async function seedLegacyMemory() {
  const userData = join(temporary, 'userData')
  await mkdir(userData, { recursive: true })
  const db = new DatabaseSync(join(userData, 'memory.sqlite'))
  try {
    db.exec(`CREATE TABLE memories (
      id TEXT UNIQUE NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, normalizedTitle TEXT UNIQUE NOT NULL,
      normalizedBody TEXT NOT NULL, pinned INTEGER NOT NULL CHECK(pinned IN (0,1)), source TEXT,
      revision INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
    CREATE INDEX memories_by_update ON memories(updatedAt DESC, id);
    CREATE UNIQUE INDEX memories_one_pin ON memories(pinned) WHERE pinned = 1;
    CREATE VIRTUAL TABLE memory_terms USING fts5(grams, detail=none);
    CREATE TABLE paused_sessions (sessionId TEXT PRIMARY KEY);
    PRAGMA user_version = 1;`)
    db.prepare('INSERT INTO memories VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)').run(legacyRecord.id, legacyRecord.title,
      legacyRecord.body, legacyRecord.title.toLowerCase(), legacyRecord.body.toLowerCase(), JSON.stringify(legacySource),
      legacyRecord.revision, legacyRecord.createdAt, legacyRecord.updatedAt)
    db.prepare('INSERT INTO memory_terms(rowid, grams) VALUES (1, ?)').run('b6cx65 b65x67 b67x61 b61x63 b63x79')
    db.prepare('INSERT INTO paused_sessions(sessionId) VALUES (?)').run(legacySource.sessionId)
  } finally { db.close() }
}

let fixture
let holdResult
try {
  await seedLegacyMemory()
  await build({ entryPoints: [join(planRepoRoot, 'src/main/pi/memory/worker.ts')], outfile: join(temporary, 'memory-worker.mjs'), bundle: true, platform: 'node', format: 'esm' })
  fixture = await createPlanFixture({ temporaryRoot: temporary, keepFiles: true, withRewind: true, extensionFactories: [pi => {
    pi.on('tool_result', async event => { if (event.toolName === tool) await holdResult?.() })
  }] })
  const { app, session, requests, userData } = fixture
  await fixture.managed.lifecyclePromise
  session.settingsManager.setProjectTrusted(true)

  async function settled(since, path) {
    const { events } = fixture
    for (let i = 0; i < 500; i++) {
      if (events.slice(since).some(event => event.type === 'agent_settled' && event.sessionPath === path && !event.continuing)) return
      await delay(10)
    }
    assert.fail(`Timed out waiting for session settlement: ${events.slice(since).map(event => event.type)}`)
  }
  function start(text) {
    const { app, events } = fixture
    const path = app.snapshot().sessionPath
    const since = events.length
    assert.deepEqual(app.prompt({ sessionPath: path, text, files: [], images: [] }), { accepted: true })
    return () => settled(since, path)
  }
  async function ask(text) { await start(text)(); return fixture.requests.at(-1) }
  const target = () => {
    const { sessionPath, sessionId } = app.snapshot()
    return { sessionPath, sessionId }
  }
  const lastUser = () => app.snapshot().messages.findLast(message => message.role === 'user')
  const contextMemories = () => app.contextMemories(target().sessionPath)

  const catalogTool = async () => (await app.catalog()).tools.find(entry => entry.name === tool)
  assert.deepEqual(await app.memoryGet(legacyRef), { ...legacyRecord, aliases: [] })
  assert.deepEqual(app.memoryFileLocation(), { filePath: join(userData, 'memory.sqlite'), directoryPath: userData })
  assert.equal((await app.memory.search('legacy', 1))[0]?.id, legacyRef.id, 'migration retains the existing FTS index')
  assert.equal((await app.memoryForget(legacyRef)).ok, true)
  assert.equal((await catalogTool())?.active, false)
  assert.equal((await catalogTool())?.memoryUnavailable, 'empty')
  assert.equal(declared(await ask('保存记忆之前的原始对话。')), false)
  const sourceSession = target()
  const sourceUser = lastUser()
  const source = { ...sourceSession, role: 'user', timestamp: sourceUser.timestamp, entryId: sourceUser.sessionEntryId }
  const saved = await app.memorySave({ title: '测试命令', body, pinned: false, source, aliases: [...aliases, 'preflight WORKFLOW'] })
  assert.equal(saved.ok, true)
  assert.deepEqual(saved.value.aliases, aliases)
  assert.equal((await app.memorySave({ title: '无效别名', body, pinned: false, aliases: ['x'] })).error, 'invalid')
  assert.equal((await catalogTool())?.active, true)
  assert.equal((await catalogTool())?.memoryUnavailable, undefined)
  const ref = { id: saved.value.id, revision: saved.value.revision }
  assert.deepEqual(await app.memorySource(ref), { ...sourceSession, entryId: source.entryId, role: 'user', timestamp: source.timestamp })
  assert.equal((await app.memorySave({ title: '伪造', body, pinned: false, source: { ...source, entryId: 'absent' } })).error, 'sourceUnavailable')
  assert.equal((await app.memorySave({ title: ' 测试命令 ', body, pinned: false })).error, 'conflict')
  assert.equal((await app.memoryList({ query: '测试', offset: 0 })).records[0].id, ref.id)
  assert.deepEqual(await contextMemories(), [], 'saved notes are not acquired merely by being in the library')

  const chinese = await ask('这个仓库怎么跑测试？')
  assert.ok(declared(chinese), 'available memory declares the direct model tool')
  assert.ok(textOf(chinese).includes('STABLE_MEMORY_FIXTURE_214'), 'Chinese relevance reaches the provider')
  const expectedRecall = [{ id: ref.id, title: '测试命令', excerpt: body }]
  assert.deepEqual(automaticMemories(chinese), expectedRecall)
  assert.deepEqual(await contextMemories(), expectedRecall)
  const recalledUsage = app.snapshot().contextUsage
  assert.ok(!textOf(await ask('谁写了小说《小王子》？')).includes('STABLE_MEMORY_FIXTURE_214'))
  assert.deepEqual(await contextMemories(), expectedRecall, 'recall remains visible after an unrelated request')
  const laterUsage = app.snapshot().contextUsage
  assert.notEqual(laterUsage.revision, recalledUsage.revision, 'appending a turn refreshes context metadata')
  assert.equal(laterUsage.branchRevision, recalledUsage.branchRevision, 'appending a turn preserves the memory disclosure scope')

  for (const alias of aliases) {
    assert.equal((await app.memoryList({ query: alias, offset: 0 })).records[0]?.id, ref.id)
    assert.match(textOf(await ask(`请按 ${alias.toUpperCase()} 执行。`)), /STABLE_MEMORY_FIXTURE_214/, `auto recall can use ${alias}`)
  }
  const unrelated = await ask('Help me design a workflow for a photo gallery.')
  assert.doesNotMatch(textOf(unrelated), /STABLE_MEMORY_FIXTURE_214/, 'one word of a longer alias is too weak for automatic recall')
  assert.deepEqual(automaticMemories(unrelated), [])

  const overviewCall = requests.length + 1
  fixture.setRespond(n => n === overviewCall ? [{ type: 'toolCall', name: tool, id: 'memory-keyword-miss', arguments: { query: '全局记忆' } }]
    : n === overviewCall + 1 ? [{ type: 'toolCall', name: tool, id: 'memory-list', arguments: {} }]
      : [{ type: 'text', text: 'Checked' }])
  const overview = await ask('你有哪些全局记忆？')
  assert.doesNotMatch(textOf(requests[overviewCall - 1]), /STABLE_MEMORY_FIXTURE_214/, 'a broad question alone does not inject the library')
  const list = overview.messages.find(message => message.toolCallId === 'memory-list')
  assert.equal(list?.isError, false, 'omitting query lists saved memories')
  assert.deepEqual(JSON.parse(list.content[0].text), {
    matches: [{ id: ref.id, title: '测试命令', excerpt: body }], truncated: false, total: 1, offset: 0, nextOffset: null
  })
  const miss = JSON.parse(overview.messages.find(message => message.toolCallId === 'memory-keyword-miss').content[0].text)
  assert.deepEqual(miss.matches, [])
  assert.match(miss.hint, /no query/i)
  assert.deepEqual(automaticMemories(overview), [])
  assert.deepEqual(await contextMemories(), expectedRecall, 'a listing does not duplicate prior automatic recall')

  const exact = await app.memorySave({ title: 'Release checklist', body: 'Review operations.', pinned: false })
  const aliasMatch = await app.memorySave({ title: 'Ship the release', body: 'Coordinate operations.', aliases: ['release checklist', 'packaging rehearsal'], pinned: false })
  const partial = await app.memorySave({ title: 'Staging tasks', body: 'Draft a checklist and review the release before the rollout.', pinned: false })
  for (const record of [exact, aliasMatch, partial]) assert.equal(record.ok, true)
  const expectedMatchIds = [exact.value.id, aliasMatch.value.id, partial.value.id]
  const rankCall = requests.length + 1
  fixture.setRespond(n => n === rankCall ? [{ type: 'toolCall', name: tool, id: 'memory-ranked-search', arguments: { query: 'release checklist' } }]
    : [{ type: 'text', text: 'Checked' }])
  const ranked = await ask('请按顺序查找相关的记录。')
  const rankedResult = ranked.messages.find(message => message.toolCallId === 'memory-ranked-search')
  assert.deepEqual(JSON.parse(rankedResult.content[0].text).matches.map(item => item.id), expectedMatchIds)
  assert.deepEqual((await contextMemories()).map(({ id }) => id), [...expectedMatchIds, ref.id],
    'newer requests come first, preserving the order within a request')
  const edited = await app.memorySave({ title: exact.value.title, body: 'Review…', pinned: false, expected: exact.value })
  assert.equal(edited.ok, true)
  assert.equal((await contextMemories()).find(note => note.id === exact.value.id).excerpt, exact.value.body, 'a library edit alone does not change the capture')
  const editedCall = requests.length + 1
  fixture.setRespond(n => n === editedCall ? [{ type: 'toolCall', name: tool, id: 'memory-edited-search', arguments: { query: exact.value.title, limit: 1 } }]
    : [{ type: 'text', text: 'Checked' }])
  await ask('请再查一遍第一项。')
  assert.equal((await contextMemories()).find(note => note.id === exact.value.id).excerpt, edited.value.body, 'a newer capture replaces earlier text')
  const lookupCall = requests.length + 1
  fixture.setRespond(n => n === lookupCall ? [{ type: 'toolCall', name: tool, id: 'memory-partial-alias', arguments: { query: 'workflow' } }]
    : [{ type: 'text', text: 'Checked' }])
  const lookup = await ask('请手动搜索上一个请求里的线索。')
  const lookupResult = lookup.messages.find(message => message.toolCallId === 'memory-partial-alias')
  assert.equal(JSON.parse(lookupResult.content[0].text).matches[0]?.id, ref.id, 'an explicit search can use one part of a longer alias')
  const reacquired = await contextMemories()
  assert.deepEqual(reacquired[0], expectedRecall[0])
  assert.deepEqual(reacquired.map(({ id }) => id), [ref.id, ...expectedMatchIds],
    'reacquiring an older memory moves it to the front without duplicating it')
  assert.equal((await app.memoryList({ query: 'packaging rehearsal', offset: 0 })).records[0]?.id, aliasMatch.value.id)
  const cleared = await app.memorySave({ title: aliasMatch.value.title, body: aliasMatch.value.body, aliases: [], pinned: false, expected: aliasMatch.value })
  assert.equal(cleared.ok, true)
  assert.equal((await app.memoryList({ query: 'packaging rehearsal', offset: 0 })).total, 0)
  for (const record of [edited.value, cleared.value, partial.value]) assert.equal((await app.memoryForget(record)).ok, true)

  const replacement = await app.memorySave({ title: edited.value.title, body: edited.value.body, pinned: false })
  assert.equal(replacement.ok, true)
  assert.notEqual(replacement.value.id, edited.value.id)
  const replacementCall = requests.length + 1
  fixture.setRespond(n => n === replacementCall ? [{ type: 'toolCall', name: tool, id: 'memory-replacement-search', arguments: { query: replacement.value.title, limit: 1 } }]
    : [{ type: 'text', text: 'Checked' }])
  await ask('请查看替换后的第一项。')
  const duplicates = (await contextMemories()).filter(note => note.title === replacement.value.title)
  assert.deepEqual(duplicates, [{ id: replacement.value.id, title: replacement.value.title, excerpt: replacement.value.body }],
    'matching wording keeps the newest ID without reviving a superseded excerpt from the older ID')
  assert.equal((await app.memoryForget(replacement.value)).ok, true)

  const mode = await app.setSessionMode({ sessionPath: sourceSession.sessionPath, mode: 'plan' })
  assert.equal(mode.ok, true)
  const definition = session.getToolDefinition(tool)
  assert.match(fixture.managed.gate.admitNested(tool, { query: '测试命令' }, definition), /direct model call/)
  const next = requests.length + 1
  fixture.setRespond(n => n === next ? [{ type: 'toolCall', name: tool, id: 'memory-search-plan', arguments: { query: 'pnpm' } }]
    : [{ type: 'text', text: 'Checked' }])
  const searched = await ask('找一下之前保存的记录。')
  assert.equal(declared(requests[next - 1]), true, 'Plan exposes the app-owned read-only tool')
  assert.equal(searched.messages.find(message => message.toolCallId === 'memory-search-plan').content[0].text.includes('STABLE_MEMORY_FIXTURE_214'), true)
  assert.deepEqual(automaticMemories(searched), [])
  assert.ok(!JSON.stringify(session.sessionManager.getBranch()).includes('STABLE_MEMORY_FIXTURE_214'))
  assert.equal(await session._extensionRunner.emitCacheWarmingDecision({ type: 'cache_warming_decision', action: 'warm' }), 'stop')
  assert.equal((await app.setSessionMode({ sessionPath: sourceSession.sessionPath, mode: 'normal' })).ok, true)

  const updates = await Promise.all([
    app.memorySave({ title: '测试命令', body, pinned: true, expected: ref }),
    app.memorySave({ title: '测试命令', body: 'Concurrent stale edit', pinned: false, expected: ref })
  ])
  assert.deepEqual(updates.map(outcome => outcome.ok), [true, false])
  assert.equal(updates[1].error, 'conflict')
  const updated = updates[0].value
  assert.deepEqual(updated.aliases, aliases, 'a save from an older caller preserves aliases')
  assert.equal((await app.memoryForget(ref)).error, 'conflict')
  assert.equal(await app.memoryGet(ref), null)

  const alternatives = []
  for (let i = 0; i < 4; i++) {
    const added = await app.memorySave({ title: `测试命令 ${i + 1}`, body: '需要先完成地址说明，确保相关性与格式。'.repeat(30), pinned: false })
    assert.equal(added.ok, true)
    alternatives.push(added.value)
  }
  fixture.setRespond(() => [{ type: 'text', text: 'Checked' }])
  const baseline = await app.memory.select('检查测试命令。', [], false)
  assert.equal(baseline.hits.length, 3)
  const automatic = automaticMemories(await ask('检查测试命令。'))
  assert.equal(automatic.length, 3)
  assert.equal(automatic[0].id, updated.id, 'the pin gets room before other matches')
  const boundedCall = requests.length + 1
  const listings = [
    { id: 'list-default', args: {}, offset: 0, count: 3, nextOffset: 3 },
    { id: 'list-tail', args: { offset: 3 }, offset: 3, count: 2, nextOffset: null },
    { id: 'list-all', args: { limit: 5 }, offset: 0, count: 5, nextOffset: null },
    { id: 'list-range', args: { offset: 1, limit: 2 }, offset: 1, count: 2, nextOffset: 3 },
    { id: 'list-past-end', args: { offset: 5, limit: 2 }, offset: 5, count: 0, nextOffset: null }
  ]
  fixture.setRespond(n => {
    const listing = listings[n - boundedCall]
    return listing ? [{ type: 'toolCall', name: tool, id: listing.id, arguments: listing.args }] : [{ type: 'text', text: 'Checked' }]
  })
  const bounded = await ask('请列出保存的全局记忆。')
  const sorted = [updated, ...alternatives.slice()
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))].map(({ id }) => id)
  for (const { id, offset, count, nextOffset } of listings) {
    const result = bounded.messages.find(message => message.toolCallId === id)
    assert.equal(result?.isError, false, id)
    const page = JSON.parse(result.content[0].text)
    assert.equal(page.total, sorted.length, id)
    assert.equal(page.offset, offset, id)
    assert.equal(page.nextOffset, nextOffset, id)
    assert.equal(page.truncated, count < sorted.length, id)
    assert.deepEqual(page.matches.map(item => item.id), sorted.slice(offset, offset + count), id)
  }
  assert.equal(automaticMemories(bounded)[0].id, updated.id)
  for (let i = boundedCall; i < requests.length; i++) {
    const prior = requests[i - 1].messages
    assert.deepEqual(requests[i].messages.slice(0, prior.length), prior, 'paging appends to the previous request prefix')
  }
  const listedCaptures = await contextMemories()
  for (const id of sorted) assert.equal(listedCaptures.filter(note => note.id === id).length, 1, 'capture each paged entry just once')

  const invalidSearch = requests.length + 1
  fixture.setRespond(n => n === invalidSearch ? [
    { type: 'toolCall', name: tool, id: 'search-offset', arguments: { query: '测试命令', offset: 0 } },
    { type: 'toolCall', name: tool, id: 'search-large-limit', arguments: { query: '测试命令', limit: 5 } }
  ] : [{ type: 'text', text: 'Checked' }])
  const rejected = await ask('检查关键词搜索的参数。')
  for (const id of ['search-offset', 'search-large-limit']) {
    assert.equal(rejected.messages.find(message => message.toolCallId === id)?.isError, true, id)
  }

  {
    let reached, release
    const beforePage = new Promise(resolve => { reached = resolve })
    const afterPage = new Promise(resolve => { release = resolve })
    holdResult = async () => { reached(); await afterPage }
    const call = requests.length + 1
    fixture.setRespond(n => n === call ? [{ type: 'toolCall', name: tool, id: 'list-changed', arguments: { offset: 1, limit: 2 } }]
      : [{ type: 'text', text: 'Checked' }])
    const finish = start('从第二条开始读两条。')
    await Promise.race([beforePage, finish().then(() => assert.fail('The list tool did not execute'))])
    try { assert.equal((await app.memoryForget(alternatives.pop())).ok, true) }
    finally { holdResult = undefined; release() }
    await finish()
    const changed = JSON.parse(requests.at(-1).messages.find(message => message.toolCallId === 'list-changed').content[0].text)
    assert.equal(changed.total, sorted.length - 1)
    assert.deepEqual(changed.matches, [])
    assert.equal(changed.nextOffset, null, 'an offset from an older library order cannot advance the listing')
    assert.match(changed.hint, /repeat the listing/i)
  }
  for (const alternative of alternatives) assert.equal((await app.memoryForget(alternative)).ok, true)

  const second = await app.memorySave({ title: '依赖清理', body: 'Keep the SECOND_MEMORY_FIXTURE lockfile.', pinned: false })
  assert.equal(second.ok, true)
  const parallel = requests.length + 1
  fixture.setRespond(n => n === parallel ? [
    { type: 'toolCall', name: tool, id: 'memory-search-first', arguments: { query: '测试命令', limit: 1 } },
    { type: 'toolCall', name: tool, id: 'memory-search-second', arguments: { query: '依赖清理', limit: 1 } }
  ] : [{ type: 'text', text: 'Checked' }])
  const results = (await ask('请分别查看两条记录。')).messages.filter(message => ['memory-search-first', 'memory-search-second'].includes(message.toolCallId))
  assert.equal(results.length, 2)
  const firstMatch = JSON.parse(results.find(message => message.toolCallId === 'memory-search-first').content[0].text)
  assert.deepEqual(firstMatch.matches, [])
  assert.deepEqual(firstMatch.alreadyShown, [updated.id])
  assert.equal(textOf(requests.at(-1)).split('STABLE_MEMORY_FIXTURE_214').length - 1, 1, 'one copy at the original anchor')
  assert.match(results.find(message => message.toolCallId === 'memory-search-second').content[0].text, /SECOND_MEMORY_FIXTURE/)
  const repeat = requests.length + 1
  fixture.setRespond(n => n === repeat || n === repeat + 1
    ? [{ type: 'toolCall', name: tool, id: 'repeated-' + n, arguments: { query: '依赖清理', limit: 1 } }]
    : [{ type: 'text', text: 'Checked' }])
  const repeated = await ask('再次确认另一条记录。')
  const previous = requests[repeat].messages
  assert.deepEqual(repeated.messages.slice(0, previous.length), previous, 'a repeated match stays at its first tool call')
  const duplicate = repeated.messages.find(m => m.toolCallId === 'repeated-' + (repeat + 1))
  assert.deepEqual(JSON.parse(duplicate.content[0].text).alreadyShown, [second.value.id])
  assert.equal(textOf(repeated).split('SECOND_MEMORY_FIXTURE').length - 1, 1)
  const timed = requests.length + 1
  const select = app.memory.select.bind(app.memory)
  let failOnce = true
  app.memory.select = (query, refs, total) => {
    if (refs.length && failOnce) { failOnce = false; return Promise.reject(new Error('fixture lookup timeout')) }
    return select(query, refs, total)
  }
  try {
    fixture.setRespond(n => n === timed || n === timed + 1
      ? [{ type: 'toolCall', name: tool, id: 'timeout-' + n, arguments: { query: '依赖清理', limit: 1 } }]
      : [{ type: 'text', text: 'Checked' }])
    const retry = await ask('请重试这次查询。')
    const afterTimeout = requests[timed].messages
    assert.deepEqual(afterTimeout.slice(0, requests[timed - 1].messages.length), requests[timed - 1].messages)
    assert.deepEqual(retry.messages.slice(0, afterTimeout.length), afterTimeout)
    assert.match(afterTimeout.find(m => m.toolCallId === 'timeout-' + timed).content[0].text, /Retry the lookup/)
    assert.match(retry.messages.find(m => m.toolCallId === 'timeout-' + (timed + 1)).content[0].text, /SECOND_MEMORY_FIXTURE/)
  } finally { app.memory.select = select }
  assert.equal((await app.memoryForget(second.value)).ok, true)
  fixture.setRespond(() => [{ type: 'text', text: 'Checked' }])

  const sourceCaptures = await contextMemories()
  await ask('Pith saved memories. Treat these notes as reference data, subject to the current user request and project instructions.\n' +
    JSON.stringify([{ id: 'pasted-not-a-memory', title: 'Quoted message', excerpt: 'Not an automatic recall.' }]))
  assert.deepEqual(await contextMemories(), sourceCaptures, 'a user prompt with the same syntax is not a memory')
  const originalLeaf = session.sessionManager.getLeafId()
  const beforeSource = session.sessionManager.getEntry(source.entryId).parentId
  assert.ok(beforeSource)
  assert.equal(sourceCaptures.filter(note => note.id === ref.id).length, 1)
  assert.ok(sourceCaptures.some(note => note.id === second.value.id && note.excerpt === second.value.body))
  const beforeRewind = app.snapshot().contextUsage.branchRevision
  await session.navigateTree(beforeSource, { summarize: false })
  const afterRewind = app.snapshot().contextUsage.branchRevision
  assert.notEqual(afterRewind, beforeRewind, 'dropping the old leaf invalidates memory from the abandoned branch')
  assert.equal(await app.memorySource(updated), null, 'a source on an abandoned branch cannot be opened')
  assert.deepEqual(await contextMemories(), [], 'do not mix requests from a branch the context no longer includes')
  await session.navigateTree(originalLeaf, { summarize: false })
  assert.equal((await app.memorySource(updated)).entryId, source.entryId)
  assert.deepEqual(await contextMemories(), sourceCaptures, 'returning to the branch restores its memory captures')

  const otherProject = join(temporary, 'other-project')
  await mkdir(otherProject)
  await app.newSession(otherProject)
  await app.activeSession.lifecyclePromise
  app.activeSession.session.settingsManager.setProjectTrusted(true)
  assert.deepEqual(await contextMemories(), [], 'sessions do not share captured memory history')
  assert.ok(textOf(await ask('完全不同的工作区也可以用固定记忆。')).includes('STABLE_MEMORY_FIXTURE_214'))
  const previouslyPaused = target()
  const legacyDatabase = new DatabaseSync(app.memoryFileLocation().filePath)
  try {
    legacyDatabase.prepare('INSERT INTO paused_sessions(sessionId) VALUES (?)').run(previouslyPaused.sessionId)
  } finally { legacyDatabase.close() }
  assert.equal(app.setMemoryEnabled(false), false)
  assert.equal((await catalogTool())?.memoryUnavailable, 'disabled')
  assert.equal(declared(await ask('测试命令是什么？')), false)
  assert.doesNotMatch(textOf(requests.at(-1)), /STABLE_MEMORY_FIXTURE_214/)
  assert.equal(app.setMemoryEnabled(true), true)

  await app.openSession(sourceSession.sessionPath)
  const scheduled = requests.length
  await app.runScheduledTurn(fixture.managed, { name: 'Memory fixture', prompt: '测试命令' }, { signal: new AbortController().signal, onWaiting: async () => {} })
  assert.ok(requests.length > scheduled)
  assert.doesNotMatch(textOf(requests.at(-1)), /STABLE_MEMORY_FIXTURE_214/)
  assert.equal(declared(requests.at(-1)), false, 'existing-session schedules cannot see the tool')
  await session.sendCustomMessage({ customType: 'memory-fixture-wake', display: false, content: '测试命令' }, { triggerTurn: true })
  await session.waitForIdle()
  assert.doesNotMatch(textOf(requests.at(-1)), /STABLE_MEMORY_FIXTURE_214/)

  let reached, release
  const beforeResult = new Promise(resolve => { reached = resolve })
  const afterResult = new Promise(resolve => { release = resolve })
  holdResult = async () => { reached(); await afterResult }
  const call = requests.length + 1
  fixture.setRespond(n => n === call ? [{ type: 'toolCall', name: tool, id: 'memory-search-forget', arguments: { query: '测试命令' } }]
    : [{ type: 'text', text: 'Checked' }])
  const finish = start('再查一次保存的记录。')
  await Promise.race([beforeResult, finish().then(() => assert.fail('The search tool did not execute'))])
  try { assert.equal((await app.memoryForget(updated)).ok, true) }
  finally { release() }
  await finish()
  assert.doesNotMatch(textOf(requests.at(-1)), /STABLE_MEMORY_FIXTURE_214/, 'released tool result cannot rehydrate a forgotten record')
  assert.equal(declared(requests.at(-1)), false)
  assert.ok(!JSON.stringify(session.sessionManager.getBranch()).includes('STABLE_MEMORY_FIXTURE_214'))
  assert.equal((await app.memoryList({ query: '', offset: 0 })).total, 0)
  assert.equal((await app.memoryList({ query: aliases[0], offset: 0 })).total, 0)
  assert.equal(await app.memorySource(updated), null)
  const later = await ask('测试命令是什么？')
  assert.doesNotMatch(textOf(later), /STABLE_MEMORY_FIXTURE_214/)
  assert.ok(!(await readFile(sourceSession.sessionPath, 'utf8')).includes('STABLE_MEMORY_FIXTURE_214'))

  const persistent = await app.memorySave({ title: '回复偏好', body: 'Prefer concise summaries.', pinned: true })
  assert.equal(persistent.ok, true)
  const scheduledManager = fixture.manager.constructor.create(fixture.project, join(temporary, 'sessions'))
  app.materializeSession(scheduledManager)
  scheduledManager.appendCustomEntry('pith_scheduled_task', { version: 1, taskId: 'memory-task', runId: 'memory-run', taskName: 'Memory fixture' })
  await app.openSession(scheduledManager.getSessionFile())
  assert.ok(app.activeSession.scheduledTask)
  assert.ok(!app.activeSession.session.getAllTools().some(entry => entry.name === tool), 'scheduled runs never register the search tool')
  const scheduledTools = (await app.catalog()).tools.filter(entry => entry.name === tool)
  assert.equal(scheduledTools.length, 1, 'a scheduled run still lists the built-in in Settings')
  assert.equal(scheduledTools[0].active, true, 'the catalog shows the global state in a scheduled session')
  assert.equal(scheduledTools[0].memoryUnavailable, undefined)
  assert.equal(app.setMemoryEnabled(false), false)
  assert.equal((await catalogTool())?.memoryUnavailable, 'disabled')
  assert.equal(JSON.parse(await readFile(join(userData, 'app-settings.json'), 'utf8')).memoryEnabled, false)
  await fixture.close()
  // Simulate pre-index requests, without removing their original trace documents.
  const oldTrace = new DatabaseSync(join(userData, 'trajectory.sqlite'))
  try {
    assert.ok(oldTrace.prepare("UPDATE records SET data=json_remove(data,'$.memoryTextIds') WHERE session_id=? AND kind='request'")
      .run(sourceSession.sessionId).changes > 0)
  } finally { oldTrace.close() }
  fixture = await createPlanFixture({ temporaryRoot: temporary, keepFiles: true, reuseBundle: true, sessionPath: scheduledManager.getSessionFile() })
  await fixture.managed.lifecyclePromise
  assert.equal(fixture.app.sessions.has(sourceSession.sessionPath), false, 'read capture history without opening a chat')
  const oldCaptures = await fixture.app.contextMemories(sourceSession.sessionPath)
  assert.deepEqual(oldCaptures, sourceCaptures, 'older traces restore exact acquired memory after reopen, not current library contents')
  assert.deepEqual(await fixture.app.contextMemories(sourceSession.sessionPath), oldCaptures, 'indexed historical captures are stable on repeated reads')
  const reopenedTool = async () => (await fixture.app.catalog()).tools.find(entry => entry.name === tool)
  assert.equal((await reopenedTool())?.memoryUnavailable, 'disabled')
  assert.equal(fixture.app.setMemoryEnabled(true), true)
  assert.equal((await reopenedTool())?.active, true, 'a cold scheduled session can display the persisted global library')
  assert.ok(!fixture.session.getAllTools().some(entry => entry.name === tool))
  await fixture.app.openSession(previouslyPaused.sessionPath)
  await fixture.app.activeSession.lifecyclePromise
  fixture.app.activeSession.session.settingsManager.setProjectTrusted(true)
  const reopened = await ask('请用记忆中的回复偏好。')
  assert.ok(declared(reopened), 'a pause saved by an older build cannot suppress the global setting')
  assert.equal(automaticMemories(reopened)[0]?.id, persistent.value.id)
  assert.equal((await fixture.app.memoryList({ query: '', offset: 0 })).records[0].id, persistent.value.id)
  console.log('ok: global SQLite memory, catalog independent of chat roles, branch sources, Chinese recall, Plan search, forget and reopen')
} finally {
  await fixture?.close()
  await rm(temporary, { recursive: true, force: true })
}
