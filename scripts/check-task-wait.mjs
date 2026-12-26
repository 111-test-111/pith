/** Production PiManager, real SDK parent/child sessions and gated shell processes. */
import assert from 'node:assert/strict'
import { SessionManager } from '@earendil-works/pi-coding-agent'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { getCurrentSystemPrompt, getCurrentTools } from '@earendil-works/pi-ai'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const root = await mkdtemp(join(tmpdir(), 'pith-task-wait-'))
process.env.PI_CODING_AGENT_DIR = join(root, 'agent')
const call = (id, name, args) => ({ type: 'toolCall', id, name, arguments: args })
const text = value => [{ type: 'text', text: value }]
const payload = msg => JSON.parse(msg.content[0].text)
const command = (gate, code = 0) => ({ mode: 'background', timeout: 20,
  command: `while [ ! -f ${gate} ]; do sleep 0.03; done; cat ${gate}; exit ${code}` })
const until = async (predicate, label) => {
  const deadline = Date.now() + 12_000
  while (!predicate()) {
    assert(Date.now() < deadline, label)
    await delay(10)
  }
}
const gateCleanup = (owner, method, matches) => {
  const original = owner[method]
  const { promise: gate, resolve } = Promise.withResolvers()
  let entered = false
  owner[method] = async (...args) => {
    if (matches(...args)) {
      entered = true
      await gate
    }
    return original.apply(owner, args)
  }
  return {
    get entered() { return entered },
    release() { owner[method] = original; resolve() }
  }
}
let f
let hideWait = false
try {
  f = await createPlanFixture({ temporaryRoot: root, withRewind: true, extensionFactories: [pi => {
    pi.on('before_agent_start', event => {
      if (event.prompt === 'Use the bash-only loadout.') event.systemPromptOptions.selectedTools = ['bash']
      if (event.prompt === 'Wait without log access.') event.systemPromptOptions.selectedTools = ['bash', 'wait']
    })
    pi.registerTool({ name: 'nested_check', label: 'Nested check', description: 'Launch a nested background command.',
      prepareLoadout: () => hideWait ? { hiddenDeclarations: ['wait'] } : undefined,
      parameters: { type: 'object', properties: {} }, async execute(_id, _args, _signal, _update, ctx) {
        const { result } = await ctx.executeTool('bash', command('replace-receipt'))
        const data = result.structuredContent.data
        return { content: text(JSON.stringify({ id: data.task.id, waitTarget: data.waitTarget })) }
      } })
    pi.on('tool_result', event => {
      if (event.toolCallId === 'replace-receipt') return { content: text('Receipt replaced'), details: {}, isError: true }
      if (event.toolCallId === 'partial-rewrite') {
        const receipt = payload(event)
        // Leave details alone: the model only gets one of the original results.
        return { content: text(JSON.stringify({ ...receipt, results: receipt.results.slice(0, 1) })) }
      }
    })
  }], prepareAgentDir: async dir => {
    await mkdir(join(dir, 'agents'), { recursive: true })
    await writeFile(join(dir, 'agents', 'worker.md'), '---\ndescription: Wait fixture\ntools: bash, wait, write, message_parent\n---\n\nComplete the assigned check.')
  } })
  const { app, managed, session, project, manager, events } = f
  const runtime = await app.runtime()
  runtime.getModel = (provider, id) => runtime.getAvailableSnapshot().find(m => m.provider === provider && m.id === id)
  await managed.lifecyclePromise
  app.setSessionSandboxMode(managed.path, 'danger-full-access')
  await app.setSubagentCommsEnabled(true)
  assert(session.getActiveToolNames().includes('wait'))
  assert(!session.getCallableToolNames().includes('wait'), 'wait needs a top-level, durable tool result')
  const tool = id => session.messages.find(msg => msg.role === 'toolResult' && msg.toolCallId === id)
  const rows = () => events.filter(e => e.sessionPath === managed.path)
  const notices = () => session.messages.filter(m => m.role === 'custom' && ['bash_task_completion', 'subagent_completion'].includes(m.customType))
  const held = (owner, id) => owner.heldByWait(id)

  // The child has a background command of its own and writes a reviewed file.
  // Its mid-run message interrupts the first mixed wait. The next wait collects
  // the failed parent command and the child's durable final report together.
  let parentStep = 0, childStep = 0, bashId, childId, childBashId
  let targets
  const parentSystems = []
  f.setRespond((_n, context) => {
    if (context.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes('CHILD_FIXTURE'))) {
      childStep++
      if (childStep === 1) return [call('child-shell', 'bash', command('child-gate'))]
      if (childStep === 2) {
        const receipt = payload(context.messages.find(m => m.toolCallId === 'child-shell'))
        childBashId = receipt.id
        return [call('child-wait', 'wait', { targets: [receipt.waitTarget] })]
      }
      if (childStep === 3) return [call('child-signal', 'message_parent', { message: 'child observed the first gate' })]
      if (childStep === 4) return [call('child-write', 'write', { path: 'reviewed.txt', content: 'child evidence\n' })]
      if (childStep === 5) return text('CHILD_REPORT')
      throw new Error('Unexpected child provider request ' + childStep)
    }
    parentStep++
    parentSystems.push(f.requests.at(-1).messages.filter(m => m.role === 'system'))
    if (parentStep === 1) return [call('parent-shell', 'bash', command('parent-gate', 7)),
      call('launch-child', 'agent', { subagent_type: 'worker', description: 'Review fixture', prompt: 'CHILD_FIXTURE', run_in_background: true })]
    if (parentStep === 2) {
      const shell = payload(context.messages.find(m => m.toolCallId === 'parent-shell'))
      const child = payload(context.messages.find(m => m.toolCallId === 'launch-child'))
      bashId = shell.id
      childId = child.runId
      targets = [shell.waitTarget, child.waitTarget]
      return [call('wait-interrupted', 'wait', { targets, mode: 'all' })]
    }
    if (parentStep === 3) return [call('wait-both', 'wait', { targets, mode: 'all' })]
    if (parentStep === 4) return text('PARENT_SUMMARY')
    throw new Error('Unexpected parent provider request ' + parentStep)
  })
  const mixed = session.prompt('Collect both results and summarize the original request.')
  await until(() => bashId && childId && childBashId && held(managed.notifications, bashId) &&
    held(managed.subagents.notifications, childId), 'both parent claims must be active before the child signals')
  await until(() => app.checkoutCoordinator.restoreBlockers(project).writers === 2,
    'only the actual processes occupy the checkout during parent and child waits')
  await writeFile(join(project, 'child-gate'), 'child check passed')
  await until(() => tool('wait-interrupted') && held(managed.notifications, bashId), 'the child steer must return control to the parent')
  assert.equal(tool('wait-interrupted').details.outcome, 'interrupted')
  assert.deepEqual(tool('wait-interrupted').details.results, [])
  assert.deepEqual(targets, [{ kind: 'bash', taskId: bashId }, { kind: 'subagent', runId: childId }])
  assert.deepEqual(tool('wait-interrupted').details.pending, targets)
  await writeFile(join(project, 'parent-gate'), 'SHELL_RESULT')
  await mixed
  assert.equal(session.getLastAssistantText(), 'PARENT_SUMMARY')
  assert.equal(parentStep, 4)
  assert.equal(getCurrentSystemPrompt(parentSystems[0]).match(/before your final answer, call wait/gi)?.length, 1)
  for (const system of parentSystems.slice(1)) {
    assert.deepEqual(system, parentSystems[0], 'launch, steering and collection must preserve the provider system messages and tool declarations')
  }
  assert.equal(rows().filter(e => e.type === 'agent_start').length, 1)
  assert.equal(rows().filter(e => e.type === 'agent_settled').length, 1)
  assert.equal(notices().length, 0)
  const report = tool('wait-both').details
  assert.equal(report.outcome, 'ready')
  assert.deepEqual(report.pending, [])
  const [shell, child] = report.results
  assert.equal(shell.output.task.exitCode, 7)
  assert.equal(shell.output.task.status, 'failed')
  assert.equal(shell.output.output, 'SHELL_RESULT')
  assert.equal(child.subagent.runId, childId)
  assert.equal(child.subagent.result, 'CHILD_REPORT')
  const written = join(project, 'reviewed.txt')
  assert.deepEqual(child.subagent.writtenFiles.map(file => file.filePath), [written])
  assert((await readFile(child.subagent.sessionPath, 'utf8')).includes('pith_subagent_result'))
  await rm(child.subagent.sessionPath)
  assert.deepEqual(await app.subagentRuntime.collectSubagentWritePaths(manager, project, null), [written])
  console.log('PASS: mixed wait stays in one parent run, child steering interrupts, failed commands and run-scoped writes survive child removal.')

  // A history reference must neither duplicate output nor starve the remaining
  // commands in any mode. Release one at a time to exercise the losing claim.
  let step = 0, first, other
  const bash = id => ({ kind: 'bash', taskId: id })
  f.setRespond((_n, context) => {
    step++
    if (step === 1) return [call('first', 'bash', command('first-gate')), call('other', 'bash', command('other-gate'))]
    if (step === 2) {
      first = payload(context.messages.find(m => m.toolCallId === 'first')).id
      other = payload(context.messages.find(m => m.toolCallId === 'other')).id
      return [call('bad-target', 'wait', { targets: [bash(first), { kind: 'subagent', runId: child.subagent.sessionId }] })]
    }
    if (step === 3) return [call('wait-any', 'wait', { targets: [...targets, bash(first), bash(first), bash(other)] })]
    if (step === 4) return [call('wait-other', 'wait', { targets: [bash(first), bash(other)] })]
    return text('DONE')
  })
  const any = session.prompt('Get the next result and then collect the remaining command.')
  await until(() => first && held(managed.notifications, first), 'default any should wait for a fresh target')
  assert.equal(tool('bad-target').isError, true, 'a child session ID is not a run ID')
  const largeResult = 'COMPLETE' + 'x'.repeat(8000) + 'FIRST'
  await writeFile(join(project, 'first-gate'), largeResult)
  await until(() => tool('wait-any') && held(managed.notifications, other), 'the other task must remain waitable')
  assert.deepEqual(tool('wait-any').details.results.map(r => r.output.output), [largeResult])
  assert.equal(tool('wait-any').details.results[0].preview, 'tail-v1')
  const preview = payload(tool('wait-any')).results[0]
  assert.equal(preview.output, largeResult.slice(-4096))
  assert(preview.truncated && preview.earlierOutput && preview.startCursor === largeResult.length - 4096)
  assert.deepEqual(tool('wait-any').details.delivered, targets.map(target => ({ target, via: 'history' })))
  assert.deepEqual(tool('wait-any').details.pending, [bash(other)])
  await writeFile(join(project, 'other-gate'), 'OTHER')
  await any
  assert.equal(tool('wait-other').details.results[0].output.output, 'OTHER')
  assert.deepEqual(payload(tool('wait-other')).delivered, [{ target: bash(first), via: 'history' }])
  assert.equal(notices().length, 0)
  console.log('PASS: any, repeat IDs, durable references and invalid mixed targets preserve single delivery.')

  // A large unversioned receipt and a preview both retain their delivery
  // identity after the set of declared tools changes.
  {
    let restrictedId, phase = 0
    f.setRespond((_n, context) => {
      if (++phase === 1) return [call('plain-shell', 'bash', command('plain-gate'))]
      if (phase === 2) {
        assert(!getCurrentTools(context.messages).some(t => t.name === 'bash_task'))
        restrictedId = payload(context.messages.find(m => m.toolCallId === 'plain-shell')).id
        return [call('plain-wait', 'wait', { mode: 'all', targets: [bash(first), bash(restrictedId)] })]
      }
      return text('Collected')
    })
    const collecting = session.prompt('Wait without log access.')
    await until(() => restrictedId && held(managed.notifications, restrictedId), 'waiting with no log reader')
    await writeFile(join(project, 'plain-gate'), largeResult)
    await collecting
    const plain = tool('plain-wait')
    assert.equal(plain.details.results[0].preview, undefined)
    assert.equal(payload(plain).results[0].output, largeResult)
    assert.deepEqual(payload(plain).delivered, [{ target: bash(first), via: 'history' }])
    phase = 0
    f.setRespond(() => ++phase === 1 ? [call('plain-again', 'wait', { targets: [bash(restrictedId)] })] : text('Checked'))
    await session.prompt('Check the prior delivery with the regular tools.')
    assert.deepEqual(payload(tool('plain-again')).delivered, [{ target: bash(restrictedId), via: 'history' }])
    assert.equal(notices().length, 0)
  }

  const selectedLeaf = manager.getLeafId()
  step = 0
  f.setRespond(() => ++step === 1 ? [call('parent-shell', 'bash', { command: 'printf abandoned-output' })] : text('Finished other branch'))
  await session.prompt('Run a command on the other branch.')
  const abandoned = session.messages.findLast(m => m.role === 'toolResult' && m.toolCallId === 'parent-shell').details.bashTask.id
  await session.navigateTree(selectedLeaf, { summarize: false })
  step = 0
  f.setRespond(() => ++step === 1 ? [call('branch-wait', 'wait', { targets: [bash(abandoned)] })] : text('Branch checked'))
  await session.prompt('Check the selected branch.')
  assert.equal(tool('branch-wait').isError, true, 'a reused provider call ID cannot authorize the abandoned process')
  assert(!tool('branch-wait').content[0].text.includes('abandoned-output'))

  // User steering returns control without stopping the process. Once the user
  // changes direction, leave the task unclaimed and verify its ordinary wake.
  step = 0
  let steeredId
  f.setRespond((_n, context) => {
    step++
    if (step === 1) return [call('steer-shell', 'bash', command('steer-gate'))]
    if (step === 2) {
      steeredId = payload(context.messages.find(m => m.toolCallId === 'steer-shell')).id
      return [call('user-wait', 'wait', { targets: [bash(steeredId)] })]
    }
    return text('HANDLED')
  })
  const steered = session.prompt('Start the steering check.')
  await until(() => steeredId && held(managed.notifications, steeredId), 'waiting for user steering')
  await session.steer('New instruction')
  await until(() => tool('user-wait'), 'the wait receipt must commit before the steering checkpoint')
  assert.equal(tool('user-wait').details.outcome, 'interrupted')
  await until(() => step >= 3, 'steering must reach the model before the background command finishes')
  const steeringEntry = manager.getEntries().filter(e => e.type === 'message' && e.message.role === 'user').at(-1)
  const steeringList = (await app.rewindList(managed.path)).value
  assert.equal(steeringList.error, undefined)
  assert(steeringList.checkpoints.some(cp => cp.messageEntryId === steeringEntry.id), 'the steering entry has its own backup')
  assert.equal(app.commandTasks.get(managed.path, steeredId).status, 'running')
  for (const purpose of ['restore', 'git', 'snapshot']) {
    await assert.rejects(app.checkoutCoordinator.withExclusive(project, purpose, async () => assert.fail('live command must fence ' + purpose)), { code: 'busy' })
  }
  await writeFile(join(project, 'steer-gate'), 'FALLBACK')
  await steered
  await until(() => notices().some(m => m.details?.taskId === steeredId) && session.isIdle, 'unclaimed task must notify')
  assert.equal(notices().length, 1)
  await app.reloadSession(managed.path)
  f.setRespond(() => tool('history-after-notice') ? text('DONE') : [call('history-after-notice', 'wait', { targets: [bash(steeredId)] })])
  await session.prompt('Confirm receipt.')
  assert.deepEqual(tool('history-after-notice').details.delivered, [{ target: bash(steeredId), via: 'history' }])
  console.log('PASS: user steering releases the wait before the checkpoint, and the unclaimed result arrives exactly once.')

  // A real answer in the async question panel is also human steering.
  step = 0
  let answerJob
  const question = { question: 'Include the check?', options: [{ label: 'Yes' }, { label: 'No' }] }
  f.setRespond((_n, context) => {
    if (++step === 1) return [call('ask', 'ask_user_question', { mode: 'async', questions: [question] }), call('ask-shell', 'bash', command('answer-gate'))]
    if (step === 2 || step === 3) {
      answerJob = payload(context.messages.find(m => m.toolCallId === 'ask-shell')).id
      return [call('answer-wait-' + step, 'wait', { targets: [bash(answerJob)] })]
    }
    return text('Answered and checked')
  })
  const answering = session.prompt('Ask while the check runs.')
  await until(() => answerJob && held(managed.notifications, answerJob), 'wait until the question is actionable')
  const request = app.snapshot().pendingAskUser[0]
  assert(app.respondAskUser(request.requestId, managed.path, { answers: [{ question: question.question, selected: ['Yes'] }] }))
  await until(() => tool('answer-wait-2') && held(managed.notifications, answerJob), 'the answer should reach the next model request')
  assert.equal(tool('answer-wait-2').details.outcome, 'interrupted')
  await writeFile(join(project, 'answer-gate'), 'ANSWER_CHECK')
  await answering
  assert.equal(tool('answer-wait-3').details.results[0].output.output, 'ANSWER_CHECK')

  // Force completion on either side of wait admission and explicitly replace
  // one tool result before persistence. The other delivery path must survive.
  const before = session.agent.beforeToolCall
  let raceId
  session.agent.beforeToolCall = async (ctx, signal) => {
    if (ctx.toolCall.id === 'queue-won') {
      await writeFile(join(project, 'queue-won'), 'QUEUED')
      await until(() => managed.notifications.isEnqueued(raceId), 'the original notification owns delivery')
    }
    return before?.(ctx, signal)
  }
  try {
    for (const name of ['queue-won', 'replace-receipt']) {
      step = 0
      raceId = undefined
      f.setRespond((_n, context) => {
        if (++step === 1) return [name === 'replace-receipt' ? call(name + '-bash', 'nested_check', {}) : call(name + '-bash', 'bash', command(name))]
        if (step === 2) {
          const receipt = payload(context.messages.find(m => m.toolCallId === name + '-bash'))
          raceId = receipt.id
          return [call(name, 'wait', { targets: [receipt.waitTarget] })]
        }
        return text('CONSUMED')
      })
      const checked = session.prompt('Collect the delivery race result.')
      if (name === 'replace-receipt') {
        await until(() => raceId && held(managed.notifications, raceId), 'wait must claim before completion')
        await writeFile(join(project, name), 'FALLBACK_AFTER_ERROR')
      }
      await checked
      await until(() => notices().some(m => m.details.taskId === raceId) && session.isIdle, 'exactly one fallback notice')
      assert.equal(notices().filter(m => m.details.taskId === raceId).length, 1)
      if (name === 'queue-won') {
        assert.deepEqual(tool(name).details.delivered, [{ target: bash(raceId), via: 'notification' }])
        assert.equal(tool(name).details.results.length, 0)
      } else assert.equal(tool(name).isError, true)
      assert(!held(managed.notifications, raceId))
    }
  } finally { session.agent.beforeToolCall = before }
  console.log('PASS: an already queued completion and a replaced wait receipt each notify exactly once.')

  // Recall the queues while a genuine child completion is queued but before
  // the SDK can drain it. Clearing without Stop must replay that report here.
  {
    const owner = managed.subagents.notifications
    const childPrompt = 'QUEUE_CLEAR_CHILD'
    const childReport = 'REPORT_AFTER_QUEUE_CLEAR'
    const rowOffset = rows().length, requestOffset = f.requests.length
    let run, parentRounds = 0, childRounds = 0
    f.setRespond((_n, context) => {
      if (context.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes(childPrompt))) {
        return ++childRounds === 1
          ? [call('clear-child-shell', 'bash', { ...command('clear-child-gate'), mode: 'blocking', waitMs: 20_000 })]
          : text(childReport)
      }
      if (++parentRounds === 1) return [call('clear-child-launch', 'agent', {
        subagent_type: 'worker', description: 'Report after queue clear', prompt: childPrompt,
        inherit_context: false, run_in_background: true
      })]
      if (parentRounds === 2) {
        run = payload(context.messages.find(m => m.toolCallId === 'clear-child-launch'))
        return [call('clear-child-wait', 'wait', { targets: [run.waitTarget] })]
      }
      return text('Queue checked')
    })
    session.agent.beforeToolCall = async (ctx, signal) => {
      if (ctx.toolCall.id === 'clear-child-wait') {
        await writeFile(join(project, 'clear-child-gate'), 'Child may report')
        await until(() => owner.isEnqueued(run.runId), 'child report must be queued before clear')
        app.clearQueue(false)
      }
      return before?.(ctx, signal)
    }
    try {
      await session.prompt('Keep the child report when clearing the queue.')
    } finally { session.agent.beforeToolCall = before }
    const deliveries = notices().filter(m => m.details?.runId === run.runId)
    assert.equal(deliveries.length, 1, 'the recalled child report is delivered exactly once')
    assert.match(deliveries[0].content, new RegExp(childReport))
    assert.deepEqual(tool('clear-child-wait').details.results, [], 'wait must not duplicate the queued report')
    assert.equal(parentRounds, 3)
    assert.equal(rows().slice(rowOffset).filter(e => e.type === 'agent_start').length, 1)
    assert.equal(rows().slice(rowOffset).filter(e => e.type === 'agent_settled').length, 1)
    assert.equal(f.requests.slice(requestOffset).at(-1).messages.filter(m => JSON.stringify(m.content ?? '').includes(childReport)).length, 1,
      'the parent model sees the report in the same run')
    console.log('PASS: non-stopping queue clear preserves exactly one queued child report in the same parent run.')
  }

  // A content-only tool_result rewrite keeps one result byte-for-byte but
  // removes the other from the model's view. Only the removed result is owed.
  {
    const gates = ['rewrite-kept', 'rewrite-removed']
    const outputs = ['KEPT_BY_HOOK', 'REMOVED_BY_HOOK']
    let rewriteTargets, round = 0
    f.setRespond((_n, context) => {
      if (++round === 1) return gates.map(gate => call(gate, 'bash', command(gate)))
      if (round === 2) {
        rewriteTargets = gates.map(id => payload(context.messages.find(m => m.toolCallId === id)).waitTarget)
        return [call('partial-rewrite', 'wait', { targets: rewriteTargets, mode: 'all' })]
      }
      return text('Rewrite checked')
    })
    const checking = session.prompt('Collect both results through the rewrite hook.')
    await until(() => rewriteTargets?.every(t => held(managed.notifications, t.taskId)), 'both rewrite targets must be claimed')
    await Promise.all(gates.map((gate, i) => writeFile(join(project, gate), outputs[i])))
    await checking
    const [kept, removed] = rewriteTargets
    const deliveries = () => notices().filter(m => rewriteTargets.some(t => t.taskId === m.details?.taskId))
    await until(() => deliveries().some(m => m.details.taskId === removed.taskId) && session.isIdle, 'the result removed by the hook must fall back')
    assert.deepEqual(deliveries().map(m => m.details.taskId), [removed.taskId], 'only the removed result gets one notice')
    assert(deliveries()[0].content.includes(outputs[1]))
    const modelMessages = f.requests.at(-1).messages
    const finalWait = modelMessages.find(m => m.toolCallId === 'partial-rewrite')
    assert.deepEqual(payload(finalWait).results.map(r => [r.taskId, r.output]), [[kept.taskId, outputs[0]]])
    for (const output of outputs) {
      assert.equal(modelMessages.filter(m => JSON.stringify(m.content ?? '').includes(output)).length, 1,
        'each output reaches the model once, via wait or fallback')
    }

    const recheck = async id => {
      f.setRespond(() => tool(id) ? text('History checked') : [call(id, 'wait', { targets: rewriteTargets, mode: 'all' })])
      await session.prompt('Check delivered history.')
      return payload(tool(id))
    }
    const after = await recheck('rewrite-after-notice')
    assert.deepEqual(after.results, [])
    assert.deepEqual(after.delivered, rewriteTargets.map(target => ({ target, via: 'history' })))
    assert.deepEqual(deliveries().map(m => m.details.taskId), [removed.taskId])

    // Select the committed wait receipt without its later fallback notice.
    // Even if the receipt kept the original details, that alone is not history.
    const afterNoticeLeaf = manager.getLeafId()
    const receiptEntry = manager.getBranch().find(e => e.type === 'message' && e.message.toolCallId === 'partial-rewrite')
    await session.navigateTree(receiptEntry.id, { summarize: false })
    try {
      assert.deepEqual(deliveries(), [])
      const prior = await recheck('rewrite-before-notice')
      assert.deepEqual(prior.delivered, [{ target: kept, via: 'history' }])
      assert.deepEqual(prior.results.map(r => [r.taskId, r.output]), [[removed.taskId, outputs[1]]])
    } finally { await session.navigateTree(afterNoticeLeaf, { summarize: false }) }
    console.log('PASS: a content-only rewrite acknowledges only retained results, and fallback becomes history only after delivery.')
  }

  // Resume the same child and abort just its new run while it waits after a
  // committed write. The old result remains historical.
  await app.setSubagentReuseEnabled(true)
  let previousRun, resumedRun, resumedBashId, childRounds = 0
  const delegate = { subagent_type: 'worker', description: 'Check a resumed child', inherit_context: false }
  step = 0
  f.setRespond((_n, context) => {
    const hasInput = value => context.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes(value))
    if (hasInput('RESUMED_CHILD')) {
      if (++childRounds === 1) return [call('resumed-write', 'write', { path: 'before-abort.txt', content: 'saved' })]
      if (childRounds === 2) return [call('resumed-shell', 'bash', command('never-created'))]
      if (childRounds === 3) {
        resumedBashId = payload(context.messages.find(m => m.toolCallId === 'resumed-shell')).id
        return [call('resumed-child-wait', 'wait', { targets: [bash(resumedBashId)] })]
      }
      if (childRounds === 4) return [call('after-abort-write', 'write', { path: 'after-abort.txt', content: 'too late' })]
      return text('Unexpected continuation after Stop')
    }
    if (hasInput('FIRST_CHILD')) return text('original report')
    if (++step === 1) return [call('original-child', 'agent', { ...delegate, prompt: 'FIRST_CHILD', run_in_background: false })]
    if (step === 2) {
      previousRun = payload(context.messages.find(m => m.toolCallId === 'original-child'))
      return [call('resumed-child', 'agent', { ...delegate, continue_session_id: previousRun.sessionId, prompt: 'RESUMED_CHILD', run_in_background: true })]
    }
    if (step === 3) {
      resumedRun = payload(context.messages.find(m => m.toolCallId === 'resumed-child'))
      return [call('wait-resume', 'wait', { mode: 'all', targets: [{ kind: 'subagent', runId: previousRun.runId }, resumedRun.waitTarget] })]
    }
    return text('Resume inspected')
  })
  const resuming = session.prompt('Check a second run in the same child session.')
  let resumedChild
  await until(() => {
    if (!resumedRun || !resumedBashId) return false
    resumedChild = app.sessions.get(tool('resumed-child')?.details.subagent.sessionPath)
    return held(managed.subagents.notifications, resumedRun.runId) && resumedChild?.notifications.heldByWait(resumedBashId)
  }, 'the parent and resumed child must both be inside wait')
  assert.equal(resumedRun.sessionId, previousRun.sessionId)
  assert.notEqual(resumedRun.runId, previousRun.runId)
  assert.equal(previousRun.waitTarget, undefined, 'a foreground report already contains its result')
  assert.deepEqual(resumedRun.waitTarget, { kind: 'subagent', runId: resumedRun.runId })
  // Latch cleanup before touching the live Bash task. Let the SDK run reach
  // idle while cleanup is still blocked, so the race does not depend on how
  // fast a TERM signal kills the shell or when the next request would start.
  const tasks = app.commandTasks
  const childCleanup = gateCleanup(tasks, 'stopSession', path => path === resumedChild.path)
  let roundsDuringCleanup
  try {
    await app.subagentAction({ action: 'abort', sessionPath: managed.path, sessionId: resumedRun.sessionId, expectedRunId: resumedRun.runId })
    await until(() => childCleanup.entered && resumedChild.session.isIdle, 'the stopped child SDK must settle before cleanup is released')
    assert.equal(tasks.get(resumedChild.path, resumedBashId).status, 'running', 'cleanup must still be blocked')
    roundsDuringCleanup = childRounds
  } finally { childCleanup.release() }
  await resuming
  assert.equal(roundsDuringCleanup, 3, 'per-child Stop must prevent a new provider request while cleanup is pending')
  assert.equal(childRounds, 3, 'cleanup must not wake the stopped child afterward')
  await assert.rejects(readFile(join(project, 'after-abort.txt')), { code: 'ENOENT' })
  const resumed = tool('wait-resume').details
  assert.deepEqual(resumed.delivered, [{ target: { kind: 'subagent', runId: previousRun.runId }, via: 'history' }])
  assert.equal(resumed.results.length, 1)
  assert.equal(resumed.results[0].subagent.status, 'aborted')
  assert.deepEqual(resumed.results[0].subagent.writtenFiles.map(file => file.displayPath), ['before-abort.txt'])
  assert(!notices().some(m => m.details.runId === resumedRun.runId))
  console.log('PASS: per-child Stop prevents further requests and writes during cleanup, and returns only the resumed run’s committed writes.')

  for (const kind of ['bash-only', 'hidden']) {
    hideWait = kind === 'hidden'
    const id = 'restricted-' + kind
    const offset = f.requests.length
    const activeWait = []
    step = 0
    f.setRespond(() => {
      activeWait.push(session.getActiveToolNames().includes('wait'))
      return ++step === 1 ? [call(id, 'bash', command(id))] : text('Handled')
    })
    await session.prompt(hideWait ? 'Use the extension loadout.' : 'Use the bash-only loadout.')
    assert.deepEqual(activeWait, [hideWait, hideWait], 'only the hidden declaration is still active inside the SDK')
    for (const { messages } of f.requests.slice(offset)) {
      const declared = getCurrentTools(messages)
      if (!hideWait) assert.deepEqual(declared.map(t => t.name), ['bash'])
      assert(!declared.some(t => t.name === 'wait'))
      assert.doesNotMatch(getCurrentSystemPrompt(messages), /\b(?:call|use) wait\b|collect .*? with wait/i)
      assert.doesNotMatch(declared.find(t => t.name === 'bash').description, /\bbash_task\b/)
    }
    const receipt = payload(f.requests.at(-1).messages.find(m => m.toolCallId === id))
    assert.equal(receipt.waitTarget, undefined)
    assert.match(receipt.guidance, /automatically/)
    const expected = hideWait ? 'DELIVERED' : 'HEAD' + 'q'.repeat(6000) + 'DELIVERED'
    await writeFile(join(project, id), expected)
    await until(() => notices().some(m => m.details.taskId === receipt.id) && session.isIdle, 'omitting wait must preserve automatic delivery')
    const delivered = notices().filter(m => m.details.taskId === receipt.id)
    assert.equal(delivered.length, 1)
    assert.equal(JSON.parse(delivered[0].content.split('\n').at(-1)).output, expected,
      'a restricted model without log access must get the ordinary tail')
  }
  hideWait = false
  console.log('PASS: provider guidance and pending receipts follow both per-run selection and hidden declarations. Fallback delivers once.')

  // Pause a real foreground child at the model/tool boundary. A sibling
  // turn must be able to take a checkpoint, and the child must wait for it.
  {
    const sibling = await app.buildSession(SessionManager.create(project, join(root, 'sessions')))
    await sibling.lifecyclePromise
    app.activateSession(managed)
    const file = join(project, 'parallel.txt')
    await writeFile(file, 'original bytes\n')
    const create = app.createSubagentChildSession.bind(app)
    let beforeWrite, child, writing = false, dispatched = false
    const admitted = Promise.withResolvers(), finishWrite = Promise.withResolvers()
    app.createSubagentChildSession = async options => {
      child = await create(options)
      const before = child.session.agent.beforeToolCall
      child.session.agent.beforeToolCall = async (...args) => {
        const result = await before(...args)
        if (args[0].toolCall.id === 'parallel-write') {
          admitted.resolve()
          await finishWrite.promise
        }
        return result
      }
      beforeWrite = gateCleanup(child.session.agent, 'beforeToolCall', ctx => ctx.toolCall.id === 'parallel-write')
      return child
    }
    f.setRespond((_n, context) => {
      const user = JSON.stringify(context.messages.findLast(m => m.role === 'user')?.content)
      if (user.includes('PARALLEL_SIBLING')) return text('Sibling ready')
      if (user.includes('PARALLEL_CHILD')) {
        if (writing) return text('Child finished')
        writing = true
        return [call('parallel-write', 'write', { path: 'parallel.txt', content: 'child bytes\n' })]
      }
      if (dispatched) return text('Parent finished')
      dispatched = true
      return [call('parallel-agent', 'agent', { ...delegate, prompt: 'PARALLEL_CHILD', run_in_background: false })]
    })
    const parent = session.prompt('Run a foreground worker.')
    let snapshot, siblingPrompt
    try {
      await until(() => beforeWrite?.entered || tool('parallel-agent'), 'child must reach the write boundary')
      assert(beforeWrite?.entered, JSON.stringify(tool('parallel-agent')?.content))
      assert.equal(app.checkoutCoordinator.busy(project, 'snapshot'), false, 'the foreground agent tool does not hold a writer during model work')
      assert.equal(app.checkoutCoordinator.busy(project, 'restore'), true)
      snapshot = gateCleanup(app.rewindClient, 'call', method => method === 'checkpoint')
      siblingPrompt = sibling.session.prompt('PARALLEL_SIBLING')
      await until(() => snapshot.entered, 'sibling checkpoint must start with a live child')
      beforeWrite.release()
      assert.equal(await Promise.race([admitted.promise.then(() => true), delay(60, false)]), false,
        'the live snapshot blocks child tool admission')
      assert.equal(await readFile(file, 'utf8'), 'original bytes\n')
      snapshot.release()
      await Promise.race([admitted.promise, parent.then(() => assert.fail('child skipped the write'))])
      await assert.rejects(app.checkoutCoordinator.withSnapshot(project, async () => assert.fail('active child write must block capture'), undefined, 25), error => {
        assert.equal(error.capture.tool, 'write')
        assert.deepEqual(error.capture.owner, { name: delegate.description, child: true })
        return error.code === 'busy'
      })
    } finally {
      finishWrite.resolve()
      beforeWrite?.release()
      snapshot?.release()
      app.createSubagentChildSession = create
    }
    await Promise.all([parent, siblingPrompt])
    assert.equal(await readFile(file, 'utf8'), 'child bytes\n')
    const list = (await app.rewindList(sibling.path)).value
    assert.equal(list.checkpoints.length, 1)
    const preview = (await app.rewindPreview(sibling.path, list.checkpoints[0].id)).value
    const patch = (await app.rewindPatch(sibling.path, preview.token, 'parallel.txt', 'worktree')).value.patch
    assert.match(patch, /\+original bytes/)
    assert.match(patch, /-child bytes/)
    assert.equal((await app.rewindClient.call('list', project, child.session.sessionId)).checkpoints.length, 0)
    console.log('PASS: a sibling captures original bytes while a foreground child runs, and child writes wait for the snapshot.')

    // A long command starts out in the blocking tool call, before the timer
    // hands it off to the background. Keep that call open across the probe.
    let launched = false
    f.setRespond(() => {
      if (launched) return text('Ready')
      launched = true
      return [call('blocking-probe', 'bash', { ...command('blocking-gate'), mode: 'blocking' })]
    })
    const blocking = session.prompt('Start a long check.')
    const current = () => app.commandTasks.list(managed.path).find(task => task.toolCallId === 'blocking-probe')
    try {
      await until(() => current()?.status === 'running', 'blocking command must start')
      await sibling.session.prompt('Checkpoint before automatic handoff.')
      const saved = (await app.rewindList(sibling.path)).value
      const user = sibling.session.sessionManager.getEntries().findLast(e => e.type === 'message' && e.message.role === 'user')
      assert.equal(saved.error, undefined)
      assert(saved.checkpoints.some(cp => cp.messageEntryId === user.id))
      assert.equal(current().status, 'running')
      assert.equal(current().background, false)
      assert.equal(tool('blocking-probe'), undefined)
    } finally {
      await writeFile(join(project, 'blocking-gate'), 'Finished')
      await blocking
    }
  }

  const noticeCount = notices().length
  step = 0
  let stoppedId
  f.setRespond((_n, context) => {
    if (++step === 1) return [call('stop-shell', 'bash', command('never-created'))]
    if (step === 2) {
      stoppedId = payload(context.messages.find(m => m.toolCallId === 'stop-shell')).id
      return [call('stop-wait', 'wait', { targets: [bash(stoppedId)] })]
    }
    return text('unexpected continuation')
  })
  const stopping = session.prompt('Wait until stopped.')
  await until(() => stoppedId && held(managed.notifications, stoppedId), 'waiting for Stop')
  await app.abort()
  await stopping
  await until(() => !['running', 'stopping'].includes(app.commandTasks.get(managed.path, stoppedId).status), 'Stop must finish process cleanup')
  assert.equal(app.commandTasks.get(managed.path, stoppedId).status, 'cancelled')
  assert(!managed.notifications.heldByWait(stoppedId))
  assert.equal(notices().length, noticeCount)
  assert.equal(step, 2)
  console.log('PASS: Stop releases the waiter, terminates owned work and suppresses completion wakes.')

  // Cancellation of a scheduled turn also must abort the SDK before waiting
  // for resource cleanup. Use the scheduled turn entry point, not app.abort.
  {
    const controller = new AbortController()
    const cleanup = gateCleanup(app.subagentRuntime, 'stopAll', owner => owner === managed.subagents)
    let taskId, round = 0, requestsWhileStopping
    f.setRespond((_n, context) => {
      if (++round === 1) return [call('scheduled-shell', 'bash', command('never-created'))]
      if (round === 2) {
        taskId = payload(context.messages.find(m => m.toolCallId === 'scheduled-shell')).id
        return [call('scheduled-wait', 'wait', { targets: [bash(taskId)] })]
      }
      return text('Unexpected scheduled continuation')
    })
    const result = app.runScheduledTurn(managed, { name: 'Cancel while waiting', prompt: 'Run until cancelled.' }, {
      signal: controller.signal, onWaiting: async () => {}
    }).then(() => null, error => error)
    try {
      await until(() => taskId && held(managed.notifications, taskId), 'the scheduled turn must be inside wait')
      controller.abort()
      await until(() => cleanup.entered && session.isIdle, 'the scheduled SDK run must settle before cleanup is released')
      requestsWhileStopping = round
    } finally {
      controller.abort()
      cleanup.release()
    }
    assert.equal((await result)?.name, 'AbortError')
    assert.equal(requestsWhileStopping, 2, 'scheduled cancellation must prevent another request during cleanup')
    assert.equal(round, 2, 'scheduled cleanup must not wake the cancelled run')
    assert.equal(app.commandTasks.get(managed.path, taskId).status, 'cancelled')
    assert.equal(notices().length, noticeCount)
    console.log('PASS: scheduled cancellation aborts the waiter before cleanup and suppresses further provider requests.')
  }
} finally {
  await f?.close()
  await rm(root, { recursive: true, force: true })
}
