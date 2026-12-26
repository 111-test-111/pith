/**
 * Settings → MCP regression check for Pi's built-in MCP files and tool roster.
 *
 * - Registry: the nav gains an MCP entry between Extensions and Skills.
 * - Roster: merged servers render with status dot, transport/scope badges and
 *   tool counts; external servers have no edit/delete buttons.
 * - Toggle: the row checkbox calls `mcpSetServerDisabled` and re-renders.
 * - Live status: a pushed `pi:mcp-status` snapshot re-marks the row.
 * - Visual editor: edit populates from the entry and saves through
 *   `mcpUpsertServer` (targetPath + originalName); adding goes through scope;
 *   validation blocks an empty name without any IPC write.
 * - Tools viewer: `mcpServerDetail` feeds live SDK-registered tools.
 * - Global JSON editor: valid edits save after a debounce via `mcpWriteConfig`;
 *   invalid JSON shows the parse error and never saves.
 * - Built-in catalog: grouped search, configuration details and direct OAuth sign-in.
 * - All three locales, narrow reflow, and no renderer exceptions.
 *
 * Real `SettingsPage` in isolated Electron against a mocked `window.pi`; no
 * external network. A second window verifies the built app's real preload routes.
 * `PI_MCP_SETTINGS_SCREENSHOT_DIR` retains screenshots.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'
import { checkMcpIpc } from './lib/check-mcp-ipc.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-mcp-settings-'))
const fixturePath = '/__mcp_settings_check.html'
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const fixture = `<!doctype html><html><head><style>
body { margin: 0; background: var(--background); }
#root { height: 100vh; }
</style></head><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {SettingsPage} from '/src/components/app/settings/SettingsPage.tsx';
import {I18nProvider, useI18n} from '/src/i18n/index.tsx';
import '/src/styles.css';

window.calls = [];
localStorage.setItem('pi-app:locale', 'en');
const count = (name, value) => { window.calls.push([name, value]); return Promise.resolve(value) };

const appInfo = {
  version: '9.9.9', checkpointsEnabled: true, startup: 'resume',
  subagentsEnabled: true, subagentMaxConcurrent: 4, subagentReuseEnabled: false, subagentCommsEnabled: false, bashMaxWaitMs: 10000,
  sandboxMode: 'workspace-write', sandbox: { support: 'ready', backend: 'seatbelt' }
};

let globalContent = JSON.stringify({ mcpServers: {
  beui: { url: 'https://mcp.beui.dev/mcp' },
  context7: { url: 'https://mcp.context7.com/mcp', headers: { CONTEXT7_API_KEY: 'x' } }
} }, null, 2) + '\\n';
let projectContent = JSON.stringify({ mcpServers: {
  'local-server': { command: 'npx', args: ['-y', 'local-mcp'] }
} }, null, 2) + '\\n';
const addedPresets = new Map();
const presetStatuses = new Map();

const roster = () => [
  { name: 'beui', transport: 'http', auth: { kind: 'oauth' }, summary: 'https://mcp.beui.dev/mcp', disabled: state.beuiDisabled,
    scope: 'global', sourcePath: '/agent/mcp.json', editable: true,
    status: state.beuiStatus, toolCount: 4, exposure: 'codemode',
    entry: { url: 'https://mcp.beui.dev/mcp', ...(state.beuiDisabled ? { enabled: false } : {}) } },
  { name: 'context7', transport: 'http', auth: { kind: 'provider', providerId: 'anthropic' }, summary: 'https://mcp.context7.com/mcp', disabled: false,
    scope: 'global', sourcePath: '/agent/mcp.json', editable: true,
    status: state.context7Status, toolCount: 2, exposure: 'direct',
    entry: { url: 'https://mcp.context7.com/mcp', headers: { CONTEXT7_API_KEY: 'x' }, description: 'Context documentation', auth: { provider: 'anthropic' }, oauth: { clientId: 'existing-id', clientSecret: 'existing-secret', clientName: 'Pith', scope: 'read', authServerMetadataUrl: 'https://auth.example/metadata' } } },
  { name: 'local-server', transport: 'stdio', summary: 'npx -y local-mcp', disabled: false,
    scope: 'project', sourcePath: '/proj/.pi/mcp.json', editable: true,
    status: state.localStatus, toolCount: state.localTools, exposure: 'deferred',
    entry: { command: 'npx', args: ['-y', 'local-mcp'] } },
  { name: 'shared-server', transport: 'registered', summary: '—', disabled: false,
    scope: 'external', editable: false,
    status: 'failed', toolCount: 1, exposure: 'codemode',
    entry: {} },
  ...Array.from(addedPresets, ([name, entry]) => ({
    name, transport: entry.url ? 'http' : 'stdio', summary: entry.url ?? entry.command, disabled: false,
    auth: entry.url ? { kind: entry.headers?.Authorization ? 'authorization-header' : 'oauth' } : null,
    scope: 'global', sourcePath: '/agent/mcp.json', editable: true,
    status: presetStatuses.get(name) ?? 'configured', toolCount: null, exposure: 'codemode', entry
  })),
  ...(state.extra ? [{ name: 'empty-external', transport: 'registered', summary: '—', disabled: false,
    scope: 'external', editable: false, status: 'connected', toolCount: 0, exposure: 'codemode', entry: {} }] : [])
];
const state = { sessionPath: '/sessions/first.jsonl', extra: false,
  beuiDisabled: false, beuiStatus: 'connected', context7Status: 'configured', localStatus: 'connecting', localTools: 0 };
const stateDTO = () => ({
  projectCwd: '/proj', sessionPath: state.sessionPath, projectTrusted: true,
  global: { path: '/agent/mcp.json', exists: true, content: globalContent, parseError: null },
  project: { path: '/proj/.pi/mcp.json', exists: true, content: projectContent, parseError: null },
  servers: roster(), configIssues: []
});
const detail = {
  name: 'beui',
  tools: [
    { name: 'list_components', description: 'List every beUI component.', exposure: 'codemode' },
    { name: 'get_component', description: 'Fetch one component source.',
      inputSchema: { type: 'object', properties: { slug: { type: 'string', description: 'Component slug.' } }, required: ['slug'] } }
  ],
  resources: [],
  prompts: [],
  cachedAt: null
};

const installPreset = (name, entry) => {
  addedPresets.set(name, entry);
  const config = JSON.parse(globalContent);
  config.mcpServers[name] = entry;
  globalContent = JSON.stringify(config, null, 2) + '\\n';
};
window.pi = {
  appInfo: () => count('appInfo', appInfo),
  openExternal: (url) => count('openExternal', url),
  showInFolder: (path) => count('showInFolder', path),
  providers: () => Promise.resolve([{ id: 'anthropic', name: 'Anthropic', authTypes: ['api_key'], authenticated: false, canLogin: true, builtin: true, custom: false, modelCount: 1 }]),
  models: () => Promise.resolve([]),
  modelsConfig: () => Promise.resolve({ providers: {} }),
  defaultModel: () => Promise.resolve(null),
  visionModel: () => Promise.resolve(null),
  sessionNamingModel: () => Promise.resolve(null),
  mcpState: () => {
    const snapshot = stateDTO();
    window.calls.push(['mcpState', snapshot]);
    if (!window.holdMcpRead) return Promise.resolve(snapshot);
    window.holdMcpRead = false;
    return new Promise(resolve => { window.finishMcpRead = () => { resolve(snapshot); window.finishMcpRead = null; }; });
  },
  mcpWriteConfig: (scope, content, base) => {
    window.calls.push(['mcpWriteConfig', scope, content, base]);
    const saved = stateDTO()[scope];
    if (saved.content !== base.content || saved.path !== base.path) return Promise.reject(new Error('The MCP configuration changed while editing'));
    if (scope === 'global') globalContent = content; else projectContent = content;
    return Promise.resolve(stateDTO());
  },
  mcpSetServerDisabled: (name, disabled) => {
    window.calls.push(['mcpSetServerDisabled', name, disabled]);
    if (name === 'beui') { state.beuiDisabled = disabled; state.beuiStatus = disabled ? 'disabled' : 'connected'; }
    const snapshot = stateDTO();
    if (!window.holdMcpAction) return Promise.resolve(snapshot);
    window.holdMcpAction = false;
    return new Promise(resolve => { window.finishMcpAction = () => { resolve(snapshot); window.finishMcpAction = null; }; });
  },
  mcpUpsertServer: (payload) => {
    window.calls.push(['mcpUpsertServer', payload]);
    if (payload.targetPath === '/agent/mcp.json' && payload.originalName === null) {
      installPreset(payload.name, payload.entry);
    }
    return Promise.resolve(stateDTO());
  },
  mcpDeleteServer: (path, name) => { window.calls.push(['mcpDeleteServer', path, name]); return Promise.resolve(stateDTO()); },
  mcpServerDetail: (name) => count('mcpServerDetail', { ...detail, name,
    tools: detail.tools.map(tool => ({ ...tool, description: tool.description + ' ' + state.sessionPath })) }),
  mcpSignIn: request => {
    window.calls.push(['mcpSignIn', request]);
    return new Promise(resolve => {
      window.pendingMcpSignIn = { request, resolve };
    });
  },
  mcpCancelSignIn: requestId => {
    window.calls.push(['mcpCancelSignIn', requestId]);
    if (window.pendingMcpSignIn?.request.requestId !== requestId) return Promise.resolve(false);
    window.finishMcpSignIn('cancelled');
    return Promise.resolve(true);
  },
  onMcpStatus: (listener) => { window.mcpStatusListener = listener; return () => { window.mcpStatusListener = null; } }
};
window.replaceGlobalMcpFile = content => { globalContent = content; };
window.setPresetStatus = (name, status) => {
  presetStatuses.set(name, status);
  window.emitMcpStatus({});
};
window.finishMcpSignIn = result => {
  const attempt = window.pendingMcpSignIn;
  window.pendingMcpSignIn = null;
  const { name, preset } = attempt.request;
  if (result === 'added') installPreset(name, preset.entry);
  if (result === 'added' || result === 'connected') window.setPresetStatus(name, 'connected');
  attempt.resolve(result);
};
window.emitMcpStatus = patch => {
  Object.assign(state, patch);
  window.mcpStatusListener({ cwd: '/proj', sessionPath: state.sessionPath,
    servers: roster().map(({ name, status, toolCount, disabled }) => ({ name, status, toolCount, disabled })) });
};

// The beUI Input renders a <label htmlFor>, not aria-label — resolve dialog
// fields through their visible label text.
window.fieldByLabel = (label) => {
  const lab = [...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.trim() === label);
  return lab ? document.getElementById(lab.htmlFor) : null;
};

const h = React.createElement;
const LocaleBridge = () => { const { setLocale } = useI18n(); window.setLocale = setLocale; return null; };
function FixtureSettings() {
  const [open, setOpen] = React.useState(true);
  window.setSettingsOpen = value => flushSync(() => setOpen(value));
  return h(SettingsPage, { open, onBack: () => setOpen(false), accent: 'violet', onAccentChange: () => {} });
}
createRoot(document.getElementById('root')).render(h(I18nProvider, null, h(LocaleBridge), h(FixtureSettings)));
window.fixtureReady = true;
</script></body></html>`

let child, ws, server, workIqEntry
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
        name: 'mcp-settings-fixture',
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
  const screenshot = async (name) => {
    if (!process.env.PI_MCP_SETTINGS_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_MCP_SETTINGS_SCREENSHOT_DIR, { recursive: true })
    const capture = await send('Page.captureScreenshot')
    await writeFile(join(process.env.PI_MCP_SETTINGS_SCREENSHOT_DIR, name + '.png'), Buffer.from(capture.data, 'base64'))
  }
  const click = async (selector) => {
    assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`), 'exists: ' + selector)
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
    await pause(120)
  }
  const hoverStyles = async (selector) => {
    const select = `document.querySelector(${JSON.stringify(selector)})`
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    const point = await evaluate(`(() => {
      const target = ${select};
      target.scrollIntoView({ block: 'nearest' });
      const bounds = target.getBoundingClientRect();
      return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    })()`)
    const sample = () => evaluate(`(() => {
      const target = ${select};
      const style = getComputedStyle(target);
      return { background: style.backgroundColor, color: style.color, hovered: target.matches(':hover') };
    })()`)
    await pause(160)
    const idle = await sample()
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await pause(160)
    const hovered = await sample()
    assert.equal(hovered.hovered, true)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    return { idle, hovered }
  }
  const typeInto = async (selector, value) => {
    await evaluate(`(()=>{
      const el = document.querySelector(${JSON.stringify(selector)});
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await pause(80)
  }
  const typeField = async (label, value) => {
    await evaluate(`(function(){
      const el = window.fieldByLabel(${JSON.stringify(label)});
      if (!el) throw new Error('no dialog field: ' + ${JSON.stringify(label)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await pause(80)
  }
  const rowSelector = (name) => `[data-mcp-server="${name}"]`
  const statusColor = (name, role) => evaluate(`(() => {
    const dot = document.querySelector(${JSON.stringify(rowSelector(name) + ' [data-mcp-status]')});
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--status-' + ${JSON.stringify(role)} + ')';
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color !== 'rgba(0, 0, 0, 0)' && getComputedStyle(dot).backgroundColor === color;
  })()`)

  for (let i = 0; i < 200; i++) {
    if (await evaluate(`!!window.fixtureReady && !!document.querySelector('[role=tablist]')`)) break
    await pause(50)
  }
  assert.ok(await evaluate(`!!document.querySelector('[role=tablist]')`), 'fixture mounted')
  await pause(400)

  const configChecks = await evaluate(`(async () => {
    const m = await import('/src/lib/mcp-config.ts');
    const form = m.serverEntryToForm('legacy-name', { url:'https://fixture.example/mcp', exposure:'codemode-deferred', toolExposure:{'read-*':'codemode-deferred'}, auth:{provider:'anthropic'}, oauth:{clientName:'Pith',authServerMetadataUrl:'https://auth.example/metadata'} });
    return { exposures:m.MCP_EXPOSURES, formExposure:form.exposure, toolExposure:form.toolExposure[0].value,
      collision:m.validateMcpServerForm({...form,name:'local_server',originalName:undefined},['local-server']),
      project:m.validateMcpServerForm(form,[],'project'),
      config:m.validateMcpConfigDocument({mcpServers:{credentials:m.formToServerEntry(form)}},'project') };
  })()`)
  assert.deepEqual(configChecks.exposures, ['codemode','deferred','direct','hidden'])
  assert.equal(configChecks.formExposure, 'codemode')
  assert.equal(configChecks.toolExposure, 'codemode')
  assert(configChecks.collision.includes('duplicate'))
  assert(configChecks.project.includes('authScope'))
  assert.equal(configChecks.config, 'credentials.auth')

  // 1. Registry: MCP sits between Extensions and Skills.
  const order = await evaluate(`[...document.querySelectorAll('[role=tab]')].map((t) => t.textContent.trim())`)
  const mcpAt = order.indexOf('MCP')
  assert.ok(mcpAt > 0, 'MCP tab exists: ' + order.join(','))
  assert.equal(order[mcpAt - 1], 'Extensions', 'MCP follows Extensions: ' + order.join(','))
  assert.equal(order[mcpAt + 1], 'Skills', 'Skills follows MCP: ' + order.join(','))

  // 2. Open the section: the roster renders every merged server.
  await evaluate(`[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.trim() === 'MCP').click()`)
  for (let i = 0; i < 100; i++) {
    if (await evaluate(`!!document.querySelector(${JSON.stringify(rowSelector('beui'))})`)) break
    await pause(50)
  }
  for (const name of ['beui', 'context7', 'local-server', 'shared-server']) {
    assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(rowSelector(name))})`), name + ' row renders')
  }
  const beuiRow = await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))}).textContent`)
  assert.ok(beuiRow.includes('HTTP'), 'beui carries the HTTP badge')
  assert.ok(beuiRow.includes('Global'), 'beui carries the Global badge')
  assert.ok(beuiRow.includes('4 tools'), 'beui carries its tool count')
  assert.ok(
    await statusColor('beui', 'success'),
    'beui shows the connected dot'
  )
  assert.ok(
    await statusColor('shared-server', 'error'),
    'shared-server shows the failed dot'
  )
  // Extension-registered rows are read-only and have no config toggle.
  assert.equal(
    await evaluate(`document.querySelectorAll(${JSON.stringify(rowSelector('shared-server') + ' button[aria-label="Edit"]')}).length`),
    0,
    'external server has no edit button'
  )
  assert.equal(
    await evaluate(`document.querySelectorAll(${JSON.stringify(rowSelector('shared-server') + ' button[aria-label="Delete"]')}).length`),
    0,
    'external server has no delete button'
  )
  assert.equal(
    await evaluate(`document.querySelectorAll(${JSON.stringify(rowSelector('shared-server') + ' [role=checkbox]')}).length`),
    0,
    'extension-registered server has no config toggle'
  )
  assert.ok((await evaluate(`document.querySelector(${JSON.stringify(rowSelector('shared-server'))}).textContent`)).includes('Extension'), 'registered transport is accurate')
  assert.equal(await evaluate(`document.querySelector('[data-mcp-preset="context7"]')`), null, 'configured integrations stay in the roster')
  assert.equal(await evaluate(`document.querySelectorAll('[data-mcp-preset]').length`), 25, 'unconfigured integrations appear together')
  assert.ok(await evaluate(`!!document.querySelector('[data-mcp-server="context7"] [data-mcp-brand="context7"]')`), 'configured services retain their brand mark')
  assert.equal(await evaluate(`document.getElementById('mcp-json-config').hidden`), true, 'whole-file editors start collapsed')
  const toolbarLayout = await evaluate(`(() => {
    const json = document.querySelector('button[aria-controls="mcp-json-config"]');
    const docs = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Pi MCP documentation');
    const add = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Add server');
    const roster = document.querySelector('[data-mcp-roster]');
    return {
      docsLeftOfAdd: docs.getBoundingClientRect().right < add.getBoundingClientRect().left,
      disclosureBelowRoster: json.getBoundingClientRect().top > roster.getBoundingClientRect().bottom,
      collapsed: json.getAttribute('aria-expanded') === 'false'
    };
  })()`)
  assert.deepEqual(toolbarLayout, { docsLeftOfAdd: true, disclosureBelowRoster: true, collapsed: true })
  const jsonStyle = await hoverStyles('button[aria-controls="mcp-json-config"]')
  assert.equal(jsonStyle.hovered.background, jsonStyle.idle.background, 'hovering the JSON disclosure leaves its background transparent')
  assert.notEqual(jsonStyle.hovered.color, jsonStyle.idle.color, 'hovering the JSON disclosure emphasizes its text')
  await pause(350)
  await screenshot('roster')

  await evaluate(`window.setLocale('zh-CN')`)
  await pause(160)
  const statusPosition = await evaluate(`(() => {
    const row = document.querySelector('[data-mcp-server="beui"]');
    const dot = row.querySelector('[data-mcp-status]');
    const label = dot.nextElementSibling;
    const center = (element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.top + bounds.height / 2;
    };
    return { label: label.textContent, title: center(row.querySelector('h4')), dot: center(dot), status: center(label) };
  })()`)
  assert.equal(statusPosition.label, '已连接')
  assert.ok(Math.abs(statusPosition.title - statusPosition.status) < 1 && Math.abs(statusPosition.title - statusPosition.dot) < 1,
    `the name, connection dot and Chinese status share a vertical center: ${JSON.stringify(statusPosition)}`)
  await screenshot('status-alignment-zh-CN')
  await evaluate(`window.setLocale('en')`)
  await pause(120)

  // 3. Toggle: the checkbox writes through and the roster re-renders.
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))} + ' [role=checkbox]').click()`)
  await pause(200)
  const toggleCall = await evaluate(`window.calls.find((c) => c[0] === 'mcpSetServerDisabled')`)
  assert.deepEqual(toggleCall, ['mcpSetServerDisabled', 'beui', true], 'toggle writes the disabled flag')
  assert.ok(
    await statusColor('beui', 'idle'),
    'the disabled dot replaces connected'
  )

  // 4. A pushed live snapshot re-marks a row without a reload.
  await evaluate(`window.emitMcpStatus({ localStatus: 'connected', localTools: 7 })`)
  await pause(200)
  assert.ok(
    await statusColor('local-server', 'success'),
    'the push re-marks local-server connected'
  )
  const localRow = await evaluate(`document.querySelector(${JSON.stringify(rowSelector('local-server'))}).textContent`)
  assert.ok(localRow.includes('7 tools'), 'the push updates the tool count')

  // A details dialog follows every native state transition while it stays open.
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('local-server'))} + ' button[aria-label="Browse tools"]').click()`)
  await pause(200)
  for (const [status, label] of [['connecting', 'Connecting'], ['connected', 'Connected'],
    ['disconnected', 'Disconnected'], ['failed', 'Connection failed'],
    ['needs-auth', 'Sign-in required'], ['disabled', 'Disabled']]) {
    await evaluate(`window.emitMcpStatus({ localStatus: ${JSON.stringify(status)} })`)
    await pause(100)
    assert.ok((await evaluate(`document.querySelector(${JSON.stringify(rowSelector('local-server') + ' [data-mcp-status]')}).getAttribute('aria-label')`)).includes(label),
      'the roster reports ' + status)
    assert.ok((await evaluate(`document.querySelector('[role=dialog]').textContent`)).includes(label),
      'the open details dialog reports ' + status)
    await screenshot('status-' + status)
  }
  const firstOwner = '/sessions/first.jsonl'
  const secondOwner = '/sessions/second.jsonl'
  await evaluate(`window.emitMcpStatus({ sessionPath: ${JSON.stringify(secondOwner)} })`)
  await pause(200)
  const switchedTools = await evaluate(`document.querySelector('[role=dialog]').textContent`)
  assert.ok(switchedTools.includes(secondOwner) && !switchedTools.includes(firstOwner),
    'an open dialog refreshes its tools when switching sessions with identical status and count')
  await evaluate(`document.querySelector('[role=dialog] button[aria-label="Close"]').click()`)
  await pause(250)
  await evaluate(`window.emitMcpStatus({ sessionPath: ${JSON.stringify(firstOwner)} })`)
  await pause(150)

  // A state read made before the connected push must not overwrite that push.
  await evaluate(`window.emitMcpStatus({ localStatus: 'connecting' }); window.holdMcpRead = true;
    void import('/src/lib/mcp-store.ts').then(m => m.refreshMcpState());`)
  await pause(100)
  assert.ok(await evaluate(`!!window.finishMcpRead`), 'the fixture holds a connecting snapshot in flight')
  await evaluate(`window.emitMcpStatus({ localStatus: 'connected' }); window.finishMcpRead();`)
  await pause(200)
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(rowSelector('local-server') + ' [data-mcp-status]')}).getAttribute('aria-label')`),
    'Connected', 'an older read cannot replace a new connection observation')

  // A pending action returns the old session snapshot after a same-cwd switch.
  const beforeRace = await evaluate(`window.calls.filter(c => c[0] === 'mcpSetServerDisabled').length`)
  await evaluate(`window.holdMcpAction = true;
    void import('/src/lib/mcp-store.ts').then(m => m.setMcpServerDisabled('beui', true));`)
  await pause(100)
  assert.ok(await evaluate(`!!window.finishMcpAction`), 'the fixture holds a mutating reply in flight')
  await evaluate(`window.emitMcpStatus({ sessionPath: '/sessions/second.jsonl', localStatus: 'connecting', localTools: 0 }); window.finishMcpAction();`)
  await pause(250)
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(rowSelector('local-server') + ' [data-mcp-status]')}).getAttribute('aria-label')`),
    'Connecting', 'a same-cwd session switch supersedes an old action snapshot')
  assert.equal(await evaluate(`window.calls.filter(c => c[0] === 'mcpSetServerDisabled').length`), beforeRace + 1,
    'reading the new session never repeats the mutating call')

  await evaluate(`window.emitMcpStatus({ extra: true })`)
  await pause(200)
  assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(rowSelector('empty-external'))})`),
    'a live external server with zero tools joins the roster')
  await evaluate(`window.emitMcpStatus({ extra: false })`)
  await pause(200)
  assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify(rowSelector('empty-external'))})`), false,
    'a removed external server leaves the roster')

  // 5. Edit: fields populate from the entry; a rename saves via mcpUpsertServer.
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))} + ' button[aria-label="Edit"]').click()`)
  await pause(250)
  assert.ok(await evaluate(`!!document.querySelector('[role=dialog]')`), 'editor dialog opens')
  assert.equal(await evaluate(`window.fieldByLabel('Name')?.value`), 'beui', 'name field is populated')
  const selectedTransport = () => evaluate(`document.querySelector('[role=dialog] [role=tablist][aria-label="Transport"] [role=tab][aria-selected=true]')?.textContent.trim()`)
  const switchTransport = async (label) => {
    await evaluate(`[...document.querySelectorAll('[role=dialog] [role=tab]')].find(tab => tab.textContent.trim() === ${JSON.stringify(label)}).click()`)
    await pause(120)
  }
  assert.equal(await selectedTransport(), 'HTTP', 'edit selects the saved transport')
  const checkEditorTextSizes = async () => {
    const sizes = await evaluate(`(() => {
      const dialog = document.querySelector('[role=dialog]')
      const sizes = new Set()
      for (const el of dialog.querySelectorAll('*')) {
        if (el.closest('h2, [aria-hidden=true], svg') || !el.getClientRects().length) continue
        if (el.matches('input, textarea') || [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) {
          sizes.add(getComputedStyle(el).fontSize)
        }
      }
      return [...sizes].sort()
    })()`)
    assert.deepEqual(sizes, ['12px', '14px'], 'only two default text sizes appear below the MCP editor title')
  }
  // One form row for the whole visual editor: every field title — beUI Input
  // labels and the hand-rolled headings over radio groups and key/value lists —
  // reads at the form's 14px, sits flush with its control (no label inset of its
  // own), shares one colour, and keeps one 10px gap to that control. Insets are
  // measured against the parent's CONTENT box, so a padded body never reads as an
  // indent.
  const editorTitleFacts = await evaluate(`(()=>{const d=document.querySelector('[role=dialog]'),titles=[...d.querySelectorAll('label.text-sm.font-medium,p.text-sm.font-medium')],box=e=>({l:e.getBoundingClientRect().left,p:parseFloat(getComputedStyle(e).paddingLeft)}),inset=e=>{const a=box(e),b=box(e.parentElement);return Math.round(a.l+a.p-b.l-b.p)},gap=e=>Math.round(e.nextElementSibling.getBoundingClientRect().top-e.getBoundingClientRect().bottom);return{titles:titles.map(e=>e.textContent?.trim()),insets:[...new Set(titles.map(inset))],colors:[...new Set(titles.map(e=>getComputedStyle(e).color))],gaps:[...new Set(titles.map(gap))]}})()`)
  assert.ok(editorTitleFacts.titles.length >= 5 && editorTitleFacts.insets.length === 1 && editorTitleFacts.insets[0] === 0, `every editor field title is flush with its control: ${JSON.stringify(editorTitleFacts)}`)
  assert.equal(editorTitleFacts.colors.length, 1, `every editor field title shares one colour: ${JSON.stringify(editorTitleFacts.colors)}`)
  assert.ok(editorTitleFacts.gaps.length === 1 && editorTitleFacts.gaps[0] >= 8, `every editor field title keeps one gap to its control: ${JSON.stringify(editorTitleFacts.gaps)}`)
  // Edit items are separated by one roomier rhythm (20px), the body's only
  // spacing source.
  const itemGaps = await evaluate(`(()=>{const items=[...document.querySelectorAll('[data-form-items] > *')].map(e=>e.getBoundingClientRect()),steps=[];for(const r of items){const next=items.filter(o=>o.top>=r.bottom-1).sort((a,b)=>a.top-b.top)[0];if(next)steps.push(Math.round(next.top-r.bottom))}return{count:items.length,steps:[...new Set(steps)]}})()`)
  assert.ok(
    itemGaps.count >= 4 && itemGaps.steps.length === 1 && itemGaps.steps[0] >= 16,
    `edit items keep one roomier rhythm: ${JSON.stringify(itemGaps)}`
  )
  const editorColumns = await evaluate(`(()=>{const body=document.querySelector('[data-form-items]');return{columns:getComputedStyle(body).gridTemplateColumns.split(' ').length,scroll:body.scrollHeight,client:body.clientHeight}})()`)
  assert.equal(editorColumns.columns, 2, `the MCP editor lays out in two columns: ${JSON.stringify(editorColumns)}`)
  assert.ok(
    editorColumns.scroll <= editorColumns.client + 2,
    `every MCP editor item shows at once, nothing clipped: ${JSON.stringify(editorColumns)}`
  )
  await screenshot('editor')
  const checkOpenPickerSize = async () => {
    const sizes = await evaluate(`(() => {
      const trigger = document.querySelector('[role=dialog] [aria-haspopup=listbox][aria-expanded=true]')
      const menu = document.getElementById(trigger.getAttribute('aria-controls'))
      const size = node => getComputedStyle(node).fontSize
      return {
        exposure: size(document.querySelector('[role=dialog] [aria-label="Tool exposure"] span')),
        value: size(trigger.querySelector('span')),
        options: Array.from(menu.querySelectorAll('[role=option]'), size)
      }
    })()`)
    assert.equal(sizes.value, sizes.exposure, 'selected text matches the tool exposure picker')
    assert.deepEqual([...new Set(sizes.options)], [sizes.exposure], 'all open menu rows match the picker')
  }
  const protocolSelector = '[role=dialog] [aria-label="MCP protocol"]'
  assert.match(await evaluate(`document.querySelector('${protocolSelector}').textContent`),/Automatic/)
  await click(protocolSelector)
  await checkOpenPickerSize()
  await evaluate(`[...document.querySelectorAll('[role=option]')].find(item=>item.textContent.trim()==='2026-07-28').click()`)
  await pause(180)
  assert.match(await evaluate(`document.querySelector('${protocolSelector}').textContent`), /2026-07-28/)
  await evaluate(`(()=>{
    const el = window.fieldByLabel('Name');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'beui2');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await pause(80)
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(250)
  const upsertCall = await evaluate(`window.calls.find((c) => c[0] === 'mcpUpsertServer')`)
  assert.ok(upsertCall, 'save calls mcpUpsertServer')
  assert.equal(upsertCall[1].targetPath, '/agent/mcp.json', 'upsert targets the defining file')
  assert.equal(upsertCall[1].originalName, 'beui', 'upsert carries the rename source')
  assert.equal(upsertCall[1].name, 'beui2', 'upsert carries the new name')
  // Step 3 disabled beui; the editor round-trips the native flag rather than
  // silently re-enabling the server on save.
  assert.deepEqual(upsertCall[1].entry, { url: 'https://mcp.beui.dev/mcp', enabled: false, protocol: '2026-07-28' }, 'upsert carries the native form entry')
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`), false, 'the dialog closes on save')

  // 6. Add: validation first (no IPC), then a valid stdio server saves by scope.
  await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add server').click()`)
  await pause(250)
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(200)
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('A server name is required')`), 'empty name is blocked')
  await checkEditorTextSizes()
  assert.equal(await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer').length`), 1, 'no IPC write for an invalid form')
  await typeField('Name', 'newone')
  await typeField('Command', 'npx')
  assert.equal(await selectedTransport(), 'stdio', 'a new server starts on the stdio tab')
  await switchTransport('HTTP')
  assert.equal(await selectedTransport(), 'HTTP')
  assert.equal(await evaluate(`window.fieldByLabel('Command')`), null)
  await typeField('URL', 'https://example.test/mcp')
  await switchTransport('stdio')
  assert.equal(await evaluate(`window.fieldByLabel('Command')?.value`), 'npx', 'switching back preserves the command draft')
  assert.equal(await evaluate(`window.fieldByLabel('URL')`), null)
  await typeInto('[role=dialog] input[placeholder="Argument"]', 'test-server')
  await typeInto('[role=dialog] input[placeholder="NAME"]', 'TEST_MODE')
  await typeInto('[role=dialog] input[placeholder="value"]', 'fixture')
  await typeField('Working directory', '/proj')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(250)
  const addCall = (await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer')`)).at(-1)
  assert.equal(addCall[1].scope, 'global', 'a new server saves by scope')
  assert.equal(addCall[1].originalName, null, 'a new server has no rename source')
  assert.deepEqual(addCall[1].entry, {
    command: 'npx', args: ['test-server'], env: { TEST_MODE: 'fixture' }, cwd: '/proj'
  }, 'the stdio form preserves arguments, environment and working directory')

  // The same visual add flow can target the native project file.
  await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add server').click()`)
  await pause(150)
  await evaluate(`[...document.querySelectorAll('[role=dialog] [role=radio]')].find((r) => r.closest('label')?.textContent.trim() === 'Project').click()`)
  await typeField('Name', 'project-one')
  await typeField('Command', 'node')
  await typeInto('[role=dialog] input[placeholder="Argument"]', 'project-server.mjs')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(200)
  const projectAdd = (await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer')`)).at(-1)
  assert.equal(projectAdd[1].scope, 'project', 'visual add targets .pi/mcp.json')
  assert.equal(projectAdd[1].targetPath, '/proj/.pi/mcp.json', 'the project editor pins its original file')

  // Native credentials and the OAuth registration mode survive visual edits.
  const beforeNativeEdit = await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer').length`)
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('context7'))} + ' button[aria-label="Edit"]').click()`)
  await pause(250)
  assert.equal(await evaluate(`window.fieldByLabel('Description')?.value`), 'Context documentation')
  assert.equal(await evaluate(`window.fieldByLabel('Provider authentication')?.value`), 'anthropic')
  assert.equal(await evaluate(`window.fieldByLabel('OAuth client name')?.value`), 'Pith')
  await checkEditorTextSizes()
  assert.equal(await evaluate(`window.fieldByLabel('Authorization server metadata URL')?.value`), 'https://auth.example/metadata')
  await screenshot('native-editor')
  await typeField('Authorization server metadata URL', 'http://remote.example/metadata')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Save').click()`)
  await pause(150)
  assert.equal(await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer').length`), beforeNativeEdit, 'unsafe metadata URL never reaches IPC')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('must use HTTPS')`))
  await typeField('Authorization server metadata URL', 'https://auth.example/new-metadata')
  await typeField('OAuth client name', 'Pith')
  await click('[role=dialog] [aria-label="OAuth client registration"]')
  await checkOpenPickerSize()
  await evaluate(`[...document.querySelectorAll('[role=option]')].find(option => option.textContent.includes('Dynamic registration')).click()`)
  await pause(100)
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Save').click()`)
  await pause(250)
  const nativeEdit = (await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer')`)).at(-1)[1]
  assert.deepEqual(nativeEdit.entry, {
    url: 'https://mcp.context7.com/mcp', headers: { CONTEXT7_API_KEY: 'x' }, description: 'Context documentation',
    auth: { provider: 'anthropic' }, oauth: { clientId: 'existing-id', clientSecret: 'existing-secret', clientName: 'Pith', clientRegistration: 'dcr',
      scope: 'read', authServerMetadataUrl: 'https://auth.example/new-metadata' }
  }, 'editing new OAuth fields preserves existing credentials and provider auth')

  // 6b. JSON paste mode: invalid snippets are rejected without an IPC write;
  //     both documented shapes save with the raw entry preserved verbatim.
  const upsertCount = await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer').length`)
  await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add server').click()`)
  await pause(250)
  // The mode picker offers Visual / JSON radios when adding.
  await evaluate(`[...document.querySelectorAll('[role=dialog] [role=radio]')].find((r) => r.closest('label')?.textContent.trim() === 'JSON').click()`)
  await pause(150)
  assert.ok(await evaluate(`!!document.querySelector('[role=dialog] textarea')`), 'JSON mode renders the snippet editor')
  await checkEditorTextSizes()
  await typeInto('[role=dialog] textarea', '{ nope')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(150)
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('not valid JSON')`), 'an invalid snippet is rejected')
  // A duplicate name is blocked before the write.
  await typeInto('[role=dialog] textarea', '{"mcpServers":{"beui":{"url":"https://x.test/mcp"}}}')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(150)
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('already exists')`), 'a duplicate name is rejected')
  assert.equal(
    await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer').length`),
    upsertCount,
    'invalid snippets never reach the IPC write'
  )
  // Adapter-only fields are rejected before IPC, then a native exposure
  // override survives the JSON snippet exactly.
  await typeInto('[role=dialog] textarea', '{"mcpServers":{"pasted":{"url":"https://x.test/mcp","customField":42}}}')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(150)
  assert.equal(await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer').length`), upsertCount, 'unsupported field is not written')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('not supported')`), 'legacy field gets actionable error')
  await typeInto('[role=dialog] textarea', '{"mcpServers":{"pasted":{"url":"https://x.test/mcp","description":42}}}')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(150)
  assert.equal(await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer').length`), upsertCount, 'invalid native field is not written')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('Unsupported or invalid field: pasted.description')`), 'an invalid new field value does not claim the supported field is retired')
  await typeInto('[role=dialog] textarea', '{"mcpServers":{"pasted":{"url":"https://x.test/mcp","exposure":"direct","toolExposure":{"write_*":"hidden"}}}}')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(250)
  const topCall = (await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer')`)).at(-1)
  assert.equal(topCall[1].scope, 'global', 'a pasted server lands global')
  assert.equal(topCall[1].originalName, null, 'a pasted server has no rename source')
  assert.equal(topCall[1].name, 'pasted', 'the snippet name wins')
  assert.deepEqual(topCall[1].entry, { url: 'https://x.test/mcp', exposure: 'direct', toolExposure: { 'write_*': 'hidden' } }, 'native entry is preserved verbatim')
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`), false, 'the dialog closes on save')
  // From the bare name map.
  await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add server').click()`)
  await pause(250)
  await evaluate(`[...document.querySelectorAll('[role=dialog] [role=radio]')].find((r) => r.closest('label')?.textContent.trim() === 'JSON').click()`)
  await pause(150)
  await typeInto('[role=dialog] textarea', '{"pasted2":{"command":"npx","args":["-y","srv"]}}')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Save').click()`)
  await pause(250)
  const bareCall = (await evaluate(`window.calls.filter((c) => c[0] === 'mcpUpsertServer')`)).at(-1)
  assert.equal(bareCall[1].name, 'pasted2', 'the bare name map unwraps')
  assert.deepEqual(bareCall[1].entry, { command: 'npx', args: ['-y', 'srv'] }, 'the bare entry is preserved verbatim')

  // 7. Tools viewer: current SDK tools and exposure render from the detail read.
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))} + ' button[aria-label="Browse tools"]').click()`)
  await pause(300)
  const toolsDialog = await evaluate(`document.querySelector('[role=dialog]')?.textContent ?? ''`)
  assert.ok(toolsDialog.includes('Tools (2)'), 'tools section lists the count')
  assert.ok(toolsDialog.includes('list_components'), 'tool names render')
  assert.ok(toolsDialog.includes('Codemode'), 'per-tool exposure renders')
  assert.ok(toolsDialog.includes('slug'), 'input schema parameters render')
  assert.ok(toolsDialog.includes('Component slug.'), 'parameter descriptions render')
  // Reopening the SAME server hits the store cache: content renders on the
  // first frame instead of flashing the loading line (the background refresh
  // then replaces it silently).
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await pause(300)
  await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))} + ' button[aria-label="Browse tools"]').click()`)
  const reopenFrame = await evaluate(`document.querySelector('[role=dialog]')?.textContent ?? ''`)
  assert.ok(reopenFrame.includes('list_components'), 'the reopened panel renders from cache instantly')
  assert.ok(!reopenFrame.includes('Loading MCP configuration'), 'no loading flash on a cache hit')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await pause(300)
  assert.equal(await evaluate(`!!document.querySelector('[aria-modal="true"]')`), false, 'Escape closes tool details')

  // Cold-cache opens never paint a loading line or a previous server's tools,
  // both with UI animations and with reduced motion.
  const escapeDialog = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await pause(300)
  }
  for (const reduced of [false, true]) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] })
    const coldRun = await evaluate(`(async () => {
      const localRow = ${JSON.stringify(rowSelector('local-server'))};
      const prevLocal = Number((document.querySelector(localRow)?.textContent || '').match(/(\\d+) tools/)?.[1] ?? 7);
      const original = window.pi.mcpServerDetail;
      window.pi.mcpServerDetail = (name) => new Promise((resolve, reject) => {
        setTimeout(() => original(name).then((detail) => resolve({
          ...detail,
          tools: [...detail.tools, { name: 'marker_' + name, description: 'server ' + name }]
        }), reject), 60);
      });
      const record = (duration) => new Promise((resolve) => {
        const frames = [];
        const started = performance.now();
        const tick = () => {
          const panel = document.querySelector('[role=dialog][aria-modal="true"]');
          if (panel) frames.push(panel.textContent || '');
          if (performance.now() - started < duration) requestAnimationFrame(tick);
          else resolve(frames);
        };
        requestAnimationFrame(tick);
      });
      // 1. Cold open of beui while its detail read takes 60ms.
      window.emitMcpStatus({ localTools: prevLocal + 1 });
      document.querySelector(${JSON.stringify(rowSelector('beui'))} + ' button[aria-label="Browse tools"]').click();
      const firstFrames = await record(300);
      document.querySelector('[role=dialog] button[aria-label="Close"]').click();
      await new Promise(r => setTimeout(r, 50));
      // 2. Immediately open another cold server: no beui tools may leak into it.
      window.emitMcpStatus({ localTools: prevLocal + 2 });
      document.querySelector(localRow + ' button[aria-label="Browse tools"]').click();
      const secondFrames = await record(300);
      window.pi.mcpServerDetail = original;
      window.emitMcpStatus({ localTools: prevLocal });
      return { firstFrames, secondFrames };
    })()`)
    assert.ok(coldRun.firstFrames.length > 0, `cold open renders the dialog (${reduced ? 'reduced' : 'normal'} motion)`)
    for (const text of coldRun.firstFrames) {
      assert.ok(text.includes('marker_beui'), `every painted frame has the tools on cold open (${reduced}): ${text.slice(0, 120)}`)
      assert.ok(!text.includes('Loading MCP configuration'), 'no loading placeholder frame on cold open')
    }
    assert.ok(coldRun.secondFrames.length > 0, `second cold open renders the dialog (${reduced ? 'reduced' : 'normal'} motion)`)
    for (const text of coldRun.secondFrames) {
      assert.ok(text.includes('marker_local-server'), `every painted frame has the second server's tools (${reduced}): ${text.slice(0, 120)}`)
      assert.ok(!text.includes('marker_beui') && !text.includes('Loading MCP configuration'), 'never paints the previous server or loading line')
    }
    await escapeDialog()
  }
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })

  // The search covers configured servers and localized catalog metadata and tool names.
  const search = 'input[aria-label="Search MCP servers"]'
  await typeInto(search, ' list_console_messages ')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-mcp-preset]'), node => node.dataset.mcpPreset)`), ['chrome-devtools'])
  assert.equal(await evaluate(`document.querySelectorAll('[data-mcp-server]').length`), 0)
  await typeInto(search, 'context7')
  assert.equal(await evaluate(`document.querySelectorAll('[data-mcp-preset]').length`), 0)
  assert.ok(await evaluate(`!!document.querySelector('[data-mcp-server="context7"]')`))
  await typeInto(search, '')

  await evaluate(`document.getElementById('mcp-catalog-title').scrollIntoView({ block: 'start' })`)
  await screenshot('catalog')
  const measureCatalog = () => evaluate(`(() => {
    const grid = document.querySelector('[data-mcp-preset="github"]').parentElement;
    const panel = grid.closest('[data-settings-scrollport]');
    const cards = [...grid.children].map(card => card.getBoundingClientRect());
    return { firstRow: cards.filter(card => Math.abs(card.top - cards[0].top) < 1).length, overflows: panel.scrollWidth > panel.clientWidth };
  })()`)
  await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 850, deviceScaleFactor: 1, mobile: false })
  await pause(160)
  assert.deepEqual(await measureCatalog(), { firstRow: 3, overflows: false }, 'wide settings show at most three presets per row')
  await screenshot('catalog-wide')
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 650, deviceScaleFactor: 1, mobile: false })
  await pause(160)
  assert.deepEqual(await measureCatalog(), { firstRow: 2, overflows: false }, 'the catalog and roster fit the app’s minimum width')
  await screenshot('catalog-narrow')
  await send('Emulation.clearDeviceMetricsOverride')

  assert.deepEqual(await evaluate(`[...new Set(Array.from(document.querySelectorAll('[data-mcp-preset] button'), button => button.textContent.trim()))]`), ['Configure'])
  const configureStyle = await hoverStyles('[data-mcp-preset="github"] button')
  assert.equal(configureStyle.idle.background, 'rgba(0, 0, 0, 0)')
  assert.notEqual(configureStyle.hovered.background, configureStyle.idle.background, 'Configure gains a background on hover')
  assert.equal(configureStyle.hovered.color, configureStyle.idle.color, 'Configure keeps its text color')
  assert.ok(await evaluate(`!document.querySelector('[data-mcp-preset="figma"]').textContent.includes('get_design_context')`), 'tool examples stay in the configuration dialog')
  await click('[data-mcp-preset="figma"] button')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('get_design_context')`))
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog] button[type=submit]')`), false, 'Figma has a documentation-only configuration dialog')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(node => node.textContent.trim() === 'Documentation').click()`)
  assert.deepEqual((await evaluate(`window.calls.filter(c => c[0] === 'openExternal')`)).at(-1), ['openExternal',
    'https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/'])
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(node => node.textContent.trim() === 'Close').click()`)
  await pause(160)

  await click('[data-mcp-preset="github"] button')
  assert.equal(await evaluate(`window.fieldByLabel('Personal access token')?.type`), 'password')
  const presetWritesBefore = await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer').length`)
  await click('[role=dialog] button[type=submit]')
  assert.ok(await evaluate(`document.querySelector('[role=dialog]').textContent.includes('Enter a value for Personal access token')`))
  assert.equal(await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer').length`), presetWritesBefore, 'missing credentials are rejected before writing')
  await typeField('Personal access token', '${GITHUB_TOKEN}')
  await screenshot('catalog-github')
  await click('[role=dialog] button[type=submit]')
  const github = (await evaluate(`window.calls.filter(c => c[0] === 'mcpUpsertServer')`)).at(-1)[1]
  assert.deepEqual(github, {
    name: 'github', scope: 'global', targetPath: '/agent/mcp.json', originalName: null,
    entry: { url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer ${GITHUB_TOKEN}' } }
  })
  assert.ok(await evaluate(`!!document.querySelector('[data-mcp-server="github"]') && !document.querySelector('[data-mcp-preset="github"]')`))
  assert.equal(await evaluate(`document.activeElement.textContent.trim()`), 'Add server', 'focus returns to the add action when the installed card is gone')

  await typeInto('input[aria-label="Search MCP servers"]', 'Work IQ')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-mcp-preset]'), node => node.dataset.mcpPreset)`), ['workiq'])
  await typeInto('input[aria-label="Search MCP servers"]', 'Outlook')
  assert.ok(await evaluate(`(async () => {
    const logo = document.querySelector('[data-mcp-preset="workiq"] img');
    await logo?.decode();
    return logo?.naturalWidth > 0;
  })()`), 'the Work IQ logo loads locally')
  await screenshot('catalog-work-iq')
  await click('[data-mcp-preset="workiq"] button[aria-label="Configure Work IQ"]')
  assert.equal(await evaluate(`document.querySelector('[role=dialog] h2')?.textContent`), 'Work IQ')
  assert.ok(await evaluate(`[...document.querySelectorAll('[role=dialog] button')].every(button => button.textContent.trim() !== 'Work IQ setup guide')`), 'Work IQ uses the shared documentation link')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(node => node.textContent.trim() === 'Documentation').click()`)
  assert.deepEqual((await evaluate(`window.calls.filter(c => c[0] === 'openExternal')`)).at(-1), ['openExternal',
    'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview'])
  assert.equal(await evaluate(`window.pendingMcpSignIn`), undefined, 'Configure opens the dialog before authorizing')
  assert.equal(await evaluate(`document.querySelector('[role=dialog] button[type=submit]').textContent.trim()`), 'Sign in')
  await click('[role=dialog] button[type=submit]')
  assert.equal(await evaluate(`window.pendingMcpSignIn`), undefined, 'empty Entra IDs prevent browser authorization')
  const tenantId = '12345678-abcd-4321-8765-123456789012'
  const clientId = '23456789-abcd-4321-8765-123456789012'
  await typeField('Directory (tenant) ID', tenantId)
  await typeField('Application (client) ID', clientId)
  await click('[role=dialog] button[type=submit]')
  const workIqLogin = await evaluate(`window.pendingMcpSignIn?.request`)
  assert.equal(workIqLogin.name, 'workiq')
  assert.equal(workIqLogin.preset.sourcePath, '/agent/mcp.json')
  workIqEntry = workIqLogin.preset.entry
  assert.equal(workIqEntry.oauth.clientId, clientId)
  assert.equal(workIqEntry.oauth.authServerMetadataUrl, `https://login.microsoftonline.com/${tenantId}/v2.0/.well-known/openid-configuration`)
  assert.equal(await evaluate(`document.querySelector('[data-mcp-server="workiq"]')`), null, 'authorization stays out of the roster while pending')
  await evaluate(`window.finishMcpSignIn('workiq-not-enabled')`)
  assert.equal(await evaluate(`document.querySelector('[data-mcp-server="workiq"]')`), null, 'failed authorization leaves Work IQ in the catalog')
  assert.match(await evaluate(`document.querySelector('[role=dialog] [role=alert]')?.textContent`), /Work IQ service principal.*AADSTS650052/)
  await click('[role=dialog] button[type=submit]')
  assert.notEqual(await evaluate(`window.pendingMcpSignIn?.request.requestId`), workIqLogin.requestId, 'retry starts a fresh attempt')
  await evaluate(`window.finishMcpSignIn('added')`)
  assert.equal(await evaluate(`document.querySelector('[data-mcp-server="workiq"] h4')?.textContent`), 'Work IQ')
  await typeInto('input[aria-label="Search MCP servers"]', '')

  await click('[data-mcp-preset="sentry"] button')
  assert.equal(await evaluate(`document.querySelector('[role=dialog] button[type=submit]').textContent.trim()`), 'Sign in')
  await click('[role=dialog] button[type=submit]')
  assert.ok(await evaluate(`document.querySelector('[role=dialog] [role=status]').textContent.includes('Complete authorization in your browser')`))
  const authRequest = await evaluate(`window.pendingMcpSignIn?.request`)
  assert.equal(authRequest.name, 'sentry', 'the preset starts OAuth on submit')
  assert.equal(authRequest.sessionPath, '/sessions/second.jsonl', 'the current session owns the attempt')
  assert.deepEqual(authRequest.preset, { sourcePath: '/agent/mcp.json', entry: { url: 'https://mcp.sentry.dev/mcp' } }, 'the attempt pins the proposed preset and its target file')
  await evaluate(`window.finishMcpSignIn('added')`)
  await pause(160)
  assert.equal(await evaluate(`!!document.querySelector('[role=dialog]')`), false)
  assert.equal(await evaluate(`document.querySelector('[data-mcp-server="sentry"] [data-mcp-status]').getAttribute('aria-label')`), 'Connected',
    'the roster refreshes when OAuth completes')
  await evaluate(`window.setPresetStatus('sentry', 'needs-auth')`)
  await pause(100)
  await evaluate(`Array.from(document.querySelectorAll('[data-mcp-server="sentry"] button')).find(node => node.textContent.trim() === 'Sign in').click()`)
  await pause(160)
  const rowAuth = await evaluate(`window.pendingMcpSignIn?.request`)
  assert.equal(rowAuth.name, 'sentry')
  assert.notEqual(rowAuth.requestId, authRequest.requestId)
  await evaluate(`Array.from(document.querySelectorAll('[role=dialog] button')).find(node => node.textContent.trim() === 'Cancel').click()`)
  await pause(160)
  assert.deepEqual((await evaluate(`window.calls.filter(c => c[0] === 'mcpCancelSignIn')`)).at(-1), ['mcpCancelSignIn', rowAuth.requestId])

  await evaluate(`Array.from(document.querySelectorAll('[data-mcp-server="sentry"] button')).find(node => node.textContent.trim() === 'Sign in').click()`)
  await pause(160)
  const closingAuth = await evaluate(`window.pendingMcpSignIn?.request`)
  assert.equal(closingAuth.name, 'sentry')
  assert.deepEqual(await evaluate(`(() => {
    window.setSettingsOpen(false);
    return window.calls.filter(c => c[0] === 'mcpCancelSignIn').at(-1);
  })()`), ['mcpCancelSignIn', closingAuth.requestId], 'closing Settings cancels before the exit animation finishes')
  await pause(300)
  await evaluate('window.setSettingsOpen(true)')
  await pause(300)

  await evaluate(`window.emitMcpStatus({ context7Status: 'needs-auth' }); window.setPresetStatus('github', 'needs-auth');`)
  await pause(120)
  const loginCalls = await evaluate(`window.calls.filter(c => c[0] === 'mcpSignIn').length`)
  assert.deepEqual(await evaluate(`['context7', 'github'].map(name => Array.from(document.querySelectorAll('[data-mcp-server="' + name + '"] button'), node => node.textContent.trim()).filter(label => label === 'Sign in'))`), [[], []],
    'provider and explicit Authorization header rows do not offer server OAuth')
  assert.ok(await evaluate(`document.querySelector('[data-mcp-server="context7"]').textContent.includes('Uses anthropic credentials.')`))
  await evaluate(`Array.from(document.querySelectorAll('[data-mcp-server="context7"] button')).find(node => node.textContent.trim() === 'Open Providers').click()`)
  await pause(200)
  assert.equal(await evaluate(`document.querySelector('[role=tab][aria-selected="true"]').textContent.trim()`), 'Providers',
    'the provider action opens the existing credentials settings')
  await click('[data-provider-settings] [aria-label="Add provider"]')
  assert.ok(await evaluate(`document.querySelector('[data-provider-option="anthropic"]')?.textContent.includes('API key')`),
    'the unconfigured provider is available with its own credential method')
  assert.equal(await evaluate(`window.calls.filter(c => c[0] === 'mcpSignIn').length`), loginCalls, 'navigation never starts MCP sign-in')
  await click('[data-provider-settings] [aria-label="Add provider"]')
  await evaluate(`Array.from(document.querySelectorAll('[role=tab]')).find(node => node.textContent.trim() === 'MCP').click()`)
  await pause(160)

  // 8. JSON editor: invalid text shows the parse error and never saves; a
  //    valid edit saves after the debounce.
  await click('button[aria-controls="mcp-json-config"]')
  assert.deepEqual(
    await evaluate(`Array.from(document.querySelectorAll('#mcp-json-config textarea'), input => input.getAttribute('aria-label'))`),
    ['Global config'],
    'the JSON disclosure exposes only the global file in a trusted project'
  )
  const globalBase = await evaluate(`document.querySelector('textarea[aria-label="Global config"]').value`)
  await typeInto('textarea[aria-label="Global config"]', '{ broken')
  await pause(1000)
  assert.ok(
    await evaluate(`document.body.textContent.includes('Invalid JSON')`),
    'the parse error shows'
  )
  assert.equal(await evaluate(`window.calls.filter((c) => c[0] === 'mcpWriteConfig').length`), 0, 'invalid JSON never saves')
  await click('button[aria-controls="mcp-json-config"]')
  await click('button[aria-controls="mcp-json-config"]')
  assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Global config"]').value`), '{ broken', 'collapsing JSON preserves a draft')
  await typeInto('textarea[aria-label="Global config"]', '{"mcpServers":{}}')
  for (let i = 0; i < 40; i++) {
    if (await evaluate(`window.calls.filter((c) => c[0] === 'mcpWriteConfig').length > 0`)) break
    await pause(100)
  }
  const writeCall = await evaluate(`window.calls.find((c) => c[0] === 'mcpWriteConfig')`)
  assert.deepEqual(writeCall, ['mcpWriteConfig', 'global', '{"mcpServers":{}}', { path: '/agent/mcp.json', content: globalBase }], 'valid JSON saves after the debounce against the text the user edited')
  const externallySaved = '{"mcpServers":{"from-cli":{"url":"https://example.test/mcp"}}}'
  await typeInto('textarea[aria-label="Global config"]', '{"mcpServers":{"draft":{"command":"node"}}}')
  await evaluate(`window.replaceGlobalMcpFile(${JSON.stringify(externallySaved)})`)
  await click('button[aria-label="Refresh"]')
  await pause(850)
  assert.deepEqual(await evaluate(`window.calls.filter(c => c[0] === 'mcpWriteConfig')`), [writeCall], 'a pending whole-file draft cannot replace newer saved text')
  assert.ok(await evaluate(`document.body.textContent.includes('The saved JSON changed')`))
  await evaluate(`Array.from(document.querySelectorAll('button')).find(node => node.textContent === 'Load saved JSON').click()`)
  await pause(160)
  assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Global config"]').value`), externallySaved)
  await click('button[aria-controls="mcp-json-config"]')

  // 9. zh-CN renders the section.
  await evaluate(`window.setLocale('zh-CN')`)
  await pause(300)
  const zhRow = await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))})?.textContent ?? ''`)
  assert.ok(zhRow.includes('全局'), 'zh-CN scope badge renders')
  assert.ok(await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '添加服务器')`), 'zh-CN add button renders')
  await typeInto('input[aria-label="搜索 MCP 服务器"]', '知识与推理')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-mcp-preset]'), node => node.dataset.mcpPreset)`), ['sequential-thinking', 'huggingface'])
  await typeInto('input[aria-label="搜索 MCP 服务器"]', '')
  await screenshot('zh-CN')

  // Expanding OAuth in a short window must leave only the fields scrollable.
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false })
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '添加服务器').click()`)
  await pause(250)
  await switchTransport('HTTP')
  await click('[role=dialog] [aria-controls="mcp-oauth-options"]')
  await pause(200)
  await screenshot('zh-CN-transport')
  assert.ok(await evaluate(`(() => {
    const hint = window.fieldByLabel('提供商认证').labels[0].parentElement.nextElementSibling
    return hint.offsetHeight <= parseFloat(getComputedStyle(hint).lineHeight) + 1 && hint.scrollWidth <= hint.clientWidth
  })()`), 'the provider hint fits on one line without clipping')
  const editorPosition = () => evaluate(`(() => {
    const dialog = document.querySelector('[role=dialog]')
    const { top, bottom } = dialog.getBoundingClientRect()
    const title = dialog.querySelector('h2').getBoundingClientRect()
    const fields = dialog.querySelector('[data-form-items]')
    return { top, bottom, center: innerHeight / 2, titleY: title.top + title.height / 2, scroll: fields.scrollTop }
  })()`)
  const expanded = await editorPosition()
  const wheel = async y => {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y, deltaX: 0, deltaY: 240 })
    await pause(200)
  }
  await wheel(expanded.titleY)
  assert.deepEqual(await editorPosition(), expanded, 'scrolling over the title cannot move the expanded dialog')
  await wheel(expanded.center)
  const scrolled = await editorPosition()
  assert.ok(scrolled.scroll > expanded.scroll, 'the expanded OAuth fields scroll inside the dialog')
  assert.ok(Math.abs(scrolled.top + scrolled.bottom - 2 * scrolled.center) <= 1, 'the editor stays centered')
  await screenshot('zh-CN-oauth')
  await evaluate(`[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === '取消').click()`)
  await send('Emulation.clearDeviceMetricsOverride')

  // 9b. zh-TW renders the section in Traditional Chinese.
  await evaluate(`window.setLocale('zh-TW')`)
  await pause(300)
  const twRow = await evaluate(`document.querySelector(${JSON.stringify(rowSelector('beui'))})?.textContent ?? ''`)
  assert.ok(twRow.includes('全域'), 'zh-TW scope badge renders')
  assert.ok(await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '新增伺服器')`), 'zh-TW add button renders')
  await screenshot('zh-TW')
  await evaluate(`document.documentElement.classList.add('dark'); document.getElementById('mcp-catalog-title').scrollIntoView({ block: 'start' });`)
  await pause(250)
  await screenshot('catalog-dark-squircle')

  assert.deepEqual(exceptions, [], 'no renderer exceptions')
  console.log('PASS: native roster + statuses, visual and JSON editors, catalog setup, OAuth, toolbar and disclosure, reflow, all three locales')
} finally {
  try { ws?.close() } catch {}
  try { child?.kill() } catch {}
  try { await server?.close() } catch {}
}

await checkMcpIpc(workIqEntry)
