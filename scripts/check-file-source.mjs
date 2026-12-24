/** Real Chromium source windows: highlighting, text fidelity, wrapping and find. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(import.meta.dirname, '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-file-source-'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
let server, child, ws
try {
  const longSource = Array.from({ length: 14000 }, (_, index) => {
    if (index === 11999) return '/*'
    if (index === 13039) return '*/'
    return `export const line${index + 1} = (items: string[]) => items.map((item, i) => ({ id: i + ${index}, value: item.trim() }));`
  }).join('\n')
  const samples = {
    'AGENTS.md': await readFile(join(repo, 'AGENTS.md'), 'utf8'),
    'wrapped.md': ('## Long section\n' + 'Measured wrapped text. '.repeat(12) + '\n').repeat(80),
    'unicode.md': '# Unicode\r\n\r\n' + '**中文 😀 café**\tSDK '.repeat(80) + '\r\nlast line',
    'long.json': '{\n"body": "' + 'token '.repeat(60000) + 'NEEDLE ' + 'end '.repeat(1000) + '"\n}\n"last line"',
    'window.ts': longSource,
    'anchor.ts': longSource.replace('line1 ', 'firstLine '),
  }
  const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {FileSource} from '/src/components/app/FileSource.tsx';
import {setCodeThemes} from '/src/lib/code-theme-settings.ts';window.setCodeThemes=setCodeThemes;
import {useWheelScroll} from '/src/lib/hooks/use-wheel-scroll.ts';
function Pane({children}) {
  const body = React.useRef(null)
  useWheelScroll(body)
  return React.createElement('div',{id:'pane',ref:body,style:{width:500,height:720,display:'flex',flexDirection:'column'}},children)
}
import {I18nProvider} from '/src/i18n/index.tsx';
import {FileBrowserStore} from '/src/state/file-browser-store.ts';
import {searchFile} from '/src/lib/file-search.ts';import '/src/styles.css';
window.samples=${JSON.stringify(samples)};window.files=new FileBrowserStore();
window.state={name:'AGENTS.md',wrap:false,search:undefined,visit:0};
const root=createRoot(document.getElementById('root'));
window.durations=[];
window.show=(patch={})=>{Object.assign(state,patch);const text=samples[state.name];window.sourceText=text;
root.render(React.createElement(React.StrictMode,null,React.createElement(I18nProvider,null,
React.createElement(Pane,null,
React.createElement(React.Profiler,{id:'source',onRender:(_,phase,ms)=>durations.push(ms)},
React.createElement(FileSource,{key:state.mount,text,store:files,tab:{path:'/fixture/'+state.name,cwd:'/fixture',view:'source',visit:state.visit,treeOpen:true,line:state.line},wrap:state.wrap,search:state.search}))))))};
window.find=query=>show({search:{result:searchFile(sourceText,query,{matchCase:true,wholeWord:false,regex:false}),current:0}});
show();</script></body></html>`
  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error', cacheDir: join(temporary, 'vite'), resolve: { alias: { '@': join(repo, 'src/renderer/src') } }, plugins: [react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }), tailwindcss(), { name: 'source-fixture', configureServer(server) { server.middlewares.use(async (req, res, next) => { if (req.url !== '/fixture.html') return next(); try { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/fixture.html', fixture)) } catch (error) { next(error) } }) } }], server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } } })
  await server.listen()
  await symlink(join(repo, 'node_modules'), join(temporary, 'node_modules'))
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');app.whenReady().then(()=>{const w=new BrowserWindow({show:false,width:850,height:850,webPreferences:{backgroundThrottling:false}});w.loadURL('http://127.0.0.1:${server.httpServer.address().port}/fixture.html')});app.on('window-all-closed',()=>app.quit());`)
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(stderr)), 15000)
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited ' + code + stderr)) })
    child.stderr.on('data', chunk => { stderr += chunk; const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(stderr); if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]) } })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) { page = (await (await fetch(endpoint + '/json/list')).json()).find(page => page.type === 'page'); if (!page) await pause(50) }
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }))
  let seq = 0
  const pending = new Map(), exceptions = []
  ws.addEventListener('message', event => { const message = JSON.parse(event.data); if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id) } else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails) })
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, message => message.error ? reject(message.error) : resolve(message.result)); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result?.value }
  const waitFor = async (expression, label) => { const deadline = Date.now() + 20000; while (Date.now() < deadline) { if (await evaluate(expression)) return; await pause(50) } throw new Error('Timeout: ' + label + JSON.stringify(exceptions)) }
  const fidelity = async () => {
    const result = await evaluate(`(()=>{const lines=sourceText.split('\\n');return [...document.querySelectorAll('[data-source-line]')].map(row=>{const line=lines[+row.dataset.sourceLine-1],text=row.lastElementChild.textContent,offset=+(row.dataset.sourceOffset||0);return {line:+row.dataset.sourceLine,actual:text,expected:line.slice(offset,offset+text.length),missing:!!line&&!text}}).filter(row=>row.missing||row.actual!==row.expected)})()`)
    assert.deepEqual(result, [], 'every mounted source segment preserves its exact original text')
  }
  const highlight = `document.querySelector('[data-file-source] [style*=agent-code-light]')!==null`
  const paintLine = (patch, line) => evaluate(`new Promise(resolve=>{
    const start=performance.now();
    let source;
    show(${JSON.stringify(patch)});
    const tick=()=>{
      const elapsed=performance.now()-start;
      const row=document.querySelector('[data-source-line="${line}"]');
      if(row && row.textContent.includes('line${line}')) {
        source ??= elapsed;
        const colors=[...row.querySelectorAll('[data-agent-code-token]')].map(token=>token.style.getPropertyValue('--agent-code-light'));
        if(colors.length) return resolve({source,highlight:elapsed,colors});
      }
      if(elapsed<15000) requestAnimationFrame(tick);
      else resolve(null);
    };
    requestAnimationFrame(tick);
  })`)
  await send('Runtime.enable')
  await waitFor(highlight, 'real Markdown worker tokens')
  await fidelity()
  await evaluate('show({wrap:true})'); await pause(250)
  await fidelity()
  for (const dark of [false, true]) {
    await evaluate(`document.documentElement.classList.toggle('dark',${dark})`)
    for (const width of [360, 650, 500]) {
      await evaluate(`document.getElementById('pane').style.width='${width}px'`); await pause(250)
      await fidelity()
      assert.ok(await evaluate(`(()=>{const s=document.querySelector('[data-file-source]');return s.scrollWidth<=s.clientWidth+1})()`), 'wrapped text fits the pane')
    }
    if (process.env.PI_FILES_SCREENSHOT_DIR) { await mkdir(process.env.PI_FILES_SCREENSHOT_DIR, { recursive: true }); const shot = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(process.env.PI_FILES_SCREENSHOT_DIR, `files-wrap-${dark ? 'dark' : 'light'}.png`), Buffer.from(shot.data, 'base64')) }
  }
  const coverage = await evaluate(`(async()=>{const s=document.querySelector('[data-file-source]'),lines=sourceText.split('\\n'),covered=lines.map(line=>new Uint8Array(line.length));const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));for(let top=0;top<s.scrollHeight+s.clientHeight;top+=s.clientHeight/2){s.scrollTop=top;await frame();for(const row of s.querySelectorAll('[data-source-line]')){const index=+row.dataset.sourceLine-1,offset=+(row.dataset.sourceOffset||0),text=row.lastElementChild.textContent;if(text!==lines[index].slice(offset,offset+text.length))return 'wrong text on line '+(index+1);covered[index].fill(1,offset,offset+text.length)}}s.scrollTop=0;await frame();return covered.flatMap((chars,index)=>chars.includes(0)?[index+1]:[])})()`)
  assert.deepEqual(coverage, [], 'scrolling the entire wrapped file exposes every original character')
  console.log('PASS: AGENTS.md wrapped token fidelity, resizing and both themes')
  await evaluate(`show({name:'unicode.md',visit:1})`); await pause(300); await waitFor(highlight, 'Unicode tokens'); await fidelity()
  await evaluate(`show({name:'long.json',wrap:false,visit:2})`); await waitFor(highlight, 'long-line tokens'); await pause(250)
  const performance = await evaluate(`new Promise(resolve=>{const start=performance.now(),frames=[];let last=start;const tick=now=>{frames.push(now-last);last=now;if(now-start<600)requestAnimationFrame(tick);else resolve({maxFrame:Math.max(...frames),elements:document.querySelector('[data-file-source]').querySelectorAll('*').length})};requestAnimationFrame(tick);show({wrap:true})})`)
  console.log('PERF: long-line wrap ' + JSON.stringify(performance))
  assert.ok(performance.elements < 2000, 'wrapping a long line mounts only viewport segments')
  // Timing is reported for diagnosis; the dedicated performance group owns
  // timing gates. Shared CI load must not fail this text/windowing contract.
  await fidelity()
  await evaluate('find("NEEDLE")')
  await waitFor(`(()=>{const ranges=CSS.highlights.get('file-search-active');if(!ranges?.size)return false;const r=[...ranges][0],b=r.getBoundingClientRect(),s=document.querySelector('[data-file-source]').getBoundingClientRect();return r.toString()==='NEEDLE'&&b.top>=s.top&&b.bottom<=s.bottom})()`, 'far wrapped match is visible')
  await fidelity()
  await evaluate(`document.getElementById('pane').style.width='380px'`); await pause(250)
  assert.equal(await evaluate(`[...CSS.highlights.get('file-search-active')][0].toString()`), 'NEEDLE', 'resize rebuilds search ranges on segmented text')
  await fidelity()
  await evaluate(`show({search:undefined});document.querySelector('[data-file-source]').scrollTop=1e9`); await pause(150)
  assert.ok(await evaluate(`document.querySelector('[data-file-source]').textContent.includes('last line')`), 'last line remains reachable')
  await evaluate('show({wrap:false})'); await pause(150)
  assert.ok(await evaluate(`document.querySelector('[data-file-source]').textContent.includes('last line')`), 'unwrapping at the end keeps readable content')
  await evaluate(`show({name:'wrapped.md',wrap:true,line:100,visit:3,mount:1})`); await pause(250)
  assert.ok(await evaluate(`(()=>{const row=document.querySelector('[data-source-line="100"]'),s=document.querySelector('[data-file-source]').getBoundingClientRect();if(!row)return false;const r=row.getBoundingClientRect();return r.top>=s.top&&r.top<s.bottom})()`), 'a cold wrapped mount reveals the requested line after measuring columns')
  const top = await paintLine({ name: 'window.ts', wrap: false, line: null, visit: 4, mount: 2 }, 1)
  assert.ok(top && new Set(top.colors).size > 1, 'the first line paints syntax colors in a long source preview')
  const scrollProbe = rows => evaluate(`(async()=>{
    const pane = document.querySelector('[data-file-source]')
    const height = pane.querySelector('[data-source-line]').getBoundingClientRect().height
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const intervals = []
    durations.length = 0
    let last = await frame(), missing = 0, blank = 0, peak = 0
    for (let step = 1; step <= 160; step++) {
      const first = Math.min(step, 160 - step) * ${rows}
      const target = pane.querySelector('[data-agent-code-token]') ?? pane
      target.dispatchEvent(new WheelEvent('wheel', { deltaY: (step <= 80 ? 1 : -1) * ${rows} * height, bubbles: true, cancelable: true }))
      const now = await frame()
      peak = Math.max(peak, pane.scrollTop / height)
      intervals.push(now - last)
      last = now
      const edge = first + (step <= 80 ? Math.floor(pane.clientHeight / height) : 1)
      const row = pane.querySelector('[data-source-line="' + edge + '"]')
      if (!row) blank++
      else if (!row.querySelector('[data-agent-code-token]')) missing++
    }
    intervals.sort((a,b) => a-b)
    return { frames: intervals.length, p95: intervals[Math.floor(intervals.length * .95)], max: intervals.at(-1), blank, missing, peak, renderMs: durations.reduce((a,b)=>a+b,0) }
  })()`)
  console.log('PERF: bidirectional source scroll ' + JSON.stringify(await scrollProbe(3)))
  const fast = await scrollProbe(16)
  console.log('PERF: fast source scroll ' + JSON.stringify(fast))
  assert.equal(fast.peak, 1280, 'the wheel traverses multiple highlight pages')
  assert.equal(await evaluate(`document.querySelector('[data-file-source]').scrollTop`), 0, 'wheel reversal returns to the first line')
  console.log('PERF: page-sized steps ' + JSON.stringify(await scrollProbe(36)))
  await waitFor(`document.querySelector('[data-source-line="1"] [data-agent-code-token]')!==null`, 'highlight after scrolling back')
  // Confirm the far end of the scroll is warm before reversing again. This
  // checks the first paint of a cache hit independently of machine speed.
  const forward = await paintLine({ line: 240, visit: 5 }, 240)
  assert.ok(forward && new Set(forward.colors).size > 1, 'scrolling across several pages highlights the target')
  const reverse = await paintLine({ line: 1, visit: 6 }, 1)
  assert.ok(reverse && reverse.source === reverse.highlight, 'returning across several pages paints cached syntax immediately')
  await fidelity()
  const distant = await paintLine({ name: 'anchor.ts', line: 13000, visit: 7, mount: 3 }, 13000)
  assert.ok(distant && new Set(distant.colors).size === 1, 'a cold line target inside a multiline comment retains its grammar context')
  const afterComment = await paintLine({ line: 13060, visit: 8 }, 13060)
  assert.ok(afterComment && new Set(afterComment.colors).size > 1, 'rows after the comment return to ordinary syntax colors')
  const revisit = await paintLine({ name: 'window.ts', line: null, visit: 9, mount: 4 }, 1)
  assert.ok(revisit && revisit.source === revisit.highlight, 'a cached window is highlighted on its first visible frame')
  console.log('PERF: long source first paint ' + JSON.stringify({ top: { source: top.source, highlight: top.highlight }, distant: { source: distant.source, highlight: distant.highlight } }))
  console.log('PASS: a cold long source paints both the top and a distant anchor with the correct grammar context')
  await evaluate(`setCodeThemes({ light: 'github-light', dark: 'github-dark' })`)
  await waitFor(`document.querySelector('[data-source-line="1"] [data-agent-code-token]')?.style.getPropertyValue('--agent-code-light').startsWith('#')`, 'custom theme syntax on first page')
  console.log('PERF: cold dual-theme scroll ' + JSON.stringify(await scrollProbe(24)))
  await waitFor(`document.querySelector('[data-source-line="1"] [data-agent-code-token]')!==null`, 'dual-theme syntax after returning')
  await fidelity()
  assert.deepEqual(exceptions, [])
  console.log('PASS: Unicode/CRLF, bounded long-line wrapping, far-match navigation, resize highlights and end-of-file toggle')
} finally {
  ws?.close()
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 3000) }) }
  await server?.close()
  await rm(temporary, { recursive: true, force: true })
}
