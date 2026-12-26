/**
 * Removing a model from a provider takes effect on the click: the row leaves
 * the list before the save lands, and a later inventory refetch (which may
 * still describe the old composition) does not bring it back.
 * Also exercise provider and model tests under OAuth in isolated Electron.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-provider-rows-'))
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const fixturePath = '/__provider-rows-check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {I18nProvider} from '/src/i18n/index.tsx';
import {ProviderDetail} from '/src/components/app/settings/providers/ProviderDetail.tsx';
import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
// The inventory stays as the SDK composed it *before* the removal: only the
// local draft knows the carrier is gone, exactly like a save still in flight.
window.inventory=[
  {id:'alpha-1',name:'Alpha One',contextWindow:128000,maxTokens:4096,reasoning:false,input:['text'],available:true,source:'custom',hasOverride:false,hidden:false},
  {id:'beta-2',name:'Beta Two',contextWindow:128000,maxTokens:4096,reasoning:false,input:['text'],available:true,source:'custom',hasOverride:false,hidden:false},
  {id:'builtin-3',name:'Builtin Three',label:'hf cache',contextWindow:64000,maxTokens:4096,reasoning:true,input:['text'],available:true,source:'builtin',hasOverride:false,hidden:false}
];
window.mutateCalls=0;window.flushCalls=0;window.inventoryCalls=0;window.releaseFlush=null;
window.pi={providerModels:async()=>{window.inventoryCalls++;return window.inventory},
  testModel:async(id,model,mode)=>{window.lastTest={id,model,mode};return {ok:true,latencyMs:42,responseText:'OK'}},
  onAuthPrompt:()=>()=>{},onAuthDismiss:()=>()=>{},onAuthNotify:()=>()=>{},
  logout:async()=>{},cancelLogin:async()=>{},login:async()=>{},replyAuth:async()=>{}};
const provider={id:'acme',name:'Acme',authTypes:['api_key'],authenticated:false,canLogin:false,builtin:false,custom:true,discoverable:true,modelCount:3};
function Fixture(){
  const [current,setCurrent]=React.useState(provider);
  window.showUltra=()=>setCurrent({...provider,id:'google-ai-ultra',name:'Google AI Ultra',authTypes:['oauth'],canLogin:true,builtin:true,custom:false});
  window.connectUltra=()=>setCurrent({...current,authenticated:true,authType:'oauth'});
  window.showKimi=authType=>setCurrent({...provider,id:'kimi-coding',name:'Kimi For Coding',authTypes:['api_key','oauth'],
    authenticated:true,authType,canLogin:true,builtin:true});
  const [config,setConfig]=React.useState({providers:{acme:{models:[{id:'alpha-1'},{id:'beta-2'}]},
    'kimi-coding':{models:[{id:'beta-2',reasoning:true}]}}});
  const [savedAt,setSavedAt]=React.useState(0);
  const configRef=React.useRef(config);configRef.current=config;
  window.config=()=>configRef.current;
  const flush=()=>{window.flushCalls++;return new Promise((resolve)=>{window.releaseFlush=()=>{window.releaseFlush=null;setSavedAt(Date.now());resolve(true)}}) };
  window.mutate=(updater,immediate)=>{window.mutateCalls++;const next=updater(configRef.current);configRef.current=next;setConfig(next);if(immediate)void flush()};
  return React.createElement(ProviderDetail,{key:current.id,provider:current,config,mutate:window.mutate,flush,savedAt,saving:false,onBack:()=>{},onRefresh:async()=>{}});
}
createRoot(document.getElementById('root')).render(React.createElement(I18nProvider,null,React.createElement(Fixture)));
window.fixtureReady=true;
</script></body></html>`

let child, ws, server
try {
  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error',
    cacheDir: join(temporary, 'vite'), resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react(), tailwindcss(), { name: 'fixture', configureServer(server) {
      server.middlewares.use(fixturePath, async (_req, res, next) => {
        try { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(fixturePath, fixture)) } catch (error) { next(error) }
      })
    } }], server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');app.whenReady().then(()=>{const w=new BrowserWindow({width:1000,height:900,webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});});app.on('window-all-closed',()=>app.quit());`)
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  let output = ''
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(output)), 15000)
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Electron exited: ' + code)) })
    child.stderr.on('data', (chunk) => {
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]) }
    })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) { page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page'); if (!page) await pause(50) }
  assert(page)
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), exceptions = []
  ws.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) } if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails) })
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, (msg) => msg.error ? reject(msg.error) : resolve(msg.result)); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value }
  await send('Runtime.enable')
  const waitFor = async (expression) => { for (let i = 0; i < 150; i++) { if (await evaluate(`Boolean(${expression})`)) return; await pause(100) } throw new Error('Timed out: ' + expression + '\n' + JSON.stringify(exceptions)) }
  const rowIds = () => evaluate('[...document.querySelectorAll("[data-provider-model]")].map((row) => row.dataset.providerModel)')

  await waitFor('document.querySelectorAll("[data-provider-model]").length === 3')
  assert.deepEqual(await rowIds(), ['alpha-1', 'beta-2', 'builtin-3'])
  // A registry model with no carrier is not deletable, a carrier-backed one is.
  assert.equal(await evaluate('Boolean(document.querySelector(\'[data-provider-model=builtin-3] button[aria-label="Remove"]\'))'), false, 'a builtin-only model offers no delete action')
  assert.equal(await evaluate('Boolean(document.querySelector(\'[data-provider-model=alpha-1] button[aria-label="Remove"]\'))'), true, 'a carrier-backed model offers a delete action')

  await evaluate('document.querySelector(\'[data-provider-model=alpha-1] button[aria-label="Remove"]\').click()')
  // Deliberately do not let the save settle yet.
  assert.equal(await evaluate('window.flushCalls'), 1, 'removing a model saves immediately')
  assert.deepEqual(await rowIds(), ['beta-2', 'builtin-3'], 'the removed row leaves the list on the click, before the save settles')
  assert.deepEqual(
    await evaluate('JSON.stringify(window.config().providers.acme.models)'),
    JSON.stringify([{ id: 'beta-2' }]),
    'the draft drops only the removed carrier'
  )

  // A recomposition that still describes the old inventory must not resurrect it.
  await evaluate('window.releaseFlush()')
  await pause(300)
  assert((await evaluate('window.inventoryCalls')) >= 2, 'the inventory refetches after the save lands')
  assert.deepEqual(await rowIds(), ['beta-2', 'builtin-3'], 'a stale inventory cannot bring the removed row back')
  assert.equal(await evaluate('window.flushCalls'), 1, 'the removal saves once')

  if (process.env.PI_PROVIDER_SCREENSHOT_DIR) {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(process.env.PI_PROVIDER_SCREENSHOT_DIR, { recursive: true })
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(process.env.PI_PROVIDER_SCREENSHOT_DIR, 'provider-model-rows.png'), Buffer.from(shot.data, 'base64'))
  }

  const filter = async text => {
    await evaluate(`(()=>{const el=document.querySelector('[data-provider-detail] input[placeholder*="Search"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
    await pause(100)
  }
  await filter('hf cache')
  assert.deepEqual(await rowIds(),['builtin-3'])
  assert.match(await evaluate(`document.querySelector('[data-provider-model]').textContent`),/hf cache/)
  await evaluate('window.showUltra()')
  await waitFor(`document.body.textContent.includes('Sign in with Google')`)
  assert.match(await evaluate('document.body.textContent'),/monthly allowance/)
  await evaluate(`window.testButton=scope=>[...scope.querySelectorAll('button')].find(el=>el.textContent.trim()==='Test connection')`)
  assert.equal(await evaluate('!!window.testButton(document)'), false, 'sign-in precedes an OAuth-only provider test')
  await evaluate('window.connectUltra()')
  await waitFor('window.testButton(document)')
  await evaluate('window.testButton(document).click()')
  await waitFor('window.releaseFlush')
  await evaluate('window.releaseFlush()')
  await waitFor(`document.body.textContent.includes('Connected · 42 ms')`)
  assert.deepEqual(await evaluate('window.lastTest'), { id: 'google-ai-ultra', model: { id: 'builtin-3' }, mode: 'saved' })
  await evaluate(`document.querySelector('[data-provider-model=builtin-3] button[aria-label^="Edit"]').click()`)
  await waitFor(`document.querySelector('[role=dialog]') && window.testButton(document.querySelector('[role=dialog]'))`)
  await evaluate(`window.testButton(document.querySelector('[role=dialog]')).click()`)
  await waitFor('window.releaseFlush')
  await evaluate('window.releaseFlush()')
  await waitFor(`document.querySelector('[role=dialog]').textContent.includes('Connected · 42 ms · OK')`)
  assert.equal(await evaluate('window.lastTest.mode'), 'override')
  assert.equal(await evaluate('window.lastTest.model.id'), 'builtin-3')
  await evaluate(`window.showKimi('api_key')`)
  await waitFor(`document.querySelector('[data-provider-detail=kimi-coding] input[type=password]') && window.testButton(document)`)
  await evaluate(`window.showKimi('oauth')`)
  await waitFor(`!document.querySelector('input[type=password]') && window.testButton(document)`)
  await evaluate(`document.querySelector('[data-provider-model=beta-2] button[aria-label^="Edit"]').click()`)
  await waitFor(`document.querySelector('[role=dialog]') && window.testButton(document.querySelector('[role=dialog]'))`)
  await evaluate(`window.testButton(document.querySelector('[role=dialog]')).click()`)
  await waitFor('window.releaseFlush')
  await evaluate('window.releaseFlush()')
  await waitFor(`document.querySelector('[role=dialog]').textContent.includes('Connected · 42 ms · OK')`)
  assert.deepEqual(await evaluate('window.lastTest'), { id: 'kimi-coding', model: { id: 'beta-2', reasoning: true }, mode: 'draft' })
  assert.deepEqual(exceptions, [], 'no uncaught renderer exceptions')
  console.log('PASS: provider model deletion survives recomposition and OAuth tests reach both connection actions')
} finally {
  ws?.close()
  if (child && child.exitCode === null) { const exited = new Promise((r) => child.once('exit', r)); child.kill(); await exited }
  await server?.close()
  const { rm } = await import('node:fs/promises')
  await rm(temporary, { recursive: true, force: true })
}
