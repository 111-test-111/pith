/** Production Electron with an isolated profile and a loopback chat provider. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import electron from 'electron'
import { _electron } from 'playwright-core'

const repo = fileURLToPath(new URL('..', import.meta.url))
const root = await mkdtemp(join(tmpdir(), 'pith-composer-prediction-'))
const agent = join(root, 'agent'), profile = join(root, 'pi-app'), project = join(root, 'project')
const otherProject = join(root, 'other-project')
const settings = join(profile, 'app-settings.json')
const entry = join(root, 'launch.mjs')
const firstTitle = '请确认默认设置下不会请求输入预测。'
const first = '请检查灰字建议的键盘交互和切换会话后的恢复。'
const second = '请验证另一个会话的晚到建议是否被正确丢弃。'
const suggestion = 'Please exercise the suggestion with a deliberately narrow composer and confirm that every wrapped line remains visible before acceptance. Verify that either keyboard shortcut creates one native editing transaction, so Undo restores the empty draft without submitting a message. Finally, switch to another conversation and back to confirm that the original suggestion remains available whenever its draft is untouched.'
const uncached = '此会话在当前窗口尚未打开。'
const pickedName = 'picker-notes.txt', pickedPath = join(project, pickedName)
const pastedFile = 'clipboard-notes.txt'
const pastedName = 'clipboard-draft.png'
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const ordinaryDraft = '给另一个会话的未发送草稿。\n这段内容与自动建议无关。'
const late = '请筛选另一个聊天的延迟结果，只显示当前聊天自己的建议。'
const requests = []
const billedTokens = { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 }
let release, lateClosed = false

function finish(response, text, number) {
  if (response.destroyed) return
  response.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const chunk = (choices, usage) => `data: ${JSON.stringify({ id: `fixture-${number}`, object: 'chat.completion.chunk',
    created: number, model: 'prediction-fixture', choices, usage })}\n\n`
  response.end(chunk([{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }]) +
    chunk([{ index: 0, delta: {}, finish_reason: 'stop' }]) +
    chunk([], billedTokens) + 'data: [DONE]\n\n')
}

const provider = createServer(async (request, response) => {
  if (request.method !== 'POST' || !request.url.endsWith('/chat/completions')) {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'prediction-fixture' }] }))
    return
  }
  let raw = ''
  for await (const part of request) raw += part
  const body = JSON.parse(raw)
  // The auxiliary completion carries its bounded transcript as user JSON.
  const json = body.messages.find(message => message.role === 'user' && typeof message.content === 'string' && message.content.startsWith('[{"role":'))
  const proposal = json && JSON.parse(json.content)
  if (proposal) assert.ok(proposal.every(part => ['user', 'assistant', 'summary'].includes(part.role) && typeof part.text === 'string'))
  requests.push(proposal ? 'prediction' : 'chat')
  const number = requests.length
  const suggestionReply = text => JSON.stringify({ kind: 'ask', userQuote: proposal.findLast(part => part.role === 'user').text, text })
  if (proposal?.findLast(part => part.role === 'user')?.text === second) {
    response.on('close', () => { lateClosed = true })
    release = () => finish(response, suggestionReply(late), number)
  } else finish(response, proposal ? suggestionReply(suggestion) : '现有编辑器支持原生输入和撤销，可以在实际窗口里验证。', number)
})

async function waitFor(check, label) {
  for (let i = 0; i < 300; i++) { if (await check()) return; await delay(25) }
  assert.fail('Timed out waiting for ' + label)
}

let app
try {
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  const origin = `http://127.0.0.1:${provider.address().port}`
  await Promise.all([agent, profile, project, otherProject].map(path => mkdir(path, { recursive: true })))
  await writeFile(settings, JSON.stringify({ cwd: project, folders: [project, otherProject], startup: 'resume',
    contextFiles: false, autoNameSessions: false, checkpointsEnabled: false }))
  await writeFile(join(agent, 'auth.json'), JSON.stringify({ fixture: { type: 'api_key', key: 'loopback-test-key' } }), { mode: 0o600 })
  await writeFile(join(agent, 'models.json'), JSON.stringify({ providers: { fixture: {
    baseUrl: origin + '/v1', api: 'openai-completions', models: [{ id: 'prediction-fixture', name: 'Prediction Fixture',
      reasoning: false, input: ['text'], contextWindow: 32768, maxTokens: 4096 }]
  } } }))
  await writeFile(join(agent, 'settings.json'), JSON.stringify({ defaultProvider: 'fixture', defaultModel: 'prediction-fixture',
    retry: { enabled: false }, compaction: { enabled: false }, packages: [], extensions: [], skills: [], prompts: [], themes: [] }))
  await writeFile(pickedPath, 'Attachment from a file picker.')
  await writeFile(join(project, pastedFile), 'Attachment from the clipboard.')
  await writeFile(entry, `import { app, ipcMain } from 'electron'
// Defer individual invocations without changing normal app or provider behavior.
const gates = new Map()
if (process.env.PITH_FIXTURE_HOLD_PREDICTION === '1') gates.set('pi:composerPrediction', null)
globalThis.predictionFixture = {
  hold: key => { if (gates.has(key)) throw Error('Already held: ' + key); gates.set(key, null) },
  waiting: key => !!gates.get(key),
  finish: (key, outcome) => { const resolve = gates.get(key); gates.delete(key); resolve(outcome) },
  unholdUnused: key => {
    if (gates.get(key) !== null) throw Error('Expected an unused IPC gate: ' + key)
    gates.delete(key)
  }
}
const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) => handle(channel, async (event, ...args) => {
  const specific = typeof args[0] === 'string' && channel + ':' + args[0]
  const key = specific && gates.has(specific) ? specific : gates.has(channel) ? channel : null
  if (key) {
    const outcome = await new Promise(resolve => gates.set(key, resolve))
    if (outcome === 'reject') throw Error('Fixture rejected ' + key)
    if (outcome === 'empty') return []
    if (outcome === 'null') return null
  }
  return listener(event, ...args)
})
app.setAppPath(${JSON.stringify(repo)})
app.setPath('appData', ${JSON.stringify(root)})
const realFetch = globalThis.fetch
globalThis.fetch = (url, options) => String(url.url ?? url).startsWith(${JSON.stringify(origin + '/')})
  ? realFetch(url, options) : Promise.reject(new Error('Offline composer prediction fixture'))
await import(${JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href)})
`)
  const launch = async ({ holdPrediction = false } = {}) => {
    const env = { ...process.env, PI_CODING_AGENT_DIR: agent, PITH_CDP_PORT: '0',
      PITH_FIXTURE_HOLD_PREDICTION: holdPrediction ? '1' : '0' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.ELECTRON_RENDERER_URL
    app = await _electron.launch({ executablePath: electron, args: [entry], env })
    const page = await app.firstWindow()
    page.setDefaultTimeout(12_000)
    await page.locator('[data-main-composer][data-prompt-editor]').waitFor()
    if (await page.evaluate(() => localStorage.getItem('pi-app:locale')) !== 'zh-CN') {
      await page.evaluate(() => localStorage.setItem('pi-app:locale', 'zh-CN'))
      await page.reload()
    }
    await page.getByRole('textbox', { name: '发送给 Pith 的消息' }).waitFor()
    return page
  }
  const option = page => page.getByRole('checkbox', { name: '下一条消息建议' })
  const openSettings = async page => {
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await option(page).waitFor()
  }
  const closeSettings = async page => {
    await page.getByRole('button', { name: '返回对话', exact: true }).click()
    await page.getByRole('button', { name: '返回对话', exact: true }).waitFor({ state: 'detached' })
  }
  const enabled = page => page.evaluate(async () => (await window.pi.appInfo()).composerPredictions)

  const editorFor = page => page.locator('[data-main-composer][data-prompt-editor]')
  const ghostFor = page => page.locator('[data-composer-prediction]')
  let page = await launch(), editor = editorFor(page), ghost = ghostFor(page)
  const restart = async options => {
    const child = app.process()
    await Promise.all([
      app.waitForEvent('close', { timeout: 12_000 }),
      app.evaluate(({ app }) => { setImmediate(() => app.quit()) })
    ])
    assert.equal(child.exitCode, 0, 'Electron quits cleanly before the profile is reopened')
    app = undefined
    page = await launch(options)
    editor = editorFor(page)
    ghost = ghostFor(page)
  }
  const noGhost = () => ghost.waitFor({ state: 'detached' })
  const sessionRow = text => page.locator('[data-session-row]').filter({ hasText: text })
  const transcriptText = text => page.locator('[data-slot="message-scroller"] [role="log"]').getByText(text, { exact: true })
  const usage = () => page.evaluate(async () => {
    const { sessionPath, tokens, cost, userMessages, assistantMessages } = await window.pi.contextDetail()
    return { sessionPath, tokens, cost, userMessages, assistantMessages }
  })
  const viewport = page.locator('[data-prompt-viewport]').filter({ has: editor })
  const hold = key => app.evaluate((_, name) => globalThis.predictionFixture.hold(name), key)
  const waiting = key => waitFor(() => app.evaluate((_, name) => globalThis.predictionFixture.waiting(name), key), key)
  const finishIpc = (key, outcome) => app.evaluate((_, args) => globalThis.predictionFixture.finish(...args), [key, outcome])
  const attach = (type, name, image = null, fileNames = []) => editor.evaluate((node, { type, name, image, fileNames }) => {
    const file = image
      ? new File([Uint8Array.from(atob(image), c => c.charCodeAt(0))], name, { type: 'image/png' })
      : new File(['attachment fixture'], name, { type: 'text/plain' })
    const data = new DataTransfer()
    data.items.add(file)
    for (const fileName of fileNames) data.items.add(new File(['attachment fixture'], fileName, { type: 'text/plain' }))
    node.dispatchEvent(type === 'paste'
      ? new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
      : new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
    return window.pi.pathForFile(file)
  }, { type, name, image, fileNames })
  const pickFile = () => page.locator('input[hidden][type=file]:not([accept])').setInputFiles(pickedPath)
  const removeAttachment = name => page.getByRole('button', { name: `移除 ${name}`, exact: true })
  const removePickedFile = async () => {
    await page.getByRole('button', { name: `打开 ${pickedName}`, exact: true }).hover()
    await removeAttachment(pickedName).click()
  }
  const pastedImage = () => page.getByAltText(pastedName, { exact: true })
  const waitPastedImage = async () => {
    const image = pastedImage()
    await image.waitFor()
    await removeAttachment(pastedName).waitFor()
    assert.equal(await image.getAttribute('src'), `data:image/png;base64,${png}`)
    assert.deepEqual(await image.evaluate(async node => {
      await node.decode()
      return [node.naturalWidth, node.naturalHeight]
    }), [1, 1], 'the pathless image chip contains a decodable PNG')
  }
  const noAttachments = async () => {
    await removeAttachment(pickedName).waitFor({ state: 'detached' })
    await removeAttachment(pastedName).waitFor({ state: 'detached' })
    await pastedImage().waitFor({ state: 'detached' })
  }
  // Add a real sidebar row after startup so the renderer has never opened it.
  const uncachedDir = join(agent, 'sessions', 'uncached-fixture')
  await mkdir(uncachedDir, { recursive: true })
  const timestamp = new Date().toISOString()
  await writeFile(join(uncachedDir, 'uncached.jsonl'), [
    { type: 'session', version: 3, id: 'prediction-ui-uncached', timestamp, cwd: project },
    { type: 'message', id: 'abcd1234', parentId: null, timestamp, message: { role: 'user', content: uncached, timestamp: Date.parse(timestamp) } }
  ].map(row => JSON.stringify(row)).join('\n') + '\n')
  const draft = () => editor.evaluate(node => node.innerText.replace(/\n$/, ''))
  const waitDraft = text => waitFor(async () => await draft() === text, `draft ${text}`)
  const cutDraft = async () => {
    await editor.press('ControlOrMeta+a')
    await editor.press('ControlOrMeta+x')
  }
  const openChat = async (title, turn) => {
    await sessionRow(title).click()
    await transcriptText(turn).waitFor()
  }
  const send = async text => {
    const count = await page.evaluate(() => window.predictionSettled)
    await editor.fill(text)
    await editor.press('Enter')
    await page.waitForFunction(previous => window.predictionSettled > previous, count)
    await waitDraft('')
  }
  await page.evaluate(() => {
    window.predictionSettled = 0
    window.pi.onEvent(event => { if (event.type === 'agent_settled' && !event.continuing) window.predictionSettled++ })
  })

  assert.equal(await enabled(page), false)
  await send(firstTitle)
  await delay(350)
  assert.deepEqual(requests, ['chat'])
  assert.equal(await ghost.count(), 0)

  await openSettings(page)
  assert.equal(await option(page).getAttribute('aria-checked'), 'false')
  await option(page).click()
  await waitFor(() => enabled(page), 'opt-in saved by main')
  await closeSettings(page)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 800))
  await hold('pi:composerPrediction')
  await send(first)
  await waiting('pi:composerPrediction')
  await finishIpc('pi:composerPrediction', 'null')
  await delay(350) // an idle refusal must not loop through the debounce
  assert.deepEqual(requests, ['chat', 'chat'])
  await editor.fill('temporary draft')
  await editor.fill('')
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), suggestion, 'a genuine eligibility change can recover a refused prediction')
  await viewport.evaluate(node => { node.style.width = '235px' })
  await waitFor(() => ghost.evaluate(node => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const lines = [...range.getClientRects()]
    const field = node.closest('[data-prompt-viewport]').getBoundingClientRect()
    return lines.length > 8 && lines[0].top >= field.top && lines.at(-1).bottom <= field.bottom
  }), 'the full suggestion wraps past the eight-row editor cap without clipping')
  await viewport.evaluate(node => { node.style.maxHeight = '3lh' })
  await editor.press('ArrowRight')
  await waitDraft('')
  await editor.press('Tab')
  await waitDraft('')
  assert.equal(await editor.evaluate(node => document.activeElement === node), false, 'Tab cannot accept a clipped preview')
  // Resizing in production reflows the same native editor, not its subtree.
  await viewport.evaluate(node => { node.style.maxHeight = '50vh' })
  assert.equal(await draft(), '', 'grey text is outside the draft')
  assert.equal(await editor.evaluate(node => document.getElementById(node.getAttribute('aria-describedby'))?.textContent.includes('按 Tab')), true)

  await editor.press('Enter')
  await waitDraft('')
  await editor.press('Shift+Tab')
  await waitDraft('')
  assert.equal(await editor.evaluate(node => document.activeElement === node), false, 'backward focus navigation passes through')
  await editor.press('Tab')
  await waitDraft(suggestion)
  await ghost.waitFor({ state: 'detached' })
  await editor.press('ControlOrMeta+z')
  await waitDraft('')
  await ghost.waitFor()
  await editor.press('ArrowRight')
  await waitDraft(suggestion)
  await editor.press('ControlOrMeta+z')
  await waitDraft('')
  await ghost.waitFor()
  assert.deepEqual(requests, ['chat', 'chat', 'prediction'], 'accepting either key only fills the draft')

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '规', selectionStart: 1, selectionEnd: 1 })
  await waitDraft('规')
  await ghost.waitFor({ state: 'detached' })
  for (const key of ['Tab', 'ArrowRight', 'Enter']) await editor.dispatchEvent('keydown', { key, isComposing: true })
  await waitDraft('规')
  await cdp.send('Input.insertText', { text: '规划' })
  await waitDraft('规划')
  await cdp.detach()
  await editor.fill('')
  await ghost.waitFor()
  assert.deepEqual(requests, ['chat', 'chat', 'prediction'], 'IME keeps the draft and clearing it reuses the suggestion')
  await viewport.evaluate(node => { node.style.width = '' })

  await hold('files:search:paste-missing.txt')
  await hold('files:search:drop-rejected.txt')
  await attach('paste', 'paste-missing.txt')
  await waiting('files:search:paste-missing.txt')
  await noGhost()
  await editor.press('Tab')
  await waitDraft('')
  await attach('drop', 'drop-rejected.txt')
  await waiting('files:search:drop-rejected.txt')
  await finishIpc('files:search:paste-missing.txt', 'empty')
  await editor.press('ArrowRight')
  await waitDraft('')
  assert.equal(await ghost.count(), 0, 'one finished lookup cannot release another pending attachment')
  await finishIpc('files:search:drop-rejected.txt', 'reject')
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), suggestion, 'failed or empty lookups restore the untouched draft preview')

  await hold('files:read')
  await pickFile()
  await waiting('files:read')
  await noGhost()
  await editor.press('Tab')
  await waitDraft('')
  await finishIpc('files:read', 'pass')
  const remove = removeAttachment(pickedName)
  await remove.waitFor()
  assert.equal(await ghost.count(), 0, 'a resolved attachment continues to block the preview')
  await removePickedFile()
  await ghost.waitFor()

  const pastedFileLookup = `files:search:${pastedFile}`
  await hold(pastedFileLookup)
  await attach('paste', pastedFile)
  await waiting(pastedFileLookup)
  await noGhost()
  await editor.press('ControlOrMeta+z')
  await ghost.waitFor()
  await finishIpc(pastedFileLookup, 'pass')
  assert.ok(await page.evaluate(async name => (await window.pi.searchFiles(name)).some(file => file.name === name), pastedFile))
  assert.equal(await removeAttachment(pastedFile).count(), 0, 'a successful late lookup cannot restore an undone paste')
  await editor.press('ControlOrMeta+Shift+z')
  await removeAttachment(pastedFile).waitFor()
  await editor.press('ControlOrMeta+z')
  await removeAttachment(pastedFile).waitFor({ state: 'detached' })
  await ghost.waitFor()

  await pickFile()
  await remove.waitFor()
  await editor.fill('Before paste')
  await attach('paste', pastedName, png, [pastedFile, pickedName])
  await waitPastedImage()
  await removeAttachment(pastedFile).waitFor()
  await page.keyboard.insertText(' then type')
  const secondPaste = 'another-clipboard-image.png'
  await attach('paste', secondPaste, png)
  await removeAttachment(secondPaste).waitFor()
  await editor.press('ControlOrMeta+z')
  await removeAttachment(secondPaste).waitFor({ state: 'detached' })
  await waitDraft('Before paste then type')
  await editor.press('ControlOrMeta+z')
  await waitDraft('Before paste')
  await editor.press('ControlOrMeta+z')
  await Promise.all([pastedImage(), removeAttachment(pastedFile)].map(item => item.waitFor({ state: 'detached' })))
  assert.equal(await remove.count(), 1, 'one undo removes the mixed paste and keeps the original copy of a duplicate file')
  await waitDraft('Before paste')
  await editor.press('ControlOrMeta+z')
  await waitDraft('')
  await removePickedFile()
  await ghost.waitFor()

  const firstRow = sessionRow(firstTitle)
  const uncachedRow = sessionRow(uncached)
  await firstRow.waitFor()
  await uncachedRow.waitFor()
  await hold('pi:newSession')
  await page.keyboard.press('ControlOrMeta+n')
  await waiting('pi:newSession')
  await noGhost()
  await editor.press('Tab')
  await waitDraft('')
  await hold('pi:openSession')
  await uncachedRow.click()
  await waiting('pi:openSession')
  // The source is still rendered until an uncached activation succeeds.
  assert.equal(await page.getByText(first, { exact: true }).count(), 1)
  const rejectedCreation = page.waitForEvent('console', { predicate: message => message.text().includes('new session failed') })
  await finishIpc('pi:newSession', 'reject')
  await rejectedCreation
  await editor.press('ArrowRight')
  await waitDraft('')
  assert.equal(await ghost.count(), 0, 'an older navigation cannot release the latest intent')
  await finishIpc('pi:openSession', 'reject')
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), suggestion, 'the latest failed navigation releases the source preview')

  await page.keyboard.press('ControlOrMeta+n')
  await ghost.waitFor({ state: 'detached' })
  await send(second)
  await waitFor(() => !!release, 'held prediction for the second conversation')
  const canceledUsage = await usage()
  assert.equal(canceledUsage.tokens.total, billedTokens.total_tokens, 'only the chat reply was billed')
  await hold('files:search:other-draft.txt')
  await attach('drop', 'other-draft.txt')
  await waiting('files:search:other-draft.txt')
  await waitFor(() => lateClosed, 'attachment intake aborts in-flight prediction even before a file resolves')
  await firstRow.click()
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), suggestion, 'another draft may predict while intake is pending in the previous draft')
  await finishIpc('files:search:other-draft.txt', 'empty')
  release()
  await sessionRow(second).click()
  await transcriptText(second).waitFor()
  await noGhost()
  await waitFor(async () => (await usage()).sessionPath === canceledUsage.sessionPath, 'activation of the canceled chat')
  assert.deepEqual(await usage(), canceledUsage, 'canceling the prediction adds no usage')
  await firstRow.click()
  await ghost.waitFor()
  const preview = await ghost.textContent()
  assert.equal(preview, suggestion)
  await waitFor(async () => (await usage()).tokens.total === 3 * billedTokens.total_tokens, 'two chat turns and one prediction receipt')
  const originalUsage = await usage()
  const expectedRequests = ['chat', 'chat', 'prediction', 'chat', 'prediction']
  assert.deepEqual(requests, expectedRequests)

  assert.equal(JSON.parse(await readFile(settings, 'utf8')).composerPredictions, true)
  await restart()
  assert.equal(await enabled(page), true, 'the fresh process loads the app-level preference')
  await transcriptText(first).waitFor()
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), preview, 'the same grey text is restored in the resumed chat')
  await waitDraft('')
  assert.deepEqual(await usage(), originalUsage, 'restoring the preview adds no usage or transcript messages')
  assert.deepEqual(requests, expectedRequests, 'restoring the preview does not call the provider')

  await sessionRow(second).click()
  await transcriptText(second).waitFor()
  await delay(350) // allow the prediction debounce to elapse before checking absence
  assert.equal(await ghost.count(), 0, 'a canceled prediction does not reappear after restart')
  assert.deepEqual(await usage(), canceledUsage, 'opening the canceled chat adds no usage')
  assert.deepEqual(requests, expectedRequests, 'opening the canceled chat does not retry the provider request')
  await sessionRow(firstTitle).click()
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), preview)
  await editor.press('Tab')
  // Quit before reading the draft or waiting for any background persistence.
  // Hold prediction IPC from process startup so neither restore nor Cut can
  // fetch the preview through this channel, even if a request starts early.
  await restart({ holdPrediction: true })
  await transcriptText(first).waitFor()
  await waitDraft(preview)
  assert.equal(await ghost.count(), 0, 'the saved draft is real text, not a grey preview')
  assert.deepEqual(await usage(), originalUsage, 'restoring the accepted draft does not add messages or usage')

  await cutDraft()
  await waitDraft('')
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), preview, 'Cut reveals the exact old preview while prediction IPC is blocked')
  assert.deepEqual(requests, expectedRequests, 'restoring and cutting the accepted draft does not call the provider')
  await editor.press('Tab')
  await waitDraft(preview)
  await app.evaluate(() => globalThis.predictionFixture.unholdUnused('pi:composerPrediction'))
  const editedDraft = preview + '\n\n编辑补充：保留原文和换行。'
  await editor.fill(editedDraft)
  await waitDraft(editedDraft)

  // The uncached fixture is a separate chat in the project containing the
  // file; the canceled second chat was created without a project.
  await openChat(uncached, uncached)
  await waitDraft('')
  await noAttachments()
  const ordinaryUsage = await usage()
  await editor.fill(ordinaryDraft)
  await pickFile()
  await removeAttachment(pickedName).waitFor()
  assert.equal(await attach('paste', pastedName, png), '', 'the synthetic pasted image has no filesystem path')
  await waitPastedImage()
  await restart()
  await transcriptText(uncached).waitFor()
  await waitDraft(ordinaryDraft)
  await removeAttachment(pickedName).waitFor()
  await waitPastedImage()
  await noGhost()

  await openChat(firstTitle, first)
  await waitDraft(editedDraft)
  await noAttachments()
  await noGhost()
  await openChat(uncached, uncached)
  await waitDraft(ordinaryDraft)
  await removePickedFile()
  await cutDraft()
  // Keep the pasted image as an attachment-only draft, but don't revive the
  // removed file or old text when reading that draft back from disk.
  await restart()
  await transcriptText(uncached).waitFor()
  await waitPastedImage()
  await waitDraft('')
  await removeAttachment(pickedName).waitFor({ state: 'detached' })
  await pastedImage().hover()
  await removeAttachment(pastedName).click()
  await noAttachments()

  await openChat(firstTitle, first)
  await waitDraft(editedDraft)
  await cutDraft()
  await ghost.waitFor()
  assert.equal(await ghost.textContent(), preview, 'clearing the edited draft reveals the unedited preview')
  await restart()
  await transcriptText(first).waitFor()
  await ghost.waitFor()
  await waitDraft('')
  assert.equal(await ghost.textContent(), preview, 'the cleared accepted draft does not come back on restart')
  assert.deepEqual(await usage(), originalUsage, 'editing and clearing the accepted draft does not add messages or usage')
  await openChat(uncached, uncached)
  await waitDraft('')
  await noAttachments()
  await noGhost()
  assert.deepEqual(await usage(), ordinaryUsage, 'restoring and clearing the ordinary draft does not add messages or usage')
  assert.deepEqual(requests, expectedRequests, 'draft restoration, edits and removals do not call the provider')
  await openChat(firstTitle, first)
  await ghost.waitFor()

  await openSettings(page)
  await waitFor(async () => await option(page).getAttribute('aria-checked') === 'true', 'restored settings checkbox')
  await option(page).click()
  await waitFor(async () => await enabled(page) === false, 'opt-out persisted')
  assert.equal(JSON.parse(await readFile(settings, 'utf8')).composerPredictions, false)
  await closeSettings(page)
  await noGhost()
  await restart()
  assert.equal(await enabled(page), false, 'opt-out survives another fresh process')
  await transcriptText(first).waitFor()
  await delay(350)
  assert.equal(await ghost.count(), 0, 'the saved preview stays hidden after opting out and restarting')
  await waitDraft('')
  assert.deepEqual(await usage(), originalUsage)
  assert.deepEqual(requests, expectedRequests, 'restart, draft acceptance, and opt-out make no extra provider requests')

  // The real project picker switches scopes rather than carrying an unsent
  // draft between projects. All three landing drafts are distinct from chat drafts.
  const noProject = '不使用项目'
  const projectPicker = () => page.getByRole('button', { name: '选择项目', exact: true })
  const waitLanding = async (scope, text) => {
    await projectPicker().waitFor()
    const label = scope === noProject ? '无项目' : scope
    await waitFor(async () => (await projectPicker().innerText()).trim() === label, `landing ${scope}`)
    await waitDraft(text)
  }
  const chooseLanding = async (scope, text) => {
    await projectPicker().click()
    await page.getByRole('option').filter({ has: page.getByText(scope, { exact: true }) }).click()
    await waitLanding(scope, text)
  }
  const projectDraft = '第一个项目的未发送草稿。\n第二行也要保留。'
  const otherProjectDraft = '第二个项目的另一份未发送草稿。'
  const independentDraft = '不属于任何项目的独立草稿。'
  await page.keyboard.press('ControlOrMeta+n')
  await waitLanding(noProject, '')
  await chooseLanding('project', '')
  await editor.fill(projectDraft)
  await pickFile()
  await removeAttachment(pickedName).waitFor()
  await chooseLanding('other-project', '')
  await noAttachments()
  await editor.fill(otherProjectDraft)
  await chooseLanding(noProject, '')
  await noAttachments()
  await editor.fill(independentDraft)
  await chooseLanding('project', projectDraft)
  await removeAttachment(pickedName).waitFor()

  await openChat(firstTitle, first)
  await waitDraft('')
  await noAttachments()
  await page.keyboard.press('ControlOrMeta+n')
  await waitLanding(noProject, independentDraft)
  // Give Quit no explicit wait for draft persistence, then load a new process.
  const updatedIndependentDraft = independentDraft + '\n退出前追加。'
  await editor.fill(updatedIndependentDraft)
  await restart()
  await waitLanding(noProject, updatedIndependentDraft)
  await noAttachments()
  await chooseLanding('other-project', otherProjectDraft)
  await noAttachments()
  await chooseLanding('project', projectDraft)
  await removeAttachment(pickedName).waitFor()
  assert.deepEqual(requests, expectedRequests, 'unsent landing drafts never call the provider')
  console.log('PASS: per-chat and per-project landing drafts (including the independent slot) survive navigation and restart; Cut reveals the cached preview without prediction IPC or model usage; removals, opt-out, native undo, and Chinese IME')
} finally {
  try { await app?.close() } finally {
    provider.closeAllConnections()
    if (provider.listening) await new Promise(resolve => provider.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
}
