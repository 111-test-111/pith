/** Opt-in built-app provider test. The only API identity used is DeepSeek and the room contains synthetic data. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { getAgentDir } from '@earendil-works/pi-coding-agent'
import electron from 'electron'
import { _electron } from 'playwright-core'

const settings = async name => JSON.parse(await readFile(join(getAgentDir(), name), 'utf8').catch(() => '{}'))
const auth = (await settings('auth.json')).deepseek
const provider = (await settings('models.json')).providers?.deepseek
const key = [process.env.DEEPSEEK_API_KEY, auth?.key, auth, provider?.apiKey]
  .find(entry => typeof entry === 'string' && /^sk-[a-zA-Z\d_-]{16,}$/.test(entry))
if (!key) {
  console.log('SKIP no configured direct DeepSeek API key')
  process.exit(0)
}

const repo = fileURLToPath(new URL('..', import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), 'pith-rooms-live-'))
const agentDir = join(temporary, 'agent')
const profile = join(temporary, 'profile')
const project = join(temporary, 'synthetic-project')
const appTree = join(temporary, 'app')
const phaseFile = join(temporary, 'provider-phase')
let app

async function settledRoom(page, roomId) {
  const deadline = Date.now() + 100_000
  let result
  do {
    result = await page.evaluate(id => window.pi.roomsSnapshot(id), roomId)
    if (result.ok && result.value.runs.length && result.value.runs.every(run => !['running', 'queued'].includes(run.status))) {
      return result.value
    }
    await delay(300)
  } while (Date.now() < deadline)
  assert.fail(`Room did not settle: ${JSON.stringify(result.ok ? result.value.runs : result)}`)
}

async function waitForRoom(page, roomId, condition) {
  const until = Date.now() + 45_000
  let view
  do {
    view = await page.evaluate(id => window.pi.roomsSnapshot(id), roomId)
    if (view.ok && condition(view.value)) return view.value
    await delay(150)
  } while (Date.now() < until)
  assert.fail(`Command ownership case did not reach the expected state: ${JSON.stringify(view.ok ? view.value.runs : view)}`)
}

try {
  for (const directory of [agentDir, profile, project]) await mkdir(directory, { mode: 0o700 })
  const model = { providerId: 'deepseek', id: 'deepseek-flash' }
  await writeFile(join(agentDir, 'models.json'), JSON.stringify({ providers: { deepseek: {
    baseUrl: 'https://api.deepseek.com', api: 'openai-completions', apiKey: key,
    modelOverrides: { 'deepseek-v4-pro': { hidden: true } },
    models: [{ id: model.id, name: 'DeepSeek Flash', reasoning: false, input: ['text'], contextWindow: 65536, maxTokens: 2400 }]
  } } }), { mode: 0o600 })
  await writeFile(join(agentDir, 'settings.json'), JSON.stringify({ defaultProvider: model.providerId, defaultModel: model.id, cacheWarming: 'off' }))
  await writeFile(join(profile, 'app-settings.json'), JSON.stringify({ cwd: project, folders: [project], startup: 'new', autoNameSessions: false }))
  await writeFile(join(project, 'migration.txt'), 'Synthetic migration test\nmigration_flag=room-proof-493\n')
  await writeFile(phaseFile, 'handoff')
  await cp(join(repo, 'out'), appTree, { recursive: true })
  await cp(join(repo, 'resources'), join(appTree, 'main', 'resources'), { recursive: true })
  await symlink(join(repo, 'node_modules'), join(temporary, 'node_modules'), 'junction')
  const entry = join(appTree, 'main', 'index.mjs')
  const original = await readFile(entry, 'utf8')
  const needle = 'join(app.getPath("appData"), "pi-app")'
  assert.equal(original.split(needle).length, 2, 'the copied app must use the isolated profile')
  const requestGuard = `
import { readFileSync as roomFixtureReadPhase } from 'node:fs';
const roomFixtureFetch = globalThis.fetch.bind(globalThis);
const roomFixtureCallCounts = new Map();
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === 'https://api.deepseek.com' && url.pathname.endsWith('/chat/completions')) {
    const phase = roomFixtureReadPhase(${JSON.stringify(phaseFile)}, 'utf8');
    const limit = phase === 'coordinator' ? 14 : 8;
    const count = roomFixtureCallCounts.get(phase) ?? 0;
    if (count >= limit) return Promise.reject(new Error('Room live fixture provider budget exhausted'));
    roomFixtureCallCounts.set(phase, count + 1);
  }
  return roomFixtureFetch(input, init);
};
`
  await writeFile(entry, requestGuard + original.replace(needle, JSON.stringify(profile)))

  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    ['PATH', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'WINDIR', 'LANG', 'LC_ALL'].includes(name.toUpperCase())))
  Object.assign(env, { HOME: temporary, USERPROFILE: temporary, PI_CODING_AGENT_DIR: agentDir })
  app = await _electron.launch({ executablePath: electron, args: [entry], env })
  const page = await app.firstWindow()
  await page.waitForFunction(() => typeof window.pi?.roomsCatalog === 'function')
  const suggestions = await page.evaluate(() => window.pi.roomsSuggestedModels())
  assert.deepEqual(suggestions.coordinator, model, 'the market falls back to the configured available model')
  const { roomId, reviewerId, testerId, userMessageId } = await page.evaluate(async ({ model, project }) => {
    const unwrap = result => { if (!result.ok) throw new Error(result.code); return result.value }
    window.roomFixtureEvents = []
    window.pi.onRoomsEvent(event => window.roomFixtureEvents.push(event))
    const bot = async (name, handle, description, prompt) => unwrap(await window.pi.roomsSaveBot({
      name, handle, description, prompt, model, thinkingLevel: 'off'
    }))
    const reviewer = await bot('Reviewer', 'reviewer', 'Reads and reviews migration results',
      'For this fixture, call room_read_file on migration.txt. Then call room_reply only once to notify Tester by stable member ID and publish the returned evidenceId. Ask Tester to call room_get_evidence and give the exact migration_flag line. Keep the value out of your public text. After staging end your turn immediately.')
    const tester = await bot('Tester', 'tester', 'Verifies evidence against the migration result',
      'When tagged by Reviewer, call room_get_evidence for the evidence ID in the trigger data. Answer with the exact migration_flag line from the returned excerpt, using plain final text without any mentions.')
    const room = unwrap(await window.pi.roomsSaveRoom({ name: 'Room live fixture', botIds: [reviewer.id, tester.id], projectPath: project }))
    const message = unwrap(await window.pi.roomsSend({ roomId: room.id, requestId: 'live-fixture', text: '@reviewer Follow the migration evaluation described in your role.' }))
    return { roomId: room.id, reviewerId: reviewer.id, testerId: tester.id, userMessageId: message.id }
  }, { model, project })
  const handoff = await settledRoom(page, roomId)
  const { runs } = handoff
  const messages = handoff.messages.filter(message => message.kind !== 'progress')
  assert.deepEqual(runs.map(run => run.status), ['completed', 'completed'], JSON.stringify(runs))
  assert.equal(messages.length, 3)
  assert.equal(messages[1].author.id, reviewerId)
  assert.equal(messages[1].replyTo, userMessageId)
  assert.deepEqual(messages[1].mentionIds, [testerId])
  assert(!messages[1].text.includes('room-proof-493'))
  assert.equal(messages[2].author.id, testerId)
  assert.equal(messages[2].replyTo, messages[1].id)
  assert.match(messages[2].text, /migration_flag\s*=\s*room-proof-493/)
  assert(!messages.some(message => 'evidence' in message || 'thinking' in message || 'toolResults' in message))
  assert(await page.evaluate(() => window.roomFixtureEvents.some(event => event.type === 'activity')))

  await writeFile(phaseFile, 'coordinator')
  const admission = await page.evaluate(async project => {
    const unwrap = result => { if (!result.ok) throw new Error(result.code); return result.value }
    const bots = (await window.pi.roomsCatalog()).bots
    const coordinator = bots.find(bot => bot.presetId === 'coordinator')
    if (!coordinator) throw new Error('The built-in coordinator is missing from a fresh profile')
    const qa = unwrap(await window.pi.roomsInstallPreset({ presetId: 'qa' }))
    if (qa.presetId !== 'qa') throw new Error('The market install did not preserve its preset identity')
    const docs = unwrap(await window.pi.roomsInstallPreset({ presetId: 'docs' }))
    const room = unwrap(await window.pi.roomsSaveRoom({ name: 'Coordinator live fixture', botIds: [coordinator.id, qa.id, docs.id], projectPath: project }))
    const text = `@${coordinator.handle} I need to verify the migration_flag line in migration.txt. Assign the check to the one room member best suited to verify migration evidence. Have them report back to you with a published file receipt. Ask them to keep the value in the attached evidence and out of their message. When their report comes back, open that receipt yourself and report the verified migration_flag line to me.`
    const message = unwrap(await window.pi.roomsSend({ roomId: room.id, requestId: 'live-coordinator', text }))
    return { roomId: room.id, coordinatorId: coordinator.id, qaId: qa.id, messageId: message.id }
  }, project)
  const coordinated = await settledRoom(page, admission.roomId)
  assert.deepEqual(coordinated.runs.map(run => run.status), ['completed', 'completed', 'completed'], JSON.stringify(coordinated.runs))
  const settledMessages = coordinated.messages.filter(message => message.kind !== 'progress')
  const [question, assignment, verification, synthesis] = settledMessages
  assert.equal(settledMessages.length, 4)
  assert.equal(question.id, admission.messageId)
  assert.deepEqual(question.mentionIds, [admission.coordinatorId])
  assert.equal(assignment.author.id, admission.coordinatorId)
  assert.equal(assignment.replyTo, question.id)
  assert.deepEqual(assignment.mentionIds, [admission.qaId])
  assert.equal(verification.author.id, admission.qaId)
  assert.equal(verification.replyTo, assignment.id)
  assert.deepEqual(verification.mentionIds, [admission.coordinatorId])
  assert(!verification.text.includes('room-proof-493'))
  assert.equal(synthesis.author.id, admission.coordinatorId)
  assert.deepEqual(synthesis.mentionIds, [])
  assert.match(synthesis.text.replaceAll('`', ''), /migration_flag\s*=\s*room-proof-493/)

  await writeFile(join(project, 'room-work.txt'), 'original-room-content\n')
  await writeFile(phaseFile, 'work')
  const workId = await page.evaluate(async ({ model, project }) => {
    const unwrap = result => { if (!result.ok) throw new Error(result.code); return result.value }
    const bot = unwrap(await window.pi.roomsSaveBot({ name: 'Work Probe', handle: 'work-probe', description: 'Synthetic tool probe',
      prompt: 'Follow the one synthetic workspace probe exactly. Use only the specified file and command. End after reporting its result.',
      model, thinkingLevel: 'off' }))
    const room = unwrap(await window.pi.roomsSaveRoom({ name: 'Work tools live fixture', botIds: [bot.id], projectPath: project }))
    const code = 'const result = await tools.bash({command:"printf probe-start; sleep 2; printf probe-complete",description:"Verify room progress",mode:"blocking",timeout:15}); text(result);'
    const text = `@work-probe Before using the first tool, briefly explain that you will update the fixture text and verify the result. First use edit to replace original-room-content with verified-room-content in room-work.txt. Then use the codemode tool with description "Run the room verification" and exactly this code: ${code} When successful, reply WORKFLOW_OK and finish.`
    unwrap(await window.pi.roomsSend({ roomId: room.id, requestId: 'live-work', text }))
    return room.id
  }, { model, project })
  const workView = await settledRoom(page, workId)
  assert.deepEqual(workView.runs.map(run => run.status), ['completed'], JSON.stringify(workView.runs))
  assert.match(workView.messages.at(-1).text, /WORKFLOW_OK/)
  assert(workView.messages.some(message => message.kind === 'progress' && /fixture|room-work\.txt|content/i.test(message.text) &&
    /[.。]$/.test(message.text)), 'public progress appears as a message before the final reply')
  assert.equal(await readFile(join(project, 'room-work.txt'), 'utf8'), 'verified-room-content\n')
  const workEvents = await page.evaluate(roomId => window.roomFixtureEvents.filter(event => event.roomId === roomId && event.type === 'activity'), workId)
  assert(workEvents.some(event => event.activity.editTarget === 'room-work.txt' || event.activity.detail === 'room-work.txt'))
  assert(workEvents.some(event => event.activity.codemodeDescription === 'Run the room verification'))
  assert(workEvents.some(event => event.activity.commands?.some(command => command.label === 'Verify room progress' && command.outputChars > 0)))

  await writeFile(phaseFile, 'stop')
  const stopping = await page.evaluate(async ({ model, project }) => {
    const unwrap = result => { if (!result.ok) throw new Error(result.code); return result.value }
    const workers = await Promise.all(['one', 'two'].map(async suffix => unwrap(await window.pi.roomsSaveBot({
      name: `Stop probe ${suffix}`, handle: `stop-probe-${suffix}`, description: 'Synthetic cancellation probe',
      prompt: `When tagged, use bash once in background mode with description "Background ${suffix}" and timeout 45, running exactly this command: printf started; sleep 35; printf finished > stop-${suffix}.txt. Then finish your turn without any new commands.`, model, thinkingLevel: 'off'
    }))))
    const room = unwrap(await window.pi.roomsSaveRoom({ name: 'Stop work live fixture', botIds: workers.map(bot => bot.id), projectPath: project }))
    unwrap(await window.pi.roomsSend({ roomId: room.id, requestId: 'live-stop', text: '@all Launch your synthetic background command now as instructed.' }))
    return { roomId: room.id, memberIds: workers.map(bot => bot.id) }
  }, { model, project })
  const active = await waitForRoom(page, stopping.roomId, view => view.runs.filter(run => run.status === 'running' &&
    run.activity?.commands?.some(command => command.background && command.status === 'running')).length === 2)
  const [firstMember, secondMember] = stopping.memberIds
  const taskId = member => active.runs.find(run => run.memberId === member).activity.commands.find(command => command.background).taskId
  const commandRecord = id => join(profile, 'rooms', 'commands', `${id}.json`)
  const ownership = await page.evaluate(async ({ roomId, memberId }) => window.pi.roomsStopMember({ roomId, memberId }),
    { roomId: stopping.roomId, memberId: firstMember })
  assert.equal(ownership.ok, true)
  await waitForRoom(page, stopping.roomId, view => view.runs.some(run => run.memberId === firstMember && run.status === 'cancelled') &&
    view.runs.some(run => run.memberId === secondMember && run.status === 'running'))
  assert.equal(JSON.parse(await readFile(commandRecord(taskId(firstMember)), 'utf8')).task.status, 'cancelled')
  assert.equal(JSON.parse(await readFile(commandRecord(taskId(secondMember)), 'utf8')).task.status, 'running')
  const stopped = await page.evaluate(roomId => window.pi.roomsSetPaused({ roomId, paused: true }), stopping.roomId)
  assert.equal(stopped.ok, true)
  await waitForRoom(page, stopping.roomId, view => view.paused && view.runs.every(run => run.status === 'cancelled'))
  assert.equal(JSON.parse(await readFile(commandRecord(taskId(secondMember)), 'utf8')).task.status, 'cancelled')
  for (const file of ['stop-one.txt', 'stop-two.txt']) await assert.rejects(stat(join(project, file)), { code: 'ENOENT' })

  const traces = join(profile, 'rooms', 'sessions')
  const traceDirectory = memberId => createHash('sha256').update(JSON.stringify([admission.roomId, memberId])).digest('hex')
  const coordinatorDirectory = traceDirectory(admission.coordinatorId)
  const qaDirectory = traceDirectory(admission.qaId)
  let qaRead = false
  let coordinatorLookup = false
  let coordinatedRequests = 0
  let requests = 0
  let input = 0
  let cached = 0
  for (const directory of await readdir(traces)) {
    for (const name of await readdir(join(traces, directory))) {
      if (!name.endsWith('.jsonl')) continue
      const jsonl = await readFile(join(traces, directory, name), 'utf8')
      for (const line of jsonl.trim().split('\n')) {
        const entry = JSON.parse(line)
        if (entry.type === 'message' && entry.message?.role === 'toolResult' && !entry.message.isError) {
          if (directory === qaDirectory && entry.message.toolName === 'room_read_file') qaRead = true
          if (directory === coordinatorDirectory && entry.message.toolName === 'room_get_evidence' &&
            entry.message.content.some(block => block.type === 'text' && block.text.includes('room-proof-493'))) coordinatorLookup = true
        }
        if (entry.type !== 'message' || entry.message?.role !== 'assistant' || !entry.message.usage) continue
        const usage = entry.message.usage
        requests++
        if (directory === qaDirectory || directory === coordinatorDirectory) coordinatedRequests++
        cached += usage.cacheRead
        input += usage.input + usage.cacheRead + usage.cacheWrite
      }
    }
  }
  assert(qaRead, 'market QA Analyst must produce a successful room_read_file receipt')
  assert(coordinatorLookup, 'Coordinator must synthesize from a published receipt fetched by room_get_evidence')
  assert(coordinatedRequests <= 14, `Coordinator scenario exceeded its model request budget: ${coordinatedRequests}`)
  console.log(`PASS built Pith + DeepSeek Flash: evidence handoff, Coordinator delegation, file edit, nested codemode command progress, and native background cancellation by member and room. ${requests} model requests (${coordinatedRequests} for the coordinator), ${cached}/${input} cached input tokens.`)
} catch (error) {
  // Report synthetic trace shape on failure without retaining the fixture profile or printing prompts.
  const sessions = join(profile, 'rooms', 'sessions')
  for (const member of await readdir(sessions).catch(() => [])) {
    for (const file of (await readdir(join(sessions, member)).catch(() => [])).filter(name => name.endsWith('.jsonl'))) {
      const trace = (await readFile(join(sessions, member, file), 'utf8')).trim().split('\n').flatMap(line => {
        const entry = JSON.parse(line)
        if (entry.type !== 'message') return []
        const message = entry.message
        if (message?.role === 'toolResult') return [`${message.toolName}:${message.isError ? 'error' : 'ok'}`]
        if (message?.role !== 'assistant') return []
        const tools = message.content.flatMap(item => item.type === 'toolCall' ? [item.name] : []).join(',')
        const reason = (message.errorMessage ?? '').replaceAll(key, '[redacted]').replace(/sk-[\w-]{10,}/g, '[redacted]').slice(0, 200)
        return [`${message.model}/${message.stopReason}${tools ? `(${tools})` : ''}${reason ? ` ${reason}` : ''}`]
      })
      console.log(trace.join(' → '))
    }
  }
  throw error
} finally {
  await app?.close().catch(() => {})
  await rm(temporary, { force: true, recursive: true })
}
