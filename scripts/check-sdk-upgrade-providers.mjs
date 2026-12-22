/** Offline SDK provider catalog and complete OAuth login bridge check. */
import assert from 'node:assert/strict'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ModelRuntime, ProjectTrustStore, SessionManager } from '@earendil-works/pi-coding-agent'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const old = 'azure-openai-responses'
const f = await createPlanFixture({ prepareAgentDir: async dir => {
  await writeFile(join(dir, 'auth.json'), JSON.stringify({ [old]: { type: 'api_key', key: 'old-test-key' }, azure: { type: 'api_key', key: 'selected-test-key' } }), { mode: 0o600 })
  await writeFile(join(dir, 'models.json'), JSON.stringify({ providers: {
    [old]: { api: old, models: [{ id: 'legacy', name: 'legacy' }] },
    azure: { modelOverrides: { current: { name: 'Current' } } }, 'kimi-coding': { baseUrl: 'https://kimi.example/custom/coding/' }
  } }))
  await writeFile(join(dir, 'settings.json'), JSON.stringify({ defaultProvider: old, defaultModel: 'gpt-6.2-sol',
    enabledModels: [old + '/*', 'openai/*'], modelThinkingLevels: { [old + '/legacy']: 'high', [old + '/current']: 'low', 'azure/current': 'medium' } }))
} })
try {
  await f.managed.lifecyclePromise
  const dir = join(f.temporary, 'agent')
  const stored = async file => JSON.parse(await readFile(join(dir, file), 'utf8'))
  const config = f.app.modelsConfig()
  assert.equal(config.providers.azure.api, old, 'API protocol keeps its previous name')
  assert(!Object.hasOwn(config.providers, old))
  assert(config.providers.azure.models.some(model => model.id === 'legacy'))
  assert.equal(config.providers['kimi-coding'].baseUrl, 'https://kimi.example/custom/coding/v1')
  assert.equal((await stored('auth.json')).azure.key, 'selected-test-key')
  assert(!Object.hasOwn(await stored('auth.json'), old))
  assert.equal((await stat(join(dir, 'auth.json'))).mode & 0o777, 0o600)
  const preferences = await stored('settings.json')
  assert.equal(preferences.defaultProvider, 'azure')
  assert.deepEqual(preferences.enabledModels, ['azure/*', 'openai/*'])
  assert.deepEqual(preferences.modelThinkingLevels, { 'azure/legacy': 'high', 'azure/current': 'medium' })
  const firstWrite = (await stat(join(dir, 'models.json'))).mtimeMs
  f.app.migratedAgentDir = undefined
  f.app.modelsConfig()
  assert.equal((await stat(join(dir, 'models.json'))).mtimeMs, firstWrite, 'a second migration makes no write')
  const projectDir = join(f.project, '.pi')
  const projectSettings = join(projectDir, 'settings.json')
  await mkdir(projectDir, { recursive: true })
  const beforeTrust = JSON.stringify({ defaultProvider: old, enabledModels: [old + '/*'] })
  await writeFile(projectSettings, beforeTrust)
  const trust = new ProjectTrustStore(dir)
  trust.set(f.project, false)
  const denied = f.app.piSettings(f.project)
  assert.equal(denied.isProjectTrusted(), false)
  assert.equal(await readFile(projectSettings, 'utf8'), beforeTrust, 'denied project settings stay byte-identical')
  const projectMcp = join(projectDir, 'mcp.json')
  const beforeMcp = JSON.stringify({ mcpServers: { local: { command: 'local-only', enabled: false } } })
  await writeFile(projectMcp, beforeMcp)
  f.session.settingsManager.setProjectTrusted(denied.isProjectTrusted())
  assert(!(await f.app.mcpState()).servers.some(row => row.name === 'local'))
  await assert.rejects(f.app.writeMcpConfig('project', '{"mcpServers":{}}'), /Trust this project/)
  assert.equal(await readFile(projectMcp, 'utf8'), beforeMcp)
  f.session.settingsManager.setProjectTrusted(true)
  trust.set(f.project, true)
  const trusted = f.app.piSettings(f.project)
  assert.equal(trusted.getProjectSettings().defaultProvider, 'azure')
  assert.deepEqual(JSON.parse(await readFile(projectSettings, 'utf8')).enabledModels, ['azure/*'])

  const runtime = await f.app.runtime()
  const oldSession = SessionManager.create(f.project, join(f.temporary, 'legacy-sessions'))
  oldSession.appendModelChange(old, 'gpt-6.2-sol')
  oldSession.appendThinkingLevelChange('medium')
  oldSession.appendMessage({ role: 'user', content: 'Saved before upgrade', timestamp: 1 })
  const oldLeaf = oldSession.getLeafId()
  const restored = await f.app.buildSession(oldSession)
  await restored.lifecyclePromise
  assert.equal(restored.session.model.provider, 'azure')
  assert.equal(restored.session.model.id, 'gpt-6.2-sol')
  assert.equal(oldSession.getLeafId(), oldLeaf, JSON.stringify(oldSession.getBranch().map(entry => [entry.type, entry.customType, entry.provider])))
  assert(oldSession.getBranch().some(entry => entry.type === 'model_change' && entry.provider === old))
  const openai = runtime.getProvider('openai')
  const legacy = runtime.getProvider('openai-codex')
  const radius = runtime.getProvider('radius')
  assert(openai, 'the current OpenAI provider is registered')
  assert(legacy, 'existing OpenAI Codex sessions remain selectable')
  assert(radius?.auth?.oauth, 'Radius exposes the SDK account sign-in')
  assert.equal(openai.auth?.oauth?.loginLabel, 'Sign in with ChatGPT')
  assert(openai.getModels().some(model => model.id === 'gpt-6.1-sol'))
  assert(legacy.getModels().some(model => model.id === 'gpt-6.1-sol'))

  runtime.checkAuth = async () => undefined // isolated fixture: never consult real credentials
  const providerRows = await f.app.providers()
  assert(providerRows.some(row => row.id === 'google-ai-ultra' && row.canLogin && row.authTypes.includes('oauth')))
  assert(!providerRows.some(row => row.id === 'typesafe'), 'a retired classifier-only provider has no settings row')
  const router = 'typesafe/jev-router'
  assert.equal(runtime.getModel('openrouter', router), undefined)
  assert.equal(runtime.getPhysicalModel('openrouter', router), undefined)
  assert(!(await f.app.providerModels('openrouter')).some(model => model.id === router))
  assert(runtime.getModels('openrouter').length > 0, 'other models on the gateway remain usable')
  await assert.rejects(f.app.setDefaultModel('openrouter', router))
  const appFile = join(f.userData, 'app-settings.json')
  const previous = JSON.parse(await readFile(appFile, 'utf8'))
  const selection = { providerId: 'openrouter', modelId: router }
  await writeFile(appFile, JSON.stringify({ ...previous, jev: { enabled: true }, sessionNamingModel: selection,
    visionModel: selection, memoryEnabled: false, customSetting: 'keep' }))
  assert.equal(f.app.sessionNamingModel(), null)
  assert.equal(f.app.visionModel(), null)
  f.app.setComposerPredictions(true)
  const saved = JSON.parse(await readFile(appFile, 'utf8'))
  assert(!Object.hasOwn(saved, 'jev'))
  assert.equal(saved.customSetting, 'keep')
  assert.equal(saved.memoryEnabled, false)
  const openaiRow = providerRows.find(row => row.id === 'openai')
  const radiusRow = providerRows.find(row => row.id === 'radius')
  assert(openaiRow?.authTypes.includes('oauth') && openaiRow.canLogin, 'Settings exposes OpenAI OAuth')
  assert(radiusRow?.authTypes.includes('oauth') && radiusRow.canLogin && radiusRow.builtin, 'Settings exposes Radius account sign-in as a built-in provider')
  const currentModel = openai.getModels().find(model => model.id === 'gpt-6.1-sol')
  runtime.getAvailable = async () => [{ ...currentModel, label: 'preset', rank: -1 }]
  const modelRows = await f.app.models()
  const labelled = modelRows.find(row => row.providerId === 'openai' && row.id === currentModel.id)
  assert.equal(labelled.label,'preset')
  assert.equal(labelled.rank,-1)
  const astra = modelRows.find(row => row.providerId === 'openai' && row.id === 'gpt-6.3-astra')
  assert.deepEqual(astra?.thinkingLevels, ['low', 'medium', 'high', 'xhigh', 'max'])
  assert(modelRows.some(row => row.providerId === 'openai' && row.id === 'gpt-6.1-sol' && row.available), 'the app model picker receives the SDK model')

  const authEvents = []
  f.app.emit = (channel, value) => { authEvents.push({ channel, value }) }
  runtime.login = async (providerId, kind, interaction) => {
    assert.equal(providerId, 'openai')
    assert.equal(kind, 'oauth')
    interaction.notify({ type: 'auth_url', url: 'https://auth.openai.com/fixture' })
    const answer = await interaction.prompt({ type: 'manual_code', message: 'Paste the redirect URL', placeholder: 'http://localhost/callback' })
    assert.equal(answer, 'http://localhost/callback?code=fixture')
    interaction.notify({ type: 'progress', message: 'Completing sign-in' })
  }
  const login = f.app.login('openai', 'oauth')
  for (let i = 0; i < 100 && !authEvents.some(item => item.channel === 'pi:auth-prompt'); i++) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert(authEvents.some(item => item.channel === 'pi:auth-notify' && item.value.kind === 'auth_url'))
  const prompt = authEvents.find(item => item.channel === 'pi:auth-prompt')?.value
  assert.equal(prompt?.kind, 'manual_code')
  f.app.resolveAuthPrompt({ requestId: prompt.requestId, value: 'http://localhost/callback?code=fixture' })
  await login
  assert(authEvents.some(item => item.channel === 'pi:auth-notify' && item.value.kind === 'progress'))
  assert(authEvents.some(item => item.channel === 'pi:auth-dismiss'), 'the dialog closes when login settles')

  // Anthropic 1.0 asks for browser/copy-code selection before the code prompt.
  const loginMethods = [{ id: 'browser', label: 'Browser login (default)' }, { id: 'copy_code', label: 'Copy code login (headless)' }]
  const offset = authEvents.length
  runtime.login = async (providerId, kind, interaction) => {
    assert.equal(providerId, 'anthropic')
    assert.equal(kind, 'oauth')
    const method = await interaction.prompt({ type: 'select', message: 'Select Anthropic login method:', options: loginMethods })
    assert.equal(method, 'copy_code')
    interaction.notify({ type: 'auth_url', url: 'https://claude.ai/oauth/fixture', instructions: 'Copy the returned authorization code' })
    const code = await interaction.prompt({ type: 'manual_code', message: 'Paste authorization code', placeholder: 'code#state' })
    assert.equal(code, 'fixture-code#fixture-state')
  }
  const waitPrompt = async kind => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const prompt = authEvents.slice(offset).find(item => item.channel === 'pi:auth-prompt' && item.value.kind === kind)?.value
      if (prompt) return prompt
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    assert.fail(`No Anthropic ${kind} prompt`)
  }
  const anthropicLogin = f.app.login('anthropic', 'oauth')
  const choice = await waitPrompt('select')
  assert.deepEqual(choice.options, loginMethods, 'SDK option identities reach the UI intact')
  f.app.resolveAuthPrompt({ requestId: choice.requestId, value: 'copy_code' })
  const codePrompt = await waitPrompt('manual_code')
  assert.equal(codePrompt.placeholder, 'code#state')
  f.app.resolveAuthPrompt({ requestId: codePrompt.requestId, value: 'fixture-code#fixture-state' })
  await anthropicLogin
  assert(authEvents.slice(offset).some(item => item.channel === 'pi:auth-notify' && item.value.instructions === 'Copy the returned authorization code'))
  for (const provider of ['openai', 'azure', 'openai-codex']) {
    const row = modelRows.find(row => row.providerId === provider && row.id === 'gpt-6.2-sol')
    assert(row && !row.thinkingLevels.includes('off'))
  }

  const storePath = join(dir, 'account-model-store.json')
  const account = await ModelRuntime.create({ authPath: join(dir, 'account-auth.json'), modelsPath: join(dir, 'account-models.json'),
    modelsStorePath: storePath, catalogBaseUrl: 'https://catalog.fixture.invalid', refreshOnCreate: false })
  const ids = account.getModels('openrouter').slice(0, 2).map(model => model.id)
  const imageIds = account.getModelsOfType('image', 'openrouter').map(model => model.id)
  const previousFetch = globalThis.fetch
  const previousOffline = process.env.PI_OFFLINE
  delete process.env.PI_OFFLINE
  let code = 200, allowed = ids[0], key = 'fixture-account-A', calls = 0
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.host === 'catalog.fixture.invalid') return new Response(null, { status: 404 })
    assert.equal(url.href, 'https://openrouter.ai/api/v1/models/user')
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + key)
    calls++
    return Response.json({ data: [{ id: allowed, context_length: 43210, top_provider: { max_completion_tokens: 1500 },
      pricing: { prompt: '0.000002', completion: '0.000003' } }] }, { status: code })
  }
  try {
    f.app.runtime = async () => account
    for (const [index, id] of ids.entries()) {
      key = 'fixture-account-' + index
      allowed = id
      await account.setRuntimeApiKey('openrouter', key)
      if (index) assert.notEqual(account.getModel('openrouter', ids[0])?.contextWindow, 43210, 'previous account limits are gone before network refresh')
      const discovery = await f.app.discoverProviderModels('openrouter')
      assert.deepEqual(discovery.map(row => row.id), [id])
      const picker = (await f.app.models()).filter(row => row.providerId === 'openrouter')
      assert.deepEqual(picker.map(row => [row.id, row.contextWindow, row.maxTokens, row.costInputPerM, row.costOutputPerM]), [[id, 43210, 1500, 2, 3]])
      assert.deepEqual((await f.app.providerModels('openrouter')).map(row => row.id), [id])
      assert.deepEqual(account.getModelsOfType('image', 'openrouter').map(model => model.id), imageIds)
    }
    const stored = await readFile(storePath, 'utf8')
    assert(!stored.includes(key))
    // Reproduce an offline pre-1.8 account cache with a chat-only image model.
    const saved = JSON.parse(stored).openrouter
    const image = saved.models.find(model => model.api === 'openrouter-chat-images')
    assert(image)
    const legacyPath = join(dir, 'legacy-model-store.json')
    await writeFile(legacyPath, JSON.stringify({ openrouter: { ...saved, models: [{ ...image, api: 'openrouter-images' }] } }))
    const offline = await ModelRuntime.create({ authPath: join(dir, 'offline-auth.json'), modelsPath: join(dir, 'offline-models.json'),
      modelsStorePath: legacyPath, refreshOnCreate: false, allowModelNetwork: false })
    await offline.setRuntimeApiKey('openrouter', key)
    assert.deepEqual(offline.getModelsOfType('image', 'openrouter').map(row => [row.id, row.api]), [[image.id, 'openrouter-chat-images']])
    await offline.setRuntimeApiKey('openrouter', 'other-account')
    assert.deepEqual(offline.getModelsOfType('image', 'openrouter').map(row => row.id), imageIds, 'an unrelated key sees only the built-in catalog')
    code = 403
    assert((await f.app.discoverProviderModels('openrouter')).length > 1, 'SDK falls back for unsupported or restricted endpoints')
    assert.equal(calls, 3)
  } finally {
    globalThis.fetch = previousFetch
    if (previousOffline === undefined) delete process.env.PI_OFFLINE
    else process.env.PI_OFFLINE = previousOffline
  }
  console.log('PASS: profile migration, account catalogs, cache isolation, model pricing, OpenAI ChatGPT auth, Anthropic browser/copy-code selection and complete login IPC callbacks')
} finally {
  await f.close()
}
