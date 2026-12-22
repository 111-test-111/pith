/**
 * Real Chromium regression check for the app's status marks.
 * Run: node scripts/check-status-ring.mjs
 *
 * Tool and file-diff rows keep their status in screen-reader text and show
 * a disclosure beside the title and metadata. Trajectory records still use
 * StatusRing: settled marks come from the icon adapter and the waiting arc
 * is drawn app-side. Todo rows also keep their own status artwork.
 *
 * This check renders the real surfaces and asserts:
 *
 *   geometry     the waiting arc is an r=9 circle at 1.5 stroke in the 24 box,
 *                and settled Lucide glyphs use native r=10 circles at 1.5 stroke
 *
 *   family       settled marks ARE adapter glyphs (`data-app-icon`) and waiting
 *                arcs are not — one owner per mark, no second drawing
 *   statuses     accessible tool outcomes in the transcript and task strip,
 *                visible marks in trajectory records and the todo panel
 *   motion       the waiting arcs spin, and hold still under reduced motion
 *   untouched    a Settings control draws its own mark (it is not a status mark)
 *
 * Uses an isolated Electron profile and fixture data; no SDK, real sessions,
 * model calls or test framework. Requires a graphical session.
 */
import assert from 'node:assert/strict'
import { interfaceIconFamily } from './lib/icon-families.mjs'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pi-status-ring-'))
const fixturePath = '/__status_ring_check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ToolResult} from '/src/components/agents/tool-result.tsx';
import {FileDiff} from '/src/components/agents/file-diff.tsx';
import {TrajectoryRecordRow} from '/src/components/app/TrajectoryRecordRow.tsx';
import {TodoList} from '/src/components/agents/todo-list.tsx';
import {AskUserRecordList} from '/src/components/app/AskUserRecordList.tsx';
import {BashTaskList} from '/src/components/app/BashTaskView.tsx';
import {Checkbox} from '/src/components/motion/checkbox.tsx';
import {I18nProvider} from '/src/i18n/index.tsx';
import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
const now = Date.now();
const STATUSES = ['running','success','error','cancelled'];
const records = [
  {toolCallId:'q-open',status:'pending',questions:[{question:'Still waiting?'}],answers:null,at:now},
  {toolCallId:'q-done',status:'answered',questions:[{question:'Which one?'}],answers:[{question:'Which one?',selected:['A']}],at:now},
  {toolCallId:'q-dismissed',status:'cancelled',reason:'dismissed',questions:[{question:'Dismissed?'}],answers:null,at:now}
];
const task = (id,status) => ({id,sessionId:'s1',sessionPath:'/fixture/session.jsonl',toolCallId:'call-'+id,
  command:'echo '+id,cwd:'/fixture',status,background:true,reason:'requested',startedAt:now-1000,
  ...(status === 'running' ? {} : {endedAt:now-500,exitCode:status === 'succeeded' ? 0 : 1}),
  outputChars:12,logPath:'/tmp/'+id+'.log',logTruncated:false});
const tasks = ['running','succeeded','failed','cancelled'].map((status,index) => task('t'+index,status));
const todos = [
  {id:'t-pending',title:'Awaiting',status:'pending'},
  {id:'t-running',title:'Running',status:'in-progress'},
  {id:'t-done',title:'Done',status:'completed'},
  {id:'t-dropped',title:'Dropped',status:'cancelled'}
];
window.checkRoot = createRoot(document.getElementById('root'));
window.renderFixture = () => window.checkRoot.render(React.createElement(I18nProvider,null,
  React.createElement('div',{id:'fixture',style:{width:720,margin:'24px auto'}},
    React.createElement('section',{id:'main'},
      React.createElement('div',{id:'rows','data-surface':'rows'},
        STATUSES.map(status => React.createElement(ToolResult,{key:status,status,title:'tool · '+status,meta:status==='success'?'2 s':undefined,
          animateChanges:false,defaultOpen:false,collapseOnComplete:false},'output'))),
      React.createElement('div',{id:'diffs','data-surface':'diffs'},
        ['streaming','complete'].map(status => React.createElement(FileDiff,{key:status,status,file:'file.ts',defaultOpen:false,highlight:false,
          lines:[{id:'add',type:'added',newLine:1,content:'added'}]}))),
      React.createElement('div',{id:'trajectory','data-surface':'trajectory'},
        ['running','completed','failed','cancelled'].map(status => React.createElement(TrajectoryRecordRow,{key:status,
          record:{id:status,kind:'tool',name:'bash',status,startedAt:now},reduce:matchMedia('(prefers-reduced-motion: reduce)').matches}))),
      React.createElement('div',{id:'qa','data-surface':'qa'},
        React.createElement(AskUserRecordList,{records})),
      React.createElement('div',{id:'bash','data-surface':'bash'},
        React.createElement(BashTaskList,{tasks})),
      React.createElement('div',{id:'todo','data-surface':'todo'},
        React.createElement(TodoList,{items:todos,title:'To-dos',defaultOpen:true,collapseOnComplete:false})),
      React.createElement('div',{id:'control','data-surface':'control'},
        React.createElement(Checkbox,{checked:true,onCheckedChange:()=>{},'aria-label':'a settings control'}))))));
window.renderFixture();
window.fixtureReady = true;
</script></body></html>`

let child, ws, server
const pause = ms => new Promise(r => setTimeout(r, ms))
const log = message => console.log('[status-ring] ' + message)
let watchdog = setTimeout(() => {
  console.error('[status-ring] TIMEOUT — the check did not finish; see the log above')
  process.exit(3)
}, 120000)
try {
  server = await createServer({
    configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error',
    cacheDir: join(temporary, 'vite'),
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }), tailwindcss(), {
      name: 'status-ring-fixture', configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== fixturePath) return next()
          try {
            res.setHeader('Content-Type', 'text/html')
            res.end(await server.transformIndexHtml(fixturePath, fixture))
          } catch (error) { next(error) }
        })
      }
    }],
    server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  log('vite ready')
  const url = `http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
// Chromium's own sandbox cannot start a renderer in every host (a headless or
// restricted session answers the debugger but never serves the Runtime domain),
// so the fixture window runs un-sandboxed: it loads a local vite fixture and
// touches no credentials. Harmless where the sandbox does work.
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(()=>{const w=new BrowserWindow({show:false,width:900,height:1300,title:'Status ring regression',webPreferences:{backgroundThrottling:false,sandbox:false}});w.loadURL(${JSON.stringify(url)});});
app.on('window-all-closed',()=>app.quit());`)
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error('Electron debugger did not start: ' + output)), 15000)
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited: ' + code)) })
    child.stderr.on('data', chunk => {
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]) }
    })
  })
  let page
  for (let attempt = 0; attempt < 100 && !page; attempt++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find(p => p.type === 'page')
    if (!page) await pause(50)
  }
  assert.ok(page, 'Electron page created')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r, { once: true }))
  const pending = new Map()
  let sequence = 0
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id) }
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, m => m.error ? reject(m.error) : resolve(m.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })

  const ready = async () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await evaluate(`!!window.fixtureReady && document.querySelectorAll('[data-surface]').length === 7`)) return
      await pause(50)
    }
    throw new Error('fixture never rendered')
  }
  await ready()
  log('fixture ready')

  if (process.env.PI_STATUS_RING_SCREENSHOT_DIR) {
    await mkdir(process.env.PI_STATUS_RING_SCREENSHOT_DIR, { recursive: true })
    const capture = await send('Page.captureScreenshot')
    await writeFile(join(process.env.PI_STATUS_RING_SCREENSHOT_DIR, 'status-rings.png'), Buffer.from(capture.data, 'base64'))
  }

  /**
   * Every status mark inside one surface, reduced to the facts that matter. A
   * settled mark is an adapter glyph on the family's 24 grid. A waiting mark
   * is the drawn 24-box 3/4 arc. `box` is the
   * mark's own user-space box and `side` that box rendered into the 24 box, so
   * both owners can be measured against the one circle they draw.
   */
  const marks = id => evaluate(`(()=>[...document.querySelectorAll('#${id} [data-status-ring]')].map(svg => {
    const ring=svg.querySelector('circle');
    const box=svg.getBBox();
    const view=svg.getAttribute('viewBox').split(' ').map(Number);
    return {status:svg.dataset.statusRing, viewBox:svg.getAttribute('viewBox'),
      glyph:svg.dataset.appIcon ?? null,
      box:[box.x,box.y,box.width,box.height].join(' '),
      side:Math.max(box.width,box.height)*(24/view[2]),
      stroke:svg.getAttribute('stroke-width'),
      family:svg.dataset.iconFamily,fill:svg.getAttribute('fill'),outline:svg.getAttribute('stroke'),
      ring:ring?[ring.getAttribute('cx'),ring.getAttribute('cy'),ring.getAttribute('r'),ring.getAttribute('stroke-width')].join(' '):null,
      dash:ring?.getAttribute('stroke-dasharray') ?? null,
      paths:svg.querySelectorAll('path').length,
      spin:svg.classList.contains('animate-spin'),
      reads:getComputedStyle(svg).stroke===getComputedStyle(svg).color}}))()`)

  // Waiting: the app's own drawing — r=9 at 1.5 stroke in the shared 24 box.
  const PURITY = '12 12 9 1.5'
  const ARC_BOX = '3 3 18 18'
  const ARC_STROKE = 1.5
  const family = interfaceIconFamily()
  const SETTLED_DIAMETER = { pith: 18, dsh: 19.5, tabler: 18, lucide: 20, hugeicons: 20 }
  const SETTLED = { success: 'CircleCheck', error: 'CircleX', cancelled: 'Ban' }
  const isArc = mark => mark.status === 'running'
  const assertArc = (mark, where) => {
    assert.equal(mark.glyph, null, where + ': the waiting arc is drawn app-side, not an adapter glyph')
    assert.equal(mark.viewBox, '0 0 24 24', where + ': the waiting arc draws in the shared 24 box')
    assert.equal(mark.ring, PURITY, where + ': the waiting arc is a 12,12 r=9 circle at 1.5 stroke')
    assert.equal(mark.dash, '0.75 0.25', where + ": waiting is the task strip's 3/4 arc")
    assert.equal(mark.paths, 0, where + ': waiting draws no inner mark')
    assert.equal(mark.box, ARC_BOX, where + ': the waiting arc spans the shared mark box')
  }
  const assertGlyph = (mark, where) => {
    assert.equal(mark.glyph, SETTLED[mark.status], where + ': ' + SETTLED[mark.status])
    assert.equal(mark.family, family, where + ': uses the active family')
    assert.equal(mark.viewBox, '0 0 24 24', where + ': the glyph draws in the same 24 box')
    if (family === 'remix') {
      assert.equal(mark.fill, 'currentColor', where + ': native filled outline')
      assert.equal(mark.outline, 'none', where + ': no doubled stroke')
      assert.equal(mark.stroke, null, where + ': no stroke width')
      return
    }
    assert.equal(mark.stroke, String(ARC_STROKE), where + ': the glyph is drawn at the arc\'s weight')
    assert.ok(mark.paths >= 1, where + ': the glyph draws real geometry')
    assert.ok(Math.abs(mark.side - SETTLED_DIAMETER[mark.family]) < 1, where + ": the glyph's ring uses the pack's native diameter")
    assert.equal(mark.reads, true, where + ': the mark follows the row colour')
  }

  // 1. Tool rows, including task-strip hosts, expose status without a ring.
  const checkToolRows = async () => {
    const labels = { running: 'Running', success: 'Completed', error: 'Failed', cancelled: 'Cancelled', streaming: 'Running', complete: 'Completed' }
    for (const [surface, states] of Object.entries({
      rows: ['running', 'success', 'error', 'cancelled'], diffs: ['streaming', 'complete'],
      bash: ['running', 'success', 'error', 'cancelled'], qa: ['running', 'success', 'cancelled']
    })) {
      assert.deepEqual(await marks(surface), [], surface + ': no status rings')
      const rows = await evaluate(`Array.from(document.querySelectorAll('#${surface} [data-agent-trigger]'), trigger => {
        const label=trigger.querySelector('.sr-only');
        const text=trigger.querySelector('[data-tool-result-meta], [data-diff-counts]') ?? trigger.querySelector('[data-tool-result-title]');
        const arrows=trigger.querySelectorAll('[data-app-icon="ChevronRight"]');
        const rect=arrows[0]?.getBoundingClientRect();
        return {state:trigger.closest('[data-state]').dataset.state, label:label?.textContent,
          hidden:label && getComputedStyle(label).position==='absolute' && !label.closest('[aria-hidden="true"]'),
          arrows:arrows.length, gap:rect?.left-text.getBoundingClientRect().right, width:rect?.width};
      })`)
      assert.deepEqual(rows.map(row => row.state).sort(), states.sort(), surface + ': one row per state')
      for (const row of rows) {
        const where = surface + ': ' + row.state
        assert.equal(row.label, labels[row.state], where + ' status label')
        assert.ok(row.hidden, where + ' status is only for screen readers')
        assert.equal(row.arrows, 1, where + ' has one right chevron')
        assert.ok(row.width > 0 && row.gap >= 0 && row.gap <= 12, where + ' chevron follows the title and metadata: ' + JSON.stringify(row))
      }
    }
  }
  await checkToolRows()

  // 2. Measure the rendered SVG orientation, including the motion wrapper.
  const disclosures = '#rows [data-agent-trigger], #diffs [data-agent-trigger]'
  const checkRotation = async open => {
    const expected = open ? 90 : 0
    let angles
    for (let attempt = 0; attempt < 60; attempt++) {
      angles = await evaluate(`Array.from(document.querySelectorAll('${disclosures}'), trigger => {
        const {a,b}=trigger.querySelector('[data-app-icon="ChevronRight"]').getScreenCTM();
        return trigger.getAttribute('aria-expanded')==='${open}' ? Math.atan2(b,a)*180/Math.PI : null;
      })`)
      if (angles.every(angle => angle !== null && Math.abs(angle - expected) < 0.1)) return
      await pause(25)
    }
    assert.fail('expected disclosure angles of ' + expected + '°, got ' + JSON.stringify(angles))
  }
  await checkRotation(false)
  await evaluate(`document.querySelectorAll('${disclosures}').forEach(trigger => trigger.click())`)
  await checkRotation(true)
  log('tool and diff rows keep accessible status text and rotate their inline disclosures')

  // 3. Trajectory rows still display one shared mark per outcome.
  const rows = await marks('trajectory')
  assert.deepEqual(rows.map(mark => mark.status), ['running', 'success', 'error', 'cancelled'], 'a trajectory row per state')
  for (const mark of rows) {
    const where = 'a ' + mark.status + ' trajectory row'
    if (isArc(mark)) assertArc(mark, where)
    else assertGlyph(mark, where)
    assert.equal(mark.spin, isArc(mark), where + ': only the waiting arc spins')
  }

  // 4. The task panel's own rows split the same way and draw the same circle.
  const todoRows = await evaluate(`(()=>[...document.querySelectorAll('#todo ol > li')].map(li=>{
    const svg=li.querySelector('svg');
    const ring=svg?.querySelector('circle');
    return {glyph:svg?.dataset.appIcon ?? null, viewBox:svg?.getAttribute('viewBox') ?? null,
      progress:!!svg?.hasAttribute('data-todo-progress'),
      stroke:svg?.getAttribute('stroke-width') ?? null,
      ring:ring?[ring.getAttribute('cx'),ring.getAttribute('cy'),ring.getAttribute('r'),ring.getAttribute('stroke-width')].join(' '):null,
      paths:svg?svg.querySelectorAll('path').length:0,
      spin:!!svg?.classList.contains('animate-spin')}}))()`)
  assert.equal(todoRows.length, 4, 'a todo row per state')
  const [awaiting, active, done, dropped] = todoRows
  assert.equal(active.progress, true, 'a running todo row is the shared drawn arc')
  assert.equal(active.glyph, null, 'a running todo row is drawn app-side')
  assert.equal(active.ring, PURITY, 'a running todo row is a 12,12 r=9 circle at 1.5 stroke')
  assert.equal(active.spin, true, 'a running todo row spins')
  for (const [mark, where, glyph] of [
    [done, 'a completed todo row', 'CircleCheck'],
    [dropped, 'a dropped todo row', 'Ban']
  ]) {
    assert.equal(mark.glyph, glyph, where + ' uses ' + glyph)
    assert.equal(mark.viewBox, '0 0 24 24', where + ' draws in the shared 24 box')
    assert.equal(mark.stroke, family === 'remix' ? null : String(ARC_STROKE), where + " uses the shared stroke weight for outline packs")
    assert.ok(mark.paths >= 1, where + ' draws real geometry')
    assert.equal(mark.spin, false, where + ' never spins')
  }

  // 5. Settings controls draw their own mark — a status mark is an exception,
  //    not a property of every mark in the app.
  const control = await evaluate(`(()=>{
    const mark=document.querySelector('#control [data-checkbox-mark]');
    return {rings:document.querySelectorAll('#control [data-status-ring]').length,
      mark:mark?.outerHTML ?? null}})()`)
  assert.equal(control.rings, 0, 'a settings control holds no status ring')
  assert.ok(control.mark, 'the control draws its own mark')

  // 6. Reduced motion: the arcs hold still, the marks do not change.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await evaluate('location.reload()')
  await pause(200)
  await ready()
  await checkToolRows()
  const still = await marks('trajectory')
  assert.deepEqual(still.map(mark => mark.status), rows.map(mark => mark.status), 'reduced motion preserves trajectory marks')
  for (const mark of still) {
    assert.equal(mark.spin, false, 'no mark spins under reduced motion')
    if (isArc(mark)) assertArc(mark, 'a reduced-motion waiting arc')
    else {
      assertGlyph(mark, 'a reduced-motion ' + mark.status + ' row')
      assert.ok(mark.paths > 0, 'real settled geometry')
    }
  }
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#todo [data-todo-progress]')).transform`), 'none',
    'a running todo row stops spinning under reduced motion')
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('#todo [data-app-icon="CircleCheck"],#todo [data-app-icon="Ban"]')).every(svg=>svg.dataset.iconFamily===${JSON.stringify(family)})`),true,'todo outcomes follow the active family')
  if (process.env.PI_STATUS_RING_SCREENSHOT_DIR) {
    const capture = await send('Page.captureScreenshot')
    await writeFile(join(process.env.PI_STATUS_RING_SCREENSHOT_DIR, 'still-status-rings.png'), Buffer.from(capture.data, 'base64'))
  }
  await evaluate('window.checkRoot.unmount()')
  log('waiting arcs spin, hold still under reduced motion, and settled marks are adapter artwork')
} finally {
  clearTimeout(watchdog)
  ws?.close()
  if (child && child.exitCode === null) {
    const exited = new Promise(r => child.once('exit', r)); child.kill(); await exited
  }
  await server?.close()
  await rm(temporary, { recursive: true, force: true })
}
