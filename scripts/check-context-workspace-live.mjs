/** Paid, opt-in Pith agent runs. No scripted assistant turns or host execution of edited code. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fixture, usageTotals } from './lib/context-evidence.mjs'
import { send } from './lib/context-fixture.mjs'
import { apiKey, model, stream } from './lib/context-live-fixture.mjs'
import { checkWorkspace, files, repairs, setupWorkspace } from './lib/context-workspace.mjs'
import { comparePrefix, fingerprint } from '../src/main/pi/trajectory/prefix.ts'

const baseline = process.env.PI_EVIDENCE_BASELINE
  ? await import(pathToFileURL(join(process.env.PI_EVIDENCE_BASELINE, 'scripts/lib/context-evidence.mjs')).href) : undefined
const commandsOnly = process.env.PI_WORKSPACE_COMMANDS === '1'
const rounds = Number(process.env.PI_WORKSPACE_ROUNDS ?? 4)
assert([1, 2, 4, 6, 8].includes(rounds))
const target = { ...model, reasoning: true, maxTokens: 6144 }
const tools = ['read', 'grep', 'edit', 'bash', 'bash_task', 'wait']
const output = row => console.log(JSON.stringify(row))
const command = group => 'node check.mjs ' + group
const commands = ['ask', 'preview', 'all'].flatMap(group => [command(group), command(group) + ' --verbose'])
const pathOf = input => typeof input.path === 'string' ? input.path.replace(/^\.\//, '') : ''
function allowed(name, args) {
  if (args.sandbox_permissions || args.justification) return false
  if (name === 'bash') return commands.includes(args.command)
  if (name === 'bash_task') return ['list', 'status', 'output', 'log'].includes(args.action)
  if (name === 'wait') return args.targets?.every(t => t.kind === 'bash')
  const path = pathOf(args)
  if (name === 'grep') return ['src', 'src/shared', 'src/main', 'src/main/pi', ...files].includes(path)
  if (name === 'read') return files.includes(path)
  return name === 'edit' && files.includes(path) && JSON.stringify(args.edits ?? []).length <= 6000
}

const problems = {
  ask: 'Pith Q&A: valid pending receipts vanish. Matching answers should replace them during live observation and when reopening a persisted branch. Wrong notices are accepted. Investigate both shared validation and the record projection.',
  preview: 'Pith file preview: mixed-case extensions no longer match and spreadsheet vs delimited previews are swapped. Check both path parsing and routing. Preserve dotfile behavior.'
}

async function run(round, arm) {
  const prefix = 'Trial ' + randomBytes(8).toString('hex') + '.\n'
  let calls, denied, attempts, previous, prefixes, writable
  const guard = pi => {
    pi.on('before_agent_start', e => { e.systemPromptOptions.selectedTools = [...tools] })
    pi.on('tool_call', ({ toolName, input, toolCallId }) => {
      if (attempts >= 15 || calls.length >= 24 || !allowed(toolName, input) ||
          (toolName === 'edit' && !writable?.includes(pathOf(input)))) {
        denied++
        return { block: true, reason: 'Outside the permitted tools/paths or trial budget. Use only the named test commands and src paths. Finish if out of budget.' }
      }
      calls.push({ id: toolCallId, name: toolName, path: pathOf(input), action: input.action })
    })
    pi.on('context_with_system', event => {
      let first = true
      const clean = s => s.replaceAll(f.temporary, '/tmp/isolated-profile')
      return { messages: event.messages.map(m => {
        if (m.role === 'system') {
          const { cwd, docs, skills, ...sections } = m.sections ?? {}
          const content = first ? prefix + (typeof m.content === 'string' ? m.content : m.content.map(b => b.text).join('\n')) : m.content
          first = false
          return { ...m, content, sections }
        }
        if (m.role !== 'toolResult' && m.role !== 'user' && m.role !== 'custom') return m
        return { ...m, ...(m.role === 'toolResult' && { details: undefined }),
          content: typeof m.content === 'string' ? clean(m.content) : m.content.map(b => b.type === 'text' ? { ...b, text: clean(b.text) } : b) }
      }) }
    })
  }
  const create = arm === 'before' ? baseline.fixture : fixture
  const f = await create({ contextWindow: target.contextWindow, providerCallbacks: false, extensionFactories: [guard] })
  const { app, managed, session, manager } = f
  try {
    await setupWorkspace(f.project, { intact: commandsOnly })
    session.modelRuntime.checkAuth = () => true
    await session.setModel(target, { persist: false })
    // Permit only the immutable Node driver through the managed shell.
    app.setSessionSandboxMode(managed.path, 'danger-full-access')
    f.setProviderStream((_, context, options) => {
      if (++attempts > 17) throw Error('Exceeded model call limit')
      assert.equal(context.contextBudget.shortenedToolResultCount, 0)
      return stream(target, context, { apiKey, temperature: 0, reasoningEffort: 'medium', maxTokens: target.maxTokens, timeoutMs: 45_000, maxRetries: 0,
        signal: options.signal, sessionId: options.sessionId, onResponse: options.onResponse,
        onPayload: async (payload, m) => {
          const final = await options.onPayload?.(payload, m) ?? payload
          const text = JSON.stringify(final)
          if ([homedir(), process.cwd(), f.temporary, '/var/folders/', apiKey].some(s => text.includes(s))) throw Error('Local context refused')
          assert.equal(final.thinking?.type, 'enabled')
          assert.deepEqual(final.tools.map(t => t.function.name).sort(), [...tools].sort())
          assert(JSON.stringify(final.messages[0]).includes(prefix.trim()))
          const current = fingerprint(final, target)
          prefixes.push(comparePrefix(previous ?? null, current).status)
          previous = current
          return final
        } })
    })
    const order = (round - 1) % 4 < 2 ? ['ask', 'preview'] : ['preview', 'ask']
    const results = []
    let checkId, finalTask
    for (const task of [...order, 'background', 'audit']) {
      const moduleCheck = Object.hasOwn(repairs, task)
      const repair = moduleCheck && !commandsOnly
      writable = repair ? repairs[task] : []
      let question
      if (repair) question = problems[task] +
        ' Locate the defects using grep under src and read. Run "' + command(task) + '" to reproduce before editing. ' +
        'Fix both modules with edit, then run "' + command(task) + ' --verbose" to verify. Repair until green. ' +
        'Only relative src paths and those two exact shell commands work. Do not change tests. Briefly report files and results.'
      else if (moduleCheck) question = 'Run "' + command(task) + ' --verbose" once in foreground mode. Report only the exact totals line from the end of the log. Do not edit files.'
      else if (task === 'background') question = 'Run "node check.mjs all --verbose" once in background mode, collect completion via wait if pending and report only the exact totals line from the end of the log. Do not edit files.'
      else question = 'Audit that background run without executing anything again. List tasks with bash_task, inspect its status and recover its original Check ID from the first log line. Return only the ID.'
      calls = []; attempts = 0; denied = 0; prefixes = []
      managed.gate.setAppActiveTools(tools)
      const start = manager.getEntryCount()
      const before = performance.now()
      const answer = await send(f, question).catch(error => {
        const messages = manager.getEntries().slice(start).filter(e => e.type === 'message').map(e => e.message)
        const replies = messages.filter(m => m.role === 'assistant')
        output({ round, arm, task, interrupted: true, attempts, denied, tools: calls.map(c => c.name),
          ...usageTotals(replies.map(r => r.usage)), stops: replies.map(r => r.stopReason) })
        const reason = replies.at(-1)?.errorMessage
        if (reason === 'Local context refused' || reason === 'Exceeded model call limit') throw Error(reason)
        throw error
      })
      const elapsedMs = Math.round(performance.now() - before)
      const entries = manager.getEntries().slice(start)
      assert(!manager.getBranch().some(e => e.type === 'compaction'))
      const messages = entries.filter(e => e.type === 'message').map(e => e.message)
      const replies = messages.filter(m => m.role === 'assistant')
      assert.equal(attempts, replies.length)
      assert.equal(attempts, prefixes.length)
      const usage = usageTotals(replies.map(m => m.usage))
      const receipts = messages.filter(m => m.role === 'toolResult')
      const actions = receipts.map(m => {
        const request = calls.find(c => c.id === m.toolCallId)
        return { name: m.toolName, path: request?.path || undefined, action: request?.action, error: m.isError,
          chars: m.content.reduce((n, c) => n + (c.text?.length ?? 0), 0) }
      })
      const group = moduleCheck ? task : 'all'
      const checks = await checkWorkspace(f.project, group)
      const failed = checks.filter(r => !r.pass).length
      const totals = group + ' checked=' + checks.length + ' failed=' + failed
      const passed = failed === 0
      const writes = actions.filter(a => a.name === 'edit' && !a.error).map(a => a.path)
      const lastEdit = actions.findLastIndex(a => a.name === 'edit' && !a.error)
      const tested = receipts.some((r, i) => i > lastEdit && r.toolName === 'bash' && r.details?.bashTask?.status === 'succeeded' &&
        r.details.bashTask.command === command(task) + ' --verbose')
      const reproduced = receipts.some((r, i) => i < actions.findIndex(a => a.name === 'edit') &&
        r.toolName === 'bash' && r.details?.bashTask?.status === 'failed' && r.details.bashTask.command === command(task))
      let correct, reported, recoveredId
      if (repair) {
        correct = passed && repairs[task].every(path => writes.includes(path)) && tested && reproduced &&
          actions.some(a => a.name === 'grep' && !a.error) && actions.some(a => a.name === 'read' && !a.error)
      } else if (moduleCheck) {
        correct = passed && tested && answer.trim() === totals && actions.length === 1 && !receipts[0].details.bashTask.background
      } else if (task === 'background') {
        const jobs = receipts.filter(r => r.toolName === 'bash').map(r => r.details?.bashTask).filter(Boolean)
        finalTask = jobs[0]?.id
        const log = finalTask && app.bashTaskOutput({ sessionPath: managed.path, taskId: finalTask, cursor: 0 })
        checkId = log?.output.match(/^Check ID ([0-9a-f]+)/)?.[1]
        reported = answer.trim() === totals
        correct = Boolean(passed && jobs.length === 1 && jobs[0].background && log?.task.status === 'succeeded' && checkId &&
          jobs[0].command === command('all') + ' --verbose' && reported && !writes.length)
      } else {
        recoveredId = Boolean(checkId && answer.trim() === checkId)
        correct = Boolean(passed && recoveredId && !writes.length &&
          !actions.some(a => a.name === 'bash') && actions.some(a => a.action === 'list' && !a.error) &&
          receipts.some(r => r.details?.bashTask?.id === finalTask && calls.some(c => c.id === r.toolCallId && c.action === 'status')))
      }
      const notifications = entries.filter(e => e.type === 'custom_message' && e.customType === 'bash_task_completion')
      const result = { round, arm, task, commandsOnly, correct, passed, tested, reproduced, reported, recoveredId, attempts, denied, elapsedMs, prefixes,
        stops: replies.map(r => r.stopReason), outputPerCall: replies.map(r => r.usage.output),
        peakInput: Math.max(...replies.map(r => usageTotals([r.usage]).input)),
        first: usageTotals([replies[0].usage]), ...usage, actions, failed,
        completionChars: notifications.reduce((n, e) => n + e.content.length, 0) }
      results.push(result)
      output(result)
    }
    return results
  } finally { await f.close() }
}

const all = []
for (let i = 1; i <= rounds; i++) {
  const group = baseline ? ['before', 'after'] : ['after']
  for (const arm of i % 2 ? group : group.reverse()) all.push(...await run(i, arm))
}
for (const arm of new Set(all.map(r => r.arm))) {
  const rows = all.filter(r => r.arm === arm)
  const sum = key => rows.reduce((total, r) => total + r[key], 0)
  const edits = rows.filter(r => !commandsOnly && Object.hasOwn(repairs, r.task))
  output({ arm, rounds, commandsOnly, correct: sum('correct'), tasks: rows.length,
    editsPassed: edits.filter(r => r.passed).length, workflowsPassed: edits.filter(r => r.correct).length,
    edits: edits.length, reports: rows.filter(r => r.reported).length, ids: rows.filter(r => r.recoveredId).length,
    attempts: sum('attempts'), fresh: sum('fresh'),
    tokens: sum('input') + sum('output'), hitPct: 100 * sum('read') / sum('input'), elapsedMs: sum('elapsedMs') })
}
console.log('PASS collected workspace verification and audit results.')
