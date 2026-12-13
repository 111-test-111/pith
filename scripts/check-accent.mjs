/**
 * Accent color in isolated Electron; no model calls or user data.
 * Mount the real AppearanceSection and useAccent store. Only preset swatches
 * are offered; choices apply in both themes and survive a reload. Legacy
 * custom colors and unknown ids must boot with the default indigo preset.
 *
 * PI_ACCENT_SCREENSHOT_DIR retains the light/dark gallery.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electron from 'electron'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const repo = resolve('.')
const temporary = await mkdtemp(join(tmpdir(), 'pith-accent-'))
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const fixturePath = '/__accent-check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {ThemeProvider} from 'next-themes';
import {I18nProvider} from '/src/i18n/index.tsx';
import {AppearanceSection} from '/src/components/app/settings/AppearanceSection.tsx';
import {useAccent,applyAccent,ACCENT_PRESETS} from '/src/lib/accent.ts';
import '/src/styles.css';
window.pi={platform:'darwin'};
window.presetIds=ACCENT_PRESETS.map(({id})=>id);
function Shell(){
  const [accent,setAccent]=useAccent();
  React.useLayoutEffect(()=>{applyAccent(accent)},[accent]);
  return React.createElement(I18nProvider,null,
    React.createElement(ThemeProvider,{attribute:'class',defaultTheme:'light'},
      React.createElement('div',{style:{maxWidth:720,padding:24}},
        React.createElement(AppearanceSection,{accent,onAccentChange:setAccent}))));
}
window.checkRoot=createRoot(document.getElementById('root'));flushSync(()=>window.checkRoot.render(React.createElement(Shell)));
window.token=(name)=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const swatches=()=>Array.from(document.querySelectorAll('button[aria-pressed]'));
const presetId=(button)=>window.presetIds.find((id)=>button.getAttribute('aria-label')?.includes(id));
window.read=()=>{
  const buttons=swatches();
  return {
    accent:document.documentElement.dataset.accent||null,
    storedAccent:localStorage.getItem('pi-app:accent'),
    customVars:Array.from(document.documentElement.style).filter((name)=>name.startsWith('--custom-primary')),
    primary:window.token('--primary'),
    primaryForeground:window.token('--primary-foreground'),
    ring:window.token('--ring'),
    swatches:buttons.map(presetId),
    selected:buttons.filter((button)=>button.getAttribute('aria-pressed')==='true').map(presetId),
    hasCustomControl:!!document.querySelector('[data-accent-custom-well], [data-accent-picker], input[type="color"]')
  };
};
window.clickPreset=(id)=>{
  const button=swatches().find((candidate)=>presetId(candidate)===id);
  if(!button) throw new Error('no preset well for '+id);
  button.click();
};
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
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');app.whenReady().then(()=>{const w=new BrowserWindow({width:1100,height:860,show:false,webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});});app.on('window-all-closed',()=>app.quit());`)
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(output)), 15000)
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Electron exited: ' + code)) })
    child.stderr.on('data', (chunk) => { output += chunk; const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output); if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]) } })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) { page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page'); if (!page) await pause(50) }
  assert(page)
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), exceptions = []
  ws.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) } if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params) })
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, (msg) => msg.error ? reject(msg.error) : resolve(msg.result)); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value }
  await send('Runtime.enable')
  await send('Page.enable')
  const waitFor = async (expression) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await pause(50) } throw new Error('fixture never settled: ' + expression) }
  const ready = `typeof window.read === 'function' && document.documentElement.classList.contains('light') && !!document.querySelector('button[aria-pressed]')`
  const reload = async () => {
    // Page.reload acknowledges navigation before the new document is ready.
    // Wait for its load event before evaluating the swatches again.
    let onLoad
    const loaded = new Promise(resolve => {
      onLoad = event => { if (JSON.parse(event.data).method === 'Page.loadEventFired') resolve() }
    })
    ws.addEventListener('message', onLoad)
    try {
      await send('Page.reload')
      await loaded
    } finally {
      ws.removeEventListener('message', onLoad)
    }
    await waitFor(ready)
  }
  const checkAccent = async (id, primary) => {
    const state = await evaluate('window.read()')
    assert.equal(state.accent, id, 'the root uses the expected preset')
    assert.deepEqual(state.selected, [id], 'only the active preset is pressed')
    assert.equal(state.primary, primary, 'the expected preset color applies')
    assert.equal(state.ring, state.primary, 'the ring follows the primary')
    assert.equal(state.hasCustomControl, false, 'no custom accent well or picker is available')
    assert.deepEqual(state.customVars, [], 'no custom accent tokens are applied')
    return state
  }
  await waitFor(ready)

  const shotDir = process.env.PI_ACCENT_SCREENSHOT_DIR
  const shoot = async (name) => {
    if (!shotDir) return
    const image = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(shotDir, name), Buffer.from(image.data, 'base64'))
  }
  if (shotDir) await mkdir(shotDir, { recursive: true })

  const indigo = 'oklch(0.52 0.185 275)'
  const initial = await checkAccent('indigo', indigo)
  assert.equal(initial.storedAccent, null, 'fresh profile has nothing stored yet')
  assert.equal(initial.swatches.length, 12, 'twelve preset wells render')
  assert.equal(initial.swatches[0], 'indigo', 'the hue walk starts at the default')
  assert.deepEqual(initial.swatches, await evaluate('window.presetIds'), 'only the presets render in hue order')
  await shoot('light-default.png')

  await evaluate(`window.clickPreset('sky')`)
  await waitFor(`window.read().selected.includes('sky')`)
  const sky = await checkAccent('sky', 'oklch(0.55 0.13 235)')
  assert.equal(sky.storedAccent, 'sky', 'the preset choice persists')
  assert.equal(sky.primaryForeground, 'oklch(0.985 0.002 235)')
  await evaluate(`document.documentElement.classList.replace('light','dark')`)
  const skyDark = await checkAccent('sky', 'oklch(0.72 0.11 235)')
  assert.equal(skyDark.primaryForeground, 'oklch(0.14 0.03 235)')
  await shoot('dark-sky.png')
  await evaluate(`document.documentElement.classList.replace('dark','light')`)

  await evaluate(`window.clickPreset('rose')`)
  await waitFor(`window.read().selected.includes('rose')`)
  const rose = await checkAccent('rose', 'oklch(0.55 0.175 15)')
  assert.equal(rose.storedAccent, 'rose', 'switching replaces the saved preset')
  await reload()
  await checkAccent('rose', rose.primary)

  // Even a valid remembered hex must not reactivate the former custom slot.
  await evaluate(`localStorage.setItem('pi-app:accent','custom');localStorage.setItem('pi-app:accent-custom','#ff8800')`)
  await reload()
  await checkAccent('indigo', indigo)

  await evaluate(`localStorage.setItem('pi-app:accent','banana')`)
  await reload()
  await checkAccent('indigo', indigo)

  assert.deepEqual(exceptions, [], 'no renderer exceptions: ' + JSON.stringify(exceptions.map((entry) => entry.exceptionDetails?.exception?.description ?? entry)))

  console.log('check-accent: all assertions passed')
} finally {
  try { ws?.close() } catch { /* already closed */ }
  child?.kill('SIGTERM')
  await server?.close()
}
