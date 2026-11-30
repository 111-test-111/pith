/** Production Electron and a loopback provider exercise the complete memory UI. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SessionManager } from '@earendil-works/pi-coding-agent'
import electron from 'electron'
import { _electron } from 'playwright-core'

const repo = fileURLToPath(new URL('..', import.meta.url))
const root = await mkdtemp(join(tmpdir(), 'pith-memory-ui-'))
const agent = join(root, 'agent'), profile = join(root, 'pi-app'), project = join(root, 'project')
const launch = join(root, 'launch.mjs')
const title = '测试命令'
const body = '此仓库用 pnpm test，记忆验收标记 MEMORY_UI_6957。'
const alias = '建置關卡'
const original = '这条消息将作为保存记忆时的原始来源。'
const searchPrompt = '请用工具查一下保存过的记忆。'
const listPrompt = '你有哪些全局记忆？'
const listPagePrompt = '请从第 2 条开始列出记忆。'
const missPrompt = '请试一个没有对应记录的关键词。'
const missQuery = '南极望远镜'
const reply = n => `测试提供商已回复 ${n}`
const requests = []
const organizationRequests = []
const organizationLog = '整理了回复风格，补充了常用检索别名。'
let organizationGate
let failOrganization = false
const server = createServer(async (request, response) => {
  if (request.method !== 'POST' || !request.url.endsWith('/chat/completions')) {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [] }))
    return
  }
  let raw = ''
  for await (const part of request) raw += part
  requests.push(JSON.parse(raw))
  const n = requests.length
  response.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const chunk = (delta, finish_reason) => `data: ${JSON.stringify({ id: `memory-fixture-${n}`, object: 'chat.completion.chunk',
    created: n, model: 'memory-fixture', choices: [{ index: 0, delta, finish_reason }] })}\n\n`
  const payload = requests.at(-1)
  const messages = payload.messages
  if (payload.tools?.some(tool => tool.function.name === 'memory_organize_read')) {
    organizationRequests.push(payload)
    const steps = messages.filter(message => message.role === 'tool')
    let call
    if (!failOrganization && steps.length === 0) {
      await organizationGate
      call = { name: 'memory_organize_read', arguments: '{"offset":0}' }
    } else if (!failOrganization && steps.length === 1) {
      const records = JSON.parse(steps[0].content).records
      const { id } = records.find(record => record.title === '回复风格')
      call = { name: 'memory_organize_stage', arguments: JSON.stringify({ updates: [{ id, title: '答复风格',
        body: '- 使用简短句子。', aliases: ['简短回复'] }] }) }
    } else if (!failOrganization && steps.length === 2) {
      call = { name: 'memory_organize_finish', arguments: JSON.stringify({ log: organizationLog }) }
    }
    const delta = call ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_organization_${n}`, type: 'function', function: call }] }
      : { role: 'assistant', content: '整理会话结束。' }
    response.end(chunk(delta, null) + chunk({}, call ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n')
    return
  }
  const user = messages.findLastIndex(message => message.role === 'user')
  const requestText = JSON.stringify(messages[user]?.content ?? '')
  const paging = requestText.includes(listPagePrompt)
  const listing = paging || requestText.includes(listPrompt)
  const missing = requestText.includes(missPrompt)
  const lookup = (listing || missing || requestText.includes(searchPrompt)) && !messages.slice(user + 1).some(message => message.role === 'tool')
  const args = paging ? { offset: 1, limit: 4 } : listing ? {} : { query: missing ? missQuery : alias }
  const delta = lookup ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_memory_fixture_${n}`, type: 'function',
    function: { name: 'pith_memory_search', arguments: JSON.stringify(args) } }] } : { role: 'assistant', content: reply(n) }
  response.end(chunk(delta, null) + chunk({}, lookup ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n')
})

async function waitFor(check, label) {
  for (let i = 0; i < 240; i++) { if (await check()) return; await delay(25) }
  assert.fail(`Timed out waiting for ${label}`)
}

let app
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  await Promise.all([agent, profile, project].map(path => mkdir(path, { recursive: true })))
  await writeFile(join(profile, 'app-settings.json'), JSON.stringify({ cwd: project, folders: [project],
    autoNameSessions: false, contextFiles: false, checkpointsEnabled: false }))
  await writeFile(join(agent, 'auth.json'), JSON.stringify({ fixture: { type: 'api_key', key: 'loopback-test-key' } }), { mode: 0o600 })
  await writeFile(join(agent, 'models.json'), JSON.stringify({ providers: { fixture: {
    baseUrl: origin + '/v1', api: 'openai-completions', models: [{ id: 'memory-fixture', name: 'Memory Fixture',
      reasoning: true, compat: { supportsReasoningEffort: true }, input: ['text'], contextWindow: 32768, maxTokens: 4096 },
    { id: 'alternate-fixture', name: 'Alternate Fixture', reasoning: false, input: ['text'], contextWindow: 32768, maxTokens: 4096 }]
  } } }))
  await writeFile(join(agent, 'settings.json'), JSON.stringify({ defaultProvider: 'fixture', defaultModel: 'memory-fixture', defaultThinkingLevel: 'high',
    retry: { enabled: false }, compaction: { enabled: false }, packages: [], extensions: [], skills: [], prompts: [], themes: [] }))
  await writeFile(launch, `import { app, shell } from 'electron'
app.setAppPath(${JSON.stringify(repo)})
app.setPath('appData', ${JSON.stringify(root)})
globalThis.openedMemoryFolders = []
shell.openPath = async path => { globalThis.openedMemoryFolders.push(path); return '' }
const fetchLoopback = globalThis.fetch
globalThis.fetch = (url, options) => String(url.url ?? url).startsWith(${JSON.stringify(origin + '/')})
  ? fetchLoopback(url, options) : Promise.reject(new Error('Offline memory fixture'))
await import(${JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href)})`)
  const env = { ...process.env, PI_CODING_AGENT_DIR: agent, PITH_CDP_PORT: '0' }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  app = await _electron.launch({ executablePath: electron, args: [launch], env })
  const page = await app.firstWindow()
  page.setDefaultTimeout(12_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const editor = page.locator('[data-main-composer][data-prompt-editor]')
  await editor.waitFor()
  await page.evaluate(() => localStorage.setItem('pi-app:locale', 'zh-CN'))
  await page.reload()
  await page.getByRole('textbox', { name: '发送给 Pith 的消息' }).waitFor()

  const submit = async (text, calls = 1) => {
    const n = requests.length + calls
    await editor.fill(text)
    await editor.press('Enter')
    await page.getByText(reply(n), { exact: true }).waitFor()
    await page.locator('[role="log"][aria-busy="false"]').waitFor()
    return requests[n - 1]
  }
  const expandMemoryTool = async name => {
    const turn = page.locator('[data-assistant-group]').last()
    await turn.getByRole('button', { name: /^用时 / }).click()
    const trigger = turn.getByRole('button', { name })
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    await trigger.click()
    return turn.getByRole('region', { name })
  }
  const openMemory = async () => {
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('tab', { name: '记忆', exact: true }).click()
    await page.locator('[data-memory-settings]').waitFor()
  }
  const row = page.locator('[data-memory-record]').filter({ hasText: title })
  const dialog = page.locator('[data-memory-editor]')
  const sourceRow = page.locator('[data-memory-user]').filter({ hasText: original })
  const memorySettings = page.locator('[data-memory-settings]')
  const globalMemory = memorySettings.getByRole('checkbox', { name: '使用全局记忆', exact: true })

  await openMemory()
  await memorySettings.getByText(join(profile, 'memory.sqlite'), { exact: true }).waitFor()
  assert.equal(await memorySettings.getByRole('checkbox').count(), 1, 'memory settings has one global switch')
  await memorySettings.getByRole('button', { name: '打开所在文件夹', exact: true }).click()
  await waitFor(() => app.evaluate(() => globalThis.openedMemoryFolders.length === 1), 'opening the memory folder')
  assert.deepEqual(await app.evaluate(() => globalThis.openedMemoryFolders), [profile])
  await assert.rejects(access(join(profile, 'memory.sqlite')), { code: 'ENOENT' }, 'viewing the path does not create the database')
  await page.getByRole('button', { name: '返回对话', exact: true }).click()

  await submit(original)
  await sourceRow.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '记住', exact: true }).click()
  const pin = dialog.getByRole('checkbox')
  const pinHint = '聊天使用记忆时会带入固定条目。'
  const standalonePinHint = dialog.getByText(pinHint, { exact: true })
  const pinLabel = dialog.getByText(`固定带入（${pinHint}）`, { exact: true })
  await pinLabel.waitFor()
  assert.equal(await pin.isChecked(), false)
  assert.equal(await standalonePinHint.count(), 0)
  await pin.press('Space')
  await waitFor(() => pin.isChecked(), 'pin checked')
  assert.ok(await pinLabel.isVisible())
  assert.equal(await standalonePinHint.count(), 0)
  await pin.press('Space')
  await waitFor(() => pin.isChecked().then(checked => !checked), 'pin unchecked')
  assert.ok(await pinLabel.isVisible())
  assert.equal(await standalonePinHint.count(), 0)
  await dialog.getByRole('textbox', { name: '标题', exact: true }).fill(title)
  await dialog.getByRole('textbox', { name: '记忆内容', exact: true }).fill(body)
  const aliasInput = dialog.getByRole('textbox', { name: '检索别名', exact: true })
  const save = dialog.getByRole('button', { name: '保存', exact: true })
  await aliasInput.click()
  const readAliasField = () => aliasInput.evaluate(async input => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { x, y, height } = input.getBoundingClientRect()
    return { x, y, height, value: input.value, focused: document.activeElement === input, invalid: input.getAttribute('aria-invalid') }
  })
  const initialField = await readAliasField()
  for (const [key, value] of [['a', 'a'], ['b', 'ab'], [',', 'ab,'], ['x', 'ab,x'], ['y', 'ab,xy']]) {
    await page.keyboard.type(key)
    assert.deepEqual(await readAliasField(), { ...initialField, value, focused: true, invalid: null }, 'typing keeps the field steady and focused')
  }
  await aliasInput.fill('a')
  await save.click()
  const invalidField = await readAliasField()
  assert.equal(invalidField.invalid, 'true', 'alias validation runs on save')
  assert.ok(invalidField.focused)
  await aliasInput.fill(`${alias}，preflight workflow`)
  await save.click()
  await dialog.waitFor({ state: 'detached' })

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+n' : 'Control+n')
  await sourceRow.waitFor({ state: 'detached' })
  const recalled = await submit(`按照${alias}执行。`)
  assert.match(JSON.stringify(recalled.messages), /MEMORY_UI_6957/)
  assert.ok(recalled.tools.some(tool => tool.function.name === 'pith_memory_search'))

  await page.keyboard.press('Control+Shift+c')
  const context = page.locator('[data-context-pane]')
  await context.waitFor()
  const fromMemory = context.locator('[data-context-memory]')
  const memoryDisclosure = fromMemory.getByRole('button', { name: '来自记忆', exact: true })
  await memoryDisclosure.waitFor()
  assert.equal(await memoryDisclosure.getAttribute('aria-expanded'), 'false')
  assert.equal(await context.getByText(title, { exact: true }).count(), 0)
  assert.equal(await context.getByRole('checkbox', { name: '此聊天使用记忆' }).count(), 0)
  await memoryDisclosure.click()
  await fromMemory.getByText(title, { exact: true }).waitFor()
  await fromMemory.getByText(body, { exact: true }).waitFor()
  const memoryStats = fromMemory.locator('[data-context-disclosure-stats]')
  const chars = title.length + body.length
  assert.equal(await memoryStats.textContent(), `1 条记忆 · ${chars} 字符`)
  const extraTitle = '复核步骤'
  const extraBody = `遇到${alias}时先查看构建日志。\n单独记录回归结果。`
  const extra = await page.evaluate(draft => window.pi.memorySave(draft), { title: extraTitle, body: extraBody, pinned: false })
  assert.equal(extra.ok, true)
  const paged = await submit(listPagePrompt, 2)
  const pageReply = JSON.parse(paged.messages.findLast(message => message.role === 'tool').content)
  assert.equal(pageReply.total, 2)
  assert.equal(pageReply.offset, 1)
  assert.equal(pageReply.nextOffset, null)
  assert.deepEqual(pageReply.matches.map(item => item.title), [title])
  const pageResult = await expandMemoryTool(/^列出记忆(?: |$)/)
  await pageResult.getByText(body, { exact: true }).waitFor()

  const searched = await submit(searchPrompt, 2)
  assert.match(JSON.stringify(searched.messages.findLast(message => message.role === 'tool')?.content), /MEMORY_UI_6957/)
  const searchResult = await expandMemoryTool(new RegExp(`^搜索记忆 ${alias}(?: |$)`))
  await searchResult.getByText('匹配 2 条已保存的记忆', { exact: true }).waitFor()
  const matches = searchResult.getByRole('listitem')
  await matches.nth(0).getByText(title, { exact: true }).waitFor()
  await matches.nth(1).getByText(extraTitle, { exact: true }).waitFor()
  assert.equal(await matches.nth(0).getByText(body, { exact: true }).textContent(), body)
  assert.equal(await matches.nth(1).getByText(extraBody, { exact: true }).textContent(), extraBody)
  await fromMemory.getByText(extraBody, { exact: true }).waitFor()
  assert.equal(await fromMemory.getByText(title, { exact: true }).count(), 1, 'recall, listing and search share a single memory row')
  assert.equal(await memoryStats.textContent(), '2 条记忆 · ' + (chars + extraTitle.length + extraBody.length) + ' 字符')
  const removed = await page.evaluate(ref => window.pi.memoryForget(ref), { id: extra.value.id, revision: extra.value.revision })
  assert.equal(removed.ok, true)
  await matches.nth(1).getByText('这条记忆的结果已不可用。', { exact: true }).waitFor()
  assert.equal(await searchResult.getByText(extraBody, { exact: true }).count(), 0)
  await matches.nth(0).getByText(body, { exact: true }).waitFor()

  const listed = await submit(listPrompt, 2)
  const listSchema = listed.tools.find(tool => tool.function.name === 'pith_memory_search').function.parameters
  assert.ok(!listSchema.required?.includes('query'))
  assert.equal(listSchema.properties.offset.minimum, 0)
  const overview = JSON.parse(listed.messages.findLast(message => message.role === 'tool').content)
  assert.equal(overview.total, 1)
  assert.match(overview.matches[0].excerpt, /MEMORY_UI_6957/)
  const listResult = await expandMemoryTool(/^列出记忆(?: |$)/)
  await listResult.getByText(title, { exact: true }).waitFor()
  await listResult.getByText(body, { exact: true }).waitFor()

  await submit(missPrompt, 2)
  const missResult = await expandMemoryTool(new RegExp(`^搜索记忆 ${missQuery}(?: |$)`))
  await missResult.getByText('没有与关键词匹配的记忆。', { exact: true }).waitFor()
  assert.equal(await missResult.getByRole('listitem').count(), 0)

  await openMemory()
  await waitFor(() => globalMemory.isChecked(), 'global memory enabled')
  await globalMemory.click()
  await waitFor(() => globalMemory.isChecked().then(checked => !checked), 'global memory disabled')
  await page.getByRole('button', { name: '返回对话', exact: true }).click()
  const disabled = await submit(`再按${alias}做。`)
  assert.doesNotMatch(JSON.stringify(disabled.messages), /MEMORY_UI_6957/)
  assert.ok(!disabled.tools?.some(tool => tool.function.name === 'pith_memory_search'))

  await openMemory()
  await globalMemory.waitFor()
  assert.equal(await globalMemory.isChecked(), false, 'the global switch keeps its value on reopen')
  await globalMemory.click()
  await waitFor(() => globalMemory.isChecked(), 'global memory restored')
  const librarySearch = page.getByRole('textbox', { name: '搜索已保存的记忆', exact: true })
  await librarySearch.fill('无关检索词')
  await page.getByText('没有匹配的记忆。', { exact: true }).waitFor()
  await librarySearch.fill(alias)
  await row.waitFor()
  await librarySearch.fill('')
  const edit = row.getByRole('button', { name: '编辑记忆', exact: true })
  const titleText = row.locator('h3').getByText(title, { exact: true })
  const pinIcon = row.getByRole('img', { name: '已固定', exact: true })
  assert.equal(await pinIcon.count(), 0, 'an unpinned memory has no pin icon')
  await edit.click()
  await dialog.getByRole('checkbox').click()
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await pinIcon.waitFor()
  for (const [style, label] of [['square', '直角'], ['rounded', '圆角'], ['squircle', '超椭圆']]) {
    await page.getByRole('tab', { name: '外观', exact: true }).click()
    await page.getByRole('radio', { name: label, exact: true }).click()
    await waitFor(() => page.evaluate(() => document.documentElement.dataset.corners).then(value => value === style), style)
    await page.getByRole('tab', { name: '记忆', exact: true }).click()
    const [titleBox, pinBox] = await Promise.all([titleText.boundingBox(), pinIcon.boundingBox()])
    assert.ok(titleBox && pinBox && pinBox.x >= titleBox.x + titleBox.width, `${style}: the pin follows the title`)
    await edit.click()
    assert.equal(await dialog.getByRole('textbox', { name: '检索别名', exact: true }).inputValue(), `${alias}, preflight workflow`)
    await dialog.getByRole('textbox', { name: '记忆内容', exact: true }).press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await waitFor(() => edit.evaluate(node => node === document.activeElement), `${style} editor focus restoration`)
  }
  await row.getByRole('button', { name: '查看来源' }).click()
  await page.locator('[data-memory-settings]').waitFor({ state: 'hidden' })
  await sourceRow.waitFor()
  await waitFor(() => sourceRow.evaluate(node => node === document.activeElement), 'source row focus')

  await openMemory()
  const toolsTab = page.getByRole('tab', { name: '工具', exact: true })
  const memoryTab = page.getByRole('tab', { name: '记忆', exact: true })
  const searchTool = page.getByRole('tab', { name: 'pith_memory_search', exact: true })
  const searchActive = page.locator('[data-tool-access="active"]')
  const searchInactive = page.locator('[data-tool-access="inactive"]')
  await toolsTab.click()
  await searchTool.click()
  await searchActive.waitFor()
  await memoryTab.click()
  const forget = row.getByRole('button', { name: '忘记', exact: true })
  await forget.click()
  const confirm = page.getByRole('dialog', { name: '忘记', exact: true })
  await waitFor(() => confirm.getByRole('button', { name: '取消', exact: true }).evaluate(node => node === document.activeElement), 'safe default focus')
  await confirm.getByRole('button', { name: '忘记', exact: true }).click()
  await row.waitFor({ state: 'detached' })
  await page.getByText('还没有保存的记忆。', { exact: true }).waitFor()
  await toolsTab.click()
  await searchInactive.waitFor()
  await page.getByText('保存第一条记忆后，此工具会自动启用。', { exact: true }).waitFor()
  await memoryTab.click()
  await page.getByRole('button', { name: '添加记忆', exact: true }).click()
  await dialog.getByRole('textbox', { name: '标题', exact: true }).fill('回复风格')
  await dialog.getByRole('textbox', { name: '记忆内容', exact: true }).fill('回复时用简短的句子。')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await toolsTab.click()
  await searchActive.waitFor()
  await page.getByRole('button', { name: '返回对话', exact: true }).click()
  const forgotten = await submit('再次确认测试命令。')
  assert.doesNotMatch(JSON.stringify(forgotten.messages), /MEMORY_UI_6957/)

  const assistantRow = page.locator('[data-memory-answer]').filter({ has: page.getByText(reply(requests.length), { exact: true }) })
  await assistantRow.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '记住', exact: true }).click()
  await dialog.getByRole('textbox', { name: '标题', exact: true }).fill('助理答复的来源')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await openMemory()
  await page.locator('[data-memory-record]').filter({ hasText: '助理答复的来源' }).getByRole('button', { name: '查看来源' }).click()
  await waitFor(() => assistantRow.evaluate(node => node === document.activeElement && !!node.dataset.memoryAnswerEntry), 'committed assistant source focus')

  await page.evaluate(() => window.pi.setModel('fixture', 'alternate-fixture'))
  await openMemory()
  const organization = page.locator('[data-memory-organization]')
  const organize = organization.getByRole('button', { name: '整理记忆', exact: true })
  await organization.getByText('尚未整理', { exact: true }).waitFor()
  let releaseOrganization
  organizationGate = new Promise(resolve => { releaseOrganization = resolve })
  await organize.click()
  try {
    await waitFor(() => organizationRequests.length === 1, 'the organizer starts its first model request')
    assert.equal(organizationRequests[0].model, 'memory-fixture', 'organization uses the configured default, independent of the current chat')
    assert.equal(organizationRequests[0].reasoning_effort, 'high', 'organization uses the default thinking level')
    assert.equal((await readdir(join(profile, 'backup'))).filter(file => file.endsWith('.sqlite')).length, 1)
    await organization.getByRole('button', { name: '正在整理…', exact: true }).waitFor()
    await toolsTab.click()
    await page.getByRole('button', { name: '返回对话', exact: true }).click()
    assert.equal(await page.evaluate(async () => (await window.pi.memoryOrganization()).running), true)
  } finally { releaseOrganization() }
  await waitFor(() => page.evaluate(async () => !(await window.pi.memoryOrganization()).running), 'the background organizer settles')
  await openMemory()
  await organization.locator('time').waitFor()
  const completed = await organization.locator('time').getAttribute('datetime')
  assert.equal(organizationRequests.length, 4)
  assert.equal(await organization.getByRole('alert').count(), 0)
  await page.locator('[data-memory-record]').filter({ hasText: '答复风格' }).waitFor()
  const [archive] = await readdir(join(profile, 'backup'))
  assert.equal(await readFile(join(profile, 'logs', archive.replace(/\.sqlite$/u, '.md')), 'utf8'), `${organizationLog}\n`)
  await organization.getByRole('button', { name: '打开日志', exact: true }).click()
  await organization.getByRole('button', { name: '打开备份', exact: true }).click()
  await waitFor(() => app.evaluate(() => globalThis.openedMemoryFolders.length === 3), 'opening archive folders')
  const opened = await app.evaluate(() => globalThis.openedMemoryFolders)
  assert.deepEqual(opened.slice(1).sort(), [join(profile, 'backup'), join(profile, 'logs')])

  failOrganization = true
  await organize.click()
  await organization.getByText('模型未完成有效的整理方案和日志，请重试。', { exact: true }).waitFor()
  assert.equal(await organization.getByRole('alert').count(), 1)
  assert.equal(await organization.locator('time').getAttribute('datetime'), completed)
  await page.getByRole('button', { name: '返回对话', exact: true }).click()

  const scheduledChat = SessionManager.create(project, join(agent, 'sessions', '--memory-scheduled--'))
  scheduledChat.appendCustomEntry('pith_scheduled_task', { version: 1, taskId: 'memory-task', runId: 'memory-run', taskName: 'Memory fixture' })
  scheduledChat.appendMessage({ role: 'user', content: '测试定时任务。', timestamp: Date.now() })
  assert.equal(await page.evaluate(async path => (await window.pi.openSession(path)).scheduledTaskSession, scheduledChat.getSessionFile()), true)
  await page.reload()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await toolsTab.click()
  await searchTool.click()
  await searchActive.waitFor()
  assert.equal(await searchActive.textContent(), '全局启用')
  await memoryTab.click()
  await globalMemory.click()
  await waitFor(() => globalMemory.isChecked().then(checked => !checked), 'global memory disabled from scheduled record')
  await toolsTab.click()
  await searchInactive.waitFor()
  await page.getByText('全局记忆已关闭。可以在「设置 → 记忆」中重新打开。', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('ok: Electron memory folder, stable alias input, bounded recall, search rows, global settings and catalog, source navigation and forget')
} finally {
  await app?.close().catch(() => {})
  server.closeAllConnections()
  if (server.listening) await new Promise(resolve => server.close(resolve))
  await rm(root, { recursive: true, force: true })
}
