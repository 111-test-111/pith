/** Real SDK turns, SQLite snapshots and atomic organization commits. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'
import { createPlanFixture, planRepoRoot } from './lib/plan-fixture.mjs'

const temporary = await mkdtemp(join(tmpdir(), 'pith-organize-'))
const backupDir = join(temporary, 'userData', 'backup')
const logDir = join(temporary, 'userData', 'logs')
const log = '# 整理摘要\n\n合并 1 条重复记录，补充 1 组检索别名。'
const read = 'memory_organize_read', stage = 'memory_organize_stage', finish = 'memory_organize_finish'
const call = (name, args, id = name) => [{ type: 'toolCall', id, name, arguments: args }]
const reply = [{ type: 'text', text: 'Done.' }]
const files = path => readdir(path).catch(error => { if (error.code === 'ENOENT') return []; throw error })

let fixture
let holdStage
try {
  await build({ entryPoints: [join(planRepoRoot, 'src/main/pi/memory/worker.ts')], outfile: join(temporary, 'memory-worker.mjs'), bundle: true, platform: 'node', format: 'esm' })
  fixture = await createPlanFixture({ temporaryRoot: temporary, keepFiles: true, extensionFactories: [pi => {
    pi.on('tool_result', async event => { if (event.toolName === stage) await holdStage?.() })
  }] })
  const { app, requests } = fixture
  await fixture.managed.lifecyclePromise
  const sessionPath = app.snapshot().sessionPath

  async function settled() {
    for (let i = 0; i < 500; i++) {
      const state = await app.memoryOrganization()
      if (!state.running) return state
      await delay(10)
    }
    assert.fail('The memory organizer did not settle')
  }
  function start(respond) {
    const before = requests.length
    fixture.setRespond((request, context) => respond(request - before, context))
    const accepted = app.organizeMemory('zh-CN')
    assert.equal(accepted.running, true)
    assert.deepEqual(app.organizeMemory('en'), accepted, 'a second click returns the same running job')
    return before
  }

  start(() => assert.fail('An empty library never calls a provider'))
  assert.equal((await settled()).error, 'empty')
  assert.deepEqual(await files(backupDir), [])

  const canonical = (await app.memorySave({ title: 'Routine (old)', body: 'Use pnpm test. Use pnpm test.', pinned: true })).value
  const source = { sessionId: 'fixture-source-session', sessionPath, entryId: 'fixture-source-entry' }
  const duplicate = (await app.memory.save({ title: 'Other routine', body: 'Use pnpm test after installation.', pinned: false }, undefined, source)).value
  for (let i = 0; i < 10; i++) assert.ok((await app.memorySave({ title: `Separate note ${i}`, body: `Distinct fixture ${i}.`, pinned: false })).ok)
  const rewrite = { id: canonical.id, title: 'Testing routine', body: '## Testing\n\n- Run `pnpm test` after installation.', aliases: ['test command', '测试命令'] }

  const before = start((round, context) => {
    if (round === 1) {
      const names = context.messages.flatMap(message => message.toolsAdded?.map(tool => tool.name) ?? [])
      assert.deepEqual([...new Set(names)].sort(), [finish, read, stage].sort(), 'only organization tools are declared')
      assert.equal(readdirSync(backupDir).filter(name => name.endsWith('.sqlite')).length, 1, 'the backup precedes the first request')
      return call(read, { offset: 0 }, 'first-page')
    }
    const get = id => context.messages.find(message => message.toolCallId === id)
    if (round === 2) {
      const first = JSON.parse(get('first-page').content[0].text)
      assert.equal(first.total, 12)
      assert.equal(first.nextOffset, 10)
      assert.ok(first.records.every(item => !('source' in item)))
      return call(finish, { log }, 'too-early')
    }
    if (round === 3) {
      assert.equal(get('too-early').isError, true)
      return call(read, { offset: 10 }, 'second-page')
    }
    if (round === 4) {
      const end = JSON.parse(get('second-page').content[0].text)
      assert.equal(end.records.length, 2)
      assert.equal(end.nextOffset, null)
      return call(stage, { updates: [rewrite], merges: [{ id: duplicate.id, into: canonical.id }] })
    }
    if (round === 5) return call(finish, { log })
    return reply
  })
  const succeeded = await settled()
  assert.equal(succeeded.error, null)
  assert.ok(succeeded.lastCompletedAt > 0)
  assert.equal(requests.length - before, 6, 'one agent session reaches its final response after its tool rounds')
  assert.equal(app.snapshot().sessionPath, sessionPath)
  assert.equal(app.snapshot().messages.length, 0, 'the main chat receives no organizer transcript')
  const listed = await app.memoryList({ query: '测试命令', offset: 0 })
  const updated = listed.records[0]
  assert.equal(updated.id, canonical.id)
  assert.equal(updated.title, rewrite.title)
  assert.equal(updated.body, rewrite.body)
  assert.deepEqual(updated.aliases, rewrite.aliases)
  assert.equal(updated.revision, canonical.revision + 1)
  assert.equal(updated.pinned, true)
  assert.deepEqual(updated.source, source, 'a surviving record can inherit the source of a duplicate')
  assert.equal(await app.memoryGet(duplicate), null)
  assert.equal((await app.memoryList({ query: '', offset: 0 })).total, 11)

  const originalBackup = (await files(backupDir))[0]
  assert.match(originalBackup, /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.sqlite$/u)
  const expectedLog = originalBackup.replace(/\.sqlite$/u, '.md')
  assert.deepEqual(await files(logDir), [expectedLog])
  assert.equal(await readFile(join(logDir, expectedLog), 'utf8'), `${log}\n`)
  const backup = new DatabaseSync(join(backupDir, originalBackup), { readOnly: true })
  try {
    assert.equal(backup.prepare('SELECT count(*) n FROM memories').get().n, 12)
    assert.equal(backup.prepare('SELECT body FROM memories WHERE id = ?').get(canonical.id).body, canonical.body)
  } finally { backup.close() }

  const usageDir = join(temporary, 'agent', 'sessions', '--pith-memory-usage--')
  const [usageFile] = await files(usageDir)
  const usage = (await readFile(join(usageDir, usageFile), 'utf8')).trim().split('\n').map(JSON.parse)
  assert.equal(usage.filter(entry => entry.type === 'usage').length, 6)
  assert.ok(!usage.some(entry => entry.type === 'message'))

  const followup = { ...rewrite, title: 'Reorganized once more' }
  const response = round => {
    if (round === 1) return call(read, { offset: 0 }, 'again-first')
    if (round === 2) return call(read, { offset: 10 }, 'again-last')
    if (round === 3) return call(stage, { updates: [followup] })
    if (round === 4) return call(finish, { log })
    return reply
  }
  let reached, release
  const staged = new Promise(resolve => { reached = resolve })
  const staging = new Promise(resolve => { release = resolve })
  holdStage = () => { reached(); return staging }
  await delay(2)
  start(response)
  await Promise.race([staged, settled().then(state => assert.fail(JSON.stringify(state)))])
  assert.equal((await app.memoryGet(updated)).title, rewrite.title, 'a staged proposal has no visible effects')
  const manual = (await app.memorySave({ title: 'Manual edit', body: updated.body, pinned: true, expected: updated })).value
  release()
  const conflicted = await settled()
  holdStage = undefined
  assert.equal(conflicted.error, 'conflict')
  assert.equal(conflicted.lastCompletedAt, succeeded.lastCompletedAt)
  assert.equal((await app.memoryGet(manual)).title, manual.title)
  assert.equal((await files(backupDir)).length, 2)
  assert.deepEqual(await files(logDir), [expectedLog])

  const priorLogs = join(temporary, 'prior-logs')
  await rename(logDir, priorLogs)
  await writeFile(logDir, 'Blocks the log directory')
  await delay(2)
  start(response)
  assert.equal((await settled()).error, 'saveFailed')
  assert.equal((await app.memoryGet(manual)).title, manual.title, 'a log write failure rolls back the library and index')
  await rm(logDir)
  await rename(priorLogs, logDir)

  await delay(2)
  start(() => reply)
  assert.equal((await settled()).error, 'incomplete')
  assert.deepEqual(await files(logDir), [expectedLog])

  const beforeReview = await app.memoryList({ query: '', offset: 0 })
  const reviewLog = '已检查全部记忆，内容有序，无需修改。'
  await delay(2)
  start(round => {
    if (round === 1) return call(read, { offset: 0 }, 'review-first')
    if (round === 2) return call(read, { offset: 10 }, 'review-last')
    if (round === 3) return call(finish, { log: reviewLog })
    return reply
  })
  const reviewed = await settled()
  assert.equal(reviewed.error, null, 'a completed review succeeds without staged edits')
  assert.ok(reviewed.lastCompletedAt > succeeded.lastCompletedAt)
  assert.deepEqual(await app.memoryList({ query: '', offset: 0 }), beforeReview)
  const reviewLogs = (await files(logDir)).filter(name => name !== expectedLog)
  assert.equal(reviewLogs.length, 1)
  assert.equal(await readFile(join(logDir, reviewLogs[0]), 'utf8'), `${reviewLog}\n`)
  assert.ok((await files(backupDir)).includes(reviewLogs[0].replace(/\.md$/u, '.sqlite')))

  await app.dispose()
  fixture = await createPlanFixture({ temporaryRoot: temporary, keepFiles: true, reuseBundle: true, sessionPath })
  const reopened = await fixture.app.memoryOrganization()
  assert.equal(reopened.lastCompletedAt, reviewed.lastCompletedAt)
  assert.equal(reopened.running, false)
  assert.equal((await fixture.app.memoryGet(manual)).title, manual.title)
  console.log('ok: paged SDK organization, backup before first request, model log, usage-only accounting, conflict, rollback, no-edit success and reopen')
} finally {
  await fixture?.close()
  await rm(temporary, { recursive: true, force: true })
}
