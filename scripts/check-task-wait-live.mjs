/** Opt-in provider smoke through the production Electron app and its ordinary prompt entry point. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import electron from 'electron'
import { _electron } from 'playwright-core'

const repo = fileURLToPath(new URL('..', import.meta.url))
const root = await mkdtemp(join(tmpdir(), 'pith-wait-live-'))
const configured = resolve((process.env.PI_CODING_AGENT_DIR || join(homedir(), '.pi', 'agent')).replace(/^~\//, homedir() + '/'))
const workspace = join(root, 'project'), agentDir = join(root, 'agent'), profile = join(root, 'pi-app')
const codes = { bash: randomBytes(8).toString('hex'), subagent: randomBytes(8).toString('hex') }
let app
try {
  await Promise.all([workspace, agentDir, profile].map(dir => mkdir(dir, { recursive: true })))
  for (const file of ['auth.json', 'models.json']) {
    try { await copyFile(join(configured, file), join(agentDir, file)); await chmod(join(agentDir, file), 0o600) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  let settings = {}
  try { settings = JSON.parse(await readFile(join(configured, 'settings.json'), 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  await writeFile(join(agentDir, 'settings.json'), JSON.stringify({
    defaultProvider: settings.defaultProvider, defaultModel: settings.defaultModel, defaultThinkingLevel: 'off',
    cacheWarming: 'off', packages: [], extensions: [], skills: [], prompts: [], themes: [], retry: { enabled: false }
  }), { mode: 0o600 })
  await mkdir(join(agentDir, 'agents'))
  await writeFile(join(agentDir, 'agents', 'checker.md'), '---\ndescription: Run a delegated verification script and report its output\ntools: bash, wait\n---\n\nRun the requested command once and report its verification code.')
  await writeFile(join(profile, 'app-settings.json'), JSON.stringify({ cwd: workspace, folders: [workspace], startup: 'new',
    contextFiles: false, subagentsEnabled: true, autoNameSessions: false, sandboxMode: 'workspace-write' }))
  for (const [script, gate] of [['check-build.sh', 'bash'], ['check-docs.sh', 'subagent']]) {
    await writeFile(join(workspace, script), `while [ ! -f .${gate}-result ]; do sleep 0.1; done\ncat .${gate}-result\n`)
  }
  // Give the built app a fresh appData tree before its own userData selection.
  await symlink(join(repo, 'node_modules'), join(root, 'node_modules'))
  const entry = join(root, 'probe.mjs')
  await writeFile(entry, `import { app } from 'electron'\napp.setAppPath(${JSON.stringify(repo)})\napp.setPath('appData', ${JSON.stringify(root)})\nawait import(${JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href)})\n`)
  const env = { ...process.env, HOME: root, USERPROFILE: root, PI_CODING_AGENT_DIR: agentDir, PITH_CDP_PORT: '0' }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_RENDERER_URL
  app = await _electron.launch({ executablePath: electron, args: [entry], env })
  const page = await app.firstWindow()
  await page.locator('[data-prompt-editor]').waitFor()
  const snapshot = await page.evaluate(cwd => window.pi.newSession(cwd), workspace)
  assert.equal(snapshot.cwd, workspace)
  assert(snapshot.model, 'a configured provider model is required')
  console.log('Model:', snapshot.model.providerId, snapshot.model.id)
  const accepted = await page.evaluate(async sessionPath => {
    window.waitProbe = { starts: 0, settled: 0, targets: [], waits: [], results: [], notices: [], cacheReads: [], final: '', error: '' }
    window.pi.onEvent(e => {
      if (e.sessionPath !== sessionPath) return
      const probe = window.waitProbe
      if (e.type === 'agent_start') probe.starts++
      if (e.type === 'agent_settled') probe.settled++
      if (e.type === 'pi_error') probe.error = e.message
      if (e.type === 'tool_execution_start' && e.toolName === 'wait') probe.waits.push(e.args)
      if (e.type !== 'message_end') return
      const m = e.message
      if (m.role === 'toolResult' && !m.isError && (m.toolName === 'bash' || m.toolName === 'agent')) {
        const receipt = JSON.parse(m.content[0].text)
        if (receipt.waitTarget) probe.targets.push(receipt.waitTarget)
      }
      if (m.role === 'toolResult' && m.toolName === 'wait') probe.results.push(m.details)
      if (m.role === 'custom' && ['bash_task_completion', 'subagent_completion'].includes(m.customType)) probe.notices.push(m.customType)
      if (m.role === 'assistant') {
        probe.cacheReads.push(m.usage?.cacheRead ?? null)
        probe.final = m.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
        if (m.stopReason === 'error') probe.error = m.errorMessage
      }
    })
    return window.pi.prompt({ text: 'Verify both parts of this release in parallel. Start sh ./check-build.sh as a background bash command and delegate sh ./check-docs.sh to the checker subagent in the background. Start both before collecting results. Give one final release summary with the build code and the documentation code from the actual output of each script.', files: [], images: [] })
  }, snapshot.sessionPath)
  assert.equal(accepted.accepted, true)
  const released = new Set(), deadline = Date.now() + 180_000
  let probe
  for (;;) {
    probe = await page.evaluate(() => window.waitProbe)
    assert(!probe.error, 'provider or session error: ' + probe.error)
    for (const wait of probe.waits) for (const target of wait.targets ?? []) {
      if (!(target.kind in codes) || released.has(target.kind)) continue
      const id = target.kind === 'bash' ? 'taskId' : 'runId'
      assert(probe.targets.some(t => t.kind === target.kind && t[id] === target[id]), 'wait must use a target from the launch receipt')
      released.add(target.kind)
      await writeFile(join(workspace, '.' + target.kind + '-result'), codes[target.kind] + '\n')
    }
    if (probe.settled) break
    assert(Date.now() < deadline, 'Timed out collecting both checks. Waits: ' + JSON.stringify(probe.waits))
    await delay(90)
  }
  assert.equal(probe.starts, 1)
  assert.equal(probe.settled, 1)
  const results = probe.results.flatMap(receipt => receipt?.results ?? [])
  assert.deepEqual(results.map(result => result.kind).sort(), ['bash', 'subagent'], 'each target must reach a committed wait receipt once')
  assert.deepEqual(probe.notices, [])
  for (const token of Object.values(codes)) assert(probe.final.includes(token), 'the final reply must summarize both actual outputs')
  console.log('Parent cache-read tokens by request:', JSON.stringify(probe.cacheReads))
  console.log(`PASS: ${probe.starts} parent run, ${probe.waits.length} wait call(s), both fresh codes in the final answer, no duplicate notifications.`)
} finally {
  try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
}
