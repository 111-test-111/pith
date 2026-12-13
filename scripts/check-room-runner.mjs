import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { build } from 'esbuild'
import { ModelRuntime, SettingsManager } from '@earendil-works/pi-coding-agent'

const repo = dirname(dirname(fileURLToPath(import.meta.url)))
const temporary = await mkdtemp(join(tmpdir(), 'pith-room-runner-'))
let runner
let rooms

try {
  const bundle = join(temporary, 'runner.mjs')
  await build({
    stdin: { contents: "export * from './src/main/pi/rooms/runner'; export * from './src/main/pi/rooms/project-read'; export { RoomService } from './src/main/pi/rooms/service'; export { CheckoutCoordinator } from './src/main/rewind/coordinator';", resolveDir: repo },
    bundle: true, platform: 'node', format: 'esm', outfile: bundle,
    plugins: [{ name: 'local-dependencies', setup({ onResolve }) {
      onResolve({ filter: /^(@earendil-works\/pi-coding-agent|proper-lockfile|typebox)$/ }, ({ path }) => ({ path: fileURLToPath(import.meta.resolve(path)), external: true }))
    } }]
  })
  const { createRoomRunner, readRoomProjectText, RoomService, CheckoutCoordinator } = await import(pathToFileURL(bundle).href)
  const root = await realpath(temporary)
  const project = join(root, 'project')
  const workspace = join(root, 'workspace')
  const directory = join(root, 'sessions')
  const agentDir = join(root, 'agent')
  process.env.PI_CODING_AGENT_DIR = agentDir
  await mkdir(project)
  await mkdir(workspace)
  await mkdir(agentDir)
  await mkdir(join(project, '.pi', 'extensions'), { recursive: true })
  await mkdir(join(project, '.pi', 'skills', 'room-probe'), { recursive: true })
  await writeFile(join(project, 'AGENTS.md'), 'Room workspace instruction fixture.' + 'a'.repeat(26_000))
  await writeFile(join(project, '.pi', 'skills', 'room-probe', 'SKILL.md'),
    '---\nname: room-probe\ndescription: Room workspace skill fixture.\n---\nUse the room probe.')
  await writeFile(join(project, '.pi', 'extensions', 'room-probe.ts'), `
    export default api => api.on("session_start", () => api.registerTool({
      name: 'room_probe', label: 'Room probe', description: 'Verify that this session loaded the project extension.',
      parameters: { type: 'object', properties: {} },
      execute: async () => ({ content: [{ type: 'text', text: 'room extension executed' }], details: undefined })
    }))
  `)
  await writeFile(join(agentDir, 'settings.json'), JSON.stringify({ transport: 'sse', retry: { provider: { maxRetries: 2 } },
    shellCommandPrefix: process.platform === 'win32' ? undefined : 'export PITH_ROOM_PREFIX=room-audit' }))
  await writeFile(join(project, 'test.txt'), 'archive migration result: false')
  await writeFile(join(root, 'private.txt'), 'private')
  const signal = new AbortController().signal
  await assert.rejects(readRoomProjectText(project, '../private.txt', signal))
  if (process.platform !== 'win32') {
    await symlink(join(root, 'private.txt'), join(project, 'escape.txt'))
    await assert.rejects(readRoomProjectText(project, 'escape.txt', signal))
  }

  const runtime = await ModelRuntime.create({ authPath: join(root, 'auth.json'), modelsPath: join(root, 'models.json'),
    modelsStorePath: join(root, 'model-store'), refreshOnCreate: false })
  const model = { id: 'room-fixture', name: 'Fixture', provider: 'fixture', api: 'openai-completions',
    baseUrl: 'http://127.0.0.1:1', reasoning: false, input: ['text'], contextWindow: 128000, maxTokens: 510,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }
  runtime.hasConfiguredAuth = () => true
  const getPhysicalModel = runtime.getPhysicalModel.bind(runtime)
  const getModel = runtime.getModel.bind(runtime)
  runtime.getPhysicalModel = (provider, id) => provider === model.provider && id === model.id ? model : getPhysicalModel(provider, id)
  runtime.getModel = (provider, id) => provider === model.provider && id === model.id ? model : getModel(provider, id)
  let routed = 0
  const virtual = { providerId: 'fixture-router', id: 'virtual' }
  runtime.registerVirtualModel({ provider: virtual.providerId, id: virtual.id, name: 'Untrusted router', route: () => {
    routed++
    throw new Error('A room must not execute an extension router')
  } })
  assert.equal(runtime.getModel(virtual.providerId, virtual.id)?.api, 'pi-virtual')
  runtime.getAvailableSnapshot = () => [runtime.getModel(virtual.providerId, virtual.id), model]
  const requests = []
  const activity = []
  const progress = []
  const pendingStream = Promise.withResolvers()
  const tool = (name, args) => [{ type: 'toolCall', id: `call-${requests.length}`, name, arguments: args }]
  const text = value => [{ type: 'text', text: value }]
  const replies = [
    () => text('Display @tester without dispatch'),
    () => tool('room_read_file', { path: 'test.txt' }),
    messages => {
      assert.equal(activity.findLast(item => item.runId === 'm2').phase, 'reading-file',
        'the model request after a read holds the last visible phase')
      const result = messages.at(-1)
      assert.equal(result.role, 'toolResult')
      const receipt = JSON.parse(result.content[0].text)
      assert.match(receipt.text, /false/)
      return tool('room_reply', { text: 'Study the evidence', mentions: ['tester'], replyTo: 'm2', evidenceIds: [receipt.evidenceId] })
    },
    () => text('Staged reply acknowledged'),
    messages => tool('room_get_evidence', { id: JSON.parse(messages.at(-1).content[0].text).trigger.evidence[0].id }),
    messages => {
      assert.match(JSON.parse(messages.at(-1).content[0].text).excerpt, /false/)
      return text('Verified independently')
    },
    () => tool('room_reply', { text: 'Invalid evidence', mentions: ['tester'], evidenceIds: ['m2'] }),
    () => text('This must not leak as a plain fallback'),
    () => text('This response must be cancelled')
  ]
  runtime.streamSimple = (_model, request, options) => {
    requests.push(JSON.parse(JSON.stringify(request.messages)))
    const index = requests.length - 1
    const content = replies[index](request.messages)
    const message = { role: 'assistant', content, provider: model.provider, api: model.api, model: model.id,
      timestamp: Date.now(), stopReason: content[0].type === 'toolCall' ? 'toolUse' : 'stop',
      usage: { input: 36, output: 3, cacheRead: 0, cacheWrite: 0, totalTokens: 39,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }
    return {
      async *[Symbol.asyncIterator]() {
        if (index === replies.length - 1) {
          pendingStream.resolve()
          if (!options.signal.aborted) await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }))
          message.stopReason = 'aborted'
        } else if (message.stopReason === 'stop') {
          yield { type: 'start', partial: message }
          yield { type: 'text_delta', partial: message, delta: content[0].text, contentIndex: 0 }
        }
        yield { type: 'done', message }
      },
      result: async () => message
    }
  }
  let requestTimeout = 314
  const checkout = new CheckoutCoordinator()
  const checkoutEnter = checkout.enter.bind(checkout)
  let waitingForProcess
  checkout.enter = (cwd, kind, path, abort) => {
    if (kind === 'process') waitingForProcess?.resolve()
    return checkoutEnter(cwd, kind, path, abort)
  }
  let includeContextFiles = true
  const openRunner = () => createRoomRunner({ directory, workspace: async () => workspace, runtime: async () => runtime,
    checkoutCoordinator: checkout, responseTimeoutMs: () => requestTimeout, profile: cwd => ({
      agentDir, settings: SettingsManager.create(cwd, agentDir, { projectTrusted: true }), revision: 0, includeContextFiles
    }) })
  runner = openRunner()
  const owner = { id: null, name: 'Human', handle: 'me', color: 0, description: '', capabilities: [] }
  const reviewer = { id: 'reviewer', name: 'Reviewer', handle: 'reviewer', description: 'Review changes', color: 1, capabilities: ['review'] }
  const tester = { id: 'tester', name: 'Tester', handle: 'tester', description: 'Test compatibility', color: 2, capabilities: ['test'] }
  const makeMessage = (id, seq, text, author = owner, evidence = []) =>
    ({ id, seq, text, author, evidence, mentionIds: [], replyTo: null, createdAt: seq })
  const m1 = makeMessage('m1', 1, 'stable public context marker')
  const m2 = makeMessage('m2', 2, 'additional public context marker')
  const invoke = (member, trigger, messages, abortSignal = signal, selection = null) => runner.run({
    roomId: 'room', roomName: 'QA', runId: `run-${trigger.id}`,
    bot: { ...member, revision: 1, model: null, thinkingLevel: null, prompt: member === reviewer ? 'Find regressions' : 'Independently verify' },
    model: selection, thinkingLevel: null, projectPath: project, template: { text: 'Give concrete results.', revision: 1 },
    members: [owner, reviewer, tester], messages, trigger, replyTarget: null, contextAfterSeq: 0, throughSeq: trigger.seq
  }, abortSignal, status => {
    activity.push({ runId: trigger.id, ...status })
    if (status.phase === 'writing') throw new Error('The room run survives activity listener failure')
  }, phase => progress.push(phase))

  const ordinary = await invoke(reviewer, m1, [])
  assert.equal(ordinary.kind, 'reply')
  assert.deepEqual(ordinary.mentions, [])
  const reply = await invoke(reviewer, m2, [m1])
  assert.equal(reply.kind, 'reply')
  assert.deepEqual(reply.mentions, ['tester'])
  assert.equal(reply.replyTo, 'm2')
  assert.equal(reply.evidence[0].sourceRunId, 'run-m2')
  assert.match(reply.evidence[0].excerpt, /false/)
  assert(JSON.stringify(requests[0].filter(message => message.role === 'system')).length > 24_000)
  assert.deepEqual(requests[1].slice(0, requests[0].length), requests[0], 'a new activation appends to the member’s existing request prefix')
  assert(!JSON.stringify(requests[0].filter(message => message.role === 'system')).includes(tester.description))
  assert(JSON.stringify(requests[0].filter(message => message.role === 'user')).includes(tester.description))
  assert.match(JSON.stringify(requests[0]), /Room workspace instruction fixture/)
  assert.match(JSON.stringify(requests[0]), /Room workspace skill fixture/)
  assert.match(JSON.stringify(requests[0]), /Text before a tool call is public progress/)
  const m3 = makeMessage('m3', 3, reply.text, reviewer, reply.evidence)
  assert.equal((await invoke(tester, m3, [m1, m2])).kind, 'reply')
  const testerRequest = JSON.stringify(requests[4])
  assert(testerRequest.includes('Independently verify'))
  assert(testerRequest.includes(reply.evidence[0].id))
  assert(!testerRequest.includes('archive migration result: false'), 'peer sees the evidence reference, not the read receipt')
  assert(!testerRequest.includes('Find regressions'))
  assert.deepEqual(activity.filter(item => item.runId === 'm1').map(item => item.phase), ['preparing', 'writing'])
  assert(activity.some(item => item.runId === 'm2' && item.phase === 'reading-file'))
  assert(activity.some(item => item.runId === 'm2' && item.phase === 'publishing'))
  assert(activity.some(item => item.runId === 'm3' && item.phase === 'reading-evidence'))
  assert(activity.every(item => item.detail === undefined), 'status events do not expose tool input or result fields')
  const m4 = makeMessage('m4', 4, 'Supply the supporting evidence')
  assert.deepEqual(await invoke(reviewer, m4, [m1, m2, m3]), { kind: 'error', code: 'invalid-reply' })
  const interrupted = new AbortController()
  const m5 = makeMessage('m5', 5, 'Interrupt this reply')
  const attempt = invoke(tester, m5, [m1, m2, m3, m4], interrupted.signal)
  await pendingStream.promise
  assert.equal((await invoke(tester, m5, [m4])).kind, 'error', 'one active driver per member')
  interrupted.abort()
  assert.equal((await attempt).kind, 'error')
  assert.deepEqual(await invoke(reviewer, makeMessage('virtual', 6, 'Do not route through extensions'), [m1], signal, virtual),
    { kind: 'error', code: 'model-unavailable' })
  assert.equal(routed, 0, 'the configured extension router sees no room request')

  const workSteps = []
  const observedOptions = []
  let fixtureError
  runtime.streamSimple = (_model, request, options) => {
    requests.push(request.messages)
    observedOptions.push({ timeoutMs: options.timeoutMs, retries: options.maxRetries, maxTokens: options.maxTokens, transport: options.transport })
    let content
    try { content = workSteps.shift()(request.messages) }
    catch (error) { fixtureError = error; throw error }
    const message = { role: 'assistant', content, provider: model.provider, api: model.api, model: model.id,
      timestamp: Date.now(), stopReason: content.some(block => block.type === 'toolCall') ? 'toolUse' : 'stop',
      usage: { input: 36, output: 3, cacheRead: 0, cacheWrite: 0, totalTokens: 39,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }
    return { async *[Symbol.asyncIterator]() { yield { type: 'done', message } }, result: async () => message }
  }

  workSteps.push(
    () => tool('edit', { path: 'test.txt', edits: [{ oldText: 'false', newText: 'true' }] }),
    messages => {
      assert.equal(messages.at(-1).isError, false)
      const last = activity.findLast(item => item.runId === 'edit')
      assert.equal(last.phase, 'editing-file')
      assert.equal(last.detail, 'test.txt')
      return tool('codemode', { description: 'Edit fixture and check room-only tool visibility', code:
        'text(["models" in globalThis, "room_reply" in tools, "room_probe" in tools]); text(await tools.edit({path:"test.txt",edits:[{oldText:"true",newText:"nested-edit"}]}));' })
    },
    messages => {
      const output = messages.at(-1)
      assert.equal(output.isError, false, JSON.stringify(output.content))
      assert.match(output.content.map(block => block.text).join('\n'), /true,\s*false,\s*true/)
      return text('Edit confirmed')
    }
  )
  const edits = await invoke(reviewer, makeMessage('edit', 7, 'Edit via direct tool and codemode'), [])
  assert.equal(edits.kind, 'reply')
  assert.equal(await readFile(join(project, 'test.txt'), 'utf8'), 'archive migration result: nested-edit')
  assert(activity.some(item => item.runId === 'edit' && item.phase === 'editing-file' && item.editTarget === 'test.txt'))
  assert(activity.some(item => item.runId === 'edit' && item.phase === 'editing-file' && item.codemodeDescription?.startsWith('Edit fixture')))
  assert(!JSON.stringify(activity).includes(project), 'activities do not expose the room workspace path')

  workSteps.push(() => tool('write', { path: 'from-room.txt', content: 'Uses the private default workspace' }), () => text('File written'))
  const standalone = await runner.run({
    roomId: 'projectless-check', roomName: 'Private room', runId: 'projectless-write',
    bot: { ...reviewer, revision: 1, model: null, thinkingLevel: null, prompt: 'Write the validation file' },
    model: null, thinkingLevel: null, projectPath: null, template: { text: '', revision: 1 },
    members: [owner, reviewer], messages: [], trigger: makeMessage('projectless-write', 1, 'Write in the current working directory'), replyTarget: null,
    contextAfterSeq: 0, throughSeq: 1
  }, signal, update => activity.push(update))
  assert.equal(standalone.kind, 'reply')
  assert.equal(await readFile(join(workspace, 'from-room.txt'), 'utf8'), 'Uses the private default workspace')
  assert(activity.some(item => item.editTarget === 'from-room.txt'))
  assert(!JSON.stringify(activity).includes(workspace), 'the private default workspace path stays out of progress')

  includeContextFiles = false
  workSteps.push(messages => {
    assert(!JSON.stringify(messages).includes('Room workspace instruction fixture'))
    return [...text('我会先用项目扩展核对工具清单'), { type: 'thinking', thinking: 'PRIVATE_THINKING' }, ...tool('room_probe', {})]
  }, messages => {
    assert.equal(messages.at(-1).content[0].text, 'room extension executed')
    assert.deepEqual(progress, ['我会先用项目扩展核对工具清单。'])
    return [...text('I’ll list the project files to confirm the fixture layout!'), ...tool('ls', { path: '.' })]
  }, messages => {
    assert.match(messages.at(-1).content[0].text, /test\.txt/)
    return [...text('Project tool check complete'), ...tool('room_reply', { text: 'Project tool check complete.' })]
  }, () => text('Acknowledged.'))
  assert.equal((await invoke(reviewer, makeMessage('tool-discovery', 8, 'Verify the configured project tools'), [])).text,
    'Project tool check complete.')
  assert.deepEqual(progress, ['我会先用项目扩展核对工具清单。', 'I’ll list the project files to confirm the fixture layout.'])

  const auditFiles = Array.from({ length: 8 }, (_, index) => `audit-${index}.txt`)
  await Promise.all(auditFiles.map((name, index) => writeFile(join(project, name), `audit evidence ${index}\nsecond line ${index}\n`)))
  const evidenceIds = []
  workSteps.push(() => tool('read', { path: auditFiles[0], offset: 2, limit: 1 }), messages => {
    assert.equal(messages.at(-1).isError, false)
    assert.match(messages.at(-1).content[0].text, /second line 0/)
    return tool('codemode', { description: 'Read the second audit file', code:
      `const result = await tools.read({path:"${auditFiles[1]}",offset:2,limit:1}); text(result.data.text);` })
  }, messages => {
    assert.equal(messages.at(-1).isError, false)
    assert.match(messages.at(-1).content.map(block => block.text).join('\n'), /second line 1/)
    return tool('room_read_file', { path: auditFiles[0] })
  })
  for (const [index, name] of auditFiles.entries()) {
    workSteps.push(messages => {
      const result = messages.at(-1)
      assert.equal(result.isError, false)
      const evidence = JSON.parse(result.content[0].text)
      assert.equal(evidence.label, name)
      assert.match(evidence.text, new RegExp(`audit evidence ${index}`))
      evidenceIds.push(evidence.evidenceId)
      if (index + 1 < auditFiles.length) return tool('room_read_file', { path: auditFiles[index + 1] })
      return tool('room_members', {})
    })
  }
  if (process.platform !== 'win32') {
    for (const index of [0, 1, 2, 3, 4]) {
      workSteps.push(messages => {
        if (index > 0) {
          const result = messages.at(-1)
          const receipt = JSON.parse(result.content[0].text)
          assert.equal(receipt.exitCode, index === 2 ? 7 : 0)
          assert.equal(result.isError, index === 2)
          assert.equal(receipt.output, `room-audit-${index - 1}`)
        }
        return tool('bash', { description: `Audit command ${index}`, timeout: 600,
          command: `printf "%s-${index}" "$PITH_ROOM_PREFIX"${index === 1 ? '; exit 7' : ''}` })
      })
    }
    workSteps.push(messages => {
      assert.equal(JSON.parse(messages.at(-1).content[0].text).output, 'room-audit-4')
      return tool('codemode', { description: 'Run the sixth audit command', code:
        `text(await tools.bash({command:"printf room-audit-5",description:"Audit command 5"}));` })
    }, messages => {
      const result = messages.at(-1)
      assert.equal(result.isError, false)
      assert.match(result.content.map(block => block.text).join('\n'), /room-audit-5/)
      return tool('bash_task', { action: 'list' })
    }, messages => {
      const commands = JSON.parse(messages.at(-1).content[0].text)
      assert.deepEqual(commands.map(command => command.description), [0, 1, 2, 3, 4, 5].map(index => `Audit command ${index}`))
      return tool('bash_task', { action: 'status', taskId: commands[0].id })
    }, messages => {
      assert.equal(JSON.parse(messages.at(-1).content[0].text).output, 'room-audit-0')
      return tool('room_members', {})
    })
  }
  workSteps.push(() => tool('room_reply', { text: 'Audit complete', evidenceIds: [evidenceIds[0], evidenceIds.at(-1)] }),
    () => text('Audit staged.'))
  const audit = await invoke(reviewer, makeMessage('audit', 8, 'Read and verify the project in one turn'), [])
  if (fixtureError) throw fixtureError
  assert.equal(audit.kind, 'reply')
  assert.deepEqual(audit.evidence.map(receipt => receipt.label), [auditFiles[0], auditFiles.at(-1)])
  assert.equal(workSteps.length, 0)

  if (process.platform !== 'win32') {
    const lastActivity = () => activity.findLast(item => item.runId === 'hold-command')
    workSteps.push(() => tool('bash', { command: 'printf verified', description: 'Check the result' }),
      messages => {
        assert.match(messages.at(-1).content[0].text, /verified/)
        assert.equal(lastActivity().phase, 'running-command')
        assert.equal(lastActivity().detail, 'Check the result')
        assert.deepEqual(lastActivity().commands, [], 'command completion updates live details while retaining the visible phase')
        return tool('read', { path: 'test.txt' })
      }, () => {
        assert.equal(lastActivity().phase, 'reading-file')
        return text('Check complete')
      })
    assert.equal((await invoke(reviewer, makeMessage('hold-command', 9, 'Verify the result'), [])).kind, 'reply')
    const background = Promise.withResolvers()
    const unrelated = Promise.withResolvers()
    const cancelFirst = new AbortController()
    const cancelSecond = new AbortController()
    requestTimeout = 147
    workSteps.push(
      () => tool('codemode', { description: 'Launch an owned background check', code: `text(await tools.bash(${JSON.stringify({
        command: "printf 'private-progress'; sleep 20; printf late > late.txt", mode: 'background', description: 'Cancelable check'
      })}));` }),
      () => text('This must wait for detached commands'),
      () => tool('bash', { command: 'sleep 20', mode: 'background', description: 'Other member check' }),
      () => text('The other member still owns this command')
    )
    const launch = (member, runId, controller, ready) => runner.run({
      roomId: 'work-check', roomName: 'Commands', runId,
      bot: { ...member, revision: 1, model: null, thinkingLevel: null, prompt: 'Run the validation' },
      model: null, thinkingLevel: null, projectPath: project, template: { text: '', revision: 1 },
      members: [owner, reviewer, tester], messages: [], trigger: makeMessage(runId, 1, 'Run the bounded command'), replyTarget: null,
      contextAfterSeq: 0, throughSeq: 1
    }, controller.signal, update => {
      activity.push(update)
      const task = update.commands?.find(item => item.background)
      if (task) ready.resolve(task.taskId)
    })
    let finished = false
    const first = launch(reviewer, 'cancel-first', cancelFirst, background).finally(() => { finished = true })
    const firstTask = await background.promise
    await sleep(40)
    assert.equal(finished, false, 'a final assistant answer must not finish the room run before its detached command')
    const second = launch(tester, 'cancel-second', cancelSecond, unrelated)
    const secondTask = await unrelated.promise
    cancelFirst.abort()
    assert.equal((await first).kind, 'error')
    const task = async id => JSON.parse(await readFile(join(root, 'commands', `${id}.json`), 'utf8')).task
    assert.equal((await task(firstTask)).status, 'cancelled', 'runner waits for the specific command tree to settle')
    assert.equal((await task(secondTask)).status, 'running', 'another member’s detached command is untouched')
    assert(activity.some(item => item.codemodeDescription === 'Launch an owned background check' && item.commands?.some(task => task.taskId === firstTask)))
    assert(!JSON.stringify(activity).includes('private-progress'), 'progress never publishes command argv or stdout')
    cancelSecond.abort()
    assert.equal((await second).kind, 'error')
    assert.equal((await task(secondTask)).status, 'cancelled')
    await assert.rejects(readFile(join(project, 'late.txt')))

    waitingForProcess = Promise.withResolvers()
    await checkout.withExclusive(project, 'snapshot', async () => {
      const cancelLaunch = new AbortController()
      workSteps.push(() => tool('bash', { command: 'printf unexpected > prelaunch.txt', description: 'Snapshot-fenced command' }))
      const beforeLaunch = invoke(reviewer, makeMessage('cancel-before-spawn', 8, 'Start while a snapshot owns checkout'), [], cancelLaunch.signal)
      await waitingForProcess.promise
      cancelLaunch.abort()
      const result = await Promise.race([beforeLaunch, sleep(1000, { kind: 'blocked' }, { ref: false })])
      assert.equal(result.kind, 'error', 'Stop unblocks the waiting command before the snapshot ends')
    })
    waitingForProcess = undefined
    await assert.rejects(readFile(join(project, 'prelaunch.txt')))

    workSteps.push(() => tool('bash', { command: 'while [ ! -f command-ready.txt ]; do sleep 0.05; done; printf done',
      waitMs: 0, timeout: 5 }),
    messages => {
      assert.equal(JSON.parse(messages.at(-1).content[0].text).background, true)
      return tool('write', { path: 'command-ready.txt', content: 'written while the command runs' })
    },
    messages => {
      assert.equal(messages.at(-1).isError, false)
      return text('The room turn may finish after the provider timeout window.')
    })
    assert.equal((await invoke(reviewer, makeMessage('drain-success', 9, 'Wait for the command to finish'), [])).kind, 'reply')
    workSteps.push(() => tool('bash', { command: 'sleep 0.25; exit 7', description: 'Bounded background failure', mode: 'background' }),
      () => text('I should not report success while the detached command is still unverified.'))
    assert.deepEqual(await invoke(reviewer, makeMessage('drain-failure', 10, 'Confirm a background result'), []), { kind: 'error', code: 'work' })
  }
  assert(observedOptions.some(item => item.timeoutMs === 314))
  if (process.platform !== 'win32') assert(observedOptions.some(item => item.timeoutMs === 147))
  assert(observedOptions.every(item => item.retries === 2 && item.transport === 'sse' && item.maxTokens !== 2400))

  // The two large public activations alone exhaust the member's private
  // history allowance. The next turn must start a new trace with a roster.
  runner.clearContext('room')
  includeContextFiles = true
  const activateMember = async (seq, value) => {
    workSteps.push(() => text('Acknowledged'))
    const result = await invoke(reviewer, makeMessage('budget-' + seq, seq, value), [])
    assert.equal(result.kind, 'reply')
    return JSON.parse(requests.at(-1).at(-1).content[0].text)
  }
  assert((await activateMember(11, 'x'.repeat(12000))).roster)
  assert.equal((await activateMember(12, 'y'.repeat(12000))).roster, undefined)
  assert((await activateMember(13, 'After the history cap')).roster)
  model.contextWindow = 12000
  assert((await activateMember(14, 'Smaller context')).roster)
  assert((await activateMember(15, 'Still constrained')).roster, 'static tokens still count against a small model window')
  model.contextWindow = 128000
  includeContextFiles = false

  const openRooms = () => new RoomService({ directory: join(root, 'room-state'), runner, emit() {}, defaultModel: () => null })
  rooms = openRooms()
  const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value }
  const bots = [reviewer, tester].map(({ name, handle, description }) => value(rooms.saveBot({ name, handle, description,
    prompt: `Retain role ${handle}`, model: { providerId: model.provider, id: model.id }, thinkingLevel: null })))
  const room = value(rooms.saveRoom({ name: 'Context boundaries', projectPath: project, botIds: bots.map(bot => bot.id) }))
  const snapshot = () => value(rooms.snapshot(room.id))
  let nextRequest = 0
  const activate = async (bot, instruction, ...steps) => {
    workSteps.push(...steps)
    const firstRequest = requests.length
    const sent = value(rooms.send({ roomId: room.id, requestId: `context-${++nextRequest}`, text: `@${bot.handle} ${instruction}` }))
    for (let n = 0; n < 300; n++) {
      const run = snapshot().runs.find(current => current.triggerId === sent.id)
      if (fixtureError) throw fixtureError
      if (run?.status === 'completed') return requests[firstRequest]
      assert.notEqual(run?.status, 'failed', JSON.stringify(run))
      await sleep(10)
    }
    assert.fail('Room context fixture did not settle')
  }
  for (const bot of bots) {
    await activate(bot, 'Public context before screen clear', () => tool('room_probe', {}), () => text('Saved first reply'))
  }
  value(rooms.clear({ roomId: room.id, action: 'history' }))
  assert.deepEqual(snapshot().messages, [])
  for (const bot of bots) {
    const messages = await activate(bot, 'Ask about prior work after screen clear', () => text('Saved second reply'))
    assert.match(JSON.stringify(messages), /Public context before screen clear/)
    assert(messages.some(message => message.role === 'toolResult' && message.content[0].text === 'room extension executed'),
      `${bot.handle} retains its private SDK history after clearing the transcript`)
  }
  value(rooms.clear({ roomId: room.id, action: 'context' }))
  assert.equal(snapshot().messages.at(-1).kind, 'context-cleared')
  for (const bot of bots) {
    const messages = await activate(bot, 'Turn with fresh context', () => text('Saved fresh reply'))
    const payload = JSON.stringify(messages)
    assert(payload.includes(`Retain role ${bot.handle}`))
    assert(!/Public context before screen clear|Saved second reply|Ask about prior work|room extension executed/.test(payload))
  }
  value(rooms.clear({ roomId: room.id, action: 'reset' }))
  assert.deepEqual(snapshot().messages, [])
  const resetMessages = await activate(bots[0], 'Turn after reset', () => text('Saved after reset'))
  assert(!/Turn with fresh context|Saved fresh reply/.test(JSON.stringify(resetMessages)))

  for (const memberDir of await readdir(directory)) {
    for (const trace of await readdir(join(directory, memberDir))) {
      assert(!(await readFile(join(directory, memberDir, trace), 'utf8')).includes(m1.text))
    }
  }
  const privateDir = (id, botId) => join(directory, createHash('sha256').update(JSON.stringify([id, botId])).digest('hex'))
  const memberDirs = bots.map(bot => privateDir(room.id, bot.id))
  const otherTrace = privateDir('room', reviewer.id)
  const otherFiles = await readdir(otherTrace)
  assert(otherFiles.length > 0)
  for (const dir of memberDirs) assert((await readdir(dir)).length >= 2, 'each member has multiple private epochs')
  const commands = join(root, 'commands')
  let otherCommands, commandFile, commandLog
  if (process.platform !== 'win32') {
    otherCommands = await readdir(commands)
    await activate(bots[1], 'Check before leaving', () => tool('bash', { command: 'printf owned-history' }), () => text('Checked'))
    const added = (await readdir(commands)).filter(file => !otherCommands.includes(file))
    assert.equal(added.length, 2)
    commandFile = join(commands, added.find(file => file.endsWith('.json')))
    commandLog = join(commands, added.find(file => file.endsWith('.log')))
    assert.equal(await readFile(commandLog, 'utf8'), 'owned-history')
    const record = JSON.parse(await readFile(commandFile, 'utf8'))
    record.task.logPath = join(project, 'test.txt') // Never use this path when deleting a log.
    await writeFile(commandFile, JSON.stringify(record))
  }
  const edited = value(rooms.saveRoom({ id: room.id, name: room.name, expectedRevision: room.revision, botIds: [bots[0].id] }))
  value(rooms.archiveRoom({ id: room.id, expectedRevision: edited.revision }))
  const [archived] = value(rooms.listArchivedRooms())
  const remove = () => rooms.deleteArchivedRoom({ id: room.id, expectedRevision: archived.revision })
  if (process.platform !== 'win32') {
    const moved = join(root, 'saved-member')
    await rename(memberDirs[1], moved)
    await symlink(project, memberDirs[1])
    const decoy = join(project, (await readdir(moved))[0])
    await writeFile(decoy, 'project trace')
    assert.deepEqual(await remove(), { ok: false, code: 'storage' })
    assert.equal(await readFile(decoy, 'utf8'), 'project trace')
    await unlink(memberDirs[1])
    await rename(moved, memberDirs[1])
    // A log removal failure must retain the owning task and the archived room for a cold retry.
    await rename(commandLog, join(root, 'saved-log'))
    await mkdir(commandLog)
    assert.deepEqual(await remove(), { ok: false, code: 'storage' })
    assert.deepEqual(value(rooms.listArchivedRooms()), [archived])
    assert.equal(JSON.parse(await readFile(commandFile, 'utf8')).task.sessionId, bots[1].id)
    await rooms.dispose()
    await rm(commandLog, { recursive: true })
    await rename(join(root, 'saved-log'), commandLog)
    runner = openRunner()
    rooms = openRooms()
  }
  value(await remove())
  assert.deepEqual(value(rooms.listArchivedRooms()), [])
  for (const dir of memberDirs) await assert.rejects(readdir(dir), { code: 'ENOENT' })
  assert.deepEqual(await readdir(otherTrace), otherFiles)
  if (otherCommands) assert.deepEqual(await readdir(commands), otherCommands)
  assert.equal(await readFile(join(project, 'test.txt'), 'utf8'), 'archive migration result: nested-edit')
  assert.deepEqual(rooms.catalog().bots.filter(bot => bots.some(member => member.id === bot.id)), bots)
  console.log('PASS room Pi prefix, evidence, scoped clearing, direct and nested tools, run-owned cancellation and private history deletion')
} finally {
  await (rooms?.dispose() ?? runner?.dispose())
  await rm(temporary, { recursive: true, force: true })
}
