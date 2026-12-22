/**
 * Sidebar tint in isolated Electron. Exercise persistence, live appearance
 * changes and the narrow-window sheet without a session or user data.
 * PI_SIDEBAR_GLASS_SCREENSHOT_DIR retains the light/dark × on/off gallery.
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
const temporary = await mkdtemp(join(tmpdir(), 'pith-sidebar-glass-'))
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const fixturePath = '/__sidebar-glass-check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {AnimatedSidebarProvider,AnimatedSidebar,AnimatedSidebarContent,AnimatedSidebarInset} from '/src/components/motion/animated-sidebar.tsx';
import {WindowTitlebar} from '/src/components/app/WindowTitlebar.tsx';
import {useSidebarTint} from '/src/lib/sidebar-tint.ts';
import '/src/styles.css';
window.pi={platform:'darwin'};document.documentElement.dataset.platform='darwin';
const sessions=['Refactor the rewind engine','Fix sidebar drag reorder','Write release notes','Investigate terminal flicker','Update beUI components'];
function Shell(){
  const [tint,setTint]=useSidebarTint();window.setTint=setTint;
  return React.createElement(AnimatedSidebarProvider,{className:'h-full'},
    React.createElement(AnimatedSidebar,{ariaLabel:'Sessions',collapsible:'offcanvas',panelClassName:'h-full'},
      React.createElement(AnimatedSidebarContent,{className:tint?'workspace-sidebar-tint':''},
        sessions.map(label=>React.createElement('div',{key:label,style:{padding:'10px 8px',fontSize:13}},label)))),
    React.createElement(AnimatedSidebarInset,{className:'overflow-hidden bg-background'},
      React.createElement(WindowTitlebar),
      React.createElement('div',{style:{padding:24,color:'var(--muted-foreground)',fontSize:13}},'conversation column')));
}
window.checkRoot=createRoot(document.getElementById('root'));flushSync(()=>window.checkRoot.render(React.createElement(Shell)));
window.read=()=>{
  const content=document.querySelector('[data-slot="sidebar-content"]');
  const title=getComputedStyle(document.querySelector('[data-window-titlebar]'));
  return {
    gradient:getComputedStyle(content).backgroundImage,
    base:getComputedStyle(content.parentElement).backgroundColor,
    title:[title.backgroundColor,title.backgroundImage,title.backdropFilter,getComputedStyle(document.body).backgroundColor],
    stored:localStorage.getItem('pi-app:sidebar-glass')
  };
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
  await waitFor(`!!document.querySelector('[data-slot="sidebar"]')`)
  await evaluate(`document.fonts.ready`)
  await pause(300)

  const shotDir = process.env.PI_SIDEBAR_GLASS_SCREENSHOT_DIR
  const shoot = async (name) => {
    if (!shotDir) return
    const image = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(shotDir, name), Buffer.from(image.data, 'base64'))
  }
  if (shotDir) await mkdir(shotDir, { recursive: true })

  const read = () => evaluate('window.read()')
  const toggle = async value => {
    await evaluate(`window.setTint(${value})`)
    await waitFor(`(window.read().gradient !== 'none') === ${value}`)
    return read()
  }
  const on = await read()
  assert.equal(on.stored, null, 'fresh profile has no stored value')
  assert.match(on.gradient, /linear-gradient/)
  await shoot('light-on.png')
  await evaluate(`document.documentElement.classList.add('dark')`)
  const dark = await read()
  assert.notEqual(dark.gradient, on.gradient, 'dark mode retints the sidebar')
  assert.notEqual(dark.base, on.base)
  await shoot('dark-on.png')
  await evaluate(`document.documentElement.dataset.accent='rose'`)
  const rose = await read()
  assert.notEqual(rose.gradient, dark.gradient, 'the selected accent changes the sidebar gradient')
  assert.deepEqual(rose.title, dark.title, 'changing the accent leaves the titlebar background alone')
  await evaluate(`delete document.documentElement.dataset.accent`)
  const darkOff = await toggle(false)
  assert.deepEqual(darkOff.title, dark.title, 'the dark titlebar stays unchanged')
  await shoot('dark-off.png')
  await evaluate(`document.documentElement.classList.remove('dark')`)
  const off = await read()
  assert.equal(off.gradient, 'none')
  assert.equal(off.stored, 'off')
  assert.deepEqual(off.title, on.title, 'the light titlebar stays unchanged')
  await shoot('light-off.png')
  const restored = await toggle(true)
  assert.equal(restored.stored, 'on')
  assert.equal(restored.gradient, on.gradient)

  const reload = async () => {
    await send('Page.reload')
    await waitFor(`document.querySelector('[data-slot="sidebar-content"]') && typeof window.read === 'function'`)
    await pause(300)
    return read()
  }
  await toggle(false)
  assert.deepEqual(await reload(), off, 'a saved off preference survives a reload')
  await evaluate(`localStorage.setItem('pi-app:sidebar-glass','banana')`)
  assert.equal((await reload()).gradient, on.gradient, 'an invalid preference falls back to enabled')

  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 860, deviceScaleFactor: 1, mobile: false })
  await waitFor(`!!document.querySelector('[data-mobile="true"] [data-slot="sidebar-content"]')`)
  assert.equal((await read()).gradient, on.gradient, 'the sheet uses the same tint')
  assert.deepEqual((await toggle(false)).title, on.title)
  await send('Emulation.clearDeviceMetricsOverride')
  await waitFor(`!!document.querySelector('[data-slot="sidebar"]')`)
  assert.equal((await read()).gradient, 'none', 'the mobile change survives the return to desktop')

  assert.deepEqual(exceptions, [], 'no renderer exceptions: ' + JSON.stringify(exceptions.map((entry) => entry.exceptionDetails?.exception?.description ?? entry)))

  console.log('check-sidebar-glass: all assertions passed')
} finally {
  try { ws?.close() } catch { /* already closed */ }
  child?.kill('SIGTERM')
  await server?.close()
}
