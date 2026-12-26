/**
 * Settings page tab-shell regression check: sections mount lazily and a tab
 * switch never remounts the panel it deactivates.
 *
 * - Opening Settings mounts only the active section; unvisited panels stay
 *   empty and fire no IPC (usage aggregation, tools catalog, providers…).
 *   The vendored TabsContent keeps inactive panels mounted-but-hidden, so
 *   eager rendering would mount every section and fire
 *   every section's reads in the same frame the entry animation starts.
 * - Switching tabs keeps the deactivated section's component alive: its
 *   state survives the round trip and its mount-time effects do not refire
 *   (the registry's active `motion.div` vs inactive plain `div` used to
 *   change the element type at the same position, tearing the subtree down
 *   on every switch — a hidden Tools refetched the catalog on each leave).
 * - Provider settings and the Delete row survive a cleared visibility
 *   override; badges follow each click before saves or inventories return.
 *
 * Real `SettingsPage` (titlebar, vertical tabs, all registered
 * sections) in isolated Electron against a mocked `window.pi`; no SDK, no
 * model calls, no network. Run after building is NOT required (vite serves
 * the source): `node scripts/check-settings-tabs.mjs`.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-settings-tabs-'))
const fixturePath = '/__settings_tabs_check.html'
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const WAIT_LABEL = 'Maximum blocking time in seconds'
const agentDirectory = '/fixture/Pi data/自定义/' + 'profile'.repeat(36)
const agentStoragePaths = {
  credentialsFile: agentDirectory + '/auth.json',
  sessionsDirectory: agentDirectory + '/sessions'
}

const fixture = `<!doctype html><html><head><style>
body { margin: 0; background: var(--background); }
#root { height: 100vh; }
</style></head><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsPage} from '/src/components/app/settings/SettingsPage.tsx';
import {initUsageStats} from '/src/lib/usage-stats-store.ts';
import {applyGeneralSettings} from '/src/lib/general-settings.ts';
import {I18nProvider, useI18n} from '/src/i18n/index.tsx';
import en from '/src/i18n/locales/en.ts';
import zh from '/src/i18n/locales/zh-CN.ts';
// Same handles the other UI checks use: assertions compare rendered text
// against the locale dictionaries instead of re-typing the copy.
window.en = en; window.zh = zh;
import '/src/styles.css';
import {DEFAULT_FONT_SIZES, FONT_SIZE_LIMITS, setFontSizes} from '/src/lib/typography.ts';
window.scaleInterface = large => setFontSizes({ ui: large ? FONT_SIZE_LIMITS.ui.max : DEFAULT_FONT_SIZES.ui });

// The whole window.pi surface Settings can reach in this pass, with call
// counts so the assertions can prove what fired and what did not.
window.calls = [];
window.openedPaths = [];
const count = (name, value) => { window.calls.push(name); return Promise.resolve(value) };
window.promptFixture = { builtIn: 'Fixture base role, built-in rules and documentation.', append: 'Fixture global instructions.' };
const appInfo = {
  version: '9.9.9', startup: 'new', autoNameSessions: false, composerPredictions: true,
  contextFiles: true, newChatToolPreset: 'remote', referenceLargeFiles: false, historyEvidence: false, historyMode: 'both', allowMidRunChanges: true,
  bashMaxWaitMs: 8500, askUserTimeoutSeconds: 75, responseTimeoutSeconds: 135,
  sandboxMode: 'read-only', sandbox: { mode: 'read-only', support: 'ready', backend: 'seatbelt', enforcement: 'full', unsandboxed: false },
  debugEnabled: true, officePreviewEnabled: true, checkpointsEnabled: false,
  subagentsEnabled: true, subagentMaxConcurrent: 4,
  browserConsent: true, browserAgentToolsEnabled: false, browserSearchEngine: 'google',
  agentStoragePaths: ${JSON.stringify(agentStoragePaths)}
};
const catalog = {
  tools: [
    { name: 'read', description: 'Read a file.', parameters: { type: 'object' }, source: { kind: 'builtin', label: 'Built-in' }, active: true, disabledByExtension: false },
    { name: 'edit', description: 'Edit a file.', parameters: { type: 'object' }, source: { kind: 'builtin', label: 'Built-in' }, active: true, disabledByExtension: false },
    { name: 'ctx_one', description: 'Extension tool one.', parameters: { type: 'object' }, source: { kind: 'extension', extensionId: '/ext/ctx', label: 'context-mode' }, active: true, disabledByExtension: false },
    { name: 'ctx_two', description: 'Extension tool two.', parameters: { type: 'object' }, source: { kind: 'extension', extensionId: '/ext/ctx', label: 'context-mode' }, active: true, disabledByExtension: false }
  ],
  extensions: [{ id: '/ext/ctx', name: 'context-mode', version: '1.0.0', source: 'npm:context-mode', scope: 'user', origin: 'package', path: '/ext/ctx', toolNames: ['ctx_one', 'ctx_two'], enabled: true, resources: [], manageable: true }],
  skills: [{ name: 'github', description: 'GitHub skill', filePath: '/skills/github/SKILL.md', baseDir: '/skills/github', source: 'npm:skills-pack', scope: 'user', origin: 'package', disableModelInvocation: false }],
  skillDiagnostics: []
};
const dayKey = (offset) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
const usage = {
  generatedAt: Date.now(), firstDay: dayKey(6), lastDay: dayKey(0),
  models: [{ key: 'deepseek/chat', provider: 'deepseek', model: 'chat', days: { [dayKey(0)]: { tokens: 3e5, cost: 0.4, requests: 24 }, [dayKey(2)]: { tokens: 2e5, cost: 0.2, requests: 12 } }, totalTokens: 5e5, totalCost: 0.6, totalRequests: 36 }],
  totalTokens: 5e5, totalCost: 0.6, totalRequests: 36,
  records: [{ startTs: Date.now() - 36e5, endTs: Date.now() - 35e5, models: [{ provider: 'deepseek', model: 'chat', tokens: 5e4 }], tokens: 5e4, cost: 0.21, requests: 3 }],
  recordsTruncated: false
};
window.modelConfig = { providers: { openrouter: { modelOverrides: {
  'fixture/alpha': { hidden: true }, 'fixture/beta': { hidden: true }
} } } };
window.savedModelsConfigs = [];
window.defaultModelChoice = null;
window.savedDefaultModels = [];
window.deferredModelSaves = [];
window.deferredModelInventories = [];
window.pi = {
  platform: 'darwin',
  memoryList: () => count('memoryList', { records: [], total: 0, enabled: true, pinned: null }),
  memoryFileLocation: () => count('memoryFileLocation', { filePath: '/fixture/profile/memory.sqlite', directoryPath: '/fixture/profile' }),
  memoryOrganization: () => count('memoryOrganization', { revision: 0, running: false, lastCompletedAt: null, error: null }),
  onMemoryOrganizationChanged: () => () => {},
  onMemoryChanged: () => () => {},
  resourceRuntime: async () => ({ ok: false }),
  resourceStorage: async () => ({ ok: false }),
  appInfo: async () => {
    await window.appInfoGate;
    return count('appInfo', structuredClone(appInfo));
  },
  officePreviewEnabled: async () => {
    await window.appInfoGate;
    return count('officePreviewEnabled', appInfo.officePreviewEnabled);
  },
  setNewChatToolPreset: value => window.presetFailure ? Promise.reject(new Error('fixture failure'))
    : count('setNewChatToolPreset', appInfo.newChatToolPreset = value),
  setHistoryMode: value => count('setHistoryMode', appInfo.historyMode = value),
  setHistoryEvidence: value => count('setHistoryEvidence', appInfo.historyEvidence = value),
  setReferenceLargeFiles: value => window.referenceFailure ? Promise.reject(new Error('fixture failure'))
    : count('setReferenceLargeFiles', appInfo.referenceLargeFiles = value),
  setStartup: (v) => count('setStartup', v),
  setAutoNameSessions: (v) => {
    if (window.autoNameFailure) return Promise.reject(new Error('fixture naming save failed'));
    appInfo.autoNameSessions = v; return count('setAutoNameSessions', v);
  },
  setSubagentsEnabled: (v) => count('setSubagentsEnabled', v),
  setBrowserAgentTools: (v) => count('setBrowserAgentTools', v),
  setBrowserSearchEngine: (v) => { appInfo.browserSearchEngine = v; return count('setBrowserSearchEngine', v) },
  onBrowserSearchEngineChanged: () => () => {},
  browserImportSources: async () => ({ status: 'ok', profiles: [{id:'home',label:'Home'}, {id:'work',label:'Work and research'}] }),
  browserImportStatus: async () => ({ present: false, cookieCount: 0 }),
  browserClearData: () => count('browserClearData', undefined),
  setSubagentMaxConcurrent: (v) => count('setSubagentMaxConcurrent', v),
  subagentProfiles: () => count('subagentProfiles', {
    profiles: [
      { name: 'explore', displayName: 'Explorer', description: 'Read-only researcher.', systemPrompt: 'You explore.',
        tools: ['read', 'grep'], toolsSource: 'explicit', inheritContext: true, runInBackground: false,
        enabled: true, scope: 'global', filePath: '/agents/explore.md' }
    ],
    globalDir: '/agents',
    projectDir: null
  }),
  createSubagentProfile: (payload) => count('createSubagentProfile', payload),
  setSubagentProfileTools: (filePath, tools) => count('setSubagentProfileTools', tools),
  setBashMaxWaitMs: (v) => count('setBashMaxWaitMs', appInfo.bashMaxWaitMs = v),
  setCheckpointsEnabled: (v) => count('setCheckpointsEnabled', v),
  setSandboxMode: (v) => count('setSandboxMode', v),
  openExternal: () => count('openExternal', undefined),
  toolsCatalog: () => count('toolsCatalog', catalog),
  setExtensionEnabled: (id, enabled) => count('setExtensionEnabled', { ...catalog }),
  usageStats: () => count('usageStats', new Promise(resolve => { window.resolveUsageBootstrap = () => resolve(usage); })),
  onUsageStatsUpdated: (listener) => {
    window.pushUsage = (requests) => listener({ ...usage, totalRequests: requests, models: usage.models.map(model => ({
      ...model, totalRequests: requests, days: { [dayKey(0)]: { tokens: model.totalTokens, cost: model.totalCost, requests } }
    })) });
    return () => { delete window.pushUsage; };
  },
  providers: () => count('providers', [
    { id: 'openai', name: 'OpenAI', authTypes: ['api_key', 'oauth'], authenticated: false, canLogin: true, builtin: true, custom: false, discoverable: false, modelCount: 1 },
    { id: 'openrouter', name: 'OpenRouter', authTypes: ['api_key'], authenticated: false, canLogin: true, builtin: true, custom: true, discoverable: false, api: 'anthropic-messages', baseUrl: 'https://openrouter.ai/api/v1', modelCount: 2 },
    { id: 'openai-codex', name: 'OpenAI Codex', authTypes: ['oauth'], authenticated: false, canLogin: true, builtin: true, custom: false, discoverable: false, api: 'openai-codex-responses', modelCount: 0 },
    ...Object.entries(window.modelConfig.providers).filter(([id]) => !['openai','openrouter','openai-codex'].includes(id)).map(([id, entry]) => ({
      id, name: entry.name || id, authTypes: ['api_key'], authenticated: !!entry.apiKey, canLogin: false,
      builtin: false, custom: true, discoverable: true, api: entry.api, baseUrl: entry.baseUrl, modelCount: entry.models?.length || 0
    }))
  ]),
  providerModels: (providerId) => {
    const inventory = providerId === 'openrouter' ? ['fixture/alpha', 'fixture/beta'].map(id => ({
      id, name: id, contextWindow: 200000, maxTokens: 16384, reasoning: true, input: ['text', 'image'],
      api: 'anthropic-messages', baseUrl: 'https://openrouter.ai/api/v1', source: 'builtin', hasOverride: false, available: true,
      hidden: window.modelConfig.providers[providerId]?.modelOverrides?.[id]?.hidden === true
    })) : (window.modelConfig.providers[providerId]?.models || []).map(model => ({
      ...model, name: model.name || model.id, contextWindow: model.contextWindow || 0, maxTokens: model.maxTokens || 0,
      reasoning: !!model.reasoning, input: model.input || ['text'], source: 'custom', hasOverride: false, available: true,
      hidden: window.modelConfig.providers[providerId]?.modelOverrides?.[model.id]?.hidden === true
    }));
    return count('providerModels', window.deferModelInventories
      ? new Promise(resolve => window.deferredModelInventories.push(() => resolve(inventory)))
      : inventory);
  },
  models: () => count('models', [{ providerId: 'openai', providerName: 'OpenAI', id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol', reasoning: true, thinkingLevels: ['low', 'medium', 'high'], input: ['text', 'image'], contextWindow: 200000, maxTokens: 16384, available: true, costInputPerM: 0, costOutputPerM: 0 }]),
  defaultModel: () => count('defaultModel', window.defaultModelChoice),
  visionModel: () => count('visionModel', window.visionModelChoice ?? null),
  sessionNamingModel: () => count('sessionNamingModel', window.namingModelChoice ?? null),
  setSessionNamingModel: (value) => {
    if (window.namingModelFailure) return Promise.reject(new Error('fixture model save failed'));
    window.namingModelChoice = value; return count('setSessionNamingModel', value);
  },
  setVisionModel: (value) => { window.visionModelChoice = value; return count('setVisionModel', value) },
  modelsConfig: () => count('modelsConfig', window.modelConfig),
  saveModelsConfig: (config) => {
    window.savedModelsConfigs.push(structuredClone(config));
    if (window.modelsConfigSaveFailure) return Promise.reject(new Error('Fixture cannot write provider configuration'));
    window.modelConfig = structuredClone(window.modelsConfigWriteResult ?? config);
    delete window.modelsConfigWriteResult;
    const written = window.modelConfig;
    return count('saveModelsConfig', window.deferModelSaves
      ? new Promise(resolve => window.deferredModelSaves.push(() => resolve(written)))
      : written);
  },
  login: (id, kind) => { window.lastLogin = { id, kind }; return count('login', undefined) },
  logout: (id) => count('logout', undefined),
  deleteProvider: async id => {
    window.deletedProvider = id;
    await count('deleteProvider');
    if (window.deleteFailure) throw new Error('Fixture cannot delete provider');
    await new Promise(resolve => { window.finishDelete = resolve });
    const providers = { ...window.modelConfig.providers };
    delete providers[id];
    window.modelConfig = { providers };
  },
  // The provider detail page drives OAuth flows inline: it subscribes to the
  // auth events and may reply/cancel through these.
  replyAuth: () => count('replyAuth', undefined),
  cancelLogin: (id) => count('cancelLogin', id),
  onAuthPrompt: () => () => {},
  onAuthDismiss: () => () => {},
  onAuthNotify: () => () => {},
  configuredModels: () => count('configuredModels', [{
    providerId:'openrouter', providerName:'OpenRouter', id:'fixture/source', name:'Fixture source',
    contextWindow:128000, maxTokens:4096, reasoning:true, input:['text','image'],
    cost:{input:1,output:2,cacheRead:0.1,cacheWrite:0.2}, compat:{supportsStore:false}
  }]),
  catalogPreset: () => count('catalogPreset', {
    exactMatches:1, matchedProviderName:'Fixture',
    preset:{
      contextWindow:64000, maxTokens:2048,
      // The ladder models.dev publishes for this id, already translated.
      thinkingLevelMap:{off:'none',minimal:null,low:'low',medium:'medium',high:'high',xhigh:null,max:'max'}
    },
    price:{status:'unreliable',reason:'no-exact-match'}
  }),
  testModel: (id, model) => count('testModel', { ok: true, latencyMs: 12, status: 200, model }),
  readSkill: () => count('readSkill', { path: '/skills/github/SKILL.md', text: '# github — Skill body.', truncated: false }),
  openPath: path => { window.openedPaths.push(path); return count('openPath', '') },
  showInFolder: () => count('showInFolder', undefined),
  setSkillModelInvocation: (path, disabled) => count('setSkillModelInvocation', { ...catalog }),
  setDefaultModel: (providerId, modelId) => {
    window.defaultModelChoice = { providerId, modelId };
    window.savedDefaultModels.push(window.defaultModelChoice);
    return count('setDefaultModel', undefined);
  },
  builtInSystemPrompt: () => count('builtInSystemPrompt', { text: window.promptFixture.builtIn }),
  appendPrompt: () => count('appendPrompt', { path: '/fixture/APPEND_SYSTEM.md', text: window.promptFixture.append })
};
if (!localStorage.getItem('pi-app:locale')) localStorage.setItem('pi-app:locale', 'en');

window.panels = () => [...document.querySelectorAll('[data-settings-scrollport]')].map((p, index) => ({
  label: document.querySelectorAll('[role=tab]')[index]?.textContent.trim(),
  hidden: Boolean(p.closest('[hidden]')),
  inputs: p.querySelectorAll('input[aria-label]').length,
  tools: p.querySelectorAll('[data-tool]').length,
  // Anything section-specific beyond the header scaffold.
  content: p.querySelectorAll('input,button,canvas,table,[data-slot],[data-tool],[role=switch]').length
}));
window.tab = (label) => [...document.querySelectorAll('[role=tab]')].find(b => b.textContent.trim() === label);
window.openTab = async (label) => { window.tab(label).click(); await new Promise((r) => setTimeout(r, 350)); };
// React tracks its own value, so a scripted edit goes through the native
// setter and a bubbling input event — the same path a keystroke takes.
window.typeWait = (value) => {
  const el = document.querySelector('input[aria-label="' + ${JSON.stringify(WAIT_LABEL)} + '"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return el.value;
};
window.waitValue = () => document.querySelector('input[aria-label="' + ${JSON.stringify(WAIT_LABEL)} + '"]')?.value ?? null;
window.callsOf = (name) => window.calls.filter((c) => c === name).length;

const h = React.createElement;
function LocaleBridge(){ const {setLocale, t} = useI18n(); window.changeLocale = setLocale; window.t = t; return null; }
// Match the shell entry: one cache read and a push subscription before any tab mounts.
initUsageStats();
initUsageStats();
applyGeneralSettings(appInfo);
const root = createRoot(document.getElementById('root'));
window.showSettings = open => root.render(
  h(I18nProvider, null, h(LocaleBridge), h(SettingsPage, { open, onBack: () => {}, accent: 'violet', onAccentChange: () => {} }))
);
window.holdAppInfo = () => { window.appInfoGate = new Promise(resolve => { window.releaseAppInfo = resolve; }); };
window.holdAppInfo();
window.showSettings(true);
window.fixtureReady = true;
</script></body></html>`

let child, ws, server
try {
  server = await createServer({
    configFile: false,
    root: join(repo, 'src/renderer'),
    logLevel: 'error',
    cacheDir: join(temporary, 'vite'),
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [
      react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }),
      tailwindcss(),
      {
        name: 'settings-tabs-fixture',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            if (req.url?.split('?')[0] !== fixturePath) return next()
            try {
              res.setHeader('Content-Type', 'text/html')
              res.end(await server.transformIndexHtml(fixturePath, fixture))
            } catch (error) {
              next(error)
            }
          })
        }
      }
    ],
    server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`
  const main = join(temporary, 'main.cjs')
  await writeFile(
    main,
    `const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{const w=new BrowserWindow({width:1180,height:1000,show:false,webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(origin)});});
app.on('window-all-closed',()=>app.quit());`
  )
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  child = spawn(electron, [main], { env, stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error('Electron debugger did not start: ' + output)), 15000)
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('Electron exited: ' + code))
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) {
        clearTimeout(timer)
        resolve('http://127.0.0.1:' + match[1])
      }
    })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page')
    if (!page) await pause(50)
  }
  assert.ok(page, 'Electron page created')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  const pending = new Map()
  const exceptions = []
  const ELECTRON_NOISE = /sandboxed_renderer\.bundle\.js|binding\.startupData/
  let sequence = 0
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params)
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map((a) => a.value ?? a.description).join(' ')
      if (!ELECTRON_NOISE.test(text)) exceptions.push({ console: text })
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      pending.set(id, (m) => (m.error ? reject(m.error) : resolve(m.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const waitFor = async (expression, message) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(expression)) return
      await pause(50)
    }
    console.log('WAIT STATE', await evaluate('JSON.stringify({dialogs:[...document.querySelectorAll("[role=dialog]")].map(dialog=>({name:dialog.getAttribute("aria-label"),text:dialog.innerText})),saveButton:[...document.querySelectorAll("button")].filter(button=>button.textContent.trim()===window.en["settings.saveModel"]).map(button=>({disabled:button.disabled,inert:!!button.closest("[inert]")})),writes:window.savedModelsConfigs.length,calls:window.calls.slice(-12),exceptions:document.querySelectorAll("[role=alert]").length})'))
    assert.fail(message)
  }
  // The compact-window scenarios switch between native and emulated 1x displays.
  const frameWidth = () => evaluate("matchMedia('(min-resolution: 2dppx)').matches ? '0.5px' : '1px'")
  const checkFieldBorder = async (input, radius, focusHighlight = true) => {
    const state = () => evaluate(`(async () => {
      const field = ${input}.parentElement;
      await Promise.all(field.getAnimations().map(animation => animation.finished));
      const style = getComputedStyle(field);
      const color = style.borderColor;
      const { width, height } = field.getBoundingClientRect();
      const borders = ['top', 'right', 'bottom', 'left'].map(side => style.getPropertyValue('border-' + side + '-width'));
      const paintsOutline = parseFloat(style.outlineWidth) > 0 && !['none', 'hidden'].includes(style.outlineStyle) && !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.outlineColor);
      return { color, chrome: { width, height, borders, radius: style.borderRadius, fill: style.backgroundColor, shadow: style.boxShadow, outline: paintsOutline ? style.outline : 'none' } };
    })()`)
    const moveAway = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
    const point = await evaluate(`(() => {
      const input = ${input};
      input.blur();
      input.scrollIntoView({ block: 'center', behavior: 'instant' });
      const bounds = input.getBoundingClientRect();
      return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    })()`)
    await moveAway()
    const idle = await state()
    assert.deepEqual(idle.chrome.borders, Array(4).fill(await frameWidth()))
    assert.equal(idle.chrome.radius, radius)
    assert.notEqual(idle.color, 'rgba(0, 0, 0, 0)', 'the frame is visible at rest')
    const dark = await evaluate("document.documentElement.classList.contains('dark')")
    assert.equal(idle.chrome.fill, dark ? 'rgb(35, 35, 36)' : 'rgb(255, 255, 255)', 'fields use the first opaque layer')
    assert.equal(idle.color, dark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.16)', 'the field has one level-four stroke')
    assert.equal(idle.chrome.shadow, 'none', 'an ordinary field is not an elevated card')
    assert.equal(idle.chrome.outline, 'none')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await waitFor(`${input}.parentElement.matches(':hover')`, 'pointer enters the field')
    assert.deepEqual(await state(), idle, 'hover leaves the field border and geometry unchanged')
    await evaluate(`${input}.focus({ preventScroll: true })`)
    assert.ok(await evaluate(`document.activeElement === ${input}`))
    const focused = await state()
    if (focusHighlight) {
      assert.notEqual(focused.color, idle.color, 'focus highlights the field border')
    } else {
      assert.equal(focused.color, idle.color, 'a read-only field never highlights its border on focus')
    }
    assert.deepEqual(focused.chrome, idle.chrome, 'focus preserves geometry, fill and shadow')
    await moveAway()
    assert.deepEqual(await state(), focused, 'the highlight follows focus when the pointer leaves')
    await evaluate(`${input}.blur()`)
    assert.deepEqual(await state(), idle, 'blur restores the resting frame')
  }
  for (let i = 0; i < 200; i++) {
    if (await evaluate(`!!window.fixtureReady && !!document.querySelector('[role=tablist]')`)) break
    await pause(50)
  }
  if (!(await evaluate(`!!document.querySelector('[role=tablist]')`))) {
    console.log('MOUNT FAIL exceptions:', JSON.stringify(exceptions).slice(0, 700))
    console.log('MOUNT FAIL vite:', await evaluate(`(()=>{const o=document.querySelector('vite-error-overlay');return o?(o.shadowRoot?.textContent||'').slice(0,400):'none'})()`))
  }
  assert.ok(await evaluate(`!!document.querySelector('[role=tablist]')`), 'fixture mounted')

  const activePanel = `[...document.querySelectorAll('[data-settings-scrollport]')].find(panel => !panel.closest('[hidden]'))`
  // Inspect the resting layout (offsetWidth ignores the menu entrance scale).
  // In particular the longest label must fit when it also carries the check.
  const checkChoices = async (key, cycle = false) => {
    const facts = await evaluate(`(async () => {
      const button = ${activePanel}.querySelector('button[aria-haspopup=listbox][aria-label="' + window.t('${key}') + '"]')
      const list = document.getElementById(button.getAttribute('aria-controls'))
      const rows = [...list.querySelectorAll('[role=option]')]
      const original = rows.find(row => row.ariaSelected === 'true')
      const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const width = button.offsetWidth
      const problems = []
      const check = (node) => {
        const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()
        const range = document.createRange()
        range.selectNodeContents(text)
        const label = text.parentElement
        const icon = node.querySelector('svg')
        if (range.getClientRects().length !== 1 || label.scrollWidth > label.clientWidth + 1 ||
            node.scrollWidth > node.clientWidth + 1 || (icon && label.getBoundingClientRect().right > icon.getBoundingClientRect().left + 1))
          problems.push(node.textContent)
      }
      button.scrollIntoView({block:'center',behavior:'instant'})
      for (const next of ${cycle} ? [...rows.filter(row => row !== original), original] : [original]) {
        button.click()
        await frame()
        if (!width || list.offsetWidth !== width || list.ariaHidden !== 'false') problems.push([width, list.offsetWidth])
        rows.forEach(check)
        next.click()
        await frame()
        check(button)
        check(next)
        if (button.offsetWidth !== width || button.textContent !== next.textContent || next.ariaSelected !== 'true')
          problems.push([button.textContent, button.offsetWidth, next.textContent, width])
      }
      return {width, problems}
    })()`)
    assert.deepEqual(facts.problems, [], key + ' keeps both widths and shows each label on one line beside its icon')
    return facts.width
  }
  const presetTrigger = `${activePanel}.querySelector('button[aria-haspopup="listbox"][aria-label="' + window.en['settings.toolPreset'] + '"]')`
  const checkPendingGeneral = async (preset, referenceLargeFiles, waitSeconds) => {
    await waitFor(`!!document.querySelector('[role=tablist]') && !!${presetTrigger}`, 'General mounted before appInfo resolves')
    assert.ok(await evaluate(`${presetTrigger}.innerText === window.en['settings.toolPreset.${preset}'] &&
      ${activePanel}.innerText.includes(window.en['settings.toolPreset.${preset}Desc'])`),
      `show the ${preset} selection and description while the settings read is pending`)
    const settings = await evaluate(`(() => {
      const panel = ${activePanel}
      const selected = key => [...panel.querySelectorAll('[role=radio][aria-checked=true]')]
        .some(radio => radio.closest('label').textContent.trim() === window.en[key])
      const checked = key => panel.querySelector('[role=checkbox][aria-label="' + window.en[key] + '"]')?.getAttribute('aria-checked')
      const seconds = key => panel.querySelector('input[aria-label="' + window.en[key] + '"]')?.value
      return {
        newSession: selected('settings.startupNew'), autoNameSessions: checked('settings.autoNameSessions'),
        composerPredictions: checked('settings.composerPredictions'), referenceLargeFiles: checked('settings.referenceLargeFiles'),
        allowMidRunChanges: checked('settings.allowMidRunChanges'), wait: window.waitValue(),
        ask: seconds('askUser.timeoutSeconds'), response: seconds('settings.responseTimeoutSeconds'),
        readOnly: selected('sandbox.readOnly'),
        sandboxReady: panel.querySelector('[data-sandbox-status]')?.textContent === window.en['sandbox.status.ready'].replace('{backend}', 'seatbelt'),
        debug: checked('debug.settingsEnable'), officePreview: checked('settings.officePreview'), checkpoints: checked('rewind.setting'),
        paths: [...panel.querySelectorAll('[data-storage-path]')].map(el => el.textContent),
        version: panel.textContent.includes(window.en['settings.version'].replace('{version}', '9.9.9'))
      }
    })()`)
    assert.deepEqual(settings, {
      newSession: true, autoNameSessions: 'false', composerPredictions: 'true', referenceLargeFiles: String(referenceLargeFiles),
      allowMidRunChanges: 'true', wait: waitSeconds, ask: '75', response: '135', readOnly: true, sandboxReady: true,
      debug: 'true', officePreview: 'true', checkpoints: 'false', paths: Object.values(agentStoragePaths), version: true
    }, `General shows saved values, not defaults or drafts, before the ${preset} refresh resolves`)
    await evaluate('window.releaseAppInfo()')
    await waitFor(`!${presetTrigger}.disabled`, 'tool selection enabled after settings load')
  }
  await checkPendingGeneral('remote', false, '8.5')

  // 1. Opening Settings mounts only the active section and fires no section
  //    data reads: General populated, the rest empty.
  await pause(500)
  let panels = await evaluate('window.panels()')
  assert.equal(panels.length, await evaluate('document.querySelectorAll("[role=tab]").length'), 'all registered section panels exist in the DOM')
  assert.equal(panels.filter((p) => !p.hidden).length, 1, 'exactly one panel is active')
  assert.ok(panels[0].inputs >= 2, 'General (first section) is the mounted one')
  assert.ok(panels.slice(1).every((p) => p.content === 0), 'unvisited panels render no section content (header scaffold only)')
  assert.equal(await evaluate('window.callsOf("toolsCatalog")'), 0, 'no catalog read on open')
  assert.equal(await evaluate('window.callsOf("subagentProfiles")'), 0, 'no subagent profile read on open')
  assert.equal(await evaluate('window.callsOf("memoryList")'), 0, 'no memory read on open')
  assert.equal(await evaluate('window.callsOf("memoryFileLocation")'), 0, 'no memory path read on open')
  assert.equal(await evaluate('window.callsOf("usageStats")'), 1, 'one cached snapshot read at shell startup, not a Settings read')
  const groupLayout = await evaluate(`(() => {
    const group = ${activePanel}.querySelector('section')
    const heading = group.querySelector('h3').getBoundingClientRect()
    const rows = [...group.querySelectorAll('[data-settings-row]')]
    const list = rows[0].parentElement
    const edges = el => {
      const style = getComputedStyle(el)
      return [style.borderLeftWidth, style.borderRightWidth, style.borderBottomWidth].every(width => parseFloat(width) === 0)
    }
    return {
      flush: rows.every(row => Math.abs(row.firstElementChild.getBoundingClientRect().left - heading.left) < 1),
      open: [group, list, ...rows].every(edges),
      divided: rows.length > 1 && rows.every(row => parseFloat(getComputedStyle(row).borderTopWidth) > 0)
    }
  })()`)
  assert.deepEqual(groupLayout, { flush: true, open: true, divided: true },
    'General rows align with the group heading and have only horizontal separators')
  if (process.env.PI_SETTINGS_SCREENSHOT_DIR) {
    const dir = process.env.PI_SETTINGS_SCREENSHOT_DIR
    await mkdir(dir, { recursive: true })
    await evaluate('window.changeLocale("zh-CN")')
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.classList.toggle('dark', ${theme === 'dark'})`)
      await pause(250)
      const shot = await send('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(dir, `general-${theme}.png`), Buffer.from(shot.data, 'base64'))
    }
    await evaluate('document.documentElement.classList.remove("dark"); window.changeLocale("en")')
    await pause(150)
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false })
  await evaluate('window.scaleInterface(true); new Promise(requestAnimationFrame)')
  const storageRows = await evaluate(`(() => {
    const group = [...document.querySelectorAll('section')].find(section =>
      section.querySelector('h3')?.textContent === window.en['settings.storage']);
    return ['settings.openCredentialsFile', 'settings.openSessionsFolder'].map(key => {
      const button = [...group.querySelectorAll('button')].find(item => item.textContent.trim() === window.en[key]);
      const row = button.parentElement.parentElement;
      const description = row.firstElementChild;
      const path = description.querySelector('[data-storage-path]');
      const rowBounds = row.getBoundingClientRect(), textBounds = description.getBoundingClientRect();
      const buttonBounds = button.getBoundingClientRect();
      button.click();
      return {
        path: path.textContent,
        // The path is part of a sentence, so it keeps the description's UI font
        // instead of the monospace a <code> row would bring.
        uiFont: getComputedStyle(path).fontFamily === getComputedStyle(description).fontFamily,
        fits: textBounds.right < buttonBounds.left && buttonBounds.right <= rowBounds.right
          && path.scrollWidth <= path.clientWidth + 1
      };
    });
  })()`)
  assert.deepEqual(storageRows, Object.values(agentStoragePaths).map(path => ({ path, uiFont: true, fits: true })),
    'storage paths keep the UI font and fit the smallest window at maximum UI text size')
  assert.deepEqual(await evaluate('window.openedPaths'), Object.values(agentStoragePaths), 'each action opens its own configured path')
  await evaluate('window.scaleInterface(false)')
  await send('Emulation.clearDeviceMetricsOverride')
  // Let Chromium paint the restored viewport before measuring the hover target.
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  // A worker push may overtake the startup cache reply. Render the newer one
  // on first visit even if the older reply subsequently arrives.
  await evaluate('window.pushUsage(72); window.resolveUsageBootstrap()')
  assert.equal(await evaluate('window.callsOf("providers")'), 0, 'no providers read on open')
  const waitInput = `document.querySelector('input[aria-label="${WAIT_LABEL}"]')`
  await checkFieldBorder(waitInput, '12px')
  await evaluate(`window.openTab('Memory')`)
  await waitFor(`window.callsOf('memoryList') === 1 && window.callsOf('memoryFileLocation') === 1 && !!document.querySelector('[data-memory-settings] code')`, 'Memory reads the library and its path on first activation')
  await evaluate(`window.openTab('General')`)

  // Automatic naming persists through its own bridge and retains the last value after a failed save.
  const namingCheckbox = `document.querySelector('[role="checkbox"][aria-label="' + window.en['settings.autoNameSessions'] + '"]')`
  assert.equal(await evaluate(`${namingCheckbox}.getAttribute('aria-checked')`), 'false')
  await evaluate(`${namingCheckbox}.click()`)
  await waitFor(`${namingCheckbox}.getAttribute('aria-checked') === 'true' && !${namingCheckbox}.disabled`, 'automatic naming is enabled')
  assert.equal(await evaluate('window.callsOf("setAutoNameSessions")'), 1)
  await evaluate(`window.autoNameFailure = true; ${namingCheckbox}.click()`)
  await waitFor(`document.body.textContent.includes(window.en['settings.autoNameSessionsFailed'])`, 'a failed naming preference save is localized')
  assert.equal(await evaluate(`${namingCheckbox}.getAttribute('aria-checked')`), 'true')
  await evaluate(`window.autoNameFailure = false; ${namingCheckbox}.click()`)
  await waitFor(`${namingCheckbox}.getAttribute('aria-checked') === 'false' && !${namingCheckbox}.disabled`, 'automatic naming is disabled on retry')

  // General owns the attachment preference and all four new-chat presets.
  // Scope queries to the active panel: inactive sections stay mounted.
  const fileToggle = `${activePanel}.querySelector('[role="checkbox"][aria-label="' + window.en['settings.referenceLargeFiles'] + '"]')`
  const checkGeneralRows = async (preset) => {
    const rows = await evaluate(`(() => {
      const naming = ${namingCheckbox}
      const session = naming.closest('section')
      const right = naming.getBoundingClientRect().right
      const checkRow = (control, key, hint) => {
        const title = [...session.querySelectorAll('p')].find(el => el.innerText === window.en[key])
        const description = title?.nextElementSibling
        const box = control.getBoundingClientRect()
        return control.closest('section') === session && control.checkVisibility() && Math.abs(box.right - right) < 1 &&
          [title, description].every(el => el?.checkVisibility() && el.getBoundingClientRect().right < box.left) &&
          description.innerText.includes(window.en[hint])
      }
      const trigger = ${presetTrigger}
      return {
        attachment: checkRow(${fileToggle}, 'settings.referenceLargeFiles', 'settings.referenceLargeFilesDesc'),
        preset: checkRow(trigger, 'settings.toolPreset', 'settings.toolPreset.${preset}Desc'),
        selected: trigger.innerText === window.en['settings.toolPreset.${preset}']
      }
    })()`)
    assert.deepEqual(rows, { attachment: true, preset: true, selected: true },
      'Session rows show the title and current description on the left and controls aligned on the right')
  }
  const chooseCoding = async (fail) => {
    await evaluate(`window.presetFailure = ${fail}; ${presetTrigger}.click()`)
    const list = `document.getElementById(${presetTrigger}.getAttribute('aria-controls'))`
    await waitFor(`${list}?.getAttribute('aria-hidden') === 'false' && ${list}.querySelectorAll('[role=option]').length === 4`, 'open the tools dropdown')
    const options = `[...${list}.querySelectorAll('[role=option]')]`
    assert.deepEqual(await evaluate(`${options}.map(el => el.innerText)`),
      await evaluate(`['general', 'coding', 'remote', 'browser'].map(name => window.en['settings.toolPreset.' + name])`))
    await evaluate(`${options}.find(el => el.innerText === window.en['settings.toolPreset.coding']).click()`)
    await waitFor(`${presetTrigger}.getAttribute('aria-expanded') === 'false'`, 'close the tools dropdown after selection')
  }
  await checkGeneralRows('remote')
  await chooseCoding(true)
  await waitFor(`document.body.innerText.includes(window.en['settings.toolPresetFailed'])`, 'tool selection failure')
  await checkGeneralRows('remote')
  await chooseCoding(false)
  await waitFor(`window.callsOf('setNewChatToolPreset') === 1 &&
    !document.body.innerText.includes(window.en['settings.toolPresetFailed'])`, 'new chat selection persists after retry')
  await checkGeneralRows('coding')

  const historyToggle = `${activePanel}.querySelector('[role="checkbox"][aria-label="' + window.en['settings.historyEvidence'] + '"]')`
  assert.equal(await evaluate(`${historyToggle}.getAttribute('aria-checked')`), 'false')
  await evaluate(`${historyToggle}.click()`)
  await waitFor(`${historyToggle}.getAttribute('aria-checked') === 'true' && window.callsOf('setHistoryEvidence') === 1`, 'history recovery opts in')
  const historyMode = `${activePanel}.querySelector('[aria-label="' + window.en['settings.historyMode'] + '"]')`
  const modes = `document.getElementById(${historyMode}.getAttribute('aria-controls'))`
  await evaluate(`${historyMode}.click()`)
  await waitFor(`${modes}?.querySelectorAll('[role=option]').length === 3`, 'three recovery modes')
  await evaluate(`[...${modes}.querySelectorAll('[role=option]')].find(el => el.innerText === window.en['settings.historyMode.auto']).click()`)
  await waitFor(`${historyMode}.innerText === window.en['settings.historyMode.auto'] && window.callsOf('setHistoryMode') === 1`, 'switch to automatic only')
  await evaluate(`${historyToggle}.click()`)
  await waitFor(`!${historyMode}`, 'hide mode when disabled')
  await evaluate(`${historyToggle}.click()`)
  await waitFor(`${historyMode}?.innerText === window.en['settings.historyMode.auto']`, 'remember choice across toggles')
  await waitFor(`${fileToggle}?.getAttribute("aria-checked") === 'false'`, 'large file references start disabled')
  await evaluate(`window.referenceFailure=true; ${fileToggle}.click()`)
  await waitFor(`document.body.innerText.includes(window.en['settings.referenceLargeFilesFailed'])`, 'attachment errors appear next to the setting')
  assert.equal(await evaluate(`${fileToggle}.getAttribute("aria-checked")`), 'false')
  await evaluate(`window.referenceFailure=false; ${fileToggle}.click()`)
  await waitFor(`${fileToggle}.getAttribute("aria-checked") === 'true' && window.callsOf('setReferenceLargeFiles') === 1 &&
    !document.body.innerText.includes(window.en['settings.referenceLargeFilesFailed'])`, 'saving after a failure clears the error')

  // Blur auto-saves without a Save button; closing discards an unsaved draft,
  // but not the last successful save.
  assert.equal(await evaluate(`[...${waitInput}.closest('section').querySelectorAll('button')].some(button => button.textContent.trim() === 'Save')`), false, 'the timeout row has no Save button')
  await evaluate(`${waitInput}.focus(); window.typeWait('18.5'); ${waitInput}.blur()`)
  await waitFor(`window.callsOf('setBashMaxWaitMs') === 1 && !${waitInput}.disabled && window.waitValue() === '18.5'`, 'blurring saves the wait threshold')
  await evaluate(`window.typeWait('23.5')`)
  await waitFor(`window.waitValue() === '23.5'`, 'a new unblurred wait draft differs from the saved threshold')
  await evaluate('window.showSettings(false)')
  await waitFor(`!document.querySelector('[role=tablist]')`, 'Settings exits and unmounts General')
  await evaluate('window.holdAppInfo(); window.showSettings(true)')
  await checkPendingGeneral('coding', true, '18.5')
  assert.equal(await evaluate('window.callsOf("setBashMaxWaitMs")'), 1, 'closing does not save the new draft')

  // 2. A draft held in General survives tab round trips: the deactivated
  //    panel keeps its React state instead of remounting from props.
  assert.equal(await evaluate(`window.typeWait('12.5')`), '12.5', 'the wait field accepts a typed draft')
  await evaluate(`window.openTab(window.en['settings.appearance'])`)
  await evaluate('window.scaleInterface(true)')
  await checkChoices('settings.accent')
  await checkChoices('settings.fontSmoothing', true)
  await checkChoices('settings.codeThemeDark')
  await evaluate('window.scaleInterface(false)')
  const diffRadio = (key) => `[...document.querySelectorAll('[role=radio]')].find(r=>r.closest('label').textContent.trim()===window.en[${JSON.stringify(key)}])`
  assert.equal(await evaluate(`${diffRadio('settings.diffStyleDetailed')}.getAttribute('aria-checked')`), 'true', 'new profiles use the detailed diff')
  await evaluate(`${diffRadio('settings.diffStyleSimple')}.click()`)
  await waitFor(`${diffRadio('settings.diffStyleSimple')}.getAttribute('aria-checked')==='true' && localStorage.getItem('pi-app:diff-style')==='simple'`, 'simplified diff preference persists')
  await evaluate(`${diffRadio('settings.diffStyleDetailed')}.click()`)
  await waitFor(`localStorage.getItem('pi-app:diff-style')==='detailed'`, 'detailed diff preference persists')

  const mermaidRadio = (view) => `(() => {
    const group = [...document.querySelectorAll('[role=radiogroup]')].find(g => g.getAttribute('aria-label') === window.en['settings.mermaidDefaultView'])
    return [...(group?.querySelectorAll('[role=radio]') ?? [])].find(r => r.closest('label').textContent.trim() === window.en[${JSON.stringify(`mermaid.${view}`)}])
  })()`
  await waitFor(`${mermaidRadio('preview')}?.getAttribute('aria-checked')==='true'`, 'new profiles use Mermaid preview')
  await evaluate(`${mermaidRadio('source')}.click()`)
  await waitFor(`${mermaidRadio('source')}.getAttribute('aria-checked')==='true' && localStorage.getItem('pi-app:mermaid-default-view')==='source'`, 'Mermaid source preference persists')
  await evaluate(`${mermaidRadio('preview')}.click()`)
  await waitFor(`${mermaidRadio('preview')}.getAttribute('aria-checked')==='true' && localStorage.getItem('pi-app:mermaid-default-view')==='preview'`, 'Mermaid preview preference persists')

  // 3. The new Notifications page owns both native alerts and sounds; General
  //    stays mounted but no longer carries those controls.
  await evaluate(`window.openTab('Notifications')`)
  panels = await evaluate('window.panels()')
  assert.ok(panels.some(panel => panel.label === 'Notifications' && !panel.hidden && panel.content > 0), 'Notifications is a real lazily mounted section')
  assert.ok(panels[0].hidden && panels[0].inputs >= 2, 'General stays mounted while hidden')
  assert.equal(await evaluate('window.waitValue()'), '12.5', 'opening Notifications preserves the General draft')

  assert.ok(await evaluate(`(() => {
    const rows = [...${activePanel}.querySelectorAll('[data-settings-row]')]
    const hasRule = el => parseFloat(getComputedStyle(el).borderTopWidth) > 0
    return rows.length > 1 && !hasRule(rows[0].parentElement) && !hasRule(rows[0]) && rows.slice(1).every(hasRule)
  })()`), 'untitled settings start without a rule and keep dividers between options')

  // 4. Visiting Tools mounts it once and fetches the catalog once.
  await evaluate(`window.openTab('Tools')`)
  panels = await evaluate('window.panels()')
  assert.equal(panels.filter((p) => !p.hidden).length, 1)
  assert.ok(panels.find(panel => panel.label === 'Tools').tools >= 2, 'Tools renders its list once visited')
  assert.ok(panels[0].hidden && panels[0].inputs >= 2, 'General stays mounted while hidden')
  assert.equal(await evaluate('window.callsOf("toolsCatalog")'), 1, 'catalog fetched on first visit')
  assert.equal(await evaluate('window.waitValue()'), '12.5', 'the hidden General draft is intact')

  // 5. Visiting Subagents mounts it once and fetches the profile list once;
  //    its catalog refresh rides the SAME catalog read Tools started.
  await evaluate(`window.openTab('Subagents')`)
  panels = await evaluate('window.panels()')
  const subagentsPanel = panels.find(panel => panel.label === 'Subagents')
  assert.ok(!subagentsPanel.hidden, 'Subagents is the active panel')
  assert.ok(subagentsPanel.inputs >= 1, 'Subagents renders its concurrency field (the toggle is a checkbox button)')
  assert.ok(subagentsPanel.content > 0, 'Subagents renders its profile list once visited')
  assert.equal(await evaluate('window.callsOf("subagentProfiles")'), 1, 'profiles fetched on first visit')
  assert.equal(await evaluate('window.callsOf("toolsCatalog")'), 2, 'Subagents shares the catalog: its first visit refreshes it once, like Skills')
  assert.ok(panels[0].hidden && panels[0].inputs >= 2, 'General stays mounted while hidden')
  assert.equal(await evaluate('window.waitValue()'), '12.5', 'the hidden General draft is intact')

  // 6. Visiting Usage must not refire Tools' or Subagents' mount effects —
  //    the deactivated panels' subtrees are kept, not torn down.
  const requests = `document.querySelector('[data-usage-stat="' + window.en['settings.usage.requests'] + '"]')`
  assert.equal(await evaluate(`window.tab('Usage').click(); new Promise(resolve => requestAnimationFrame(() => resolve(!!${requests})))`), true,
    'the first Usage frame already contains the cached charts')
  await waitFor(`${requests}?.textContent.includes('72')`, 'a late startup reply cannot revert the pushed snapshot')
  panels = await evaluate('window.panels()')
  assert.ok(!panels.find(panel => panel.label === 'Usage').hidden, 'Usage is the active panel')
  assert.equal(await evaluate('window.callsOf("usageStats")'), 1, 'opening Usage performs no IPC read')
  await evaluate('window.pushUsage(84)')
  await waitFor(`${requests}?.textContent.includes('84')`, 'an open Usage view updates from background snapshots')
  await evaluate(`window.openTab('General'); window.pushUsage(96); window.tab('Usage').click()`)
  await waitFor(`${requests}?.textContent.includes('96')`, 'returning to Usage uses the snapshot pushed while hidden')
  assert.equal(await evaluate('window.callsOf("usageStats")'), 1, 'revisits and received updates never request a refresh')
  assert.equal(await evaluate('window.callsOf("toolsCatalog")'), 2, 'a hidden Tools/Subagents panel does not refetch the catalog')
  assert.equal(await evaluate('window.callsOf("subagentProfiles")'), 1, 'a hidden Subagents panel does not refetch profiles')
  assert.ok(panels.find(panel => panel.label === 'Tools').tools >= 2, 'the hidden Tools list is still mounted')

  const groupWidth = await checkChoices('settings.usage.groupBy', true)
  await evaluate('window.scaleInterface(true)')
  for (const locale of ['zh-CN', 'zh-TW', 'en']) {
    await evaluate(`window.changeLocale('${locale}')`)
    await waitFor(`document.documentElement.lang === '${locale}'`, 'apply the menu language')
    const width = await checkChoices('settings.usage.groupBy', true)
    if (locale === 'en') assert.ok(width > groupWidth, 'the fixed selection width follows larger interface text')
    await checkChoices('settings.usage.range', true)
  }
  await evaluate('window.scaleInterface(false)')

  // 6b. At narrow window widths the panel reflows instead of keeping a
  //     min-content width: the settings column used to stay ~1072px wide (the
  //     `max-w-5xl` content plus its gutters) and spill past the window, which
  //     cut the usage cards and the calendar off at the right edge. The five
  //     record columns also stay exactly equal as the window resizes.
  // This fixture mounts the page inside the content area, after the permanent navigation.
  for (const width of [900, 560]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false })
    await pause(400)
    const usageLayout = await evaluate(`(()=>{
      const port=[...document.querySelectorAll('[data-settings-scrollport]')].find(el=>el.offsetParent!==null);
      const card=port.querySelector('table').closest('section');
      const columns=[...port.querySelectorAll('table tbody tr:first-child td')].map(td=>Math.round(td.getBoundingClientRect().width));
      const cells = [...port.querySelectorAll('table tbody tr:first-child td')];
      return {fit: [cells[0],cells[4]].every(cell=>cell.scrollWidth<=cell.clientWidth), viewport:innerWidth, portRight:Math.round(port.getBoundingClientRect().right), portWidth:port.clientWidth, contentWidth:port.scrollWidth, cardRight:Math.round(card.getBoundingClientRect().right), columns};
    })()`)
    assert.ok(usageLayout.portRight <= usageLayout.viewport, 'the narrow panel reflows inside the window instead of spilling past it: ' + JSON.stringify(usageLayout))
    assert.ok(usageLayout.contentWidth <= usageLayout.portWidth, 'and scrolls vertically only: ' + JSON.stringify(usageLayout))
    assert.ok(usageLayout.cardRight <= usageLayout.viewport, 'the records card stays inside the window: ' + JSON.stringify(usageLayout))
    assert.equal(usageLayout.columns.length, 5, 'the turns table carries date, provider, model, tokens and cost: ' + JSON.stringify(usageLayout))
    assert.equal(new Set(usageLayout.columns).size, 1, 'and all five columns are equally wide: ' + JSON.stringify(usageLayout))
    assert.ok(usageLayout.fit, 'date and cost fit their cells at narrow widths')
  }
  await send('Emulation.clearDeviceMetricsOverride')
  await pause(300)

  // 7. Returning to Tools reuses the mounted panel; the General draft still
  //    survives the second round trip.
  await evaluate(`window.openTab('Tools')`)
  assert.equal(await evaluate('window.callsOf("toolsCatalog")'), 2, 'returning to Tools refetches nothing')
  await evaluate(`window.openTab('General')`)
  assert.equal(await evaluate('window.waitValue()'), '12.5', 'the General draft survives the full round trip')
  await checkGeneralRows('coding')
  assert.equal(await evaluate(`${fileToggle}.getAttribute('aria-checked')`), 'true', 'the attachment preference survives tab changes')

  // 8. Never-visited sections stay empty and silent through all of it.
  assert.equal(await evaluate('window.callsOf("providers")'), 0, 'Providers never mounted, never read')
  assert.equal(await evaluate('window.callsOf("appendPrompt")'), 0, 'Prompt never mounted, never read')
  assert.equal(await evaluate('window.callsOf("builtInSystemPrompt")'), 0, 'the built-in prompt is lazy too')
  assert.equal(await evaluate('window.callsOf("setBrowserAgentTools")'), 0, 'Browser never mounted, never toggled')
  assert.equal(await evaluate('window.callsOf("browserClearData")'), 0, 'Browser never mounted, never cleared')

  await evaluate(`window.openTab('Browser')`)
  await checkChoices('settings.browserImportProfiles', true)
  await evaluate('window.changeLocale("zh-CN")')
  await waitFor('document.documentElement.lang === "zh-CN"', 'show the shorter browser labels')
  assert.equal(await checkChoices('settings.browserSearchEngine'), await checkChoices('settings.browserOpenLinks'),
    'short browser preferences share a common width')
  await evaluate('window.changeLocale("en")')
  await waitFor('document.documentElement.lang === "en"', 'restore the English browser labels')
  await evaluate('window.scaleInterface(true)')
  await checkChoices('settings.browserOpenLinks', true)
  await evaluate('window.scaleInterface(false)')

  await evaluate(`window.openTab('Prompt')`)
  const builtInPrompt = `document.querySelector('textarea[aria-label="' + window.en['settings.promptBuiltIn'] + '"]')`
  const appendPrompt = `document.querySelector('textarea[aria-label="' + window.en['settings.prompt'] + '"]')`
  await waitFor(`${builtInPrompt}?.value === window.promptFixture.builtIn`, 'the built-in prompt displays the received text')
  assert.ok(await evaluate(`!${fileToggle} && !${presetTrigger} &&
    !${activePanel}.innerText.includes(window.en['settings.referenceLargeFiles']) &&
    !${activePanel}.innerText.includes(window.en['settings.toolPreset'])`), 'Prompt no longer displays attachment or tool preset settings')
  assert.equal(await evaluate(`${builtInPrompt}.readOnly`), true, 'the built-in prompt is read-only')
  assert.equal(await evaluate(`${appendPrompt}.readOnly`), false, 'the global append prompt is editable')
  assert.equal(await evaluate(`${appendPrompt}.value`), await evaluate('window.promptFixture.append'))
  assert(await evaluate(`Boolean(${builtInPrompt}.compareDocumentPosition(${appendPrompt}) & Node.DOCUMENT_POSITION_FOLLOWING)`), 'the built-in preview precedes the append editor')
  await checkFieldBorder(builtInPrompt, '16px', false)
  await checkFieldBorder(appendPrompt, '16px')
  await evaluate(`${builtInPrompt}.focus()`)
  await send('Input.insertText', { text: 'An attempted edit.' })
  assert.equal(await evaluate(`${builtInPrompt}.value`), await evaluate('window.promptFixture.builtIn'), 'typing cannot change the built-in text')

  // The last section remains reachable by mouse when the settings rail is taller than the window.
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false })
  const tabCenter = label => `(() => {
    const box = window.tab(${JSON.stringify(label)}).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...await evaluate(tabCenter('General')), deltaX: 0, deltaY: 900 })
  await waitFor(`(() => {
    const { x, y } = ${tabCenter('Resources')};
    return window.tab('Resources').contains(document.elementFromPoint(x, y));
  })()`, 'the last settings tab becomes visible after scrolling the rail')
  const lastTabCenter = await evaluate(tabCenter('Resources'))
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...lastTabCenter, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...lastTabCenter, button: 'left', clickCount: 1 })
  await waitFor('window.tab("Resources").getAttribute("aria-selected") === "true"', 'the final tab opens from a short window')
  await send('Emulation.clearDeviceMetricsOverride')
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
  await pause(350)
  await evaluate('window.changeLocale("zh-CN")')
  await pause(100)

  // The OpenAI OAuth action introduced by the SDK names ChatGPT explicitly
  // in both locales and keeps the existing provider login IPC contract.
  // Unconfigured providers are selected from the toolbar's
  // provider chooser opens their detail sub-page instead.
  await evaluate(`window.openTab(window.zh['settings.providers'])`)
  assert.equal(await evaluate(`document.body.textContent.includes(window.zh['settings.signInWithChatGPT'])`), false, 'unconfigured providers stay out of the list')
  await evaluate(`
    window.pickNewProvider = (name) => {
      const item = [...document.querySelectorAll('[role="listbox"][aria-hidden="false"] [data-provider-option]')].find((el) => el.textContent.includes(name));
      if (!item) throw new Error('provider missing from the chooser: ' + name);
      item.click();
    };
    document.querySelector('button[aria-label="' + window.zh['settings.addProvider'] + '"]').click();
  `)
  await waitFor(`!!document.querySelector('[role="listbox"][aria-hidden="false"] [data-provider-option]')`, 'the provider dropdown opens')
  await evaluate(`window.pickNewProvider('OpenAI')`)
  // The access pane defaults to the API key field; switch to OAuth first.
  await waitFor(`!!document.querySelector('div[aria-label="' + window.zh['settings.signInMethod'] + '"] [role=radio]')`, 'the provider detail sub-page opens with the method switcher')
  await evaluate(`
    const group = document.querySelector('div[aria-label="' + window.zh['settings.signInMethod'] + '"]');
    [...group.querySelectorAll('[role=radio]')].find((el) => el.closest('label')?.textContent.trim() === 'OAuth')?.click();
  `)
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === window.zh['settings.signInWithChatGPT'])`, 'the OAuth pane offers ChatGPT sign-in')
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === window.zh['settings.signInWithChatGPT']).click()`)
  assert.deepEqual(await evaluate('window.lastLogin'), { id: 'openai', kind: 'oauth' })
  await evaluate('window.changeLocale("en")')
  await pause(100)
  assert.equal(await evaluate(`document.body.textContent.includes(window.en['settings.signInWithChatGPT'])`), true)
  await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.backToList'] + '"]').click()`)
  await waitFor(`!!document.querySelector('button[aria-label="' + window.en['settings.viewProvider'].replace('{name}', 'OpenRouter') + '"]')`, 'the provider list reopens')

  // Showing all models removes the last hide-only override. The backend is
  // allowed to return an empty providers map; that must not remove settings.
  await evaluate(`
    window.providerField = key => {
      const scope = document.querySelector('[role=dialog][aria-modal=true]') ?? document.querySelector('[data-provider-settings]');
      const label = [...scope.querySelectorAll('label')].find(label => label.textContent.trim() === window.en[key]);
      return label ? document.getElementById(label.htmlFor) : null;
    };
    window.providerButton = key => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === window.en[key] && !button.closest('[hidden], [inert]') && button.getClientRects().length > 0);
    window.providerDeleteRow = () => [...document.querySelectorAll('p')].find(p => p.textContent === window.en['settings.deleteProvider'])?.parentElement.parentElement;
    window.modelRows = () => [...document.querySelectorAll('[data-provider-model]')];
    window.hiddenModelCount = () => window.modelRows().filter(row => [...row.querySelectorAll('span')].some(span => span.textContent === window.en['settings.modelHidden'])).length;
    window.openProvider = name => document.querySelector('button[aria-label="' + window.en['settings.viewProvider'].replace('{name}', name) + '"]').click();
    window.editProviderField = (key, value) => {
      const input = window.providerField(key);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    window.openProvider('OpenRouter');
  `)
  await waitFor(`!!window.providerField('settings.baseUrl') && !window.providerButton('settings.unhideAllModels').disabled`, 'OpenRouter detail loads its hidden model inventory')
  assert.equal(await evaluate(`['settings.displayName', 'settings.baseUrl', 'settings.apiKeyOptional'].every(key => window.providerField(key) instanceof HTMLInputElement)`), true, 'all provider fields are present before visibility changes')
  assert.equal(await evaluate(`window.providerField('settings.baseUrl').value`), 'https://openrouter.ai/api/v1', 'the inherited URL remains visible')
  assert.equal(await evaluate(`document.body.textContent.includes(window.en['settings.deleteProvider'])`), true, 'a stored override can be removed')
  await evaluate(`
    window.originalProviderFields = ['settings.displayName', 'settings.baseUrl', 'settings.apiKeyOptional'].map(window.providerField);
    window.originalDeleteRow = window.providerDeleteRow();
    window.modelsConfigWriteResult = { providers: {} };
    window.providerButton('settings.unhideAllModels').click();
  `)
  await waitFor(`window.savedModelsConfigs.length === 1 && window.providerButton('settings.unhideAllModels').disabled`, 'show all saves and refreshes model visibility')
  assert.deepEqual(await evaluate('window.savedModelsConfigs[0]'), { providers: { openrouter: { modelOverrides: {} } } }, 'show all removes the hidden flags instead of preserving an empty override')
  assert.deepEqual(await evaluate('window.modelConfig'), { providers: {} }, 'the fixture adopts the sanitized empty config')
  assert.equal(await evaluate(`['settings.displayName', 'settings.baseUrl', 'settings.apiKeyOptional'].every((key, index) => window.providerField(key) === window.originalProviderFields[index])`), true, 'provider fields stay mounted after the final override disappears')
  assert.equal(await evaluate('window.providerDeleteRow() === window.originalDeleteRow'), true, 'clearing the hidden flags keeps the Delete provider row mounted')
  assert.equal(await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.api'] + '"]').textContent.trim()`), 'anthropic-messages', 'the registry API remains displayed')
  assert.equal(await evaluate(`window.providerButton('settings.hideAllModels').disabled`), false, 'the restored models can still be hidden')

  // Editing fields after the empty entry was dropped creates a fresh override.
  await evaluate(`window.editProviderField('settings.baseUrl', 'https://fixture.invalid/v1')`)
  await waitFor('window.savedModelsConfigs.length === 2', 'provider URL edits still save after showing all models')
  assert.equal(await evaluate('window.modelConfig.providers.openrouter.baseUrl'), 'https://fixture.invalid/v1')
  await evaluate(`window.providerButton('settings.hideAllModels').click()`)
  await waitFor(`window.savedModelsConfigs.length === 3 && !window.providerButton('settings.unhideAllModels').disabled`, 'hide all refreshes the model inventory')
  assert.deepEqual(await evaluate('window.modelConfig.providers.openrouter'), {
    baseUrl: 'https://fixture.invalid/v1',
    modelOverrides: { 'fixture/alpha': { hidden: true }, 'fixture/beta': { hidden: true } }
  }, 'visibility changes preserve provider settings')
  await evaluate(`window.providerButton('settings.unhideAllModels').click()`)
  await waitFor(`window.savedModelsConfigs.length === 4 && window.providerButton('settings.unhideAllModels').disabled`, 'show all refreshes the models again')
  assert.equal(await evaluate(`window.providerField('settings.baseUrl').value`), 'https://fixture.invalid/v1', 'a configured URL survives show all')
  assert.deepEqual(await evaluate('window.modelConfig.providers.openrouter.modelOverrides'), {})

  // Restoring the inherited URL also drops the now-empty entry, with the
  // settings still present when returning to this provider's detail page.
  const inventoryReadsBeforeReset = await evaluate('window.callsOf("providerModels")')
  await evaluate(`window.modelsConfigWriteResult = { providers: {} }; window.editProviderField('settings.baseUrl', 'https://openrouter.ai/api/v1')`)
  await waitFor(`window.savedModelsConfigs.length === 5 && window.callsOf('providerModels') > ${inventoryReadsBeforeReset}`, 'resetting the URL saves and refreshes its inherited value')
  assert.equal(await evaluate(`window.providerField('settings.baseUrl').value`), 'https://openrouter.ai/api/v1')

  // Hold backend responses to prove visibility updates on the next frame,
  // then deliver them out of order while the user keeps switching. An old
  // inventory must not bring the Hidden badges back or remount model rows.
  await evaluate(`window.originalModelRows = window.modelRows(); window.deferModelSaves = true`)
  const clickVisibility = async (key, hiddenCount) => {
    await evaluate(`window.providerButton(${JSON.stringify(key)}).click(); new Promise(requestAnimationFrame)`)
    assert.equal(await evaluate('window.hiddenModelCount()'), hiddenCount, 'Hidden badges update before the save responds')
    assert.equal(await evaluate(`window.providerButton('settings.hideAllModels').disabled`), hiddenCount === 2, 'hide-all availability immediately follows the current draft')
    assert.equal(await evaluate(`window.providerButton('settings.unhideAllModels').disabled`), hiddenCount === 0, 'show-all availability immediately follows the current draft')
    assert.equal(await evaluate('window.providerDeleteRow() === window.originalDeleteRow'), true, 'visibility clicks keep the Delete provider row mounted')
  }
  await clickVisibility('settings.hideAllModels', 2)
  await clickVisibility('settings.unhideAllModels', 0)
  await clickVisibility('settings.hideAllModels', 2)
  assert.equal(await evaluate('window.deferredModelSaves.length'), 3, 'rapid visibility changes are all submitted without waiting for older saves')
  await evaluate('window.deferredModelSaves[0](); new Promise(requestAnimationFrame)')
  assert.equal(await evaluate('window.hiddenModelCount()'), 2, 'an older save result cannot overwrite the latest draft')
  await evaluate('window.deferModelInventories = true; window.deferredModelSaves[2]()')
  await waitFor('window.deferredModelInventories.length === 1', 'the latest save starts a delayed inventory refresh')
  await evaluate('window.modelsConfigWriteResult = { providers: {} }')
  await clickVisibility('settings.unhideAllModels', 0)
  await evaluate('window.deferredModelInventories[0](); window.deferredModelSaves[1](); new Promise(requestAnimationFrame)')
  assert.equal(await evaluate('window.hiddenModelCount()'), 0, 'stale hidden inventory and older save results do not flash badges back on')
  await evaluate('window.deferredModelSaves[3]()')
  await waitFor('window.deferredModelInventories.length === 2', 'the final save refreshes the visible inventory')
  await evaluate('window.deferredModelInventories[1](); window.deferModelSaves = false; window.deferModelInventories = false; new Promise(requestAnimationFrame)')
  assert.equal(await evaluate('window.hiddenModelCount()'), 0, 'settling every response preserves the latest visible state')
  assert.equal(await evaluate('window.modelRows().every((row, index) => row === window.originalModelRows[index])'), true, 'visibility changes retain existing model row nodes')
  assert.equal(await evaluate('window.providerDeleteRow() === window.originalDeleteRow'), true, 'the Delete row survives sanitized empty configurations')
  assert.equal(await evaluate('window.providerDeleteRow().querySelector("button").disabled'), false, 'the Delete action remains available when all models are visible')

  await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.backToList'] + '"]').click()`)
  await waitFor(`!!document.querySelector('button[aria-label="' + window.en['settings.viewProvider'].replace('{name}', 'OpenRouter') + '"]')`, 'the provider list reopens')
  await evaluate(`window.openProvider('OpenRouter')`)
  await waitFor(`!!window.providerField('settings.baseUrl')`, 'an unconfigured built-in provider exposes settings on first mount')
  assert.equal(await evaluate(`window.providerField('settings.baseUrl').value`), 'https://openrouter.ai/api/v1')
  assert.equal(await evaluate('!!window.providerDeleteRow()'), true, 'the Delete row stays visible on reentry with all models shown')

  await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.backToList'] + '"]').click()`)
  // Wait for the overview to be fully mounted before opening the dropdown:
  // the toolbar button is always present, and the exiting detail page still
  // carries an API select the next waitFor could latch onto.
  await waitFor(`!!document.querySelector('button[aria-label="' + window.en['settings.viewProvider'].replace('{name}', 'OpenRouter') + '"]')`, 'the provider list reopens')
  await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.addProvider'] + '"]').click()`)
  await waitFor(`!!document.querySelector('[role="listbox"][aria-hidden="false"] [data-provider-option]')`, 'the provider dropdown opens')
  await evaluate(`window.pickNewProvider('OpenAI Codex')`)
  await waitFor(`!!document.querySelector('button[aria-label="' + window.en['settings.api'] + '"]')`, 'OAuth-only provider settings load')
  assert.equal(await evaluate(`document.querySelector('button[aria-label="' + window.en['settings.api'] + '"]').textContent.trim()`), 'openai-codex-responses', 'OAuth-only providers retain their own registry API')
  assert.equal(await evaluate(`window.providerField('settings.apiKeyOptional') === null`), true, 'OAuth-only providers do not gain an API-key field')

  // The new connection flow validates identity, waits for persistence, and retains a failed draft.
  const providerShot = async name => {
    if (!process.env.PI_PROVIDER_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_PROVIDER_SCREENSHOT_DIR, { recursive: true })
    await pause(250)
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(process.env.PI_PROVIDER_SCREENSHOT_DIR, name + '.png'), Buffer.from(shot.data, 'base64'))
  }
  const clickProviderText = async key => {
    await evaluate('window.providerButton(' + JSON.stringify(key) + ').click()')
    await pause(100)
  }
  await evaluate('document.querySelector("[data-provider-detail] button").click()')
  await waitFor('!document.querySelector("[data-provider-detail]")', 'overview returns')
  await waitFor('document.querySelectorAll("[data-default-model-slot]").length === 4', 'all four default model controls appear')
  assert.deepEqual(await evaluate('[...document.querySelectorAll("[data-default-model-slot]")].map(row => ({slot:row.dataset.defaultModelSlot,disabled:row.querySelector("button").disabled}))'), [
    {slot:'main',disabled:false}, {slot:'vision',disabled:false}, {slot:'naming',disabled:false}, {slot:'advisor',disabled:true}
  ], 'main, vision and naming model pickers are active; Advisor is a placeholder')
  // Vision persists through its own IPC pair (covered by the vision-ui check);
  // only the Advisor slot is still a placeholder control here.
  await evaluate('document.querySelector("[data-default-model-slot=advisor] button").click()')
  assert.deepEqual(await evaluate('window.savedDefaultModels'), [], 'placeholder controls never update the effective default')
  await evaluate('document.querySelector("[data-default-model-slot=main] button").click()')
  await waitFor('!!document.querySelector("#default-model-picker-main[aria-hidden=false] [data-model-option]")', 'main session default uses the shared model picker')
  const settingSizes = await evaluate(`(() => {
    const fontSize = element => getComputedStyle(element).fontSize;
    const general = [...document.querySelectorAll('[data-settings-scrollport]')].find(panel => panel.querySelector('h2')?.textContent === window.en['settings.general']);
    const generalLabel = [...general.querySelectorAll('p')].find(label => label.textContent === window.en['settings.startupSession']);
    const providers = document.querySelector('[data-provider-settings]');
    const row = providers.querySelector('[data-default-model-slot=main]');
    return {
      generalTitle: fontSize(general.querySelector('h2')),
      providerTitle: fontSize(providers.querySelector('h2')),
      generalLabel: fontSize(generalLabel),
      providerLabel: fontSize(row.querySelector('p')),
      providerName: fontSize(providers.querySelector('[data-provider-connection] .truncate')),
      trigger: fontSize(row.querySelector('button')),
      option: fontSize(document.querySelector('#default-model-picker-main [data-model-option] span[title]'))
    };
  })()`)
  assert.equal(settingSizes.providerTitle, settingSizes.generalTitle, 'page headings share one type scale')
  assert.deepEqual([settingSizes.providerLabel, settingSizes.providerName, settingSizes.trigger, settingSizes.option],
    Array(4).fill(settingSizes.generalLabel), 'provider names, setting labels and model choices match the General row label size')
  await providerShot('default-model-picker')
  await evaluate(`document.querySelector('#default-model-picker-main [data-model-option="openai/gpt-6.1-sol"]').click()`)
  await waitFor('document.querySelector("[data-default-model-slot=main] button").textContent.includes("GPT-6.1 Sol")', 'the saved main session default is displayed')
  assert.deepEqual(await evaluate('window.savedDefaultModels'), [{providerId:'openai',modelId:'gpt-6.1-sol'}], 'main default selection retains the existing persistence contract')
  assert.equal(await evaluate('document.querySelector("[data-default-model-slot=main] button").getAttribute("aria-expanded")'), 'false', 'default selection closes immediately even for a reasoning model')
  assert.equal(await evaluate('!!document.querySelector("[data-thinking-panel]")'), false, 'default model preferences do not open a thinking submenu')
  await evaluate('document.querySelector("[data-default-model-slot=main] button").click()')
  await waitFor('document.getElementById("default-model-picker-main").getAttribute("aria-hidden") === "false"', 'the shared default picker reopens')
  await evaluate('document.querySelector("#default-model-picker-main [data-model-option]").focus(); window.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true}))')
  await waitFor('document.getElementById("default-model-picker-main").getAttribute("aria-hidden") === "true"', 'Escape closes the shared default picker')

  const namingTrigger = 'document.querySelector("[data-default-model-slot=naming] button")'
  assert.equal(await evaluate(`${namingTrigger}.textContent.trim()`), await evaluate('window.en["settings.sessionNamingModelAuto"]'))
  await evaluate(`${namingTrigger}.click()`)
  await waitFor('!!document.querySelector("#default-model-picker-naming[aria-hidden=false] [data-model-option]")', 'the naming model picker opens')
  await evaluate(`document.querySelector('#default-model-picker-naming [data-model-option="openai/gpt-6.1-sol"]').click()`)
  await waitFor(`${namingTrigger}.textContent.includes('GPT-6.1 Sol') && !${namingTrigger}.disabled`, 'the naming model persists')
  assert.deepEqual(await evaluate('window.namingModelChoice'), { providerId: 'openai', modelId: 'gpt-6.1-sol' })
  assert.equal(await evaluate('window.savedDefaultModels.length'), 1, 'the naming model does not change the main default')
  await evaluate(`window.namingModelFailure = true; ${namingTrigger}.click()`)
  await waitFor('document.getElementById("default-model-picker-naming").getAttribute("aria-hidden") === "false"', 'the naming picker reopens')
  await evaluate(`[...document.querySelectorAll('#default-model-picker-naming [role=option]')].find(row=>row.textContent.trim()===window.en['settings.sessionNamingModelAuto']).click()`)
  await waitFor(`document.body.textContent.includes(window.en['settings.sessionNamingModelFailed']) && !${namingTrigger}.disabled`, 'a failed naming model save is localized')
  assert.equal(await evaluate(`${namingTrigger}.textContent.includes('GPT-6.1 Sol')`), true, 'the saved model survives a rejected clear')
  await evaluate(`window.namingModelFailure = false; ${namingTrigger}.click()`)
  await waitFor('document.getElementById("default-model-picker-naming").getAttribute("aria-hidden") === "false"', 'the naming picker reopens after a failed save')
  await evaluate(`[...document.querySelectorAll('#default-model-picker-naming [role=option]')].find(row=>row.textContent.trim()===window.en['settings.sessionNamingModelAuto']).click()`)
  await waitFor(`${namingTrigger}.textContent.trim()===window.en['settings.sessionNamingModelAuto'] && !${namingTrigger}.disabled`, 'the naming model returns to session inheritance')
  assert.equal(await evaluate('window.namingModelChoice'), null)
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), await evaluate('window.en["settings.mainDefaultModel"]'), 'the default picker restores its trigger focus')
  await providerShot('providers-overview')
  assert.ok(await evaluate(`(() => {
    const search = document.querySelector('[data-provider-settings] input[type=search][aria-label="' + window.en['settings.searchProviders'] + '"]');
    const heading = search.closest('section').querySelector('h3');
    const label = heading.parentElement.getBoundingClientRect(), field = search.getBoundingClientRect();
    return heading.textContent === window.en['settings.providerConnections'] && field.left >= label.right
      && field.top < label.bottom && field.bottom > label.top;
  })()`), 'provider search sits to the right of the connections heading')
  await evaluate(`
    window.connection = id => document.querySelector('[data-provider-connection="' + id + '"]');
    window.deleteAction = name => document.querySelector('button[aria-label="' + window.en['settings.deleteNamedProvider'].replace('{name}', name) + '"]');
    window.dialogButton = key => [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === window.en[key]);
    window.connection('openrouter').querySelector('.truncate').click();
  `)
  assert.ok(await evaluate(`(() => {
    const row = window.connection('openrouter');
    return row && !row.matches('button,[role=button],[tabindex]') && getComputedStyle(row).borderBottomWidth === '0px'
      && row.querySelectorAll('button').length === 2 && !document.querySelector('[data-provider-detail]');
  })()`), 'a provider label is static and borderless with separate edit and delete actions')
  await evaluate(`window.deleteAction('OpenRouter').click()`)
  await waitFor(`window.dialogButton('common.cancel') === document.activeElement`, 'provider deletion focuses Cancel')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('OpenRouter')`), 'the prompt identifies the provider')
  await evaluate(`window.dialogButton('common.cancel').click()`)
  await waitFor('!document.querySelector("[role=dialog]")', 'provider deletion can be cancelled')
  assert.equal(await evaluate(`window.callsOf('deleteProvider')`), 0, 'no provider is deleted before confirmation')
  const addProviderWidth = async () => {
    const size = await evaluate(`(() => {
      const trigger = document.querySelector('button[aria-label="' + window.t('settings.addProvider') + '"]')
      const style = getComputedStyle(trigger)
      const content = [...trigger.children].reduce((sum, child) => sum + child.offsetWidth, 0)
      return { width: trigger.offsetWidth, border: parseFloat(style.borderLeftWidth), fill: style.backgroundColor,
        extra: trigger.offsetWidth - content - parseFloat(style.columnGap) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) }
    })()`)
    assert.ok(!size.border && size.fill === 'rgba(0, 0, 0, 0)' && Math.abs(size.extra) <= 1,
      'the borderless Add Provider trigger fits its label and icons: ' + JSON.stringify(size))
    return size.width
  }
  const englishWidth = await addProviderWidth()
  await evaluate('window.changeLocale("zh-CN")')
  await pause(100)
  assert.notEqual(await addProviderWidth(), englishWidth, 'the action follows its localized text')
  await providerShot('providers-overview-zh-CN')
  await evaluate('window.changeLocale("en")')
  await pause(100)
  await clickProviderText('settings.addProvider')
  await waitFor('!!document.querySelector("[role=listbox][aria-hidden=false] [data-provider-option]")', 'provider dropdown opens')
  assert.ok(await evaluate('document.querySelector("[role=listbox][aria-hidden=false] [data-provider-option]").closest("[role=listbox]").offsetWidth') > englishWidth,
    'the menu has extra room for provider names and authentication methods')
  assert.equal(await evaluate('!!document.querySelector("[role=dialog][aria-modal=true]")'), false, 'adding a provider uses a dropdown without a modal')
  assert.equal(await evaluate('document.body.style.overflow'), '', 'the provider dropdown keeps the settings page scrollable')
  assert.equal(await evaluate('!!document.querySelector("[role=listbox][aria-hidden=false] input")'), false, 'provider dropdown has no search field')
  await providerShot('provider-chooser')
  assert.equal(await evaluate(`(() => {
    const row = document.querySelector('[role=listbox][aria-hidden=false] [data-provider-option]').closest('[role=option]')
    return row.parentElement.parentElement.clientHeight % row.offsetHeight
  })()`), 0, 'provider dropdown shows whole rows')
  await evaluate('window.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true}))')
  await waitFor(`document.querySelector('button[aria-label="' + window.en['settings.addProvider'] + '"]').getAttribute('aria-expanded') === 'false'`, 'Escape closes the provider dropdown')
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), await evaluate('window.en["settings.addProvider"]'), 'closing the provider dropdown restores trigger focus')
  await clickProviderText('settings.addProvider')
  await waitFor('!!document.querySelector("[role=listbox][aria-hidden=false] [data-provider-option]")', 'provider dropdown reopens')
  await clickProviderText('settings.addCustomProvider')
  await waitFor('!!document.querySelector("[data-custom-provider]")', 'custom connection form opens')
  await evaluate("window.editProviderField('settings.providerId', 'openai'); window.editProviderField('settings.baseUrl', 'http://localhost:11434/v1')")
  const writesBeforeDuplicate = await evaluate('window.savedModelsConfigs.length')
  await clickProviderText('settings.providerCreateAndConfigure')
  assert.equal(await evaluate('document.querySelector("[data-custom-provider] [role=alert]").textContent'), await evaluate('window.en["settings.providerIdExists"]'))
  assert.equal(await evaluate('window.savedModelsConfigs.length'), writesBeforeDuplicate, 'a built-in ID cannot be overwritten by custom creation')
  await evaluate("window.editProviderField('settings.providerId', 'fixture-local'); window.editProviderField('settings.displayName', 'Local fixture'); window.modelsConfigSaveFailure = true")
  await clickProviderText('settings.providerCreateAndConfigure')
  await waitFor('!!document.querySelector("[data-custom-provider] [role=alert]")', 'failed creation retains its form')
  assert.equal(await evaluate("window.providerField('settings.providerId').value"), 'fixture-local')
  await providerShot('custom-provider-failed-save')
  await evaluate('window.modelsConfigSaveFailure = false')
  await clickProviderText('settings.providerCreateAndConfigure')
  await waitFor('document.querySelector("[data-provider-detail]")?.dataset.providerDetail === "fixture-local"', 'created connection opens only after saving')
  assert.equal(await evaluate('window.modelConfig.providers["fixture-local"].name'), 'Local fixture')
  const testsBeforeKey = await evaluate('window.callsOf("testModel")')
  await evaluate("window.editProviderField('settings.apiKeyOptional', 'fixture-secret')")
  await waitFor('window.modelConfig.providers["fixture-local"].apiKey === "fixture-secret"', 'key edits autosave')
  assert.equal(await evaluate('window.callsOf("testModel")'), testsBeforeKey, 'saving a key does not send a model request')

  // Model editing uses a separate draft. Copy is a nested, keyboard-dismissable dialog.
  await clickProviderText('settings.addModel')
  await waitFor('!!document.querySelector("[role=dialog]")', 'model editor opens')
  await evaluate("window.editProviderField('settings.modelId', 'fixture-new'); window.editProviderField('settings.modelName', 'Local vision model with a long display name')")
  await providerShot('model-editor')
  const checkFillStatusBelowButtons = async (label) => {
    const geometry = await evaluate(`(() => {
      const status = document.querySelector('[role=dialog] [role=status]');
      const buttons = [...document.querySelectorAll('[role=dialog] button')].filter(b =>
        b.textContent.trim() === window.en['settings.fillFromCatalog'] || b.textContent.trim() === window.en['settings.copyFromModel']);
      if (!status || buttons.length !== 2) return null;
      const s = status.getBoundingClientRect();
      const b0 = buttons[0].getBoundingClientRect();
      const b1 = buttons[1].getBoundingClientRect();
      const text = status.querySelector('span');
      return {
        below: s.top >= Math.max(b0.bottom, b1.bottom) - 0.5,
        gap: s.top - Math.max(b0.bottom, b1.bottom),
        leftAligned: Math.abs(s.left - b0.left) <= 1,
        height: s.height,
        noWrap: text ? getComputedStyle(text).whiteSpace === 'nowrap' : false
      };
    })()`)
    assert.ok(geometry, label + ': status and both action buttons are mounted')
    assert.ok(geometry.below, label + ': status sits on its own row below the buttons: ' + JSON.stringify(geometry))
    assert.ok(geometry.gap >= 4 && geometry.gap <= 12, label + ': compact spacing between buttons and status: ' + JSON.stringify(geometry))
    assert.ok(geometry.leftAligned, label + ': status aligns with the left edge of the buttons: ' + JSON.stringify(geometry))
    assert.ok(geometry.noWrap && geometry.height <= 28, label + ': status stays on one line: ' + JSON.stringify(geometry))
  }
  await clickProviderText('settings.copyFromModel')
  await waitFor('!!document.querySelector("[data-copy-model]")', 'copy sources load')
  assert.equal(await evaluate('document.querySelectorAll("[role=dialog][aria-modal=true]").length'), 1, 'only the child traps focus')
  await providerShot('model-copy')
  await evaluate('window.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape", bubbles:true }))')
  await waitFor('!document.querySelector("[data-copy-model]")', 'Escape dismisses only the copy picker')
  assert.equal(await evaluate("window.providerField('settings.modelId').value"), 'fixture-new', 'nested dismissal keeps the editor draft')
  assert.equal(await evaluate('document.body.style.overflow'), 'hidden', 'parent modal retains its scroll lease')
  await clickProviderText('settings.copyFromModel')
  await waitFor('!!document.querySelector("[data-copy-model]")', 'copy picker reopens')
  await evaluate('document.querySelector("[data-copy-model]").click()')
  await waitFor("window.providerField('settings.contextWindow').value === '128000'", 'copy applies the chosen configuration')
  assert.equal(await evaluate("window.providerField('settings.modelId').value"), 'fixture-new', 'copy retains the destination ID')
  await checkFillStatusBelowButtons('copy status')
  // A catalog fill also writes the thinking ladder the listing publishes.
  const fillsBefore = await evaluate('window.callsOf("catalogPreset")')
  await clickProviderText('settings.fillFromCatalog')
  await waitFor(`window.callsOf("catalogPreset") === ${fillsBefore + 1}`, 'catalog fill asks for the preset')
  await waitFor('!!document.querySelector(\'[role=dialog] [role=status]\')', 'catalog fill reports its result')
  assert.equal(await evaluate("window.providerField('settings.contextWindow').value"), '128000', 'a filled field keeps the copied value')
  await checkFillStatusBelowButtons('catalog fill status')
  // Undo uses error-red text on a matching red tint, and its text never
  // changes colour on hover or press.
  const undoNode = (await send('DOM.querySelector', { nodeId: (await send('DOM.getDocument', { depth: 1 })).root.nodeId, selector: '[role=dialog] [role=status] button' })).nodeId
  assert.ok(undoNode, 'a catalog fill with applied fields offers Undo')
  await send('CSS.enable')
  const readUndo = () => evaluate(`(() => { const s = getComputedStyle(document.querySelector('[role=dialog] [role=status] button')); return { color: s.color, bg: s.backgroundColor } })()`)
  const destructiveRed = await evaluate(`(() => { const p = document.createElement('span'); p.style.color = 'var(--destructive)'; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c })()`)
  const undoRest = await readUndo()
  assert.equal(undoRest.color, destructiveRed, 'Undo text uses the normal error red')
  assert.notEqual(undoRest.bg, 'rgba(0, 0, 0, 0)', 'Undo has a resting background tint')
  await send('CSS.forcePseudoState', { nodeId: undoNode, forcedPseudoClasses: ['hover'] })
  await pause(250)
  const undoHover = await readUndo()
  await send('CSS.forcePseudoState', { nodeId: undoNode, forcedPseudoClasses: ['hover', 'active'] })
  await pause(250)
  const undoActive = await readUndo()
  await send('CSS.forcePseudoState', { nodeId: undoNode, forcedPseudoClasses: [] })
  assert.equal(undoHover.color, undoRest.color, 'Undo text does not change colour on hover')
  assert.equal(undoActive.color, undoRest.color, 'Undo text does not change colour on press')
  assert.notEqual(undoHover.bg, undoRest.bg, 'Undo background tint deepens on hover')
  await evaluate('window.modelsConfigSaveFailure = true')
  await clickProviderText('settings.saveModel')
  await waitFor('!!document.querySelector("[role=dialog] [role=alert]")', 'a failed model save retains the editor')
  await evaluate('window.modelsConfigSaveFailure = false')
  await clickProviderText('settings.saveModel')
  await waitFor('!document.querySelector("[role=dialog]")', 'retry saves and closes the model editor')
  assert.equal(await evaluate('window.modelConfig.providers["fixture-local"].models.length'), 1, 'retry never duplicates a newly staged model')
  assert.equal(await evaluate('window.modelConfig.providers["fixture-local"].models[0].contextWindow'), 128000)
  assert.deepEqual(await evaluate('window.modelConfig.providers["fixture-local"].models[0].compat'), { supportsStore:false })
  assert.deepEqual(await evaluate('window.modelConfig.providers["fixture-local"].models[0].thinkingLevelMap'),
    { off:'none', minimal:null, low:'low', medium:'medium', high:'high', xhigh:null, max:'max' },
    'the catalog thinking ladder is saved with the model')
  assert.equal(await evaluate(`document.body.innerText.includes('inherit the built-in definition')`), false,
    'the model editor no longer carries an inherit hint row')
  await waitFor('!!document.querySelector("[data-provider-model]")', 'the saved model reaches the inventory')
  await providerShot('provider-detail')
  await evaluate('window.changeLocale("zh-CN")')
  await pause(100)
  await providerShot('provider-models-zh-CN')
  await evaluate('window.changeLocale("en")')
  await pause(100)
  // Search controls have accessible names instead of visible labels.
  await evaluate(`(()=>{const input=document.querySelector('input[aria-label="' + window.en['settings.searchProviderModels'] + '"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,'missing');input.dispatchEvent(new Event("input",{bubbles:true}))})()`)
  await waitFor('document.querySelectorAll("[data-provider-model]").length === 0', 'model search filters the inventory')
  await evaluate(`(()=>{const input=document.querySelector('input[aria-label="' + window.en['settings.searchProviderModels'] + '"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,'');input.dispatchEvent(new Event("input",{bubbles:true}))})()`)
  await waitFor('!!document.querySelector("[data-provider-model]")', 'clearing search restores models')
  await clickProviderText('settings.hideAllModels')
  assert.equal(await evaluate('document.querySelector("[data-provider-model] [role=checkbox]").getAttribute("aria-checked")'), 'false', 'model enable control follows visibility immediately')
  await clickProviderText('settings.unhideAllModels')
  await evaluate('window.changeLocale("zh-TW"); document.documentElement.classList.add("dark")')
  await pause(200)
  await providerShot('provider-detail-dark-tw')
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false })
  await evaluate('window.scaleInterface(true); new Promise(requestAnimationFrame)')
  assert.ok(await evaluate(`(() => {
    const row = document.querySelector('[data-provider-model]');
    const port = row.closest('[data-settings-scrollport]');
    return row.scrollWidth <= row.clientWidth + 1 && port.scrollWidth <= port.clientWidth + 1;
  })()`), 'the provider detail and long model rows fit the smallest window at maximum UI text size')
  await providerShot('provider-detail-max-type')
  const apiMenu = `(() => {
    const trigger = document.querySelector('[data-provider-detail] button[aria-haspopup=listbox]');
    return document.getElementById(trigger.getAttribute('aria-controls'));
  })()`
  await evaluate(`(() => {
    const trigger = document.querySelector('[data-provider-detail] button[aria-haspopup=listbox]');
    trigger.scrollIntoView({block:'center',behavior:'instant'});
    trigger.click();
  })()`)
  await waitFor(`${apiMenu}.getAttribute('aria-hidden') === 'false'`, 'the API picker opens at maximum UI text size')
  await waitFor(`${apiMenu}.contains(document.activeElement)`, 'opening the API picker moves focus to its choices')
  const apiBounds = await evaluate(`(() => {
    const menu = ${apiMenu};
    const { top, bottom, left, right } = menu.getBoundingClientRect();
    return { top, bottom, left, right, width: innerWidth, height: innerHeight };
  })()`)
  assert.ok(apiBounds.top >= 0 && apiBounds.bottom <= apiBounds.height && apiBounds.left >= 0 && apiBounds.right <= apiBounds.width,
    'the API choices fit within the short viewport: ' + JSON.stringify(apiBounds))
  await evaluate('window.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape", bubbles:true }))')
  await waitFor(`${apiMenu}.getAttribute('aria-hidden') === 'true'`, 'the API picker closes by keyboard')
  assert.equal(await evaluate(`document.activeElement.getAttribute('aria-controls') === ${apiMenu}.id`), true, 'closing the API picker restores its trigger focus')
  await evaluate('window.scaleInterface(false)')
  await send('Emulation.clearDeviceMetricsOverride')
  // On a short window, the modal footer remains in reach while the body scrolls.
  await evaluate('document.querySelector("[data-provider-detail] button").click()')
  await waitFor('!document.querySelector("[data-provider-detail]")', 'overview returns in Traditional Chinese')
  await evaluate('window.changeLocale("en")')
  await waitFor(`!!document.querySelector('button[aria-label="' + window.en['settings.viewProvider'].replace('{name}', 'Local fixture') + '"]')`, 'the custom connection returns in the English overview')
  await evaluate("window.openProvider('Local fixture')")
  await waitFor('!!document.querySelector("[data-provider-detail]")', 'custom provider reopens')
  await clickProviderText('settings.addModel')
  await waitFor('!!document.querySelector("[role=dialog]")', 'model editor reopens')
  await send('Emulation.setDeviceMetricsOverride', { width:880, height:620, deviceScaleFactor:1, mobile:false })
  await providerShot('model-editor-short-window')
  const footerBox = await evaluate('(()=>{const button=window.providerButton("settings.saveModel"),r=button.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight}})()')
  assert(footerBox.top >= 0 && footerBox.bottom <= footerBox.height, 'the model Save action stays inside a short viewport')
  await evaluate('window.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape", bubbles:true }))')
  await waitFor('!document.querySelector("[role=dialog]")', 'model editor dismisses by keyboard')
  assert.equal(await evaluate('document.body.style.overflow'), '', 'closing model windows releases scroll ownership')

  // Detail and overview use the same confirmation. Never delete past a failed
  // draft save, and never put a deleted credential back on a later autosave.
  await evaluate(`window.modelsConfigSaveFailure = true; window.editProviderField('settings.apiKeyOptional', 'updated-fixture-secret')`)
  await evaluate(`window.providerDeleteRow().querySelector('button').click()`)
  await waitFor(`!!window.dialogButton('common.delete')`, 'detail opens the provider confirmation')
  await evaluate(`window.dialogButton('common.delete').click()`)
  await waitFor(`document.querySelector('[role=dialog] [role=alert]')?.textContent.includes(window.en['settings.providerSaveBeforeContinue'])`, 'a failed draft save blocks deletion')
  assert.equal(await evaluate(`window.callsOf('deleteProvider')`), 0)
  await evaluate(`window.modelsConfigSaveFailure = false; window.dialogButton('common.cancel').click()`)
  await waitFor('!document.querySelector("[role=dialog]")', 'the draft remains editable after cancelling')
  await evaluate(`document.querySelector('[data-provider-detail] button').click()`)
  await waitFor(`!!window.deleteAction('Local fixture')`, 'custom provider can be deleted from the overview')
  await evaluate('window.scaleInterface(true); new Promise(requestAnimationFrame)')
  assert.ok(await evaluate(`['fixture-local', 'openrouter'].every(id => {
    const row = window.connection(id);
    return getComputedStyle(row).borderBottomWidth === '0px' && row.scrollWidth <= row.clientWidth + 1
      && row.querySelector('.truncate').getBoundingClientRect().width > 0;
  })`), 'adjacent provider labels and their actions fit the narrow window at maximum text size without dividers')
  await evaluate(`window.scaleInterface(false); window.deleteFailure = true; window.deleteAction('Local fixture').click()`)
  await waitFor(`!!window.dialogButton('common.delete')`, 'list opens provider confirmation')
  await evaluate(`window.dialogButton('common.delete').click()`)
  await waitFor(`document.querySelector('[role=dialog] [role=alert]')?.textContent.includes('Fixture cannot delete provider')`, 'delete errors are shown in the prompt')
  assert.equal(await evaluate(`window.modelConfig.providers['fixture-local'].apiKey`), 'updated-fixture-secret', 'pending edits are saved first')
  await evaluate(`window.deleteFailure = false; window.dialogButton('common.delete').click()`)
  await waitFor(`!!window.finishDelete && window.dialogButton('common.delete').disabled && window.dialogButton('common.cancel').disabled`, 'pending deletion locks the confirmation')
  assert.equal(await evaluate('window.deletedProvider'), 'fixture-local')
  await evaluate(`window.finishDelete()`)
  await waitFor(`!document.querySelector('[role=dialog]') && !window.connection('fixture-local') && !!window.connection('openrouter')`, 'only the confirmed connection is removed')
  await evaluate(`window.openProvider('OpenRouter')`)
  await waitFor(`!!window.providerField('settings.displayName')`, 'unrelated provider remains editable')
  await evaluate(`window.editProviderField('settings.displayName', 'Unrelated')`)
  await waitFor(`window.modelConfig.providers.openrouter?.name === 'Unrelated'`, 'a subsequent autosave succeeds')
  assert.equal(await evaluate(`'fixture-local' in window.modelConfig.providers`), false, 'autosave does not restore deleted credentials')

  await evaluate(`window.openTab('Skills')`)
  const skillHeading = `[...document.querySelectorAll('[data-markdown] h1')].find(heading => heading.textContent === 'github — Skill body.')`
  await waitFor(`!!(${skillHeading})`, 'skill content renders as Markdown')
  const skillEdge = await evaluate(`(() => {
    const style = getComputedStyle((${skillHeading}).closest('[data-markdown]').parentElement);
    return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth, style.borderRadius];
  })()`)
  assert.deepEqual(skillEdge, [...Array(4).fill(await frameWidth()), '16px'], 'the skills preview uses the multiline frame with the shared card radius')

  assert.deepEqual(exceptions, [], 'no renderer exceptions')
  console.log('PASS: settings tabs — lazy sections, persistent drafts, stable provider settings and immediate visibility under delayed responses')
} finally {
  try { child?.kill('SIGKILL') } catch {}
  try { await server?.close() } catch {}
}
