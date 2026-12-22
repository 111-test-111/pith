/** Real SDK settlement and standalone usage with a controllable auxiliary provider. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setImmediate, setTimeout as delay } from 'node:timers/promises'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const SUGGESTION = '请比较这两条回程路线，说明哪条更适合长辈步行，并保留一个雨天的替代方案。'
const LONGER_CHINESE = '请把这两条路线按步行距离、换乘次数、午餐选择和雨天可行性并排列出来。再标注哪些地方适合长辈休息，并补上最后一班车的发车时间，方便我们当场调整返程。'
const ENGLISH = 'Could you suggest a quieter route for the weekend trip and keep the afternoon free for a museum visit?'
const LONGER_ENGLISH = 'Could you compare both 台南 routes by walking distance and transfer time, then show where we could stop for lunch or rest? Please keep the museum visit in both plans and include an earlier train home if the afternoon weather looks uncertain.'
const FINAL_REPLY = '编辑器已有原生撤销事务，可以沿用到输入预测。'
const RAW_ATTACHMENT = 'ATTACHMENT_CONTENT_OUTSIDE_PREDICTION_CONTEXT'
const RAW_SKILL = 'SKILL_FILE_OUTSIDE_PREDICTION_CONTEXT'
const LEGACY_INPUT = 'UNVERIFIABLE_LEGACY_USER_PROSE'
const REWRITE_INPUT = 'INPUT_REWRITTEN_BY_FIXTURE_EXTENSION'
const OPAQUE_REWRITE = 'OPAQUE_EXTENSION_GENERATED_USER_TEXT'
const REASONING = 'REASONING_OUTSIDE_PREDICTION_CONTEXT'
const OPENING = '周末去台南散步，想看老建筑并留出半天在博物馆。'
const usage = { input: 19, output: 9, cacheRead: 0, cacheWrite: 0, totalTokens: 28,
  cost: { input: 0.001, output: 0.002, cacheRead: 0, cacheWrite: 0, total: 0.003 } }
const answer = (text, stopReason = 'stop') => ({
  role: 'assistant', provider: 'fixture', model: 'fixture', api: 'openai-completions',
  content: [{ type: 'text', text }], stopReason, usage, timestamp: Date.now()
})

async function waitFor(check, label) {
  for (let n = 0; n < 400; n++) { if (check()) return; await delay(10) }
  assert.fail('Timed out waiting for ' + label)
}

const fixture = await createPlanFixture({
  respond: () => [{ type: 'thinking', thinking: REASONING }, { type: 'text', text: FINAL_REPLY }],
  loadSkills: true,
  loadPromptTemplates: true,
  extensionFactories: [pi => {
    pi.on('message_end', event => {
      const { message } = event
      if (message.role !== 'user' || !Array.isArray(message.content) || message.content[0]?.text !== REWRITE_INPUT) return
      return { message: { ...message, content: [{ type: 'text', text: OPAQUE_REWRITE }] } }
    })
  }],
  async prepareAgentDir(agentDir) {
    const dir = join(agentDir, 'skills', 'prediction-fixture')
    const prompts = join(agentDir, 'prompts')
    await mkdir(dir, { recursive: true })
    await mkdir(prompts, { recursive: true })
    await writeFile(join(dir, 'SKILL.md'), `---\nname: prediction-fixture\ndescription: Verify the predictor's treatment of skills.\n---\n${RAW_SKILL}\n\n<file path="example.txt">Example</file>`)
    await writeFile(join(prompts, 'prediction-file-arg.md'), 'Review this positional argument: $6')
  }
})
try {
  const { app, session, managed, project, events, userData } = fixture
  const path = managed.path
  await managed.lifecyclePromise
  const runtime = session.modelRuntime
  let respond = () => Promise.resolve(ask(SUGGESTION))
  const requests = []
  runtime.completeSimple = (model, context, options) => {
    requests.push({ model, context, options })
    return respond()
  }

  async function submit(text, options = {}) {
    const sessionPath = app.snapshot().sessionPath
    const start = events.length
    assert.deepEqual(app.prompt({ sessionPath, text, images: [], files: [], ...options }), { accepted: true })
    const settled = () => events.slice(start).find(e => e.sessionPath === sessionPath && e.type === 'agent_settled' && !e.continuing)
    await waitFor(settled, 'committed reply and settlement')
    await delay(0)
    return settled().composerPredictionTurn
  }

  const request = (sessionPath, turnId) => ({ sessionPath, turnId, requestId: randomUUID() })
  const receipts = session => session.sessionManager.getEntries().filter(entry => entry.type === 'usage' && entry.kind === 'composer-prediction')
  const transcript = () => JSON.parse(requests.at(-1).context.messages[0].content)

  const ask = (text, stopReason = 'stop') => answer(JSON.stringify({
    kind: 'ask', userQuote: transcript().findLast(part => part.role === 'user').text.slice(0, 10), text
  }), stopReason)
  const cache = async () => JSON.parse(await readFile(join(userData, 'composer-predictions.json'), 'utf8'))
  const status = async () => (await cache()).attempts.at(-1).status

  assert.equal(await submit(OPENING), null)
  assert.equal(requests.length, 0, 'default is off')
  assert.equal(app.setComposerPredictions(true), true)
  assert.equal(JSON.parse(await readFile(join(userData, 'app-settings.json'), 'utf8')).composerPredictions, true)
  assert.equal(app.snapshot().composerPredictionTurn, undefined, 'enabling does not generate from historical replies')

  const file = join(project, 'attachment.txt')
  await writeFile(file, RAW_ATTACHMENT)
  fixture.setRespond(() => [{ type: 'text', text: '可以把博物馆排在下午，上午留给老街散步。' }])
  for (const detail of ['家人同行，要多安排休息。', '我们当天会搭车回家。', '请给雨天备选。', '午餐想吃清淡一点。']) await submit(detail)
  const user = '请把路线和费用一起整理。'.repeat(35) + '最后补充：同行者搭车时间最好控制在半小时内。'
  const reply = '从车站出发，步行前往景区。'.repeat(52) + '结论：最后一班便利的返程列车是晚上七点。'
  fixture.setRespond(() => [{ type: 'thinking', thinking: REASONING }, { type: 'text', text: reply }])
  const turn = await submit(user, { files: [file] })
  assert.ok(turn)
  const primaryMessages = structuredClone(app.snapshot().messages)
  const sequence = app.snapshot().eventSequence
  assert.equal(await app.composerPrediction(request(path, turn)), SUGGESTION)
  assert.equal(requests.length, 1)
  const { model, context, options } = requests[0]
  assert.equal(model, session.model)
  assert.deepEqual(context.tools, [])
  assert.deepEqual([options.toolChoice, options.disableContinuation, options.maxRetries], ['none', true, 0])
  assert.equal(options.maxTokens, 320)
  assert(!JSON.stringify(context).includes(RAW_ATTACHMENT) && !JSON.stringify(context).includes(REASONING))
  assert.deepEqual(transcript().filter(part => part.role === 'user').map(part => part.text),
    [OPENING, '家人同行，要多安排休息。', '我们当天会搭车回家。', '请给雨天备选。', '午餐想吃清淡一点。', user])
  assert.deepEqual(transcript().slice(-2), [{ role: 'user', text: user }, { role: 'assistant', text: reply }],
    'the complete latest exchange, including the decisive details at the end, reaches the model')
  assert.doesNotMatch(context.systemPrompt, /coding|programming/i, 'travel and other conversations use the same prediction instruction')
  await waitFor(() => receipts(session).length === 1, 'one standalone usage receipt')
  assert.deepEqual(app.snapshot().messages, primaryMessages, 'prediction stays outside the transcript')
  assert.equal(app.snapshot().eventSequence, sequence, 'auxiliary usage does not sequence the transcript')

  const other = await app.newSession(project)
  fixture.setRespond(() => [{ type: 'text', text: FINAL_REPLY }])
  assert.equal(await app.composerPrediction(request(path, turn)), null, 'inactive conversation is not a request target')
  const laterTurn = await submit('请试试切换另一个会话时延迟结果如何处理。')
  const otherSession = app.activeSession.session
  assert.ok(laterTurn)
  let release
  respond = () => new Promise(resolve => { release = resolve })
  const delayed = app.composerPrediction(request(other.sessionPath, laterTurn))
  await waitFor(() => release, 'in-flight provider request')
  const buildSession = app.buildSession.bind(app)
  const navigation = Promise.withResolvers()
  app.buildSession = async () => { await navigation.promise }
  try {
    const opening = app.newSession(project)
    const failed = assert.rejects(opening, /fixture navigation failure/)
    try {
      assert.equal(app.snapshot().sessionPath, other.sessionPath, 'the old chat remains active while opening')
      assert.equal(requests.at(-1).options.signal.aborted, true, 'navigation intent aborts the request before activation')
      assert.equal(await delayed, null, 'navigation cancels even an uncooperative provider')
    } finally {
      navigation.reject(new Error('fixture navigation failure'))
      await failed
    }
  } finally { app.buildSession = buildSession }
  assert.equal((await app.openSession(path)).composerPredictionTurn, turn, 'billing metadata does not move the prediction frontier')
  release(ask(ENGLISH))
  await waitFor(() => receipts(otherSession).length === 1, 'late usage remains attributed to its original session')
  assert.equal(await app.composerPrediction(request(path, turn)), SUGGESTION, 'a cached suggestion returns with its own chat')
  await app.openSession(other.sessionPath)
  assert.equal(await app.composerPrediction(request(other.sessionPath, laterTurn)), null, 'the late text is discarded on returning')
  assert.equal(requests.length, 2, 'an attempted turn is not charged again')

  const superseded = await submit('请生成一条稍后才会返回的建议。')
  let releaseSuperseded
  respond = () => new Promise(resolve => { releaseSuperseded = resolve })
  const stale = app.composerPrediction(request(other.sessionPath, superseded))
  await waitFor(() => releaseSuperseded, 'in-flight prediction before the next send')
  const readFileBlocks = app.readFileBlocks.bind(app)
  const reading = Promise.withResolvers()
  const releaseRead = Promise.withResolvers()
  app.readFileBlocks = async (...args) => {
    reading.resolve()
    await releaseRead.promise
    return readFileBlocks(...args)
  }
  const next = submit('已写好下一条消息，请继续检查撤销行为。', { files: [file] })
  try {
    await reading.promise
    assert.ok(otherSession.isIdle, 'SDK is still idle while the new prompt prepares attachments')
    assert.equal(await stale, null, 'the next send cancels the previous prediction')
    releaseSuperseded(ask(ENGLISH))
    await setImmediate()
    await setImmediate()
    assert.equal(receipts(otherSession).length, 1, 'do not move the leaf while a prompt is preparing')
  } finally {
    app.readFileBlocks = readFileBlocks
    releaseRead.resolve()
  }
  const replacement = await next
  assert.notEqual(replacement, superseded)
  await waitFor(() => receipts(otherSession).length === 2, 'deferred usage from the superseded request')
  respond = () => Promise.resolve(ask(SUGGESTION))
  assert.equal(await app.composerPrediction(request(other.sessionPath, replacement)), SUGGESTION)
  assert.equal(await app.composerPrediction(request(other.sessionPath, superseded)), null)

  for (const [text, stopReason, expected] of [
    ['继续。', 'stop', null],
    ['请给出最小复现和回归测试。', 'stop', '请给出最小复现和回归测试。'],
    ['Go on.', 'stop', null],
    ['请检查输入预测在不同工作区和各种模式中的表现，然后逐一补齐测试。'.repeat(7), 'stop', null],
    ['Please check this step. '.repeat(17).trim(), 'stop', null],
    [ENGLISH + '\nPlease include screenshots.', 'stop', null],
    ['NO_PREDICTION', 'stop', null],
    [ENGLISH + '\u202E', 'stop', null],
    [ENGLISH, 'length', null],
    [ENGLISH, 'stop', ENGLISH],
    [LONGER_CHINESE, 'stop', LONGER_CHINESE],
    [LONGER_ENGLISH, 'stop', LONGER_ENGLISH]
  ]) {
    const id = await submit('请针对这个回复提供一个具体的下一步。')
    assert.ok(id)
    respond = () => Promise.resolve(ask(text, stopReason))
    assert.equal(await app.composerPrediction(request(other.sessionPath, id)), expected)
  }

  for (const [raw, expected] of [
    ['{"kind":"skip"}', 'skip'],
    ['{"kind":"skip"} trailing', 'invalid-json'],
    ['{"kind":"ask","userQuote":"评审","text":"建议","other":"第二项"}', 'invalid-output'],
    [JSON.stringify({ kind: 'repeat', quote: FINAL_REPLY }), 'unverified-quote'],
    [JSON.stringify({ kind: 'ask', userQuote: FINAL_REPLY, text: SUGGESTION }), 'unverified-quote'],
    [JSON.stringify({ kind: 'ask', userQuote: '评审', text: '补充 987654321 组回归检查。' }), 'new-number'],
    ...['\u200b', '\u00ad', '\u061c', '\u2065', '\ufeff', '\u2028'].map(control =>
      [JSON.stringify({ kind: 'ask', userQuote: '评审', text: SUGGESTION + control }), 'unsafe-line'])
  ]) {
    const id = await submit('评审一下交互方案。')
    respond = () => Promise.resolve(answer(raw))
    assert.equal(await app.composerPrediction(request(other.sessionPath, id)), null)
    assert.equal(await status(), expected)
    const count = requests.length
    assert.equal(await app.composerPrediction(request(other.sessionPath, id)), null)
    assert.equal(requests.length, count, 'a rejected model output is never retried')
  }

  fixture.setRespond(() => [{ type: 'text', text: '汇报的受众是谁？' }])
  const clarification = await submit('给一线客服看，先写摘要。')
  respond = () => Promise.resolve(answer(JSON.stringify({ kind: 'repeat', quote: '一线客服' })))
  assert.equal(await app.composerPrediction(request(other.sessionPath, clarification)), '一线客服')
  fixture.setRespond(() => [{ type: 'text', text: FINAL_REPLY }])

  const sharing = await submit('请评审并发请求的处理。')
  const held = Promise.withResolvers()
  const before = requests.length
  respond = () => held.promise
  const first = request(other.sessionPath, sharing)
  const one = app.composerPrediction(first)
  const two = app.composerPrediction(request(other.sessionPath, sharing))
  app.cancelComposerPrediction(first)
  assert.equal(await one, null)
  assert.equal(requests.at(-1).options.signal.aborted, false)
  held.resolve(ask(SUGGESTION))
  assert.equal(await two, SUGGESTION)
  assert.equal(requests.length, before + 1)
  assert.equal(await status(), 'ready')

  const providerSecret = 'SECRET_PROVIDER_RESPONSE'
  for (const [name, expected] of [['Error', 'provider-error'], ['TimeoutError', 'timeout']]) {
    const id = await submit('请检查模型调用失败时的处理。')
    respond = async () => { throw Object.assign(new Error(providerSecret), { name }) }
    assert.equal(await app.composerPrediction(request(other.sessionPath, id)), null)
    assert.equal(await status(), expected)
  }
  const records = JSON.stringify((await cache()).attempts)
  for (const text of [providerSecret, FINAL_REPLY, RAW_ATTACHMENT, SUGGESTION, '一线客服', project]) {
    assert(!records.includes(text), 'diagnostics do not copy model, conversation or file content')
  }

  const history = otherSession.sessionManager
  const summary = '出游偏好：选较清静的路线，同行者需要多休息，并保留雨天方案。'
  const olderRequest = '较早的备选安排。' + '再看车站附近的替代路线，以及餐馆营业时间。'.repeat(1_700) + '旧安排最后要确认最早车次。'
  const storedInput = content => ({ role: 'user', content, timestamp: Date.now(), pithComposerPredictionProse: true })
  const retained = history.appendMessage(storedInput(olderRequest))
  const oldRequest = '较早的安排。' + '逐项核对各地区的开放时间和住宿价格。'.repeat(850) + '较早的限制是提前订票。'
  history.appendMessage(storedInput(oldRequest))
  history.appendCompaction(summary, retained, 70_000)
  const selected = history.getLeafId()
  history.appendMessage(storedInput('仅存在于另一条分支里的信息'))
  history.branch(selected)
  const forgotten = history.appendMessage(storedInput('这条旧消息已经从模型上下文移除'))
  history.appendContextEdit(forgotten, null)
  otherSession.refreshContext()
  fixture.setRespond(() => [{ type: 'text', text: FINAL_REPLY }])
  const afterSummary = await submit('出发日期定了，请提供最后的安排建议。')
  respond = () => Promise.resolve(ask(SUGGESTION))
  assert.equal(await app.composerPrediction(request(other.sessionPath, afterSummary)), SUGGESTION)
  assert.deepEqual(transcript()[0], { role: 'summary', text: summary })
  assert.match(transcript()[1].text, /^较早的备选安排。.*\[Text omitted\].*旧安排最后要确认最早车次。$/s)
  assert.equal(transcript()[2].text, oldRequest, 'a prior message above the previous budget is retained in full')
  assert.equal(transcript().some(part => /另一条分支|已经从模型上下文移除/.test(part.text)), false)

  // A smaller model should leave provider headroom while still representing
  // both the beginning and end of an exchange too large to fit by itself.
  otherSession.model.contextWindow = 8_192
  const oversizedUser = '用户开头。' + '出发前请核对时间安排和费用🌿。'.repeat(350) + '用户最后补充的交通限制。'
  const oversizedReply = '答复开头。' + '可以详细比较每段路程和交通时间🍂。'.repeat(350) + '答复最后的建议和待确认事项。'
  fixture.setRespond(() => [{ type: 'text', text: oversizedReply }])
  const oversized = await submit(oversizedUser)
  assert.equal(await app.composerPrediction(request(other.sessionPath, oversized)), SUGGESTION)
  assert.deepEqual(transcript()[0], { role: 'summary', text: summary }, 'an oversized latest exchange still leaves room for the overview')
  const [userExcerpt, replyExcerpt] = transcript().slice(-2)
  assert.match(userExcerpt.text, /^用户开头。.*\[Text omitted\].*用户最后补充的交通限制。$/s)
  assert.match(replyExcerpt.text, /^答复开头。.*\[Text omitted\].*答复最后的建议和待确认事项。$/s)
  assert.doesNotMatch(userExcerpt.text + replyExcerpt.text, /[\uD800-\uDFFF]/u, 'excerpt boundaries preserve Unicode')
  assert.ok(Buffer.byteLength(requests.at(-1).context.messages[0].content) < (8_192 - 4_096) * 3)

  const routedTurn = await submit(oversizedUser)
  const selectedModel = otherSession.model
  const limits = { api: selectedModel.api, contextWindow: selectedModel.contextWindow, maxTokens: selectedModel.maxTokens }
  const physical = { ...selectedModel, id: 'small-routed-model', contextWindow: 4_096, maxTokens: 180 }
  const resolveModel = runtime.resolveModel.bind(runtime)
  let routeCalls = 0
  // The fake primary response has already settled. Route just the auxiliary
  // request as a virtual model without declared input or output limits.
  Object.assign(selectedModel, { api: 'pi-virtual', contextWindow: 0, maxTokens: 0 })
  runtime.resolveModel = async (model, messages, { reason }) => {
    assert.equal(model, selectedModel)
    assert.equal(reason, 'direct')
    assert.equal(messages.at(-1).role, 'user')
    routeCalls++
    return { model: physical, thinkingLevel: 'off' }
  }
  try {
    assert.equal(await app.composerPrediction(request(other.sessionPath, routedTurn)), SUGGESTION)
    assert.equal(routeCalls, 1)
    const routed = requests.at(-1)
    assert.equal(routed.model, physical)
    assert.equal(routed.options.maxTokens, physical.maxTokens)
    assert.ok(Buffer.byteLength(routed.context.messages[0].content) < (4_096 / 2) * 3)
    assert.match(transcript().at(-1).text, /答复最后的建议和待确认事项。$/)
  } finally {
    Object.assign(selectedModel, limits)
    runtime.resolveModel = resolveModel
  }

  otherSession.model.contextWindow = 4_096
  fixture.setRespond(() => [{ type: 'text', text: FINAL_REPLY }])
  const typed = '/skill:prediction-fixture 请只检查这次调用的参数。'
  const skillTurn = await submit(typed, { files: [file] })
  assert.equal(await app.composerPrediction(request(other.sessionPath, skillTurn)), SUGGESTION,
    'a small model still has room for its latest exchange')
  assert.deepEqual(transcript().slice(-2), [{ role: 'user', text: typed }, { role: 'assistant', text: FINAL_REPLY }])
  assert.doesNotMatch(JSON.stringify(transcript()), new RegExp(`${RAW_SKILL}|example\\.txt|${RAW_ATTACHMENT}|SKILL\\.md`))
  const skillUser = history.getBranch().findLast(entry => entry.type === 'message' && entry.message.role === 'user')
  assert.ok(skillUser)
  history.appendContextEdit(skillUser.id, null)
  otherSession.refreshContext()
  assert.equal(await app.composerPrediction(request(other.sessionPath, skillTurn)), null, 'a context edit invalidates even a cached suggestion')

  const beforeTemplate = requests.length
  assert.equal(await submit('/prediction-file-arg please check this', { files: [file] }), null,
    'a template-expanded turn cannot trigger prediction with opaque user text')
  const expanded = history.getBranch().findLast(entry => entry.type === 'message' && entry.message.role === 'user')
  assert.equal(expanded.message.content[0].text, `Review this positional argument: ${RAW_ATTACHMENT}`,
    'the primary SDK still expands the real prompt template, copying the attachment fragment without markup')
  assert.equal(await submit(REWRITE_INPUT), null, 'a message-end rewrite cannot inherit the original input’s provenance')
  assert.equal(history.getBranch().findLast(entry => entry.type === 'message' && entry.message.role === 'user').message.content[0].text,
    OPAQUE_REWRITE, 'the extension can still replace the primary user message')
  assert.equal(requests.length, beforeTemplate)
  history.appendMessage({ role: 'user', content: LEGACY_INPUT, timestamp: Date.now() })
  otherSession.refreshContext()
  const cleanTurn = await submit('现在请回到普通对话，整理一下后续步骤。')
  assert.equal(await app.composerPrediction(request(other.sessionPath, cleanTurn)), SUGGESTION)
  assert.doesNotMatch(JSON.stringify(transcript()), new RegExp(`${RAW_ATTACHMENT}|${OPAQUE_REWRITE}|${LEGACY_INPUT}`),
    'a later turn cannot include opaque expanded, rewritten, or legacy user inputs as history')
  await waitFor(() => history.getLeafEntry()?.kind === 'composer-prediction', 'clean turn usage persisted')

  const beforeRebranch = history.getLeafId()
  const branchTurn = await submit('请检查分支切换后预测费用如何记录。')
  const branchReceiptCount = receipts(otherSession).length
  const response = Promise.withResolvers()
  respond = () => response.promise
  const abandoned = app.composerPrediction(request(other.sessionPath, branchTurn))
  history.branch(beforeRebranch)
  otherSession.refreshContext()
  response.resolve(ask(SUGGESTION))
  assert.equal(await abandoned, null, 'late text cannot cross a context branch')
  await waitFor(() => receipts(otherSession).length === branchReceiptCount + 1, 'the original session still owns usage after a branch change')
  assert.equal(history.getLeafEntry().parentId, beforeRebranch, 'usage does not reselect the abandoned branch')

  const last = await submit('请提供另一项可验证的后续工作。')
  assert.ok(last)
  respond = () => Promise.resolve(ask(SUGGESTION))
  const savedModelId = otherSession.model.id
  // A temporary runtime selection that is replaced by the registered model on
  // restart must not discard text already completed for the same reply.
  otherSession.model.id = 'runtime-only-prediction-model'
  try { assert.equal(await app.composerPrediction(request(other.sessionPath, last)), SUGGESTION) }
  finally { otherSession.model.id = savedModelId }
  const draft = { sessionPath: other.sessionPath, sessionId: otherSession.sessionId }
  app.saveComposerDraft({ ...draft, draft: { value: SUGGESTION } })
  const editedDraft = `${SUGGESTION} 请另加一份验证清单。`
  app.saveComposerDraft({ ...draft, draft: { value: editedDraft } })
  await app.dispose()
  const resumed = await createPlanFixture({ temporaryRoot: fixture.temporary, reuseBundle: true,
    sessionPath: other.sessionPath, keepFiles: true })
  try {
    await resumed.managed.lifecyclePromise
    assert.equal(resumed.session.model.id, savedModelId)
    const restored = resumed.app.snapshot()
    assert.equal(restored.composerPredictionTurn, last)
    assert((await cache()).attempts.some(item => item.status === 'provider-error'), 'failure diagnostics survive restart')
    assert.equal(restored.composerPredictionText, SUGGESTION, 'cached preview is already present in the snapshot')
    assert.deepEqual(restored.composerDraft, { value: editedDraft, images: [], files: [] }, 'shutdown flushes pending edits to the draft')
    let providerCalls = 0
    resumed.session.modelRuntime.completeSimple = async () => { providerCalls++; return ask(SUGGESTION) }
    assert.equal(await resumed.app.composerPrediction(request(other.sessionPath, last)), SUGGESTION)
    assert.equal(providerCalls, 0, 'a restored suggestion needs no provider even after a model change on startup')
  } finally { await resumed.close() }
  // An edit committed outside the app changes the context without changing the
  // reply ID or advancing to a new turn. Reject the stale ghost, not the draft.
  resumed.session.sessionManager.appendContextEdit(last, { content: '已在另一个客户端改写这条回复。' })
  const reopened = await createPlanFixture({ temporaryRoot: fixture.temporary, reuseBundle: true,
    sessionPath: other.sessionPath, keepFiles: true })
  try {
    await reopened.managed.lifecyclePromise
    assert.equal(reopened.app.snapshot().composerPredictionTurn, undefined, 'restart rejects a saved suggestion for the old context')
    assert.equal(await reopened.app.composerPrediction(request(other.sessionPath, last)), null)
    assert.equal(reopened.app.setComposerPredictions(false), false)
    assert.deepEqual((await cache()).attempts, [])
    assert.deepEqual((await cache()).entries, [])
    assert.equal(reopened.app.snapshot().composerDraft?.value, editedDraft, 'opting out does not delete unsent user text')
    reopened.app.saveComposerDraft({ ...draft, draft: { value: '' } })
    assert.equal(reopened.app.snapshot().composerDraft, undefined)
    assert.equal(JSON.parse(await readFile(join(userData, 'app-settings.json'), 'utf8')).composerPredictions, false)
  } finally { await reopened.close() }
  console.log('PASS: projected history and model-window bounds, skill and attachment/template isolation, context invalidation across restart, cancellation, deferred billing and per-chat reuse')
} finally { await fixture.close() }

const landing = await createPlanFixture({ respond: () => [{ type: 'text', text: FINAL_REPLY }] })
try {
  const { app, managed, session, project, temporary } = landing
  await managed.lifecyclePromise
  const text = '这个项目的起始草稿。'
  app.saveComposerDraft({ sessionPath: managed.path, sessionId: session.sessionId, draft: { value: text } })
  app.setStartupMode('new')
  await app.dispose()
  const restored = await createPlanFixture({ temporaryRoot: temporary, reuseBundle: true, keepFiles: true })
  try {
    const snapshot = await restored.app.init(project)
    assert.equal(snapshot.sessionPath, managed.path, 'startup New Chat reuses only an unsubmitted draft for this project')
    assert.equal(snapshot.composerDraft?.value, text)
    const seen = () => restored.events.find(event => event.type === 'agent_settled' && event.sessionPath === managed.path)
    assert.deepEqual(restored.app.prompt({ sessionPath: managed.path, text, files: [], images: [] }), { accepted: true })
    await waitFor(seen, 'landing draft submitted')
    // The fixture leaves a stale draft on disk intentionally. Committed
    // transcripts must not be mistaken for pending landing pages.
    const next = await restored.app.newSession(project)
    assert.notEqual(next.sessionPath, managed.path)
    assert.equal(next.composerDraft, undefined)
  } finally { await restored.close() }
  console.log('PASS: startup New Chat restores a landing draft, but never reuses a submitted landing')
} finally { await landing.close() }

const rewind = await createPlanFixture({ withRewind: true, respond: () => [{ type: 'text', text: FINAL_REPLY }] })
try {
  const { app, session, managed, project, events } = rewind
  const { path } = managed
  const manager = session.sessionManager
  await managed.lifecyclePromise
  app.setComposerPredictions(true)
  const file = join(project, 'baseline.txt')
  await writeFile(file, 'Before the turn.\n')
  assert.deepEqual(app.prompt({ sessionPath: path, text: '请检查文件还原预览。', files: [], images: [] }), { accepted: true })
  const settled = () => events.find(event => event.type === 'agent_settled' && event.composerPredictionTurn)
  await waitFor(() => settled() && !managed.plan.workCount, 'rewind fixture turn')
  const turnId = settled().composerPredictionTurn
  const list = await app.rewindList(path)
  assert.equal(list.error, undefined)
  assert.equal(list.value.checkpoints.length, 1)
  await writeFile(file, 'After the turn.\n')

  const response = Promise.withResolvers()
  session.modelRuntime.completeSimple = () => response.promise
  const suggestion = app.composerPrediction({ sessionPath: path, turnId, requestId: randomUUID() })
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  const workerCall = app.rewindClient.call.bind(app.rewindClient)
  app.rewindClient.call = async (method, ...args) => {
    if (method === 'preview') { entered.resolve(); await release.promise }
    return workerCall(method, ...args)
  }
  const opening = app.rewindPreview(path, list.value.checkpoints[0].id)
  try {
    await entered.promise
    response.resolve(answer(JSON.stringify({ kind: 'ask', userQuote: '请检查文件还原预览', text: SUGGESTION })))
    assert.equal(await suggestion, SUGGESTION)
    await waitFor(() => manager.getLeafEntry()?.kind === 'composer-prediction', 'receipt persisted during the preview')
  } finally { release.resolve(); app.rewindClient.call = workerCall }
  const preview = await opening
  assert.equal(preview.error, undefined, 'a prediction charge does not invalidate the reviewed conversation')
  const filePreview = await app.rewindPreviewFile(path, preview.value.token, 'baseline.txt')
  assert.equal(filePreview.error, undefined)
  const leaf = manager.getLeafId()
  const restore = await app.rewindRestore({ sessionPath: path, token: filePreview.value.token, mode: 'files', operationId: randomUUID() })
  assert.equal(restore.error, undefined)
  assert.equal(await readFile(file, 'utf8'), 'Before the turn.\n')
  assert.equal(manager.getLeafId(), leaf, 'file-only Rewind preserves the exact SDK leaf, including billing')
  console.log('PASS: deferred prediction usage does not invalidate Rewind preview or change a file-only restore’s conversation leaf')

  const eventStart = events.length
  assert.deepEqual(app.prompt({ sessionPath: path, text: '请做好退出前的费用记录。', images: [], files: [] }), { accepted: true })
  const latest = () => events.slice(eventStart).find(event => event.type === 'agent_settled' && event.composerPredictionTurn)
  await waitFor(() => latest() && !managed.plan.workCount, 'quit fixture turn')
  const late = Promise.withResolvers()
  session.modelRuntime.completeSimple = () => late.promise
  const stale = app.composerPrediction({ sessionPath: path, turnId: latest().composerPredictionTurn, requestId: randomUUID() })
  const started = Promise.withResolvers()
  session.agent.streamFunction = (_model, _context, { signal }) => {
    const stopped = Promise.withResolvers()
    if (signal.aborted) stopped.resolve()
    else signal.addEventListener('abort', () => stopped.resolve(), { once: true })
    const message = answer('', 'aborted')
    return {
      async *[Symbol.asyncIterator]() {
        started.resolve()
        await stopped.promise
        yield { type: 'error', error: message }
      },
      result: async () => message
    }
  }
  assert.deepEqual(app.prompt({ sessionPath: path, text: '退出前还有一个模型请求。', images: [], files: [] }), { accepted: true })
  await started.promise
  late.resolve(answer(SUGGESTION))
  assert.equal(await stale, null)
  const persistedReceipts = async () => (await readFile(path, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
    .filter(entry => entry.type === 'usage' && entry.kind === 'composer-prediction')
  assert.equal((await persistedReceipts()).length, 1, 'do not append while the next response is live')
  await app.dispose()
  assert.equal((await persistedReceipts()).length, 2, 'orderly quit persists reported usage after aborting the live response')
  console.log('PASS: cooperative shutdown persists already-received prediction usage once')
} finally { await rewind.close() }
