/** Real SDK loadouts, temporary settings and real JSONL restoration. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const f = await createPlanFixture({ disableMcp: true })
const { SessionManager, __setBrowserServiceForTests, loadSettings } = await import(pathToFileURL(join(f.temporary, 'modules.mjs')).href)
const settings = join(f.userData, 'app-settings.json')
const select = async preset => writeFile(settings, JSON.stringify({ ...loadSettings(), newChatToolPreset: preset }))
const names = managed => managed.session.getActiveToolNames()
const active = (managed, name) => names(managed).includes(name)
const declarations = async managed => {
  await managed.lifecyclePromise
  await managed.session.prompt('Which tools can you use?')
  const tools = new Map()
  for (const m of f.requests.at(-1).messages) {
    if (m.role !== 'system') continue
    for (const tool of m.toolsRemoved ?? []) tools.delete(tool.name)
    for (const tool of m.toolsAdded ?? []) tools.set(tool.name, tool)
  }
  return [...tools.values()].map(({ name, description, parameters }) => ({ name, description, parameters }))
}
const fresh = async preset => {
  await select(preset)
  const chat = await f.app.buildSession(SessionManager.create(f.project, join(f.temporary, 'sessions')))
  await chat.lifecyclePromise
  assert.equal(chat.toolPreset, preset)
  return chat
}

let savedPath
try {
  await f.managed.lifecyclePromise
  await select('invalid')
  assert.equal(loadSettings().newChatToolPreset, 'general')
  const general = await declarations(f.managed)
  const coding = await fresh('coding')
  const focused = await declarations(coding)
  const excluded = ['ssh_connect', 'ssh_session', 'image', 'scheduled_task']
  assert.deepEqual(general.filter(t => !excluded.includes(t.name)), focused)
  assert.equal(general.length - focused.length, excluded.length)
  assert(JSON.stringify(focused).length < 0.85 * JSON.stringify(general).length)
  assert(active(coding, 'bash') && active(coding, 'agent') && active(coding, 'edit'))
  const blocked = () => {
    for (const name of excluded) {
      assert(!active(coding, name))
      assert(!coding.session.getCallableToolNames().includes(name))
      assert(coding.gate.admitNested(name, {}, coding.session.getToolDefinition(name)))
    }
  }
  blocked()
  savedPath = coding.path
  await select('remote')
  await f.app.reloadSession(savedPath)
  assert.deepEqual(await declarations(coding), focused, 'new defaults cannot change a loaded chat')
  for (const mode of ['plan', 'normal']) {
    const result = await f.app.setSessionMode({ sessionPath: savedPath, mode })
    assert(result.ok)
    blocked()
    assert.equal(active(coding, 'edit'), mode === 'normal')
  }
  assert.deepEqual(await declarations(coding), focused)
  assert(active(f.managed, 'ssh_connect'), 'legacy general selection stays active')
  __setBrowserServiceForTests({ closePagesForOwner: async () => {} })
  const browser = await fresh('browser')
  const remote = await fresh('remote')
  const focusedBrowserOff = await fresh('coding')
  assert(!active(browser, 'browser_click'))
  await f.app.setBrowserAgentTools(true)
  assert(active(browser, 'browser_click'))
  assert(!active(browser, 'ssh_connect') && !active(browser, 'scheduled_task'))
  assert(!active(remote, 'browser_click') && active(remote, 'ssh_connect') && !active(remote, 'image'))
  assert(!active(focusedBrowserOff, 'browser_click'))
  await f.app.setBrowserAgentTools(false)
  assert(!active(browser, 'browser_click'))
  const transient = SessionManager.create(f.project, join(f.temporary, 'sessions'))
  const pending = await f.app.buildSession(transient, false)
  await pending.lifecyclePromise
  await assert.rejects(readFile(pending.path), { code: 'ENOENT' })
  await select('general')
  f.app.materializeSession(transient)
  const reopened = SessionManager.open(pending.path)
  assert.equal(reopened.getEntries()[0].data.preset, 'coding', 'drafting preserves the in-memory selection')
  const entries = (await readFile(savedPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  assert.equal(entries.filter(entry => entry.customType === 'pith_tool_preset').length, 1)
  console.log('  PASS general/coding declarations', general.length, focused.length, 'bytes',
    Buffer.byteLength(JSON.stringify(general)), Buffer.byteLength(JSON.stringify(focused)))
} catch (error) {
  savedPath = undefined
  throw error
} finally {
  __setBrowserServiceForTests(null)
  if (savedPath) await f.app.dispose()
  else await f.close()
}

const restored = await createPlanFixture({ temporaryRoot: f.temporary, reuseBundle: true, sessionPath: savedPath, disableMcp: true })
try {
  await restored.managed.lifecyclePromise
  assert.equal(loadSettings().newChatToolPreset, 'general')
  assert.equal(restored.managed.toolPreset, 'coding')
  assert(!active(restored.managed, 'ssh_connect'))
} finally { await restored.close() }
