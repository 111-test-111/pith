/**
 * Accent color in isolated Electron; no model calls or user data.
 * Mount the real AppearanceSection and useAccent store. Only preset swatches
 * are offered; choices apply in both themes and survive a reload. Legacy
 * custom colors and unknown ids must boot with the default indigo preset.
 * Check rendered contrast and Markdown link interaction across the palette.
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
import {Markdown} from '/src/lib/markdown.tsx';
import '/src/styles.css';
window.pi={platform:'darwin'};
window.presetIds=ACCENT_PRESETS;
function Shell(){
  const [accent,setAccent]=useAccent();
  React.useLayoutEffect(()=>{applyAccent(accent)},[accent]);
  return React.createElement(I18nProvider,null,
    React.createElement(ThemeProvider,{attribute:'class',defaultTheme:'light'},
      React.createElement('div',{style:{maxWidth:720,padding:24}},
        React.createElement(Markdown,null,'[Read](#one) [\`More\`](#two)'),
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
// Resolve wide-gamut and relative colors through Chromium's sRGB canvas.
const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
const rgb=(color)=>{
  ctx.clearRect(0,0,1,1);
  ctx.fillStyle=color;
  ctx.fillRect(0,0,1,1);
  return Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3);
};
window.palette=()=>{
  const [plain,active]=document.querySelectorAll('[data-markdown-link]');
  const code=getComputedStyle(active.querySelector('code'));
  const chip=document.querySelector('button[aria-pressed=true]');
  return {
    primary:rgb(window.token('--primary')), selected:rgb(window.token('--accent')),
    swatch:rgb(getComputedStyle(chip).backgroundColor), mark:rgb(getComputedStyle(chip.firstElementChild).backgroundColor),
    background:rgb(window.token('--background')), rest:rgb(getComputedStyle(plain).color),
    active:rgb(getComputedStyle(active).color), code:rgb(code.color), codeBackground:rgb(code.backgroundColor)
  };
};
</script></body></html>`

function luminance(rgb) {
  const [r, g, b] = rgb.map(value => value / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const first = luminance(a), second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}
const chroma = rgb => Math.max(...rgb) - Math.min(...rgb)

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
  const checkAccent = async (id) => {
    const state = await evaluate('window.read()')
    assert.equal(state.accent, id, 'the root uses the expected preset')
    assert.deepEqual(state.selected, [id], 'only the active preset is pressed')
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

  const initial = await checkAccent('indigo')
  assert.equal(initial.storedAccent, null, 'fresh profile has nothing stored yet')
  assert.equal(initial.swatches.length, 12, 'twelve preset wells render')
  assert.equal(initial.swatches[0], 'indigo', 'the hue walk starts at the default')
  assert.deepEqual(initial.swatches, await evaluate('window.presetIds'), 'only the presets render in hue order')
  await shoot('light-default.png')

  await evaluate(`window.clickPreset('sky')`)
  await waitFor(`window.read().selected.includes('sky')`)
  const sky = await checkAccent('sky')
  assert.equal(sky.storedAccent, 'sky', 'the preset choice persists')
  assert.notEqual(sky.primary, initial.primary)
  await evaluate(`document.documentElement.classList.replace('light','dark')`)
  const skyDark = await checkAccent('sky')
  assert.notEqual(skyDark.primary, sky.primary)
  await shoot('dark-sky.png')

  const target = `document.querySelector('a[href="#two"]')`
  for (const theme of ['dark', 'light']) {
    await evaluate(`document.documentElement.className='${theme}'`)
    const point = await evaluate(`(() => {const r=${target}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await waitFor(`${target}.matches(':hover')`)
    const colors = new Set()
    for (const id of initial.swatches) {
      await evaluate(`window.clickPreset('${id}')`)
      await waitFor(`window.read().selected.includes('${id}')`)
      const { primary, selected, swatch, mark, background, rest, active, code, codeBackground } = await evaluate('window.palette()')
      const label = `${theme} ${id}`
      colors.add(primary.join())
      if (theme === 'dark') {
        assert.deepEqual(swatch, primary, label + ' previews the active color')
        assert.ok(contrast(mark, swatch) >= 3, label + ' selection mark remains visible')
        assert.ok(contrast(primary, selected) >= 4.5, label + ' is readable on selected rows')
      }
      assert.ok(chroma(active) > chroma(rest) && luminance(active) > luminance(rest), label + ' hover is more vivid and brighter')
      assert.deepEqual(code, active, label + ' inline code follows its link')
      assert.ok(contrast(rest, background) >= 4.5 && contrast(active, background) >= 4.5 && contrast(code, codeBackground) >= 4.5,
        label + ' links remain readable at rest and on hover')
    }
    assert.equal(colors.size, initial.swatches.length, theme + ' renders a distinct color for each preset')
    const hover = await evaluate('window.palette().active')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    await evaluate('document.querySelector("[data-markdown-link]").focus()')
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await waitFor(`${target}.matches(':focus-visible')`)
    assert.deepEqual(await evaluate('window.palette().active'), hover, theme + ' keyboard focus matches hover')
    await evaluate('document.activeElement.blur()')
  }

  await evaluate(`window.clickPreset('rose')`)
  await waitFor(`window.read().selected.includes('rose')`)
  const rose = await checkAccent('rose')
  assert.equal(rose.storedAccent, 'rose', 'switching replaces the saved preset')
  await reload()
  assert.equal((await checkAccent('rose')).primary, rose.primary)

  // Even a valid remembered hex must not reactivate the former custom slot.
  await evaluate(`localStorage.setItem('pi-app:accent','custom');localStorage.setItem('pi-app:accent-custom','#ff8800')`)
  await reload()
  assert.equal((await checkAccent('indigo')).primary, initial.primary)

  await evaluate(`localStorage.setItem('pi-app:accent','banana')`)
  await reload()
  assert.equal((await checkAccent('indigo')).primary, initial.primary)

  assert.deepEqual(exceptions, [], 'no renderer exceptions: ' + JSON.stringify(exceptions.map((entry) => entry.exceptionDetails?.exception?.description ?? entry)))

  console.log('check-accent: all assertions passed')
} finally {
  try { ws?.close() } catch { /* already closed */ }
  child?.kill('SIGTERM')
  await server?.close()
}
