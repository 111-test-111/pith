import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'

const temporary = await realpath(await mkdtemp(join(tmpdir(), 'pith-rooms-')))
const require = createRequire(import.meta.url)
let service
const calls = []
const events = []
const clearedContexts = []
let automatic
const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value }
const error = (result, code) => assert.deepEqual(result, { ok: false, code })
const reply = (text, mentions = []) => ({ kind: 'reply', text, mentions, replyTo: null, evidence: [] })
async function until(predicate) {
  for (let n = 0; n < 300; n++) {
    if (predicate()) return
    await delay(10)
  }
  assert.fail('A room state did not settle')
}

try {
  const bundle = join(temporary, 'rooms.cjs')
  await build({ stdin: { contents: "export { RoomService } from './src/main/pi/rooms/service'", resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
    bundle: true, platform: 'node', format: 'cjs', outfile: bundle })
  const { RoomService } = require(bundle)
  const runner = {
    run(input, signal, activity, progress) {
      const deferred = Promise.withResolvers()
      calls.push({ input, signal, activity, progress, done: deferred.resolve })
      return automatic ? Promise.resolve(automatic(input)) : deferred.promise
    },
    clearContext(roomId) { clearedContexts.push(roomId) },
    async deleteRoomData(roomId) { this.clearContext(roomId) },
    async dispose() { for (const call of calls) call.done({ kind: 'pass' }) }
  }
  const open = () => new RoomService({ directory: join(temporary, 'db'), runner, timeout: () => 5000, defaultModel: () => null, locale: 'zh-CN',
    emit: event => events.push(event) })
  service = open()
  assert.throws(open, 'a competing app process must not claim the same room store')
  assert.deepEqual(service.catalog().template, { text: '', revision: 0 })
  const coordinator = service.catalog().bots.find(bot => bot.presetId === 'coordinator')
  assert.equal(coordinator.name, '统筹者')
  assert.match(coordinator.prompt, /stable ID in mentions/)
  assert.equal(value(service.installPreset({ presetId: 'coordinator' })).id, coordinator.id)
  value(service.setTemplate({ text: 'Shared persona', expectedRevision: 0 }))
  error(service.setTemplate({ text: 'Stale', expectedRevision: 0 }), 'conflict')
  const botInput = { description: 'Inspect the result', prompt: 'Own role', model: { providerId: 'fixture', id: 'default' }, thinkingLevel: 'low' }
  const review = value(service.saveBot({ ...botInput, name: 'Reviewer', handle: 'Reviewer' }))
  const test = value(service.saveBot({ ...botInput, name: 'Tester', handle: 'tester' }))
  error(service.saveBot({ ...botInput, name: 'Duplicate', handle: 'reviewer' }), 'handle-taken')
  error(service.installPreset({ presetId: 'not-a-role', name: 'Not a role', description: 'Ignored' }), 'invalid')
  const listing = { presetId: 'reviewer', name: 'Review specialist', description: '客户端旧版发送的描述' }
  const installed = value(service.installPreset(listing))
  assert.equal(installed.handle, 'reviewer-2')
  assert.equal(installed.namePresetId, 'reviewer')
  assert.match(installed.prompt, /compatibility and regressions/)
  assert.match(installed.description, /^Reviews code changes/)
  const personalized = value(service.saveBot({ ...installed, expectedRevision: installed.revision, prompt: 'Personalized review' }))
  assert.equal(personalized.presetId, listing.presetId)
  assert.equal(personalized.namePresetId, listing.presetId)
  assert.deepEqual(value(service.installPreset(listing)), personalized, 'one click does not overwrite an installed role')
  value(service.archiveBot({ id: installed.id, expectedRevision: personalized.revision }))
  assert.equal(value(service.installPreset(listing)).handle, 'reviewer-3')
  const room = value(service.saveRoom({ name: 'Primary', botIds: [review.id, test.id], projectPath: temporary }))
  const second = value(service.saveRoom({ name: 'Other', botIds: [review.id] }))
  const view = (id = room.id) => value(service.snapshot(id))
  let request = 0
  const send = (text, roomId = room.id, requestId = `request-${++request}`, replyTo) => value(service.send({ roomId, requestId, text, replyTo }))
  error(service.archiveBot({ id: review.id, expectedRevision: 1 }), 'in-use')
  const memberEdit = { roomId: room.id, memberId: review.id, expectedRevision: room.revision,
    model: { providerId: 'fixture', id: 'override' }, thinkingLevel: 'high' }
  assert.equal(value(service.saveMember(memberEdit)).model.id, 'override')
  assert.equal(view(second.id).members[0].model, null)
  error(service.saveMember(memberEdit), 'conflict')
  send('a@reviewer.net @reviewer.net\n\n`@reviewer` \\@tester [@reviewer](https://example.test)\n\n> @all\n\n```\n@tester\n```')
  assert.equal(view().runs.length, 0)

  const start = send('请 @all @reviewer 提供意见', room.id, 'duplicate')
  assert.equal(send(start.text, room.id, 'duplicate').id, start.id)
  error(service.send({ roomId: room.id, requestId: 'duplicate', text: 'Different' }), 'conflict')
  await until(() => calls.length === 2)
  assert.deepEqual(calls.map(call => call.input.bot.id), [review.id, test.id])
  assert.equal(calls[0].input.model.id, 'override')
  assert.equal(calls[0].input.thinkingLevel, 'high')
  assert.equal(calls[0].input.template.text, 'Shared persona')
  error(service.saveMember({ ...memberEdit, expectedRevision: view().room.revision }), 'busy')
  await delay(225)
  calls[0].activity({ phase: 'writing' })
  for (const phase of ['publishing', 'looking-up-members', 'reading-file']) calls[0].activity({ phase })
  await until(() => events.some(event => event.type === 'activity' && event.activity.phase === 'reading-file'))
  assert.deepEqual(events.filter(event => event.type === 'activity').map(event => event.activity.phase), ['writing', 'reading-file'])
  assert.equal(view().runs.find(run => run.memberId === review.id).activity.phase, 'reading-file')
  const command = { taskId: 'fixture-command', status: 'running', label: 'Verify fixture', background: true, startedAt: 1, outputChars: 4 }
  calls[0].activity({ phase: 'reading-file', commands: [command], codemodeDescription: 'Run a check', editTarget: 'fixture.ts' })
  await until(() => view().runs.find(run => run.memberId === review.id).activity.commands?.[0].outputChars === 4)
  calls[0].activity({ phase: 'reading-file', commands: [{ ...command, outputChars: 19 }], codemodeDescription: 'Run a check', editTarget: 'fixture.ts' })
  await until(() => view().runs.find(run => run.memberId === review.id).activity.commands?.[0].outputChars === 19)

  const beforeProgress = events.length
  calls[0].progress('  \n ')
  calls[0].progress('Checking @all directly. **Work in progress.**')
  const phase = view().messages.at(-1)
  assert.deepEqual(events.slice(beforeProgress), [{ type: 'room', roomId: room.id }], 'only committed text invalidates the room')
  assert.equal(phase.kind, 'progress')
  assert.equal(phase.author.id, review.id)
  assert.equal(phase.text, 'Checking @all directly. **Work in progress.**')
  assert.equal(phase.replyTo, null)
  assert.deepEqual(phase.mentionIds, [], 'a visible mention within progress does not become a dispatch')
  assert.equal(view().runs.length, 2, 'progress opens no new bot activations')

  const interruption = send('@reviewer 接着看这句', room.id, 'interjection', start.id)
  assert.equal(view().runs.filter(run => run.status === 'queued').length, 1)
  assert(calls[0].input.throughSeq < interruption.seq)
  value(service.stopMember({ roomId: room.id, memberId: review.id }))
  assert(calls[0].signal.aborted)
  assert(!calls[1].signal.aborted)
  assert.equal(view().runs.find(run => run.memberId === review.id && run.status === 'stopping').activity.commands[0].status, 'stopping')
  calls[0].progress('Late cancelled progress')
  calls[1].progress('Tester phase')
  assert.equal(view().messages.at(-1).text, 'Tester phase', 'progress is visible before the turn settles')
  calls[0].done(reply('Late cancelled text', [test.id]))
  calls[1].done(reply('Tester public result', [review.id]))
  await until(() => view().messages.some(m => m.text === 'Tester public result'))
  calls[1].progress('Late settled progress')
  assert.equal(calls.length, 2, 'a stopped bot is not reawakened by an already active peer')
  assert.deepEqual(view().messages.slice(-3).map(({ text, kind }) => ({ text, kind })), [
    { text: interruption.text, kind: undefined }, { text: 'Tester phase', kind: 'progress' },
    { text: 'Tester public result', kind: undefined }
  ])
  assert.equal(view().messages.some(m => m.text.startsWith('Late')), false)
  assert.deepEqual(view().stoppedMemberIds, [review.id])
  assert.equal(view().runs.filter(run => run.status === 'cancelled').length, 2)

  send('@reviewer 重新开始', room.id, undefined, phase.id)
  send('@reviewer Other room', second.id)
  await until(() => calls.length === 4)
  const own = calls.slice(2).find(call => call.input.roomId === room.id)
  const other = calls.slice(2).find(call => call.input.roomId === second.id)
  assert.equal(other.input.model.id, 'default')
  assert.equal(other.input.thinkingLevel, 'low')
  assert(!other.input.messages.some(message => message.id === start.id))
  assert.equal(own.input.replyTarget.id, phase.id, 'committed progress can be quoted')
  assert.equal(own.input.messages.find(message => message.kind === 'progress' && message.author.id === test.id).text, 'Tester phase')
  own.progress('Progress before Stop all')
  value(service.setPaused({ roomId: room.id, paused: true }))
  assert(own.signal.aborted)
  assert(!other.signal.aborted)
  own.progress('Late paused progress')
  send('@all passive during pause')
  own.done(reply('Cancelled on stop all'))
  other.done(reply('Other bot response'))
  await until(() => view(second.id).messages.length === 2)
  assert(view().messages.some(message => message.text === 'Progress before Stop all'))
  assert.equal(view().messages.some(message => message.text === 'Late paused progress'), false)
  assert.equal(view().messages.some(message => message.text === 'Cancelled on stop all'), false)
  assert.equal(calls.length, 4)
  value(service.setPaused({ roomId: room.id, paused: false }))

  automatic = input => reply('A bounded handoff', [input.bot.id === review.id ? test.id : review.id])
  send('@reviewer test bounded handoffs')
  await until(() => view().runs.filter(run => run.status === 'completed').length === 5)
  assert.equal(calls.length, 8, 'the automatic ping-pong stops at its depth bound')
  automatic = undefined
  send('@reviewer interrupted run')
  send('@reviewer interrupted queue')
  await until(() => calls.length === 9)
  await service.dispose()
  service = open()
  assert.equal(service.catalog().bots.filter(bot => bot.presetId === 'coordinator').length, 1)
  assert.equal(service.catalog().bots.find(bot => bot.presetId === 'coordinator').id, coordinator.id)
  assert.equal(view().runs.filter(run => run.status === 'interrupted').length, 2)
  assert.deepEqual(view().messages.find(message => message.id === phase.id), phase, 'stopped progress survives a reopen')
  await delay(20)
  assert.equal(calls.length, 9, 'reopening runs nothing')
  const retry = view().runs.find(run => run.status === 'interrupted')
  automatic = () => ({ kind: 'pass' })
  value(service.retry({ roomId: room.id, runId: retry.id }))
  error(service.retry({ roomId: room.id, runId: retry.id }), 'conflict')
  await until(() => calls.length === 10)
  for (let n = 0; n < 61; n++) send(`Archive page ${n}`)
  const page = view()
  assert.equal(page.messages.length, 60)
  assert(page.hasOlder)
  const older = value(service.snapshot(room.id, page.messages[0].seq))
  assert(older.messages.every(message => message.seq < page.messages[0].seq))
  assert.equal(older.messages.find(message => message.id === start.id)?.mentionIds.length, 2)
  const target = ({ id, revision }) => ({ id, expectedRevision: revision })
  const archived = () => value(service.listArchivedRooms())
  const otherSnapshot = view(second.id)
  assert.deepEqual(archived(), [])
  error(service.restoreRoom(target(second)), 'not-found')
  error(await service.deleteArchivedRoom(target(second)), 'not-found')
  value(service.archiveRoom(target(second)))
  error(service.snapshot(second.id), 'not-found')
  assert.deepEqual(service.catalog().rooms.map(item => item.id), [room.id])
  assert.deepEqual(archived(), [{ ...otherSnapshot.room, revision: second.revision + 1, updatedAt: archived()[0].updatedAt }])
  error(service.restoreRoom(target(second)), 'conflict')
  error(await service.deleteArchivedRoom(target(second)), 'conflict')

  automatic = undefined
  const phaseRoom = value(service.saveRoom({ name: 'Progress handoffs', botIds: [review.id, test.id, coordinator.id] }))
  const beforeHandoff = calls.length
  send('@reviewer Run the integration check', phaseRoom.id)
  await until(() => calls.length === beforeHandoff + 1)
  const source = calls.at(-1)
  source.progress('@all @reviewer `@tester` \\@tester [@tester](https://example.test)\n\n> @coordinator')
  assert.deepEqual(view(phaseRoom.id).messages.at(-1).mentionIds, [])
  assert.equal(view(phaseRoom.id).runs.length, 1)
  source.progress('@tester Please run the fixture.')
  const task = view(phaseRoom.id).messages.at(-1)
  assert.equal(task.kind, 'progress')
  assert.deepEqual(task.mentionIds, [test.id])
  assert.equal(view(phaseRoom.id).runs.length, 2, 'the phase and its queued handoff are visible atomically')
  source.progress('@tester I have prepared the fixture. @all')
  assert.deepEqual(view(phaseRoom.id).messages.at(-1).mentionIds, [], 'a progress handoff may notify each bot once per source turn')
  await until(() => calls.length === beforeHandoff + 2)
  const peer = calls.at(-1)
  assert.equal(peer.input.bot.id, test.id)
  assert.equal(peer.input.trigger.id, task.id, 'the receiving bot sees the phase as its task trigger')
  peer.done({ kind: 'pass' })
  source.done(reply('Result summary, with @coordinator left as plain text'))
  await until(() => view(phaseRoom.id).runs.every(run => run.status === 'completed'))
  assert.equal(calls.length, beforeHandoff + 2)

  const defaultName = value(service.installPreset({ presetId: 'qa' }))
  const legacyCustom = value(service.installPreset({ presetId: 'docs' }))
  const challenger = value(service.installPreset({ presetId: 'contrarian' }))
  const pinned = value(service.saveBot({ ...challenger, expectedRevision: challenger.revision, nameChanged: true }))
  assert.equal(pinned.namePresetId, null)
  automatic = () => reply('Recorded with the preset author name.')
  send('@coordinator Write a transcript entry', phaseRoom.id)
  await until(() => view(phaseRoom.id).messages.at(-1).author.id === coordinator.id)
  const historical = view(phaseRoom.id).messages.at(-1)
  assert.equal(historical.author.namePresetId, 'coordinator')
  await service.dispose()
  const oldData = new DatabaseSync(join(temporary, 'db', 'rooms.sqlite'))
  const writeBot = oldData.prepare('UPDATE bots SET data=? WHERE id=?')
  for (const { namePresetId, ...bot } of [defaultName, { ...legacyCustom, name: 'My documentation bot' }]) {
    writeBot.run(JSON.stringify(bot), bot.id)
  }
  oldData.prepare("UPDATE messages SET data=json_remove(data, '$.author.namePresetId') WHERE id=?").run(historical.id)
  oldData.prepare("UPDATE rooms SET data=json_remove(data, '$.historyAfterSeq', '$.contextAfterSeq') WHERE id IN (?,?)").run(phaseRoom.id, second.id)
  // Before archive management, archiving only flipped the archived flag.
  oldData.prepare("UPDATE rooms SET data=json_set(data, '$.revision', ?) WHERE id=?").run(second.revision, second.id)
  oldData.close()
  service = open()
  const reopened = service.catalog().bots
  assert.equal(reopened.find(bot => bot.id === defaultName.id).namePresetId, defaultName.presetId, 'older default names follow the interface')
  assert.equal(reopened.find(bot => bot.id === legacyCustom.id).namePresetId, null, 'older personalized names are preserved')
  assert.deepEqual(reopened.find(bot => bot.id === pinned.id), pinned, 'an explicit rename to a bundled label stays pinned after reopening')
  assert.equal(view(phaseRoom.id).messages.at(-1).author.namePresetId, 'coordinator', 'legacy transcript authors follow the interface')
  assert.equal(view(phaseRoom.id).historyAfterSeq, 0)
  assert.equal(view(phaseRoom.id).contextAfterSeq, 0)

  const clear = action => value(service.clear({ roomId: room.id, action }))
  error(service.clear({ roomId: room.id, action: 'unknown' }), 'invalid')
  automatic = undefined
  const beforeScreenClear = calls.length
  const kept = send('@reviewer Context before clearing the screen')
  await until(() => calls.length === beforeScreenClear + 1)
  const stillRunning = calls.at(-1)
  clear('history')
  assert.deepEqual(view().messages, [])
  assert.equal(view().hasOlder, false)
  assert.deepEqual(value(service.snapshot(room.id, kept.seq)).messages, [])
  assert.equal(view().historyAfterSeq, kept.seq)
  assert.equal(view().contextAfterSeq, 0)
  assert.deepEqual(clearedContexts, [])
  assert(!stillRunning.signal.aborted)
  stillRunning.done(reply('Fresh output after the screen was cleared'))
  await until(() => view().messages.length === 1)
  const visibleReply = view().messages[0]
  assert.equal(visibleReply.replyTo, kept.id)

  const beforeContextClear = calls.length
  const oldTurn = send('@all Continue with the retained context')
  await until(() => calls.length === beforeContextClear + 2)
  const oldCalls = calls.slice(beforeContextClear)
  for (const { input } of oldCalls) assert(input.messages.some(item => item.id === kept.id))
  send('@reviewer Cancel this queued run')
  send('@reviewer Independent room work', phaseRoom.id)
  await until(() => calls.length === beforeContextClear + 3)
  const independent = calls.at(-1)
  const beforeDivider = view().messages
  clear('context')
  const divider = view().messages.at(-1)
  assert.equal(divider.kind, 'context-cleared')
  assert.deepEqual(view().messages.slice(0, -1), beforeDivider)
  assert.equal(view().contextAfterSeq, divider.seq)
  assert.equal(view().historyAfterSeq, kept.seq)
  assert.deepEqual(clearedContexts, [room.id])
  assert.equal(view().runs.length, 2, 'only draining runs remain visible from the previous context')
  for (const call of oldCalls) {
    assert(call.signal.aborted)
    call.progress('Late progress from the old context')
    call.done(reply('Late reply from the old context', [review.id]))
  }
  assert(!independent.signal.aborted)
  independent.done({ kind: 'pass' })
  await until(() => !view().runs.length)
  assert.deepEqual(view().messages, [...beforeDivider, divider])
  error(service.retry({ roomId: room.id, runId: retry.id }), 'not-found')
  error(service.send({ roomId: room.id, requestId: 'stale-quote', text: '@reviewer Old quote', replyTo: oldTurn.id }), 'not-found')
  clear('context')
  assert.equal(view().messages.at(-1).id, divider.id, 'repeating a clear on the same boundary leaves one divider')

  await service.dispose()
  service = open()
  assert.deepEqual(view().messages, [...beforeDivider, divider])
  assert.deepEqual(value(service.snapshot(room.id, divider.seq)).messages, beforeDivider)
  automatic = () => ({ kind: 'pass' })
  const beforeFresh = calls.length
  const fresh = send('@all Start fresh')
  await until(() => calls.length === beforeFresh + 2 && view().runs.every(run => run.status === 'completed'))
  for (const { input } of calls.slice(beforeFresh)) {
    assert.deepEqual(input.messages.map(item => item.id), [fresh.id])
    assert.equal(input.replyTarget, null)
    assert.equal(input.contextAfterSeq, divider.seq)
  }

  const botSettings = service.catalog().bots
  const members = view().members
  value(service.stopMember({ roomId: room.id, memberId: review.id }))
  value(service.setPaused({ roomId: room.id, paused: true }))
  clear('reset')
  await service.dispose()
  service = open()
  const reset = view()
  assert.equal(reset.room.name, room.name)
  assert.equal(reset.room.projectPath, room.projectPath)
  assert.deepEqual(reset.members, members)
  assert.deepEqual(service.catalog().bots, botSettings)
  assert.deepEqual(reset.stoppedMemberIds, [])
  assert.equal(reset.paused, false)
  assert.deepEqual(reset.messages, [])
  assert.deepEqual(reset.runs, [])
  assert.equal(reset.hasOlder, false)
  const beforeResetTurn = calls.length
  const resetTurn = send('@all Start after reset')
  await until(() => calls.length === beforeResetTurn + 2)
  for (const { input } of calls.slice(beforeResetTurn)) assert.deepEqual(input.messages.map(item => item.id), [resetTurn.id])

  const beforeRestore = calls.length
  const catalogEvents = () => events.filter(event => event.type === 'catalog').length
  const beforeCatalog = catalogEvents()
  assert.equal(archived()[0].revision, second.revision)
  value(service.restoreRoom(target(archived()[0])))
  assert.equal(catalogEvents(), beforeCatalog + 1)
  assert.deepEqual(archived(), [])
  assert.deepEqual(view(second.id), { ...otherSnapshot, room: { ...otherSnapshot.room,
    revision: second.revision + 1, updatedAt: view(second.id).room.updatedAt } })
  error(service.archiveRoom(target(second)), 'conflict')
  error(await service.deleteArchivedRoom(target(view(second.id).room)), 'not-found')

  // A missing Bot cannot block recovery or cause a different Bot to inherit its seat.
  value(service.archiveRoom(target(phaseRoom)))
  value(service.archiveBot(target(coordinator)))
  const replacement = value(service.installPreset({ presetId: 'coordinator' }))
  assert.notEqual(replacement.id, coordinator.id)
  value(service.restoreRoom(target(archived()[0])))
  assert.deepEqual(view(phaseRoom.id).room.botIds, [review.id, test.id])
  assert.deepEqual(view(phaseRoom.id).messages.find(message => message.id === historical.id), historical)
  assert(!service.catalog().bots.some(bot => bot.id === coordinator.id))
  await delay(0)
  assert.equal(calls.length, beforeRestore, 'restore never replays prior messages or runs')

  automatic = undefined
  send('@reviewer In flight')
  send('@reviewer Still queued')
  await until(() => calls.length === beforeRestore + 1)
  const draining = calls.at(-1)
  const beforeArchive = view()
  value(service.archiveRoom(target(beforeArchive.room)))
  assert(draining.signal.aborted)
  const archivedTarget = target(archived()[0])
  error(await service.deleteArchivedRoom(archivedTarget), 'busy')
  error(service.restoreRoom(archivedTarget), 'busy')
  draining.progress('Late progress')
  draining.done(reply('Late reply', [test.id]))
  await delay(0)
  value(service.restoreRoom(archivedTarget))
  const restored = view()
  assert.deepEqual(restored.members, beforeArchive.members)
  assert.equal(restored.room.projectPath, temporary)
  assert.equal(restored.historyAfterSeq, beforeArchive.historyAfterSeq)
  assert.equal(restored.contextAfterSeq, beforeArchive.contextAfterSeq)
  assert.deepEqual(restored.messages, beforeArchive.messages)
  assert.equal(restored.runs.filter(run => run.status === 'cancelled').length, 2)
  await delay(0)
  assert.equal(calls.length, beforeRestore + 1)

  value(service.archiveRoom(target(restored.room)))
  error(await service.deleteArchivedRoom(archivedTarget), 'conflict')
  const toDelete = target(archived()[0])
  const beforeDelete = catalogEvents()
  const remaining = service.catalog()
  const db = new DatabaseSync(join(temporary, 'db', 'rooms.sqlite'))
  try {
    const counts = () => ['runs', 'messages', 'rooms'].map(table =>
      db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${table === 'rooms' ? 'id' : 'room_id'}=?`).get(room.id).n)
    const initial = counts()
    assert(initial.every(count => count > 0))
    db.exec("CREATE TRIGGER block_delete BEFORE DELETE ON rooms BEGIN SELECT RAISE(ABORT,'fixture'); END")
    const deleting = service.deleteArchivedRoom(toDelete)
    error(service.restoreRoom(toDelete), 'busy')
    error(await service.deleteArchivedRoom(toDelete), 'busy')
    error(await deleting, 'storage')
    assert.deepEqual(counts(), initial, 'failed deletion rolls back messages and runs')
    assert.equal(catalogEvents(), beforeDelete)
    db.exec('DROP TRIGGER block_delete')
    value(await service.deleteArchivedRoom(toDelete))
    assert.equal(catalogEvents(), beforeDelete + 1)
    assert.equal(clearedContexts.at(-1), room.id)
    assert.deepEqual(counts(), [0, 0, 0])
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  } finally { db.close() }
  await service.dispose()
  service = open()
  assert.deepEqual(archived(), [])
  assert.deepEqual(service.catalog(), remaining)
  assert.deepEqual(view(second.id).messages, otherSnapshot.messages)
  assert.deepEqual(view(second.id).runs, otherSnapshot.runs)
  error(service.restoreRoom(toDelete), 'not-found')
  error(await service.deleteArchivedRoom(toDelete), 'not-found')

  await service.dispose()
  const legacyDirectory = join(temporary, 'older-rooms')
  await mkdir(legacyDirectory)
  const legacy = new DatabaseSync(join(legacyDirectory, 'rooms.sqlite'))
  legacy.exec(`CREATE TABLE bots (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, data TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE runs (status TEXT NOT NULL);
    CREATE TABLE template (text TEXT NOT NULL, revision INTEGER NOT NULL);
    INSERT INTO template VALUES ('My existing template', 3);
    PRAGMA user_version=1;`)
  const original = { ...review, handle: 'coordinator', prompt: 'Existing private persona' }
  legacy.prepare('INSERT INTO bots(id,handle,data) VALUES(?,?,?)').run(original.id, original.handle, JSON.stringify(original))
  legacy.close()
  service = new RoomService({ directory: legacyDirectory, runner, timeout: () => 5000, defaultModel: () => null, locale: 'zh-TW', emit() {} })
  assert.equal(service.catalog().template.text, 'My existing template')
  assert.deepEqual(service.catalog().bots.find(bot => bot.id === original.id), original)
  const added = service.catalog().bots.find(bot => bot.presetId === 'coordinator')
  assert.equal(added.name, '統籌者')
  assert.equal(added.handle, 'coordinator-2')
  console.log('PASS room routing, roles, durable progress, stop fences, independent clearing, reset, archive recovery and transactional deletion')
} finally {
  await service?.dispose()
  await rm(temporary, { force: true, recursive: true })
}
