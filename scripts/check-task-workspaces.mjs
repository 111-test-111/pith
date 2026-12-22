/** Real SDK sessions, file tools and local paths. No credentials or network. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const temporary = await mkdtemp(join(tmpdir(), 'pith-task-workspaces-'))
const agent = process.env.PI_CODING_AGENT_DIR = join(temporary, 'agent')
const f = await createPlanFixture({ temporaryRoot: temporary, disableMcp: true })
const { app } = f
const { SessionManager, loadSettings } = await import(pathToFileURL(join(temporary, 'modules.mjs')).href)
const ready = async snapshot => {
  await app.activeSession.lifecyclePromise
  assert(snapshot.projectless)
  assert.equal(dirname(snapshot.cwd), join(agent, 'workspaces'))
  assert.equal(loadSettings().cwd, null)
  assert(!loadSettings().folders.includes(snapshot.cwd))
  return snapshot
}

try {
  await f.managed.lifecyclePromise
  const a = await ready(await app.newSession())
  const secret = join(a.cwd, 'result.txt')
  await writeFile(secret, 'from-first-task')
  const b = await ready(await app.newSession(a.cwd))
  assert.notEqual(a.cwd, b.cwd)
  assert.equal(SessionManager.open(b.sessionPath).getCwd(), b.cwd)
  const current = app.activeSession
  const execute = (name, args) => current.session.getToolDefinition(name).execute('check', args, undefined, undefined, { cwd: b.cwd })
  app.setSessionSandboxMode(b.sessionPath, 'workspace-write')
  await execute('write', { path: 'result.txt', content: 'from-second-task' })
  assert.equal(await readFile(join(b.cwd, 'result.txt'), 'utf8'), 'from-second-task')
  assert.equal(await readFile(secret, 'utf8'), 'from-first-task')
  assert.match(JSON.stringify(await execute('read', { path: 'result.txt' })), /from-second-task/)
  // Distinct defaults do not change Pi's normal read or full-access semantics.
  assert.match(JSON.stringify(await execute('read', { path: relative(b.cwd, secret) })), /from-first-task/)
  app.setSessionSandboxMode(b.sessionPath, 'danger-full-access')
  await execute('write', { path: secret, content: 'explicit cross-task write' })
  assert.equal(await readFile(secret, 'utf8'), 'explicit cross-task write')
  await execute('write', { path: join(f.project, 'outside.txt'), content: 'explicit project write' })
  assert.equal(await readFile(join(f.project, 'outside.txt'), 'utf8'), 'explicit project write')
  assert.equal((await app.openSession(a.sessionPath)).cwd, a.cwd)
  assert.equal((await app.init()).sessionPath, a.sessionPath)
  const source = app.activeSession.session.sessionManager
  source.appendMessage({ role: 'user', content: 'Original task', timestamp: 1 })
  source.appendMessage({ role: 'assistant', content: [{ type: 'text', text: 'answer' }], timestamp: 2,
    api: 'openai-responses', provider: 'fixture', model: 'fixture', stopReason: 'stop',
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } })
  const fork = await ready((await app.forkFromMessage(2)).snapshot)
  assert.notEqual(fork.cwd, a.cwd)
  assert.equal(SessionManager.open(fork.sessionPath).getCwd(), fork.cwd)
  assert.equal(SessionManager.open(fork.sessionPath).getHeader().parentSession, a.sessionPath)
  assert((await app.listSessions()).filter(row => [a.sessionPath, fork.sessionPath].includes(row.path) && row.projectless).length === 2)

  const shared = join(f.userData, 'workspace')
  await mkdir(shared)
  await writeFile(join(shared, 'shared.txt'), 'unassigned')
  const legacy = async () => {
    const manager = SessionManager.create(shared)
    app.materializeSession(manager)
    const path = manager.getSessionFile()
    const original = await readFile(path, 'utf8')
    const opened = await ready(await app.openSession(path))
    assert.equal(opened.sessionId, manager.getSessionId())
    assert.equal((await readFile(path, 'utf8')).split('\n')[0], original.trim())
    await app.disposeManaged(app.activeSession)
    assert.equal((await ready(await app.openSession(path))).cwd, opened.cwd)
    return opened.cwd
  }
  assert.notEqual(await legacy(), await legacy())
  assert.equal(await readFile(join(shared, 'shared.txt'), 'utf8'), 'unassigned')
  const scheduled = await app.createScheduledTaskSession({ id: 'check', name: 'check',
    target: { type: 'new_session', cwd: a.cwd, environment: 'local' } }, { id: 'one' })
  await scheduled.lifecyclePromise
  assert.equal(dirname(scheduled.cwd), dirname(a.cwd))
  assert.notEqual(scheduled.cwd, a.cwd)
  await app.disposeManaged(app.sessions.get(b.sessionPath))
  const reopened = await ready(await app.openSession(b.sessionPath))
  assert.equal(reopened.cwd, b.cwd)
  assert.equal(await readFile(join(reopened.cwd, 'result.txt'), 'utf8'), 'from-second-task')
  assert.equal((await app.newSession(f.project)).cwd, f.project)
  console.log('PASS: distinct task directories, unchanged full access, navigation, fork, scheduling and legacy reopen')
} finally {
  await f.close()
}
