/** Exercise the built Electron renderer and preload with isolated room IPC. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { _electron } from 'playwright-core'

const repo = fileURLToPath(new URL('..', import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), 'pith-rooms-ui-'))
const richReply = [
  'Migration is **compatible**.',
  '',
  '`@reviewer` stays code.',
  String.raw`\@reviewer and **@reviewer**`,
  '',
  '> [!NOTE]',
  '> @reviewer stays quoted.',
  '',
  '| Case | Result |',
  '| --- | --- |',
  '| Migration | Pass |',
  '',
  '[Migration notes](docs/migration.md)',
  '',
  '```js',
  'const check = true',
  '```'
].join('\n')
let app

try {
  const launch = join(temporary, 'main.cjs')
  await writeFile(launch, `
const { app, BrowserWindow, ipcMain } = require('electron')
app.setPath('userData', ${JSON.stringify(join(temporary, 'profile'))})
app.whenReady().then(() => {
  const path = '/fixture/rooms-project'
  const baseModel = { providerId: 'fixture', providerName: 'Fixture', id: 'base', name: 'Base Model', available: true,
    input: ['text'], contextWindow: 16000, maxTokens: 2048, reasoning: true, thinkingLevels: ['off', 'low', 'high'] }
  const alternateModel = { ...baseModel, id: 'alternate', name: 'Alternate Model' }
  const modelRef = { providerId: 'fixture', id: 'base' }
  const persona = (id, name, color) => ({
    id, name, handle: id, color, defaultModel: modelRef, defaultThinkingLevel: 'low', model: null, thinkingLevel: null
  })
  const reviewer = { ...persona('reviewer', 'Reviewer', 0), presetId: 'reviewer', namePresetId: 'reviewer' }
  const tester = { ...persona('tester', 'Tester', 1), presetId: 'qa', namePresetId: null }
  const writer = persona('writer', 'Writer', 2)
  const profiles = [reviewer, tester, writer].map(({id, name, handle, presetId, namePresetId}) => ({
    id, name, handle, presetId, namePresetId, description:'', prompt:'', revision:1, model:modelRef, thinkingLevel:'low'
  }))
  const message = (id, seq, author, text) => ({
    id, seq, author, text, mentionIds: [], replyTo: null, createdAt: Date.now()
  })
  const alpha = {
    room: { id: 'alpha', name: 'Alpha room', revision: 1, botIds: ['reviewer', 'tester'], projectPath: path, updatedAt: 0 },
    members: [reviewer, tester], stoppedMemberIds: [], paused: false, hasOlder: false, historyAfterSeq: 0, contextAfterSeq: 0,
    messages: [
      { ...message('a', 1, reviewer, '@tester Check the migration.'), mentionIds: ['tester'], thinking: 'THINKING_SENTINEL', tools: ['TOOL_SENTINEL'] },
      { ...message('b', 2, tester, ${JSON.stringify(richReply)}), replyTo: 'a' },
      message('empty', 3, reviewer, '')
    ],
    runs: [{id:'run-r',memberId:'reviewer',triggerId:'a',status:'running'},{id:'run-t',memberId:'tester',triggerId:'a',status:'queued'}]
  }
  const beta = {
    room: { id: 'beta', name: 'Beta room', revision: 1, botIds: ['writer'], projectPath: null, updatedAt: 0 },
    members: [writer], stoppedMemberIds: [], paused: false, hasOlder: false, historyAfterSeq: 0, contextAfterSeq: 0,
    messages: [message('c', 1, writer, 'Beta-only text.')], runs: []
  }
  const rooms = new Map([['alpha', alpha], ['beta', beta]])
  const calls = []
  const contents = new BrowserWindow({
    width: 1310, height: 820, show: true, webPreferences: {
      preload: ${JSON.stringify(join(repo, 'out/preload/index.mjs'))},
      contextIsolation: true, sandbox: false, backgroundThrottling: false
    }
  }).webContents
  const emit = (roomId) => contents.send('rooms:event', { type: 'room', roomId })
  const emitActivity = (roomId, runId, activity) => {
    const run = rooms.get(roomId).runs.find(item => item.id === runId)
    if (!run) throw new Error('Missing fixture run')
    run.activity = activity
    contents.send('rooms:event', { type: 'activity', roomId, runId, activity })
  }
  const stopRuns = (room, matches) => {
    room.runs = room.runs.map(run => {
      if (!matches(run) || !['queued','running'].includes(run.status)) return run
      if (!run.activity?.commands?.length) return { ...run, status: 'cancelled', activity: undefined }
      return { ...run, status: 'stopping', activity: { ...run.activity,
        commands: run.activity.commands.map(command => ({ ...command, status: 'stopping' })) } }
    })
  }
  const settleStops = roomId => {
    const room = rooms.get(roomId)
    room.runs = room.runs.map(run => run.status === 'stopping' ? { ...run, status: 'cancelled', activity: undefined } : run)
    emit(roomId)
  }
  const handle = (channel, action) => ipcMain.handle(channel, (_event, ...args) => action(...args))
  const ok = (value) => ({ ok: true, value })
  const safeRoom = ({id,name,handle,color}) => ({id,name,handle,color})
  handle('app:info', () => ({ cwd: path, folders: [path], version: 'fixture', contextFiles: false }))
  handle('pi:init', () => ({ sessionId: 'fixture', sessionPath: '/fixture/ordinary.jsonl', cwd:path,
    messages: [], model: baseModel, thinkingLevel:'off', availableThinkingLevels:['off','low','high'],
    contextUsage:{tokens:0,contextWindow:16000,percent:0,sessionCost:0,cacheHitRate:null}, eventSequence:0 }))
  handle('pi:listSessions', () => [])
  handle('pi:models', () => [baseModel, alternateModel])
  handle('pi:providers', () => [])
  handle('shell:openPath', path => { calls.push(['openPath', path]); return '' })
  handle('bash:list', () => [])
  handle('scheduled:snapshot', () => ok({ tasks: [], runs: [], unreadCount: 0 }))
  handle('rooms:catalog', () => ({ bots: profiles, rooms: [...rooms.values()].map(snapshot => snapshot.room), template: {text:'',revision:0} }))
  let snapshotsRead = 0
  let holdEarlier = false
  let releaseEarlier
  handle('rooms:snapshot', (roomId, beforeSeq = Infinity) => {
    snapshotsRead++
    const room = rooms.get(roomId)
    const messages = room.messages.filter(entry => entry.seq > room.historyAfterSeq && entry.seq < beforeSeq)
    const result = ok({ ...room, messages: messages.slice(-60), hasOlder: messages.length > 60 })
    if (!holdEarlier || beforeSeq === Infinity) return result
    holdEarlier = false
    return new Promise(resolve => { releaseEarlier = () => resolve(result) })
  })
  let pickedFolder = '/fixture/picked-room-project'
  handle('rooms:pickDirectory', () => ({ path: pickedFolder }))
  handle('rooms:saveRoom', input => {
    const previous = input.id ? rooms.get(input.id) : undefined
    const id = input.id ?? 'created'
    const room = { id, name: input.name, revision: (previous?.room.revision ?? 0) + 1,
      botIds: input.botIds, projectPath: input.projectPath, updatedAt: Date.now() }
    rooms.set(id, { ...previous, room, members: [reviewer, tester, writer].filter(member => room.botIds.includes(member.id)),
      stoppedMemberIds: [], paused: false, hasOlder: false, historyAfterSeq: previous?.historyAfterSeq ?? 0,
      contextAfterSeq: previous?.contextAfterSeq ?? 0, messages: previous?.messages ?? [], runs: previous?.runs ?? [] })
    contents.send('rooms:event', { type:'catalog' })
    return ok(room)
  })
  const archived = new Map([['legacy', { room: { ...rooms.get('beta').room, id: 'legacy', name: 'Old room' } }]])
  handle('rooms:listArchivedRooms', () => ok([...archived.values()].map(entry => entry.room)))
  for (const action of ['restoreRoom', 'deleteArchivedRoom']) {
    handle('rooms:' + action, ({id, expectedRevision}) => {
      const entry = archived.get(id)
      if (!entry || entry.room.revision !== expectedRevision) return {ok:false,code:'conflict'}
      if (action === 'restoreRoom') rooms.set(id, entry)
      archived.delete(id)
      contents.send('rooms:event', { type:'catalog' })
      return ok(null)
    })
  }
  handle('rooms:archiveRoom', ({id, expectedRevision}) => {
    if (rooms.get(id)?.room.revision !== expectedRevision) return {ok:false,code:'conflict'}
    archived.set(id, rooms.get(id))
    rooms.delete(id)
    contents.send('rooms:event', { type:'catalog' })
    return ok(null)
  })
  handle('rooms:clear', input => {
    calls.push(['clear', input])
    const room = rooms.get(input.roomId)
    const last = room.messages.at(-1)?.seq ?? 0
    if (input.action === 'context') {
      room.contextAfterSeq = last + 1
      room.messages.push({ id: 'context-' + last, seq: last + 1, kind: 'context-cleared', createdAt: Date.now() })
      room.runs = []
    } else {
      room.historyAfterSeq = last
      if (input.action === 'reset') {
        room.contextAfterSeq = last
        room.runs = []
        room.stoppedMemberIds = []
        room.paused = false
      }
    }
    emit(input.roomId)
    return ok(null)
  })
  handle('rooms:stopMember', input => {
    calls.push(['stopMember', input])
    const room = rooms.get(input.roomId)
    room.stoppedMemberIds.push(input.memberId)
    stopRuns(room, run => run.memberId === input.memberId)
    emit(input.roomId)
    return ok(null)
  })
  handle('rooms:setPaused', input => {
    calls.push(['setPaused', input])
    const room = rooms.get(input.roomId)
    room.paused = input.paused
    if (input.paused) stopRuns(room, () => true)
    emit(input.roomId)
    return ok(null)
  })
  handle('rooms:saveMember', input => {
    calls.push(['saveMember', input])
    const room = rooms.get(input.roomId)
    if (input.expectedRevision !== room.room.revision) return {ok:false,code:'conflict'}
    const index = room.members.findIndex(member => member.id === input.memberId)
    room.members[index] = { ...room.members[index], model:input.model, thinkingLevel:input.thinkingLevel }
    room.room.revision++
    emit(input.roomId)
    return ok(room.members[index])
  })
  handle('rooms:send', input => {
    calls.push(['send', input])
    const room = rooms.get(input.roomId)
    const value = { ...message(input.requestId, room.messages.length + 1, safeRoom({ id:null, handle:'me', name:'You', color:0 }), input.text),
      replyTo:input.replyTo ?? null }
    room.messages.push(value)
    if (!room.paused && input.text.includes('@tester')) {
      room.runs.unshift({id:input.requestId,memberId:'tester',triggerId:value.id,status:'running'})
      setTimeout(() => emitActivity(input.roomId, input.requestId, { phase: 'reading-file', detail: 'fixture.md' }), 25)
    }
    emit(input.roomId)
    return ok(value)
  })
  globalThis.roomFixture = { calls, alpha, beta, rooms, emitActivity, settleStops, get snapshotsRead() { return snapshotsRead },
    holdEarlier: () => { holdEarlier = true }, releaseEarlier: () => releaseEarlier(),
    pickFolder: path => { pickedFolder = path },
    appendPage: () => {
      const seq = alpha.messages.at(-1).seq
      for (let index = 1; index <= 61; index++) alpha.messages.push(message('page-' + index, seq + index, tester, 'Paged message ' + index))
      emit('alpha')
    },
    appendBotText: (key, text, kind) => {
      alpha.messages.push({ ...message(key, alpha.messages.at(-1).seq + 1, tester, text), kind })
      emit('alpha')
    }
  }
  contents.loadFile(${JSON.stringify(join(repo, 'out/renderer/index.html'))})
})
app.on('window-all-closed', () => app.quit())
`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  app = await _electron.launch({ executablePath: electron, args: [launch], env })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10_000)
  const errors = []
  const screenshotDirectory = process.env.PI_ROOMS_SCREENSHOT_DIR
  const screenshot = async (name) => {
    if (!screenshotDirectory) return
    await mkdir(screenshotDirectory, { recursive: true })
    await page.screenshot({ path: join(screenshotDirectory, `${name}.png`), animations: 'disabled' })
  }
  page.on('pageerror', error => errors.push(error.message))
  await page.locator('.workspace-navigation').waitFor()
  await page.evaluate(() => localStorage.setItem('pi-app:locale', 'en'))
  await page.reload()
  // Sample the entry itself. A translated titlebar can leave Electron's
  // native drag exclusions at the button's initial position after it moves.
  await page.locator('.workspace-navigation').evaluate(nav => {
    nav.addEventListener('click', () => {
      window.backFrames = new Promise(resolve => {
        const frames = []
        const start = performance.now()
        function sample() {
          const back = document.querySelector('[data-rooms-view] [data-window-titlebar] button')
          if (back) {
            const { x, y, width, height } = back.getBoundingClientRect()
            const points = [[5, 5], [width-5, 5], [width/2, height/2], [5, height-5], [width-5, height-5]]
            frames.push({x, y, region: getComputedStyle(back).webkitAppRegion,
              hits: points.every(([dx, dy]) => back.contains(document.elementFromPoint(x+dx, y+dy)))})
          }
          if (performance.now() - start < 320) requestAnimationFrame(sample)
          else resolve(frames)
        }
        requestAnimationFrame(sample)
      })
    }, { once: true })
  })
  await page.locator('.workspace-navigation').getByRole('button', { name: 'Chat rooms', exact: true }).click()

  const view = page.locator('[data-rooms-view]')
  const alpha = view.locator('[data-room-conversation="alpha"]')
  const composer = alpha.locator('[data-room-composer] form.composer-surface')
  const editor = composer.locator('[data-prompt-editor]')
  const submit = composer.getByRole('button', { name: 'Send to room', exact: true })
  const member = (id) => alpha.locator(`[data-room-member="${id}"]`)
  await alpha.getByText('Migration is compatible.', { exact: true }).waitFor()
  const bubbles = alpha.locator('[data-room-message] [data-slot="message-bubble-content"]')
  assert.equal(await bubbles.count(), 2, 'Only messages with text render bubbles')
  assert.deepEqual(await bubbles.evaluateAll(rows => [...new Set(rows.map(row =>
    getComputedStyle(row.querySelector(':scope > span[aria-hidden="true"]')).backgroundColor))].length), 2)
  assert.equal(await alpha.getByText('THINKING_SENTINEL').count(), 0)
  assert.equal(await alpha.getByText('TOOL_SENTINEL').count(), 0)
  assert.equal(await alpha.locator('[data-room-message="a"] [data-room-mention]').textContent(), '@tester')
  const richMessage = alpha.locator('[data-room-message="b"]')
  await composer.waitFor()
  assert.equal(await composer.locator('input[type="file"]').count(), 0)
  assert.equal(await submit.isEnabled(), false)
  await richMessage.hover()
  await richMessage.getByRole('button', { name: 'Reply to Tester', exact: true }).click()
  await composer.getByText(/Replying to Tester/).waitFor()
  assert.equal(await submit.isEnabled(), false, 'a quoted message alone does not send a reply')
  assert.equal(await richMessage.getByText('compatible', { exact:true }).evaluate(node => node.tagName), 'STRONG')
  assert.deepEqual(await richMessage.locator('[data-room-mention]').allTextContents(), ['@reviewer'])
  assert.equal(await richMessage.locator('code[data-inline-code]').textContent(), '@reviewer')
  await richMessage.locator('[data-markdown-alert="note"]').getByText('@reviewer stays quoted.', { exact:true }).waitFor()
  await richMessage.locator('[data-markdown-table]').getByText('Pass', { exact:true }).waitFor()
  await richMessage.locator('pre').getByText('const check = true', { exact:true }).waitFor()
  await richMessage.getByRole('link', { name: 'Migration notes', exact:true }).click()
  assert.deepEqual(await app.evaluate(() => globalThis.roomFixture.calls.find(([event]) => event === 'openPath')),
    ['openPath', '/fixture/rooms-project/docs/migration.md'])
  await screenshot('room-messages')

  const list = view.locator('[data-room-sidebar]')
  const listToggle = view.locator('[data-room-sidebar-toggle]')
  const listResize = view.getByRole('separator', { name: 'Resize chat room sidebar' })
  const roomTitlebar = view.locator('[data-window-titlebar]')
  const backFrames = await page.evaluate(() => window.backFrames)
  assert.ok(backFrames.length > 1 && backFrames.every(frame => frame.hits && frame.region === 'no-drag'
    && frame.x === backFrames[0].x && frame.y === backFrames[0].y), 'Back stays clickable in place during entry: ' + JSON.stringify(backFrames))
  assert.equal(await roomTitlebar.locator('button').first().getAttribute('aria-label'), 'Back to workspace')
  assert.equal(await roomTitlebar.locator('[data-slot="sidebar-trigger"], [data-room-sidebar-toggle]').count(), 0)
  assert.equal(await alpha.locator('[data-room-sidebar-toggle]').count(), 1)
  await listResize.waitFor()
  const listWidth = (await list.boundingBox()).width
  await listResize.press('ArrowRight')
  await page.waitForFunction(width => document.querySelector('[data-room-sidebar]').offsetWidth > width, listWidth)
  const afterKeyboard = (await list.boundingBox()).width
  const listDivider = await listResize.boundingBox()
  const listDividerX = listDivider.x + listDivider.width / 2
  const listDividerY = listDivider.y + listDivider.height / 2
  await page.mouse.move(listDividerX, listDividerY)
  await page.mouse.down()
  await page.mouse.move(listDividerX + 40, listDividerY, { steps: 4 })
  await page.mouse.up()
  await page.waitForFunction(width => document.querySelector('[data-room-sidebar]').offsetWidth >= width + 30, afterKeyboard)
  const resizedListWidth = await page.evaluate(() => Number(localStorage.getItem('pi-app:rooms-list-width')))
  assert(resizedListWidth >= afterKeyboard + 30)
  assert((await alpha.locator('[role="log"]').boundingBox()).width >= 560)
  const roomReadsBeforeFold = await app.evaluate(() => globalThis.roomFixture.snapshotsRead)
  await listResize.click()
  await page.waitForFunction(() => document.querySelector('[data-room-sidebar]').offsetWidth === 0)
  assert.equal(await listToggle.getAttribute('aria-expanded'), 'false')
  await listToggle.click()
  await page.waitForFunction(width => document.querySelector('[data-room-sidebar]').offsetWidth === width, resizedListWidth)
  assert.equal(await app.evaluate(() => globalThis.roomFixture.snapshotsRead), roomReadsBeforeFold, 'folding the list does not reload the room')

  const membersToggle = alpha.getByRole('button', { name: 'Bot activity', exact: true })
  await membersToggle.click()
  await alpha.locator('#room-members-panel').waitFor({ state: 'hidden' })
  await membersToggle.click()
  await alpha.locator('#room-members-panel').waitFor()
  const resize = alpha.getByRole('separator', { name: 'Resize bot activity panel' })
  const originalWidth = Number(await resize.getAttribute('aria-valuenow'))
  await resize.focus()
  await resize.press('ArrowLeft')
  await page.waitForFunction(width => Number(document.querySelector('.rooms-members-resize')?.getAttribute('aria-valuenow')) > width, originalWidth)
  const keyboardWidth = Number(await resize.getAttribute('aria-valuenow'))
  const divider = await resize.boundingBox()
  assert(divider)
  const dividerX = divider.x + divider.width / 2
  const dividerY = divider.y + divider.height / 2
  await page.mouse.move(dividerX, dividerY)
  await page.mouse.down()
  await page.mouse.move(dividerX - 40, dividerY)
  await page.mouse.up()
  const resizedWidth = Number(await resize.getAttribute('aria-valuenow'))
  assert(resizedWidth > keyboardWidth, 'Dragging left widens the right-hand panel')
  assert((await alpha.locator('[role="log"]').boundingBox()).width >= 560, 'The transcript retains its minimum width')
  assert.equal(await page.evaluate(() => Number(localStorage.getItem('pi-app:room-members-width'))), resizedWidth)

  await editor.fill('@')
  const suggestions = alpha.getByRole('listbox', { name: 'Mention a room member' })
  await suggestions.waitFor()
  assert.deepEqual(await suggestions.getByRole('option').allTextContents(), ['@allEveryone', '@reviewerReviewer', '@testerTester'])
  await suggestions.getByRole('option', { name: /@tester/ }).click()
  await page.waitForFunction(() => CSS.highlights.get('pith-room-mention')?.size === 1)
  assert.equal((await editor.innerText()).trim(), '@tester')
  assert.equal(await editor.locator('[data-room-mention]').count(), 0, 'Native mention highlighting leaves plaintext editing DOM intact')
  await editor.fill('@tester confirm the second result')
  assert.equal(await submit.isEnabled(), true, 'a room can send another message while bots are active')
  await editor.press('Enter')
  await alpha.getByText(/confirm the second result/).waitFor()
  await member('tester').getByText(/Reading a file · fixture\.md/).waitFor()
  assert.equal(await alpha.locator('[role="log"]').getByText(/Reading a file/).count(), 0)

  const appendBotText = (key, text, kind) => app.evaluate((_electron, input) =>
    globalThis.roomFixture.appendBotText(input.key, input.text, input.kind), { key, text, kind })
  await appendBotText('phase-a', 'I checked the **migration**. @reviewer can verify the result.', 'progress')
  const firstPhase = alpha.locator('[data-room-message="phase-a"]')
  const phaseHeading = firstPhase.locator('[data-slot="message-header"]')
  await phaseHeading.getByText('Tester', { exact: true }).waitFor()
  assert.equal(await firstPhase.getByText('migration', { exact: true }).evaluate(node => node.tagName), 'STRONG')
  assert.equal(await firstPhase.locator('[data-room-mention]').textContent(), '@reviewer')
  assert.equal(await alpha.locator('[data-room-message="final-a"]').count(), 0, 'tool-turn text appears while the bot is running')
  await appendBotText('phase-b', 'The fixture passed.', 'progress')
  await appendBotText('final-a', 'The final verification is complete.')
  const nextPhase = alpha.locator('[data-room-message="phase-b"]')
  const finalBubble = alpha.locator('[data-room-message="final-a"]')
  await finalBubble.getByText('The final verification is complete.', { exact: true }).waitFor()
  assert.equal(await alpha.locator('[data-room-kind="progress"] [data-slot="message-bubble-content"]').count(), 2)
  const spacing = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-room-message]')]
    const first = rows.findIndex(row => row.dataset.roomMessage === 'phase-a')
    const line = row => row.getBoundingClientRect()
    const bubble = row => line(row.querySelector('[data-slot="message-bubble-content"]'))
    const previous = rows[first - 1], phase = rows[first], continuation = rows[first + 1], final = rows[first + 2]
    const gapBefore = row => line(row).top - line(rows[rows.indexOf(row) - 1]).bottom
    return { before: line(phase).top - line(previous).bottom, middle: gapBefore(continuation), last: gapBefore(final),
      left: [phase, continuation, final].map(row => bubble(row).left) }
  })
  assert(spacing.before > spacing.middle && spacing.middle > 0, 'a Bot turn uses tighter spacing between its bubbles')
  assert.equal(spacing.middle, spacing.last)
  assert.equal(new Set(spacing.left).size, 1, 'continued Bot bubbles share the first bubble’s left alignment')
  await nextPhase.hover()
  await nextPhase.getByRole('button', { name: 'Reply to Tester', exact: true }).click()
  await composer.getByText(/Replying to Tester · The fixture passed\./).waitFor()
  await composer.getByRole('button', { name: 'Cancel reply', exact: true }).click()
  await screenshot('room-progress')

  const reviewerCommand = { taskId:'reviewer-command', label:'Check the fixture', status:'running', background:true,
    startedAt: Date.now() - 7000, outputChars: 12, stdout: 'PRIVATE_COMMAND_OUTPUT' }
  const testerCommand = { ...reviewerCommand, taskId:'tester-command', label:'Run integration checks', background: false }
  const publish = (runId, activity) => app.evaluate((_electron, event) =>
    globalThis.roomFixture.emitActivity('alpha', event.runId, event.activity), { runId, activity })
  const summary = id => member(id).locator('[data-room-progress-summary]')
  const reviewerRow = page.getByRole('tooltip').locator('[data-room-command="reviewer-command"]')
  const statusGeometry = id => member(id).evaluate(card => {
    const status = card.querySelector('[data-room-status-line]')
    const detail = card.querySelector('[data-room-activity-line]')
    return [card.getBoundingClientRect().height, status.getBoundingClientRect().height, detail.getBoundingClientRect().height]
  })
  const headingGeometry = await member('reviewer').locator('[data-room-status-line]').evaluate(row => {
    const name = row.querySelector('[data-room-member-name]').getBoundingClientRect()
    const badge = row.querySelector('[data-room-status-badge]').getBoundingClientRect()
    return { gap: badge.left - name.right, aligned: Math.abs((badge.top + badge.bottom) - (name.top + name.bottom)) < 1 }
  })
  assert(headingGeometry.aligned && headingGeometry.gap > 0 && headingGeometry.gap < 10, 'the status badge sits directly beside the name')
  const originalStatusGeometry = await statusGeometry('reviewer')
  const readsBeforeProgress = await app.evaluate(() => globalThis.roomFixture.snapshotsRead)
  await publish('run-r', { phase:'running-command', detail:reviewerCommand.label, commands:[reviewerCommand] })
  await summary('reviewer').hover()
  await reviewerRow.getByText('12 chars of output').waitFor()
  assert.equal(await reviewerRow.getByText('Background', { exact:true }).count(), 1)
  assert.deepEqual(await statusGeometry('reviewer'), originalStatusGeometry, 'starting a command leaves the card height unchanged')
  const progressedCommand = { ...reviewerCommand, outputChars: 2048 }
  await publish('run-r', { phase:'running-command', detail:progressedCommand.label, commands:[progressedCommand] })
  await reviewerRow.getByText('2,048 chars of output').waitFor()
  await publish('run-r', { phase:'editing-file', detail:'src/fixture.ts', commands:[progressedCommand] })
  await summary('reviewer').getByText('Editing a file · src/fixture.ts', { exact:true }).waitFor()
  const testerRun = await app.evaluate(() => globalThis.roomFixture.alpha.runs.find(run => run.memberId === 'tester' && run.status === 'running').id)
  const finishedCommand = { ...testerCommand, taskId:'finished-command', label:'Check short output' }
  await publish(testerRun, { phase:'running-command', detail:finishedCommand.label, commands:[finishedCommand] })
  await summary('tester').hover()
  const commandRow = page.getByRole('tooltip').locator('[data-room-command="finished-command"]')
  await commandRow.waitFor()
  assert.equal(await summary('tester').textContent(), finishedCommand.label)
  await publish(testerRun, { phase:'running-command', detail:finishedCommand.label, commands:[] })
  await commandRow.waitFor({ state: 'detached' })
  assert.equal(await summary('tester').textContent(), finishedCommand.label, 'finishing a command holds its label until the next action')
  await publish(testerRun, { phase:'codemode', detail:'Inspect the migration result', commands:[testerCommand] })
  await summary('tester').getByText('Running Code Mode · Inspect the migration result', { exact:true }).waitFor()
  await summary('tester').hover()
  await page.getByRole('tooltip').locator('[data-room-command="tester-command"]').waitFor()
  await publish(testerRun, { phase:'editing-file', detail:'src/nested.ts', codemodeDescription:'Inspect the migration result', commands:[testerCommand] })
  await summary('tester').getByText('Editing a file · src/nested.ts', { exact:true }).waitFor()
  assert.equal(await page.getByRole('tooltip').locator('[data-room-codemode]').textContent(), 'Running Code Mode · Inspect the migration result')
  assert.equal(await app.evaluate(() => globalThis.roomFixture.snapshotsRead), readsBeforeProgress, 'activity updates do not fetch room snapshots')
  assert.equal(await alpha.getByText('PRIVATE_COMMAND_OUTPUT').count(), 0)
  assert.equal(await alpha.locator('[role="log"]').getByText(/Inspect the migration result|Check the fixture|src\/fixture\.ts/).count(), 0)
  await screenshot('room-activity')
  await publish(testerRun, { phase:'writing', editTarget:'src/nested.ts', commands:[testerCommand] })
  await summary('tester').getByText('Writing a reply', { exact:true }).waitFor()
  await page.getByRole('tooltip').getByText('Latest edit · src/nested.ts', { exact:true }).waitFor()
  const longTarget = `src/${'long-folder/'.repeat(20)}review.ts`
  await publish('run-r', { phase:'editing-file', detail:longTarget, commands:[progressedCommand, { ...progressedCommand, taskId:'second-reviewer-command' }] })
  const longStatus = summary('reviewer').getByText(`Editing a file · ${longTarget}`, { exact:true })
  await longStatus.waitFor()
  assert(await longStatus.evaluate(node => node.scrollWidth > node.clientWidth), 'long status is truncated')
  assert.deepEqual(await statusGeometry('reviewer'), originalStatusGeometry, 'long paths and additional commands do not increase status height')

  await member('reviewer').getByRole('button', { name: 'Stop Reviewer', exact: true }).click()
  await alpha.locator('[data-room-member="reviewer"][data-room-member-status="stopping"]').waitFor()
  await summary('reviewer').hover()
  await reviewerRow.getByText('Stopping', { exact:true }).waitFor()
  assert.equal(await summary('reviewer').textContent(), reviewerCommand.label)
  assert.deepEqual(await statusGeometry('reviewer'), originalStatusGeometry, 'stopping keeps the same status height')
  assert.equal(await member('reviewer').locator('[data-room-edit-member]').count(), 0, 'cleanup retains member ownership')
  await app.evaluate(() => globalThis.roomFixture.settleStops('alpha'))
  await alpha.locator('[data-room-member="reviewer"][data-room-member-status="stopped"]').waitFor()
  await reviewerRow.waitFor({ state: 'detached' })
  assert.deepEqual(await statusGeometry('reviewer'), originalStatusGeometry, 'settling keeps the same status height')
  assert.equal(await member('tester').locator('[data-room-edit-member]').count(), 0, 'A running bot cannot be configured')

  await member('reviewer').getByRole('button', { name: 'Configure Reviewer in this room', exact: true }).click()
  const memberDialog = member('reviewer').locator('[data-room-member-editor]')
  await memberDialog.getByRole('button', { name: 'Model', exact: true }).click()
  await page.getByRole('option', { name: /Alternate Model/ }).click()
  await memberDialog.getByRole('button', { name: 'Thinking level' }).click()
  await page.getByRole('option', { name: 'High', exact: true }).click()
  await memberDialog.getByRole('button', { name: 'Save', exact: true }).click()
  await memberDialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await app.evaluate(() => globalThis.roomFixture.alpha.members[0].model), { providerId: 'fixture', id: 'alternate' })
  assert.equal(await app.evaluate(() => globalThis.roomFixture.alpha.members[0].thinkingLevel), 'high')

  await member('reviewer').getByRole('button', { name: 'Configure Reviewer in this room', exact: true }).click()
  await memberDialog.getByRole('button', { name: 'Thinking level' }).click()
  await page.getByRole('option', { name: 'Use bot’s default thinking level', exact: true }).click()
  await memberDialog.getByRole('button', { name: 'Save', exact: true }).click()
  await memberDialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await app.evaluate(() => globalThis.roomFixture.alpha.members[0].model), { providerId: 'fixture', id: 'alternate' })
  assert.equal(await app.evaluate(() => globalThis.roomFixture.alpha.members[0].thinkingLevel), null)

  await alpha.locator('[data-room-composer-stop]').click()
  await alpha.getByText('Bots are paused. Messages can still be sent.').waitFor()
  await alpha.locator('[data-room-member="tester"][data-room-member-status="stopping"]').waitFor()
  await summary('tester').hover()
  await page.getByRole('tooltip').locator('[data-room-command="tester-command"][data-room-command-status="stopping"]').waitFor()
  await app.evaluate(() => globalThis.roomFixture.settleStops('alpha'))
  await page.getByRole('tooltip').locator('[data-room-command="tester-command"]').waitFor({ state: 'detached' })
  await alpha.locator('[data-room-stop-all]').click()
  await alpha.getByText('Bots are paused. Messages can still be sent.').waitFor({ state: 'hidden' })
  await alpha.locator('[data-room-stop-all]').click()
  await alpha.getByText('Bots are paused. Messages can still be sent.').waitFor()

  await editor.fill('Draft stays in Alpha')
  await view.locator('[data-room-list-item="beta"]').click()
  const beta = view.locator('[data-room-conversation="beta"]')
  await beta.getByText('Beta-only text.', { exact: true }).waitFor()
  assert.equal(await beta.getByText('Draft stays in Alpha').count(), 0)
  await beta.locator('[data-prompt-editor]').fill('@')
  assert.deepEqual(await beta.getByRole('option').allTextContents(), ['@allEveryone', '@writerWriter'])
  await view.locator('[data-room-list-item="alpha"]').click()
  await editor.waitFor()
  assert.equal((await editor.innerText()).trim(), 'Draft stays in Alpha')
  assert.equal(Number(await resize.getAttribute('aria-valuenow')), resizedWidth)
  assert.equal((await list.boundingBox()).width, resizedListWidth, 'switching rooms preserves the preferred list width')
  const calls = await app.evaluate(() => globalThis.roomFixture.calls)
  assert.deepEqual(calls.find(([name]) => name === 'stopMember')?.[1], { roomId: 'alpha', memberId: 'reviewer' })
  assert.deepEqual(calls.filter(([name]) => name === 'setPaused').map(([, input]) => input), [
    { roomId: 'alpha', paused: true }, { roomId: 'alpha', paused: false }, { roomId: 'alpha', paused: true }
  ])
  assert.equal(calls.find(([name]) => name === 'send')?.[1].text, '@tester confirm the second result')
  assert.equal(calls.find(([name]) => name === 'send')?.[1].replyTo, 'b')

  const filterLabel = 'Filter bot messages'
  const filterButton = alpha.getByRole('button', { name: filterLabel })
  const filters = page.getByRole('dialog', { name: filterLabel })
  const reviewerOption = filters.getByRole('checkbox', { name: 'Reviewer (@reviewer)' })
  const testerOption = filters.getByRole('checkbox', { name: 'Tester (@tester)' })
  await filterButton.press('Enter')
  await reviewerOption.waitFor()
  assert(await reviewerOption.isChecked())
  assert(await testerOption.isChecked())
  const showAll = filters.getByRole('button', { name: 'Show all', exact: true })
  assert(await showAll.isHidden())
  const filterHeight = () => filters.evaluate(dialog => dialog.offsetHeight)
  const allBotsHeight = await filterHeight()
  await testerOption.press('Space')
  await richMessage.waitFor({ state: 'detached' })
  await alpha.getByText(/confirm the second result/).waitFor()
  assert(await reviewerOption.isChecked())
  assert(await reviewerOption.isDisabled(), 'the last visible bot cannot be deselected')
  assert.equal(await filterHeight(), allBotsHeight, 'deselecting a bot keeps the filter height unchanged')
  await screenshot('room-bot-filter')
  await testerOption.press('Escape')
  await filters.waitFor({ state: 'hidden' })
  assert(await filterButton.evaluate(element => document.activeElement === element))
  await view.locator('[data-room-list-item="beta"]').click()
  await beta.getByText('Beta-only text.', { exact: true }).waitFor()
  await view.locator('[data-room-list-item="alpha"]').click()
  await alpha.getByText(/confirm the second result/).waitFor()
  assert.equal(await richMessage.count(), 0, 'room selections survive switching rooms')
  await filterButton.click()
  await showAll.click()
  await richMessage.waitFor()
  assert(await showAll.isHidden())
  assert.equal(await filterHeight(), allBotsHeight, 'showing all bots keeps the filter height unchanged')
  await reviewerOption.press('Escape')

  await view.getByRole('button', { name: 'New room', exact: true }).click()
  const createDialog = page.getByRole('dialog', { name: 'New room', exact: true })
  await createDialog.getByRole('textbox', { name: 'Room name' }).fill('Created room')
  await createDialog.getByRole('button', { name: 'Choose a folder' }).click()
  await createDialog.getByRole('checkbox', { name: 'Writer · @writer' }).click()
  await createDialog.getByRole('button', { name: 'Save', exact: true }).click()
  const created = view.locator('[data-room-conversation="created"]')
  await created.getByRole('heading', { name: 'Created room' }).waitFor()
  await created.getByText('/fixture/picked-room-project').waitFor()
  await created.getByRole('button', { name: 'Edit room', exact: true }).click()
  const editDialog = page.getByRole('dialog', { name: 'Edit room', exact: true })
  await editDialog.getByRole('textbox', { name: 'Room name' }).fill('Renamed room')
  await app.evaluate(() => globalThis.roomFixture.pickFolder('/fixture/new-project'))
  await editDialog.getByRole('button', { name: '/fixture/picked-room-project' }).click()
  await editDialog.getByRole('button', { name: '/fixture/new-project' }).waitFor()
  await editDialog.getByRole('button', { name: 'Save', exact: true }).click()
  await created.getByRole('heading', { name: 'Renamed room' }).waitFor()
  await created.getByText('/fixture/new-project').waitFor()
  await created.getByRole('button', { name: 'Archive room', exact: true }).click()
  await page.getByText(/Archive “Renamed room”.*Settings → Archive → Chat rooms/).waitFor()
  const archiveDialog = page.getByRole('dialog', { name: 'Archive room', exact: true })
  await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Cancel')
  await archiveDialog.getByRole('button', { name: 'Archive room', exact: true }).click()
  await view.locator('[data-room-list-item="created"]').waitFor({ state: 'detached' })

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(600, 600))
  await listResize.waitFor({ state: 'hidden' })
  await listToggle.waitFor({ state: 'hidden' })
  await view.locator('[data-room-list-item="alpha"]').click()
  await alpha.locator('#room-members-panel').waitFor({ state: 'hidden' })
  assert.equal(await resize.count(), 0)
  assert.equal(await listResize.isVisible(), false)
  assert.equal(await listToggle.isVisible(), false)
  await alpha.getByRole('button', { name: 'Bot activity', exact: true }).click()
  const narrowMembers = page.getByRole('dialog', { name: 'Bot activity', exact: true })
  await narrowMembers.getByText('Reviewer', { exact: true }).waitFor()
  await narrowMembers.getByRole('button', { name: 'Configure Reviewer in this room' }).click()
  await narrowMembers.locator('[data-room-member-editor="reviewer"]').waitFor()
  await screenshot('room-members-compact')
  await narrowMembers.getByRole('button', { name: 'Edit room', exact:true }).click()
  await narrowMembers.waitFor({ state: 'hidden' })
  await editDialog.getByRole('button', { name: 'Cancel', exact: true }).click()

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1310, 820))
  const nav = page.locator('.workspace-navigation')
  await roomTitlebar.getByRole('button', { name: 'Back to workspace' }).click({position:{x:5,y:5}})
  await view.waitFor({ state: 'detached' })
  await nav.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Archive', exact: true }).click()
  await page.getByRole('tab', { name: 'Sessions', exact: true }).waitFor()
  assert.equal(await page.locator('[data-archived-room]').count(), 0)
  await page.getByRole('tab', { name: 'Chat rooms', exact: true }).click()
  const oldRoom = page.locator('[data-archived-room="legacy"]')
  const archivedRoom = page.locator('[data-archived-room="created"]')
  await archivedRoom.getByText('Renamed room').waitFor()
  const archiveSearch = page.getByRole('textbox', { name: 'Search room names or project paths' })
  const filterProject = async name => {
    await page.getByRole('button', { name: 'Filter by project' }).click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  assert.deepEqual(await oldRoom.locator('button').allTextContents(), ['Restore room', 'Delete permanently'])
  assert.equal(await oldRoom.locator('button svg').count(), 2)
  await archiveSearch.fill('  RENAMED ')
  await oldRoom.waitFor({ state: 'detached' })
  await archivedRoom.waitFor()
  await filterProject('No project')
  await page.getByText('No matching rooms', { exact: true }).waitFor()
  await archiveSearch.fill('')
  await oldRoom.waitFor()
  await filterProject('new-project')
  await oldRoom.waitFor({ state: 'detached' })
  await filterProject('All projects')
  await archiveSearch.fill('  /FIXTURE/new-PROJECT  ')
  await archivedRoom.waitFor()
  await oldRoom.waitFor({ state: 'detached' })
  await page.getByRole('tab', { name: 'Sessions', exact: true }).click()
  assert.equal(await page.getByRole('textbox', { name: 'Search titles or project paths' }).inputValue(), '')
  await page.getByRole('tab', { name: 'Chat rooms', exact: true }).click()
  assert.equal(await archiveSearch.inputValue(), '  /FIXTURE/new-PROJECT  ')
  await archiveSearch.fill('')
  await oldRoom.waitFor()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(600, 600))
  await page.waitForFunction(() => window.innerWidth <= 600)
  assert(await archivedRoom.evaluate(row => row.scrollWidth <= row.clientWidth + 1), 'archive actions fit a narrow window')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1310, 820))
  const deleteOld = oldRoom.getByRole('button', { name: 'Delete permanently' })
  await deleteOld.click()
  const deleteTitle = page.getByRole('heading', { name: 'Permanently delete “Old room”?' })
  await deleteTitle.waitFor()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await deleteTitle.waitFor({ state: 'detached' })
  await deleteOld.click()
  await deleteTitle.waitFor()
  const confirmDelete = page.locator('button:not([data-archived-room] button)').filter({ hasText: /^Delete permanently$/ })
  await confirmDelete.hover()
  const danger = await confirmDelete.evaluate(async button => {
    await Promise.all(button.getAnimations().map(animation => animation.finished))
    const context = document.createElement('canvas').getContext('2d')
    context.fillStyle = getComputedStyle(button).backgroundColor
    context.fillRect(0, 0, 1, 1)
    return { alpha: context.getImageData(0, 0, 1, 1).data[3], color: getComputedStyle(button).color }
  })
  assert(danger.alpha > 0 && danger.alpha < 80, 'hover keeps a translucent warning tint, not a solid red fill')
  assert.equal(danger.color, await deleteOld.evaluate(button => getComputedStyle(button).color), 'both delete actions use the same warning text')
  await confirmDelete.click()
  await oldRoom.waitFor({ state: 'detached' })
  await archivedRoom.getByRole('button', { name: 'Restore room' }).click()
  await page.getByText('No archived rooms', { exact: true }).waitFor()
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click()
  await page.getByRole('radio', { name: '简体中文', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN')
  await page.getByRole('button', { name: '返回对话', exact: true }).click()
  await page.locator('.window-page').waitFor({ state: 'detached' })
  await nav.getByRole('button', { name: '聊天室', exact: true }).click()
  await view.locator('[data-room-list-item="created"]').waitFor()
  await member('reviewer').getByText('审查者', { exact: true }).waitFor()
  await member('tester').getByText('Tester', { exact: true }).waitFor()
  assert.equal(await alpha.locator('[data-room-message="a"]').getAttribute('aria-label'), '审查者')
  assert.equal(await richMessage.getAttribute('aria-label'), 'Tester')
  await richMessage.getByText(/^审查者 · @tester Check the migration/).waitFor()
  const firstMessage = alpha.locator('[data-room-message="a"]')
  await firstMessage.getByRole('button', { name: '回复 审查者', exact: true }).click()
  await composer.getByText(/^正在回复 审查者/).waitFor()
  await editor.fill('@')
  const localizedSuggestions = alpha.getByRole('listbox', { name: '点名聊天室成员', exact: true })
  await localizedSuggestions.getByRole('option', { name: /@reviewer.*审查者/ }).waitFor()
  await localizedSuggestions.getByRole('option', { name: /@tester.*Tester/ }).waitFor()
  await editor.press('Escape')
  await alpha.getByRole('button', { name: '编辑聊天室', exact: true }).click()
  const localizedEdit = page.getByRole('dialog', { name: '编辑聊天室', exact: true })
  await localizedEdit.getByRole('checkbox', { name: '审查者 · @reviewer' }).waitFor()
  await localizedEdit.getByRole('checkbox', { name: 'Tester · @tester' }).waitFor()
  await localizedEdit.getByRole('button', { name: '取消', exact: true }).click()

  const openClear = async (name) => {
    await alpha.getByRole('button', { name, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await dialog.waitFor()
    return dialog
  }
  const confirmClear = async (name) => {
    const dialog = await openClear(name)
    await dialog.getByRole('button', { name, exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
  }
  const contextDialog = await openClear('清空上下文')
  await page.waitForFunction(() => document.activeElement?.textContent.trim() === '取消')
  await contextDialog.getByRole('button', { name: '取消', exact: true }).press('Escape')
  await contextDialog.waitFor({ state: 'hidden' })
  assert.equal(await alpha.getByRole('separator', { name: '上下文已清空 · 新对话开始' }).count(), 0)
  await confirmClear('清空上下文')
  const contextDivider = alpha.getByRole('separator', { name: '上下文已清空 · 新对话开始' })
  await contextDivider.waitFor()
  await richMessage.waitFor()
  assert.equal(await firstMessage.getByRole('button', { name: '回复 审查者', exact: true }).count(), 0)
  assert.equal(await composer.getByText(/^正在回复 审查者/).count(), 0)
  assert.equal((await editor.innerText()).trim(), '@')
  await screenshot('room-context-divider')

  await app.evaluate(() => globalThis.roomFixture.appendPage())
  await view.locator('[data-room-list-item="beta"]').click()
  await beta.getByText('Beta-only text.', { exact: true }).waitFor()
  await view.locator('[data-room-list-item="alpha"]').click()
  const older = alpha.getByRole('button', { name: '加载更早的消息', exact: true })
  await older.waitFor()
  await app.evaluate(() => globalThis.roomFixture.holdEarlier())
  await older.click()
  await alpha.getByRole('button', { name: '加载中…', exact: true }).waitFor()
  await confirmClear('清空聊天记录')
  await alpha.getByText('发送消息开始聊天。', { exact: true }).waitFor()
  await app.evaluate(() => globalThis.roomFixture.releaseEarlier())
  await editor.fill('清屏后的消息')
  await composer.getByRole('button', { name: '发送到聊天室', exact: true }).click()
  await alpha.locator('[data-room-message]').getByText('清屏后的消息', { exact: true }).waitFor()
  assert.equal(await alpha.locator('[data-room-message]').count(), 1)
  assert.equal(await contextDivider.count(), 0)
  assert.equal(await older.count(), 0)

  const localizedFilter = alpha.getByRole('button', { name: '筛选 Bot 消息' })
  await localizedFilter.click()
  const localizedFilters = page.getByRole('dialog', { name: '筛选 Bot 消息' })
  const localizedReviewer = localizedFilters.getByRole('checkbox', { name: '审查者 (@reviewer)' })
  await localizedReviewer.click()
  await localizedReviewer.press('Escape')
  await editor.fill('重置前的草稿')
  await confirmClear('重置聊天室')
  await alpha.getByText('发送消息开始聊天。', { exact: true }).waitFor()
  assert.equal((await editor.innerText()).trim(), '')
  assert.equal(await alpha.getByText('Bot 已暂停，仍可发送消息。', { exact: true }).count(), 0)
  assert.deepEqual(await app.evaluate(() => globalThis.roomFixture.alpha.members[0].model), { providerId: 'fixture', id: 'alternate' })
  await localizedFilter.click()
  await localizedReviewer.waitFor()
  assert(await localizedReviewer.isChecked())
  assert(await localizedFilters.getByRole('checkbox', { name: 'Tester (@tester)' }).isChecked())
  const clearCalls = await app.evaluate(() => globalThis.roomFixture.calls.filter(([event]) => event === 'clear').map(([, input]) => input))
  assert.deepEqual(clearCalls, ['context', 'history', 'reset'].map(action => ({ roomId: 'alpha', action })))
  assert.deepEqual(errors, [])
  console.log('PASS rooms UI: Markdown and composer, live work and stop cleanup, localized Bot filters, context dividers, transcript clear and room reset')
} finally {
  await app?.close().catch(() => {})
  await rm(temporary, { recursive: true, force: true })
}
