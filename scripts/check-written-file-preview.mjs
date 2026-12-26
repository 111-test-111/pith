/**
 * Real Chromium regression check for changed-file lists and diff surfaces.
 * Run: node scripts/check-written-file-preview.mjs
 * Uses an isolated Electron profile and synthetic edit/write patches; no SDK,
 * real sessions, model calls, or test framework. Requires a graphical session.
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
const temporary = await mkdtemp(join(tmpdir(), 'pi-diff-preview-'))
const fixturePath = '/__diff_preview_check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ChatView} from '/src/components/app/ChatView.tsx';
import {AppearanceSection} from '/src/components/app/settings/AppearanceSection.tsx';
import {TurnWrittenFiles} from '/src/components/app/TurnWrittenFiles.tsx';
import {FileNavigationProvider} from '/src/lib/file-navigation.tsx';
import {ToolCallView} from '/src/components/app/ToolCallView.tsx';
import {ReviewPane} from '/src/components/app/ReviewPane.tsx';
import {ReviewDiffBody} from '/src/components/app/ReviewDiff.tsx';
import {I18nProvider} from '/src/i18n/index.tsx';
import {synthesizeWritePatch, parseUnifiedDiff} from '/src/lib/diff.ts';
import {FileDiff} from '/src/components/agents/file-diff.tsx';
import {useDiffControls, DiffChangeButtons} from '/src/components/app/DiffControls.tsx';
import {setDiffStyle, setDefaultDiffLayout} from '/src/lib/diff-style.ts';
import {Markdown} from '/src/lib/markdown.tsx';
import {setCodeThemes} from '/src/lib/code-theme-settings.ts';
import {PiStore} from '/src/state/pi-store.ts';
import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
const checkPreference = new URLSearchParams(location.search).has('preference');
const sizes = [8, 3000, 220, 7000, 3, 380, 10000, 20];
const files = sizes.map((size,i)=>({filePath:'/fixture/file-'+i+'.ts', displayPath:'src/file-'+i+'.ts', added:size,
 patch:synthesizeWritePatch('file-'+i+'.ts', Array.from({length:size},(_,n)=>
  n===size-1 && i===6 ? '\\t'.repeat(5)+'中文'.repeat(100)+'END_OF_WIDE_LINE' :
  'export const file'+i+'Line'+(n+1)+' = { value: '+n+', title: "line-'+n+'" };').join('\\n'))}));
files[4] = {filePath:'/fixture/edit.ts',displayPath:'src/edit.ts',added:1,removed:1,
 patch:'--- a/edit.ts\\n+++ b/edit.ts\\n@@ -1,2 +1,2 @@ setup\\n-const retryDelay = 1000;\\n+const retryDelay = 2000;\\n unchanged'};
const coldCode = 'export const snapshot = "ready";';
files.push({filePath:'/fixture/cold.ts',displayPath:'src/cold.ts',added:1,patch:synthesizeWritePatch('cold.ts',coldCode)});
files.push({filePath:'/fixture/empty.ts',displayPath:'src/empty.ts'});
files.push({filePath:'/fixture/empty-patch.ts',displayPath:'src/empty-patch.ts',patch:'--- a/empty-patch.ts\\n+++ b/empty-patch.ts\\n@@ -0,0 +0,0 @@\\n'});
files.push({filePath:'/fixture/blank-patch.ts',displayPath:'src/blank-patch.ts',patch:'  \\n'});
// Every row is wrapped in the rail's navigation provider, so a click's hand-off
// is observable without mounting the pane itself.
window.railOpens = [];
window.fileActions = [];
const railed = (items) => React.createElement(FileNavigationProvider,
 {cwd:'/fixture',openFile:(target,view)=>window.railOpens.push({path:target.path,view})},
 React.createElement(TurnWrittenFiles,{files:items,onReview:()=>window.fileActions.push('review'),onUndo:()=>window.fileActions.push('undo')}));
window.checkRoot = createRoot(document.getElementById('root'));
const render = (items) => window.checkRoot.render(React.createElement(I18nProvider,null,React.createElement('div',
 {id:'fixture',style:{width:760,margin:'400px auto 0'}},railed(items),
 React.createElement('div',{style:{marginTop:20}},railed(items.slice(0,2))))));
if (!checkPreference) render(files);
window.refreshFixture=()=>render(files.map(file=>({...file})));
window.resetCheckRoot=()=>{window.checkRoot=createRoot(document.getElementById('root'))};
// Exercise the actual transcript and review consumers, including their wrappers.
window.setDiffStyle=setDiffStyle;
window.renderFencedDiff=()=>{
 const fence=String.fromCharCode(96).repeat(3);
 window.fencedPatch=files[4].patch+'\\n--- /dev/null\\n+++ b/second.ts\\n@@ -0,0 +1 @@\\n+const added = true;';
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedPatch=text}}});
 window.checkRoot.render(React.createElement(I18nProvider,null,React.createElement('div',{style:{width:580}},
  React.createElement(Markdown,null,fence+'diff\\n'+window.fencedPatch+'\\n'+fence))));
};
const surfaceCounts = [1, 6, 8, 40];
const wideText = 'unbroken'.repeat(80);
const multiPatch=files[4].patch+'\\n@@ -30,2 +30,2 @@ request\\n-/* Requests are enabled by default. */\\n+/* Requests are disabled by default. */\\n const payload = "'+wideText+'";';
const calls = surfaceCounts.map((count,index)=>({type:'toolCall',id:'surface-'+index,
 name:index===1?'edit':'write',arguments:{path:'surface-'+index+'.ts',
 content:Array.from({length:count},(_,line)=>line===0?'const line0 = "'+wideText+'";':'const line'+line+' = '+line+';').join('\\n')}}));
const results = calls.map((call,index)=>({role:'toolResult',toolCallId:call.id,toolName:call.name,
 content:[],isError:false,timestamp:index+2,...(call.name==='edit'?{details:{patch:multiPatch}}:{})}));
const reviewState = {cwd:'/fixture',messages:[{role:'assistant',timestamp:1,content:calls},...results]};
const reviewStore = {subscribe:()=>()=>{},getState:()=>reviewState};
function ReviewFixture() {
  const [wrapLines,onWrapLinesChange] = React.useState(true);
  return React.createElement(ReviewPane,{store:reviewStore,focusTurnId:1,wrapLines,onWrapLinesChange});
}
const largeContent = Array.from({length:10000},(_,line)=>'export const largeLine'+line+' = '+line+';').join('\\n');
const largePatch = synthesizeWritePatch('large-edit.ts',largeContent);
const largeCalls = [
 {type:'toolCall',id:'large-write',name:'write',arguments:{path:'large-write.ts',content:largeContent}},
 {type:'toolCall',id:'large-edit',name:'edit',arguments:{path:'large-edit.ts'}}
];
const largeResults = [
 {role:'toolResult',toolCallId:'large-write',toolName:'write',content:[],isError:false,timestamp:20},
 {role:'toolResult',toolCallId:'large-edit',toolName:'edit',content:[],isError:false,timestamp:21,details:{patch:largePatch}}
];
window.renderDiffSurfaces = () => {
 setCodeThemes({light:'ayu-light',dark:'ayu-dark'});
 window.checkRoot.render(React.createElement(I18nProvider,null,
 React.createElement('div',{style:{display:'flex',gap:24,padding:24}},
  React.createElement('div',{id:'transcript-diffs',style:{width:540}},...calls.map((call,index)=>
   React.createElement('div',{key:call.id,'data-line-count':surfaceCounts[index]},
    React.createElement(ToolCallView,{call,result:results[index],cwd:'/fixture'})))),
  React.createElement('div',{id:'large-tool-diffs',style:{width:540}},...largeCalls.map((call,index)=>
   React.createElement('div',{key:call.id,'data-large-tool':call.name},
    React.createElement(ToolCallView,{call,result:largeResults[index],cwd:'/fixture'})))),
  // Tall enough that every open file body stays inside the review's own
  // scrollport (bodies mount within 240px of it), so the wrap test measures
  // all four files instead of racing the viewport proximity window.
  React.createElement('div',{id:'review-diffs',style:{width:540,height:1240}},
   React.createElement(FileNavigationProvider,{cwd:'/fixture',openFile:(target,view)=>window.railOpens.push({path:target.path,view})},
    React.createElement(ReviewFixture))))));
};
window.renderBulkReview = () => {
 const body = Array.from({length:6000},(_,line)=>'+export const value'+line+' = "review preview content";').join('\\n');
 const calls = Array.from({length:64},(_,index)=>({type:'toolCall',id:'bulk-'+index,name:'edit',arguments:{path:'bulk-'+index+'.ts'}}));
 const messages = [{role:'assistant',timestamp:100,content:calls},...calls.map((call,index)=>({
  role:'toolResult',toolCallId:call.id,toolName:call.name,content:[],isError:false,timestamp:101+index,
  details:{patch:'@@ -0,0 +1,6001 @@\\n+fileMarker'+index+'\\n'+body}
 }))];
 const store = {subscribe:()=>()=>{},getState:()=>state};
 const state = {cwd:'/fixture',messages};
 const collapsed = Object.fromEntries(calls.map(call=>['100:/fixture/'+call.arguments.path,true]));
 window.checkRoot.render(React.createElement(I18nProvider,null,
  React.createElement('div',{id:'bulk-review',style:{width:410,height:650}},
   React.createElement(ReviewPane,{store,focusTurnId:100,wrapLines:true,onWrapLinesChange:()=>{},savedCollapsed:collapsed}))));
};
window.renderDiffNavigation = () => {
 const context = range => Array.from({length:148},(_,index)=>' const retained'+range+'_'+index+' = '+index+';');
 const patch = ['@@ -1,299 +1,299 @@','-first old','+first new',...context(1),'-second old','+second new',...context(2),'-third old','+third new'].join('\\n');
 const messages = [
  {role:'assistant',timestamp:321,content:[{type:'toolCall',id:'navigate',name:'edit',arguments:{path:'navigation.ts'}}]},
  {role:'toolResult',toolCallId:'navigate',toolName:'edit',content:[],isError:false,timestamp:322,details:{patch}}
 ];
 const store = {subscribe:()=>()=>{},getState:()=>({cwd:'/fixture',messages})};
 window.checkRoot.render(React.createElement(I18nProvider,null,
  React.createElement('div',{id:'diff-navigation',style:{width:480,height:520}},
   React.createElement(ReviewPane,{store,focusTurnId:321,wrapLines:true,onWrapLinesChange:()=>{}}))));
};
function WrapNavSurface({patch, layout, kind}) {
 const controls = useDiffControls(patch);
 const scrollRef = React.useRef(null);
 const lines = React.useMemo(() => parseUnifiedDiff(patch), [patch]);
 return React.createElement('div', null,
  React.createElement('div', null, React.createElement(DiffChangeButtons, { controls })),
  kind === 'review'
   ? React.createElement('div', {ref: scrollRef, style: {height: 260, overflowY: 'auto', position: 'relative'}},
      React.createElement(ReviewDiffBody, {patch, displayPath: 'wrap.ts', scrollRootRef: scrollRef, layout, wrap: true, ...controls.body}))
   : React.createElement(FileDiff, {headerless: true, open: true, status: 'complete', file: 'wrap.ts', lines, layout, wrap: true, virtualize: kind === 'file-virtual', maxHeight: 260, highlight: false, ...controls.body}));
}
window.renderWrapNav = (kind, layout) => {
 setDefaultDiffLayout(layout);
 window.checkRoot.unmount();
 window.resetCheckRoot();
 const context = Array.from({length: 130}, (_, i) => ' const keep' + i + ' = ' + i + ';');
 const longA = 'const payloadA = "' + 'alpha-bravo-charlie-'.repeat(14) + '";';
 const longB = 'const payloadB = "' + 'delta-echo-foxtrot-'.repeat(14) + '";';
 const patch = ['@@ -1,136 +1,136 @@', ...context.slice(0, 40), '-const oldShort = 1;', '+const newShort = 2;', ...context.slice(40, 80), '-' + longA, '+' + longB, ...context.slice(80)].join('\\n');
 window.checkRoot.render(React.createElement(I18nProvider, null,
  React.createElement('div', {id: 'wrap-nav-host', style: {width: 460}},
   React.createElement(WrapNavSurface, {patch, layout, kind}))));
};
if (checkPreference) {
  window.pi = {onBashTask:()=>()=>{},listBashTasks:async()=>[]};
  const store = new PiStore();
  const delivery = {type:'toolCall',id:'deliver-report',name:'present',arguments:{}};
  const fence = String.fromCharCode(96).repeat(3);
  const example = fence+'diff\\n'+files[4].patch+'\\n'+fence;
  const messages = [
    {role:'user',timestamp:1,content:'Update the file and deliver the report.'},
    {role:'assistant',timestamp:2,stopReason:'toolUse',content:[calls[0],delivery]},
    {...results[0],timestamp:3},
    {role:'toolResult',timestamp:4,toolCallId:delivery.id,toolName:'present',isError:false,content:[],
      details:{kind:'pith-present-v1',files:[{path:'/fixture/report.txt',size:42}]}},
    {role:'assistant',timestamp:5,stopReason:'stop',content:[{type:'text',text:'The update is complete.'}]},
    {role:'user',timestamp:6,content:'What should I check next?'},
    {role:'assistant',timestamp:7,stopReason:'stop',content:[{type:'text',text:'The next step is to confirm the configuration.\\n\\n'.repeat(36)+example}]}
  ];
  store.applySnapshot({sessionId:'changes',sessionPath:'/fixture/changes.jsonl',cwd:'/fixture',messages,isStreaming:false,model:null,thinkingLevel:'off'});
  const h = React.createElement;
  window.checkRoot.render(h(I18nProvider,null,
    h('div',{style:{display:'grid',gridTemplateColumns:'2fr 2fr 1fr',height:'100vh'}},
      h('div',{style:{overflow:'auto'}},h(AppearanceSection,{accent:'blue',onAccentChange:()=>{}})),
      h('div',{id:'preference-chat',className:'chat-layout',style:{display:'flex',flexDirection:'column',minHeight:0}},h(ChatView,{store})),
      h(ReviewPane,{store,focusTurnId:2,wrapLines:true,onWrapLinesChange:()=>{}}))));
}
window.fixtureReady=true;
</script></body></html>`
let child, ws, server
const pause = ms => new Promise(r => setTimeout(r, ms))
try {
  server = await createServer({
    configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error',
    cacheDir: join(temporary, 'vite'),
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }), tailwindcss(), {
      name: 'diff-preview-fixture', configureServer(server) {
        server.middlewares.use(async (req,res,next) => {
          if (req.url?.split('?')[0] !== fixturePath) return next()
          try {
            res.setHeader('Content-Type','text/html')
            res.end(await server.transformIndexHtml(fixturePath, fixture))
          } catch (error) { next(error) }
        })
      }
    }],
    server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary,'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{const w=new BrowserWindow({show:false,width:1200,height:1000,title:'Diff preview regression',webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(url)});});
app.on('window-all-closed',()=>app.quit());`)
  child = spawn(electron,[main],{stdio:['ignore','ignore','pipe']})
  const endpoint = await new Promise((resolve,reject) => {
    let output = ''
    const timer = setTimeout(()=>reject(new Error('Electron debugger did not start: '+output)),15000)
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Electron exited: '+code))})
    child.stderr.on('data',chunk=>{
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) { clearTimeout(timer); resolve('http://127.0.0.1:'+match[1]) }
    })
  })
  let page
  for (let attempt=0;attempt<100&&!page;attempt++) {
    page=(await (await fetch(endpoint+'/json/list')).json()).find(p=>p.type==='page')
    if (!page) await pause(50)
  }
  assert.ok(page,'Electron page created')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(r=>ws.addEventListener('open',r,{once:true}))
  const pending = new Map()
  let sequence=0
  ws.addEventListener('message',event=>{
    const message=JSON.parse(event.data)
    if (message.id) {pending.get(message.id)?.(message);pending.delete(message.id)}
  })
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence
    pending.set(id,m=>m.error?reject(m.error):resolve(m.result))
    ws.send(JSON.stringify({id,method,params}))
  })
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const countsFollowPaths = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), counts=>{
    const label=document.createRange();
    label.selectNodeContents(counts.previousElementSibling);
    const gap=counts.getBoundingClientRect().left-label.getBoundingClientRect().right;
    return gap>=0 && gap<=10;
  })`)
  // Native pointer movement must not interrupt the CDP input sequence while
  // the user works. The hidden window still renders and receives CDP input.
  await send('Emulation.setFocusEmulationEnabled',{enabled:true})
  const move=(x,y)=>send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y})
  const click=async(x,y)=>{
    await move(x,y)
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1})
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})
  }
  const key=async(key,code=key,windowsVirtualKeyCode=27)=>{
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode,...(key==='Enter'?{text:'\r'}:{})})
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode})
  }
  const panels=()=>evaluate(`document.querySelectorAll('[data-morph-popover-portal]').length`)
  const rows=()=>evaluate(`[...document.querySelector('ul[data-plain-list]').querySelectorAll('li[data-written-file]')].map(e=>{
    const r=e.getBoundingClientRect();return {x:r.left+8,y:r.top+r.height/2,cx:r.left+r.width/2}
  })`)
  for(let i=0;i<200;i++) {
    if (await evaluate(`!!window.fixtureReady && !!document.querySelector('[data-written-files-header]')`)) break
    await pause(50)
  }
  assert.equal((await rows()).length,3,'settled changes show the first three files immediately')
  assert.deepEqual(await countsFollowPaths('ul[data-plain-list] [data-written-file] button > span:last-child'),[true,true,true,true,true],'each written-file count follows its path')
  assert.match(await evaluate(`document.querySelector('[data-written-files-header]').textContent`), /\+20630/, 'historical change totals are final on the first render')
  assert(await evaluate(`(() => {
    const header = document.querySelector('[data-written-files-header]')
    return header.querySelector('svg').getBoundingClientRect().width > parseFloat(getComputedStyle(header).fontSize)
  })()`), 'the leading diff icon is larger than the header text')
  await evaluate(`document.querySelector('[data-written-files-header]').click()`)
  assert.equal((await rows()).length,3,'the header itself does not expand the list')
  await evaluate(`document.querySelector('[data-written-files-action="review"]').click();document.querySelector('[data-written-files-action="undo"]').click()`)
  assert.deepEqual(await evaluate('window.fileActions'),['review','undo'],'review and undo retain their actions')
  await evaluate(`document.querySelector('[data-written-files-more]').focus()`)
  await key('Enter','Enter',13)
  await pause(80)
  assert.equal((await rows()).length,12,'the show-more button expands with the keyboard')
  await key('Enter','Enter',13)
  await pause(80)
  let positions = await rows()
  assert.equal(positions.length,3,'the show-less button restores the first three files')
  // Hovering the list is inert: no popover, no prefetch.
  await move(positions[0].x,positions[0].y);await pause(700)
  assert.equal(await panels(),0,'hovering a written-file row opens no diff popover')
  await move(positions[1].x,positions[1].y);await pause(120)
  assert.equal(await panels(),0,'sweeping across written-file rows opens no diff popover')

  // Clicking still hands the file to the rail on the diff view.
  await evaluate('window.railOpens=[]')
  await click(positions[1].cx,positions[1].y);await pause(120)
  assert.equal(await panels(),0,'clicking a written-file row opens no popover')
  assert.deepEqual(await evaluate('window.railOpens'),[{path:'/fixture/file-1.ts',view:'diff'}],'the clicked row hands its own file to the rail on the diff view')
  assert.equal((await rows()).length,3,'activating a file row leaves the list at its default three files')

  // Keyboard focus is inert as well; the row button remains focusable.
  await move(50,50)
  await evaluate(`document.querySelector('ul[data-plain-list]').querySelectorAll('button')[0].focus()`)
  await pause(120)
  assert.equal(await panels(),0,'focusing a written-file row opens no diff popover')
  assert.ok(await evaluate(`document.activeElement.matches('ul[data-plain-list] button')`),'the row keeps keyboard focus')

  // Expanded rows, including empty writes, still navigate on click.
  await evaluate(`document.querySelector('[data-written-files-more]').click()`)
  positions=await rows()
  assert.equal(positions.length,12)
  for (const index of [9,10,11]) {
    await evaluate('window.railOpens=[]')
    await click(positions[index].cx,positions[index].y);await pause(80)
    assert.equal(await panels(),0,'clicking a file without a diff opens no popover')
    assert.deepEqual(await evaluate('window.railOpens'),[{path:'/fixture/'+['empty.ts','empty-patch.ts','blank-patch.ts'][index-9],view:'diff'}],'a row without a diff still opens its file in the rail')
  }

  await click(50,50);await pause(80)
  assert.equal(await panels(),0,'the list never owns a popover')
  await evaluate('window.checkRoot.unmount()');await pause(80)
  assert.equal(await panels(),0,'unmounting the transcript leaves no preview behind')
  await evaluate('window.resetCheckRoot();window.renderDiffSurfaces()')
  await pause(120)
  const toolDiffButtons = '#transcript-diffs [data-diff-layout-toggle], #transcript-diffs button[aria-label="Wrap lines"]'
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(toolDiffButtons)}).length`),0,'collapsed tool rows have no layout or wrap controls')
  assert.deepEqual(await countsFollowPaths('#transcript-diffs [data-diff-counts]'),[true,true,true,true],'collapsed tool row counts follow the left-hand paths')
  const diffCountSizes = await evaluate(`Array.from(document.querySelectorAll('#transcript-diffs [data-diff-counts]'), counts => {
    const title=counts.closest('button')?.querySelector('.transcript-label');
    return title ? {counts:parseFloat(getComputedStyle(counts).fontSize),title:parseFloat(getComputedStyle(title).fontSize)} : null;
  })`)
  assert.ok(diffCountSizes.length>0 && diffCountSizes.every(item=>item.counts===item.title),'diff line counts use the same font size as the file title: '+JSON.stringify(diffCountSizes))
  assert.deepEqual(await countsFollowPaths('#review-diffs [data-review-stats]'),[true,true,true,true],'Review file counts follow the paths')
  const reviewButton = '#review-diffs button[aria-label="Wrap lines"]'
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(reviewButton)}).getAttribute('aria-pressed')`),'true','Review defaults to wrapping')
  await evaluate(`document.querySelector(${JSON.stringify(reviewButton)}).click()`)
  await evaluate('window.railOpens=[]')
  await evaluate(`document.querySelector('#review-diffs [data-review-file-header] button[aria-label="Open surface-0.ts"]').click()`)
  assert.deepEqual(await evaluate(`window.railOpens.map(item=>item.path)`),['/fixture/surface-0.ts'],'the review open action opens the file in the rail preview instead of the system app')
  const largeOpenMs=await evaluate(`(async()=>{const start=performance.now();document.querySelectorAll('#transcript-diffs button[aria-expanded="false"],#large-tool-diffs button[aria-expanded="false"]').forEach(button=>button.click());
    for(let frame=0;frame<120;frame++){await new Promise(requestAnimationFrame);const bodies=[...document.querySelectorAll('#large-tool-diffs [data-large-tool]')];
      if(bodies.length===2&&bodies.every(host=>host.querySelector('[data-slot="file-diff-viewport"] .grid')))return performance.now()-start}return null})()`)
  assert.equal(typeof largeOpenMs,'number','large tool diffs reach a populated paint')
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(toolDiffButtons)}).length`),8,'both controls appear on every expanded tool row')
  const largeTools=await evaluate(`[...document.querySelectorAll('#large-tool-diffs [data-large-tool]')].map(host=>{
    const v=host.querySelector('[data-slot="file-diff-viewport"]');
    return {tool:host.dataset.largeTool,rows:v.querySelectorAll('.grid').length,scrollHeight:v.scrollHeight,overflows:v.scrollWidth>v.clientWidth+1,
      wrap:host.querySelector('button[aria-label="Wrap lines"]').getAttribute('aria-pressed'),heading:!!v.querySelector('[data-diff-hunk]'),
      tokenSpans:v.querySelectorAll('[style*="--agent-code-light"]').length,footer:!!host.querySelector('[data-diff-body] > *:not([data-slot="file-diff-viewport"])'),live:v.getAttribute('aria-live')};
  })`)
  assert.deepEqual(largeTools.map(item=>item.tool),['write','edit'],'both large file tools render a diff')
  assert.ok(largeTools.every(item=>item.rows>0&&item.rows<=40),'large tool diffs mount only the visible row window')
  assert.ok(largeTools.every(item=>item.wrap==='true' && !item.overflows && item.scrollHeight>=200020 && item.heading),'large diffs start wrapped with the complete scroll range and hunk heading')
  assert.ok(largeTools.every(item=>item.tokenSpans===0),'large tool diffs skip whole-patch Shiki tokenization')
  assert.ok(largeTools.every(item=>!item.footer),'a transcript diff card is only its viewport — no footer bar under it')
  assert.ok(largeTools.every(item=>item.live===null),'settled virtual windows are not announced again on every scroll')
  const largeViewports = '[data-large-tool] [data-slot="file-diff-viewport"]'
  await evaluate(`document.querySelectorAll(${JSON.stringify(largeViewports)}).forEach(v=>v.scrollTop=v.scrollHeight)`)
  await pause(80)
  assert.ok(await evaluate(`[...document.querySelectorAll(${JSON.stringify(largeViewports)})].every(v=>v.textContent.includes('largeLine9999'))`),'the last source line is reachable while wrapped')
  await evaluate(`document.querySelectorAll('#large-tool-diffs button[aria-label="Wrap lines"]').forEach(button=>button.click())`)
  await pause(80)
  assert.deepEqual(await evaluate(`[...document.querySelectorAll(${JSON.stringify(largeViewports)})].map(v=>v.scrollHeight)`),[200020,200020],'unwrapping restores the 10,000 lines and hunk heading to their original height')
  const transcriptWrap = '#transcript-diffs button[aria-label="Wrap lines"]'
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(transcriptWrap)}), button=>button.getAttribute('aria-pressed'))`), ['true','true','true','true'], 'every transcript diff starts wrapped')
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('#transcript-diffs [data-slot="file-diff-viewport"]')).every(v=>v.scrollWidth<=v.clientWidth+1)`),'the default wraps long tool diff lines')
  await evaluate(`document.querySelectorAll(${JSON.stringify(transcriptWrap)}).forEach(button=>button.click())`)
  await pause(100)
  const surfaceHeights=await evaluate(`['transcript-diffs','review-diffs'].map(id=>[...document.querySelectorAll('#'+id+' [data-slot="file-diff-viewport"]')].map(v=>({height:v.getBoundingClientRect().height,scrollHeight:v.scrollHeight})))`)
  // Rounded: `getBoundingClientRect` reports fractional device pixels, and a cap
  // that lands on a sub-pixel boundary reads as 219.99997 rather than 220.
  assert.deepEqual(surfaceHeights[0].map(v=>Math.round(v.height)),[40,160,180,220],'headings follow the transcript row geometry and height cap')
  assert.deepEqual(surfaceHeights[1].map(v=>Math.round(v.height)),[40,160,180,820],'review bodies use full content height with no minimum or cap')
  assert.deepEqual(surfaceHeights.map(items=>items.map(v=>v.scrollHeight)),[[40,160,180,820],[40,160,180,820]],'both views include the hunk heading rows in the scroll height')
  const detailRows = `['transcript-diffs','review-diffs'].map(id=>{
    const edit=document.querySelectorAll('#'+id+' [data-slot="file-diff-viewport"]')[1];
    return {headings:Array.from(edit.querySelectorAll('[data-diff-hunk]'),node=>node.textContent),
      marks:Array.from(edit.querySelectorAll('[data-diff-inline]'),mark=>[mark.closest('[data-diff-change]').dataset.diffChange,mark.textContent])};
  })`
  const detailed = { headings: ['@@ -1,2 +1,2 @@ setup','@@ -30,2 +30,2 @@ request'], marks: [['removed','1000'],['added','2000'],['removed','enabled'],['added','disabled']] }
  assert.deepEqual(await evaluate(detailRows), [detailed,detailed], 'both surfaces preserve hunk boundaries and mark only changed words')
  const commentTokens = `Array.from(document.querySelectorAll('#review-diffs [data-diff-inline] [data-agent-code-token]')).filter(token=>['enabled','disabled'].includes(token.textContent))`
  for (let attempt = 0; attempt < 80 && (await evaluate(`${commentTokens}.length`)) < 2; attempt++) await pause(25)
  for (const dark of [false,true]) {
    await evaluate(`document.documentElement.classList.toggle('dark',${dark})`)
    const colors = await evaluate(`Array.from(document.querySelectorAll('#review-diffs [data-diff-inline]'), mark=>({
      mark:getComputedStyle(mark).backgroundColor, row:getComputedStyle(mark.closest('[data-diff-change]')).backgroundColor
    }))`)
    assert.ok(colors.length === 4 && colors.every(({mark,row})=>mark!==row && mark!=='rgba(0, 0, 0, 0)'), 'inline highlights have a distinct background in both themes')
    assert.notEqual(colors[0].mark, colors[1].mark, 'deletions and additions have different marks')
    const commentContrast = await evaluate(`(() => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      const paint = color => { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); };
      const luminance = () => Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).reduce((sum, byte, channel) => {
        const value = byte / 255;
        const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][channel];
      }, 0);
      return ${commentTokens}.map(token => {
        const layers = [];
        for (let node = token; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
        paint('#fff');
        layers.forEach(paint);
        const background = luminance();
        paint(getComputedStyle(token).color);
        const ink = luminance();
        return (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05);
      });
    })()`)
    assert.ok(commentContrast.length === 2 && commentContrast.every(ratio=>ratio >= 4.5), `muted comments are readable on both ${dark?'dark':'light'} marks: ${commentContrast}`)
    if (process.env.PI_DIFF_SCREENSHOT_DIR) {
      const capture = await send('Page.captureScreenshot')
      await writeFile(join(process.env.PI_DIFF_SCREENSHOT_DIR,`detailed-${dark?'dark':'light'}.png`),Buffer.from(capture.data,'base64'))
    }
  }
  await evaluate(`document.documentElement.classList.remove('dark'); window.setDiffStyle('simple')`)
  await pause(80)
  const simple = { headings: [], marks: [] }
  assert.deepEqual(await evaluate(detailRows),[simple,simple],'simple mode restores continuous rows in both views')
  assert.equal(await evaluate(`document.querySelector('#review-diffs [data-slot="file-diff-viewport"]').scrollHeight`),20,'a simple one-line diff uses its original height')
  await evaluate(`window.setDiffStyle('detailed')`)
  await pause(80)
  assert.deepEqual(await evaluate(detailRows),[detailed,detailed],'toggling detail restores the same sections and spans')
  // Only the body whose cap actually hides a line carries the ramp; an uncapped
  // review body (`maxHeightOverride={null}`) never masks.
  const surfaceFades=await evaluate(`['transcript-diffs','review-diffs'].map(id=>[...document.querySelectorAll('#'+id+' [data-slot="file-diff-viewport"]')].map(v=>v.dataset.fade))`)
  assert.deepEqual(surfaceFades[0],['none','none','none','bottom'],'only the capped transcript body masks, and only its bottom edge')
  assert.deepEqual(surfaceFades[1],['none','none','none','none'],'an uncapped review body never masks')
  const reviewBodies = '#review-diffs [data-slot="file-diff-viewport"]'
  const fileToggles = '#review-diffs [data-review-file-header] button[aria-expanded]'
  const readReview = () => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(reviewBodies)}), v => ({
    height: v.scrollHeight, overflows: v.scrollWidth > v.clientWidth + 1
  }))`)
  const toggleReviewWrap = async () => {
    await evaluate(`document.querySelector(${JSON.stringify(reviewButton)}).click()`)
    await pause(120)
  }
  const beforeWrap = await readReview()
  assert.ok(beforeWrap.every(v => v.overflows), 'each review file starts with a wide line')
  await evaluate(`window.reviewBody = document.querySelector(${JSON.stringify(reviewBodies)}); document.querySelectorAll(${JSON.stringify(fileToggles)})[1].click()`)
  await pause(120)
  await toggleReviewWrap()
  const wrapped = await readReview()
  assert.equal(wrapped.length, 3, 'wrap keeps the disclosure state')
  assert.ok(wrapped.every((v, i) => !v.overflows && v.height > beforeWrap[[0, 2, 3][i]].height), 'one toggle wraps every open file')
  assert.ok(await evaluate('reviewBody.isConnected'), 'wrapping does not remount open files')
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(reviewButton)}).getAttribute('aria-pressed')`), 'true')
  await evaluate(`document.querySelectorAll(${JSON.stringify(fileToggles)})[1].click()`)
  await pause(120)
  const reopened = await readReview()
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(fileToggles + '[aria-expanded="true"]')}).length`),4,'all four files are expanded after reopening one')
  assert.ok(!reopened[1].overflows && reopened[1].height > beforeWrap[1].height, 'a reopened file inherits the pane wrap state')
  await toggleReviewWrap()
  assert.deepEqual(await readReview(), beforeWrap, 'unwrapping restores horizontal scrolling in all files')

  assert.equal(await evaluate(`document.querySelectorAll('#review-diffs [data-diff-layout-toggle]').length`),1,'the Review toolbar owns the only layout button')
  await evaluate(`document.querySelector(${JSON.stringify(fileToggles)}).click();window.comparisonButtons=[document.querySelectorAll('#transcript-diffs [data-diff-layout-toggle]')[1],document.querySelector('#review-diffs [data-diff-layout-toggle]')];comparisonButtons.forEach(button=>button.click())`)
  await pause(100)
  assert.equal(await evaluate(`document.querySelectorAll('#review-diffs [data-diff-layout="side-by-side"]').length`),3,'every open Review diff changes together')
  const comparison = await evaluate(`['transcript-diffs','review-diffs'].map(id=>{
    const view=[...document.getElementById(id).querySelectorAll('[data-diff-layout="side-by-side"]')].find(node=>node.querySelector('[data-diff-change="removed"]'));
    const before=view.querySelector('[data-diff-side="before"]'),after=view.querySelector('[data-diff-side="after"]');
    const left=before.querySelector('[data-diff-change="removed"]'),right=after.querySelector('[data-diff-change="added"]');
    return {aligned:Math.abs(left.getBoundingClientRect().top-right.getBoundingClientRect().top)<1,rightward:after.getBoundingClientRect().left>before.getBoundingClientRect().left,
      sharedContext:before.textContent.includes('unchanged')&&after.textContent.includes('unchanged'), marks:[...view.querySelectorAll('[data-diff-split] [data-diff-inline]')].map(mark=>mark.textContent)};
  })`)
  assert.ok(comparison.every(view=>view.aligned && view.rightward && view.sharedContext), 'split views align the sides and repeat their unchanged context')
  assert.deepEqual(comparison.map(view=>view.marks),[['1000','enabled','2000','disabled'],['1000','enabled','2000','disabled']],'split views preserve both hunks and their word highlights')
  await evaluate(`document.querySelector(${JSON.stringify(fileToggles)}).click()`);await pause(80)
  assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(fileToggles)}).closest('section').querySelector('[data-diff-layout="side-by-side"]')`),'the reopened file inherits the Review layout')
  assert.ok(await evaluate(`Boolean(document.querySelector('#review-diffs [data-diff-side="before"] [data-diff-blank]'))`),'an insertion has a blank original cell')
  // Read the two painted panes in display order, including transformed paths.
  const icon = `(()=>{
    const svg=comparisonButtons[0].querySelector('svg')
    const panes=[...svg.querySelectorAll('path,rect')].slice(-2)
    const [a,b]=panes.map(pane=>pane.getBoundingClientRect())
    const swatch=document.createElement('span')
    svg.parentElement.append(swatch)
    const expected=['rose','emerald'].map(color=>{
      swatch.style.color='var(--color-'+color+'-400)'
      return getComputedStyle(swatch).color
    })
    swatch.remove()
    return {
      name:svg.dataset.appIcon, drawing:svg.innerHTML,
      split:a && b && Math.abs(a.x-b.x)>Math.abs(a.y-b.y),
      rounded:svg.querySelector('rect[stroke]')!==null,
      expected, colors:panes.sort((p,q)=>{
        const u=p.getBoundingClientRect(),v=q.getBoundingClientRect()
        return u.x+u.y-v.x-v.y
      }).map(pane=>getComputedStyle(pane).fill)
    }
  })()`
  const splitIcon = await evaluate(icon)
  const family = interfaceIconFamily()
  const legacy = family === 'remix' || family === 'hugeicons'
  assert.equal(splitIcon.name,'DiffSideBySide')
  if (legacy || family === 'pith') assert.equal(splitIcon.split,true)
  if (legacy) assert.equal(splitIcon.rounded,family === 'hugeicons')
  await evaluate('comparisonButtons[0].click()');await pause(50)
  const stackedIcon = await evaluate(icon)
  assert.equal(stackedIcon.name,'DiffStacked')
  assert.notEqual(stackedIcon.drawing,splitIcon.drawing,'the same button changes to the stacked glyph')
  if (legacy || family === 'pith') assert.equal(stackedIcon.split,false)
  if (legacy || family === 'pith') {
    for (const layout of [splitIcon, stackedIcon]) {
      assert.notEqual(layout.colors[0],layout.colors[1], 'the original and revised areas have different colors')
      assert.deepEqual(layout.colors,layout.expected,layout.name+': original rose before revised emerald')
    }
  }
  await evaluate('comparisonButtons[0].click()');await pause(50)
  assert.equal(await evaluate(`comparisonButtons.every(button=>button.isConnected&&button.getAttribute('aria-pressed')==='true')`),true, 'switching layouts retains one button per diff')
  const editTool = '#transcript-diffs [data-line-count="6"]'
  const toggleEditTool = async () => {
    await evaluate(`document.querySelector('${editTool} [data-agent-trigger]').click()`)
    await pause(80)
  }
  await toggleEditTool()
  assert.equal(await evaluate(`document.querySelectorAll('${editTool} :is([data-diff-layout-toggle],[aria-label="Wrap lines"])').length`),0,'collapsing the tool removes both controls')
  await toggleEditTool()
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('${editTool} :is([data-diff-layout-toggle],[aria-label="Wrap lines"])'), button=>button.getAttribute('aria-pressed'))`),['true','false'],'reopening restores the selected layout and wrap')
  await evaluate('window.renderFencedDiff()');await pause(150)
  assert.ok(await evaluate(`document.querySelector('[data-code-block-pre]').textContent.includes('+++ b/edit.ts')`),'a fenced diff opens with its source intact')
  assert.equal(await evaluate(`document.querySelector('[data-markdown] [aria-label="Wrap lines"]').getAttribute('aria-pressed')`),'true','fenced diffs start wrapped')
  await evaluate(`document.querySelector('[data-markdown] [data-diff-layout-toggle]').click()`);await pause(120)
  assert.ok(await evaluate(`document.querySelector('[data-markdown] [data-diff-side="after"]').textContent.includes('2000')`),'fenced Markdown diffs offer a column view')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-markdown] [data-diff-file]'), file=>file.dataset.diffFile)`),['edit.ts','second.ts'],'adjacent bare file headers split the patch into file sections')
  await evaluate(`document.querySelector('[data-markdown] [aria-label="Copy code"]').click()`);await pause(50)
  assert.ok(await evaluate('window.copiedPatch===window.fencedPatch'),'copy still produces the original patch in the split view')
  await evaluate('window.renderBulkReview()')
  for (let attempt=0;attempt<60&&!await evaluate(`document.querySelectorAll('#bulk-review [data-review-file-header]').length===64`);attempt++) await pause(30)
  const bulk = await evaluate(`(async()=>{
    const pane=document.querySelector('#bulk-review');
    const root=pane.querySelector('.overflow-y-auto');
    const frame=()=>new Promise(requestAnimationFrame);
    const headers=()=>[...pane.querySelectorAll('[data-review-file-header] button[aria-expanded]')];
    const toggle=label=>pane.querySelector('button[aria-label="'+label+'"]').click();
    // Inspect the collapsed list before expanding, so past viewport visits
    // cannot make those offscreen diff bodies eligible to mount.
    for(let y=0;y<=root.scrollHeight;y+=480){root.scrollTop=y;await frame();await frame()}
    root.scrollTop=0;await frame();await frame();
    const started=performance.now();toggle('Expand all files');
    await frame();
    const disclosureMs=performance.now()-started,expanded=headers().filter(button=>button.getAttribute('aria-expanded')==='true').length;
    for(let i=0;i<60&&!pane.querySelector('[data-review-diff] .grid');i++)await frame();
    const visibleMs=performance.now()-started;
    const first=pane.querySelector('[data-review-diff]'), firstText=first?.textContent;
    const bodies=pane.querySelectorAll('[data-review-diff]').length;
    const rows=pane.querySelectorAll('[data-review-diff] .grid').length;
    // Skip across the first file and reach the following patch by scrolling.
    root.scrollTop+=first.getBoundingClientRect().bottom-root.getBoundingClientRect().top-70;
    for(let i=0;i<60&&!pane.textContent.includes('fileMarker1');i++)await frame();
    const next=pane.textContent.includes('fileMarker1');
    root.scrollTop+=1200;
    for(let i=0;i<60&&first.isConnected;i++)await frame();
    const released=!first.isConnected;
    const folding=performance.now();toggle('Collapse all files');await frame();
    return {disclosureMs,visibleMs,expanded,bodies,rows,firstText,next,released,foldMs:performance.now()-folding,
      collapsed:headers().every(button=>button.getAttribute('aria-expanded')==='false'),remaining:pane.querySelectorAll('[data-review-diff]').length};
  })()`)
  assert.equal(bulk.expanded,64,'all Review disclosures update on the first frame')
  assert(bulk.firstText.includes('fileMarker0')&&bulk.next,'the first patch paints and scrolling loads the next file')
  assert(bulk.bodies<=3&&bulk.rows<150,'prior visits to collapsed files do not mount offscreen diffs: '+JSON.stringify({...bulk,firstText:undefined}))
  assert(bulk.released,'scrolling away releases the first file’s diff body')
  assert(bulk.collapsed&&bulk.remaining===0,'collapse-all removes the diff bodies on the first frame')
  assert(Math.max(bulk.disclosureMs,bulk.visibleMs,bulk.foldMs)<1000,'bulk Review responds within one second')
  console.log(`PASS: 64-file Review disclosure ${Math.round(bulk.disclosureMs)} ms, first visible diff ${Math.round(bulk.visibleMs)} ms, collapse ${Math.round(bulk.foldMs)} ms`)
  await evaluate('window.renderDiffNavigation()')
  const navigation = '#diff-navigation'
  const waitForDiff = async (selector, text) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(navigation + ' ' + selector)})).some(node=>node.textContent.includes(${JSON.stringify(text)}))`)) return
      await pause(25)
    }
    assert.fail(`No ${selector} containing ${text}`)
  }
  const diffAction = label => evaluate(`document.querySelector(${JSON.stringify(navigation + ' [aria-label="' + label + '"]')}).click()`)
  const foldCount = `document.querySelectorAll('${navigation} [data-diff-fold]').length`
  const showsRetained = `document.querySelector('${navigation} [data-review-diff]').textContent.includes('retained1_4')`
  // --- every Review file entry opens folded onto its changes
  await waitForDiff('[data-diff-change]', 'first new')
  await waitForDiff('[data-diff-fold]', 'Show 146 unchanged lines')
  assert.equal(await evaluate(foldCount), 2, 'the Review opens with each unchanged range folded')
  assert.equal(await evaluate(showsRetained), false, 'and shows no unchanged context')
  assert.equal(
    await evaluate(`document.querySelector(${JSON.stringify(navigation + ' [aria-label="Fold unchanged lines"]')}).getAttribute('aria-pressed')`),
    'true',
    'the fold control reports the folded state'
  )
  // Navigation, layout and hover are exercised with the context in view, so the
  // steps below do not depend on where a folded row happens to sit.
  await diffAction('Fold unchanged lines')
  assert.equal(await evaluate(foldCount), 0, 'the fold control restores the unchanged lines')
  await diffAction('Next change')
  await waitForDiff('[data-diff-current]', 'second old')
  await diffAction('Next change')
  await waitForDiff('[data-diff-current]', 'third old')
  await diffAction('Previous change')
  await waitForDiff('[data-diff-current]', 'second old')
  await diffAction('Side-by-side diff')
  await diffAction('Fold unchanged lines')
  await waitForDiff('[data-diff-fold]', 'Show 146 unchanged lines')
  assert.equal(await evaluate(foldCount), 2, 'one disclosure per folded range, even in split view')
  const foldBox = await evaluate(`(()=>{const fold=document.querySelector('${navigation} [data-diff-fold]');fold.scrollIntoView({block:'center'});const r=fold.getBoundingClientRect(),s=getComputedStyle(fold);return {x:r.left+12,y:r.top+r.height/2,background:s.backgroundColor,color:s.color}})()`)
  await move(foldBox.x, foldBox.y)
  await pause(220)
  const hoveredFold = await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${navigation} [data-diff-fold]'));return {background:s.backgroundColor,color:s.color}})()`)
  assert.equal(hoveredFold.background, foldBox.background, 'the fold row keeps its resting tint instead of painting a gray hover box')
  assert.notEqual(hoveredFold.color, foldBox.color, 'the fold row text darkens on hover')
  await move(0, 0)
  if (process.env.PI_DIFF_SCREENSHOT_DIR) {
    const clip = await evaluate(`(()=>{const r=document.querySelector('${navigation}').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`)
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip })
    await writeFile(join(process.env.PI_DIFF_SCREENSHOT_DIR, 'navigation-folded.png'), Buffer.from(data, 'base64'))
  }
  await evaluate(`document.querySelector('${navigation} [data-diff-fold]').click()`)
  await evaluate(`document.querySelector('${navigation} .overflow-y-auto').scrollTop=0`)
  await waitForDiff('[data-review-diff]', 'retained1_4')
  await diffAction('Next change')
  await waitForDiff('[data-diff-current]', 'second new')
  await waitForDiff('[data-diff-fold]', 'Show 146 unchanged lines')
  assert.equal(await evaluate(foldCount), 1, 'expanding one range leaves the other folded')
  await diffAction('Fold unchanged lines')
  assert.equal(await evaluate(foldCount), 0, 'toggling folding off restores all context')
  await diffAction('Fold unchanged lines')
  assert.equal(await evaluate(foldCount), 2, 'folding again hides every unchanged range')
  console.log('PASS: Review entries open folded onto their changes, and navigation, folding and expansion work in split view')

  // Wrapped logical lines frame every visual segment in one continuous box,
  // across Review windowing, standalone virtual FileDiff and non-virtual FileDiff.
  for (const kind of ['review', 'file-virtual', 'file-plain']) {
    for (const layout of ['stacked', 'side-by-side']) {
      await evaluate(`window.renderWrapNav(${JSON.stringify(kind)}, ${JSON.stringify(layout)})`)
      await pause(250)
      let found = false
      for (let step = 0; step < 5 && !found; step++) {
        const clicked = await evaluate(`(() => { const button = document.querySelector('#wrap-nav-host [aria-label="Next change"]'); if (!button) return 'missing: ' + (document.getElementById('wrap-nav-host')?.innerHTML.slice(0, 400) ?? 'no host'); button.click(); return true })()`)
        assert.equal(clicked, true, `Next change button exists for ${kind} ${layout}`)
        await pause(60)
        found = await evaluate(`Array.from(document.querySelectorAll('#wrap-nav-host [data-diff-current]')).some(el => el.textContent.includes('payloadA'))`)
      }
      assert.ok(found, `wrapped navigation reaches the long change (${kind}, ${layout})`)
      await pause(80)
      const frame = await evaluate(`(() => {
        const host = document.getElementById('wrap-nav-host');
        const groups = new Map();
        for (const el of host.querySelectorAll('[data-diff-current]')) {
          if (!groups.has(el.parentElement)) groups.set(el.parentElement, []);
          groups.get(el.parentElement).push(el);
        }
        return Array.from(groups.values()).map(nodes => {
          const rects = nodes.map(el => el.getBoundingClientRect());
          const styles = nodes.map(el => getComputedStyle(el, '::after'));
          return {
            count: nodes.length,
            span: rects[rects.length - 1].bottom - rects[0].top,
            sum: rects.reduce((total, r) => total + r.height, 0),
            lineHeight: parseFloat(getComputedStyle(nodes[0]).minHeight) || parseFloat(getComputedStyle(nodes[0]).lineHeight),
            items: styles.map(s => ({ top: s.borderTopWidth, bottom: s.borderBottomWidth, left: s.borderLeftWidth, right: s.borderRightWidth }))
          };
        });
      })()`)
      assert.ok(frame.length >= 1, `active wrapped frame exists (${kind}, ${layout})`)
      for (const group of frame) {
        assert.ok(group.span > group.lineHeight * 2, `frame height covers every wrapped line, not one row height (${kind}, ${layout}): ${JSON.stringify(group)}`)
        assert.ok(Math.abs(group.span - group.sum) <= 1, `frame segments form one continuous box (${kind}, ${layout}): ${JSON.stringify(group)}`)
        group.items.forEach((borders, index) => {
          assert.equal(borders.left, '1px', `left border on segment ${index} (${kind}, ${layout})`)
          assert.equal(borders.right, '1px', `right border on segment ${index} (${kind}, ${layout})`)
          assert.equal(borders.top, index === 0 ? '1px' : '0px', `top border only on first segment (${kind}, ${layout}): ${index}`)
          assert.equal(borders.bottom, index === group.items.length - 1 ? '1px' : '0px', `bottom border only on last segment (${kind}, ${layout}): ${index}`)
        })
      }
    }
  }
  await evaluate(`localStorage.removeItem('pi-app:diff-layout')`)
  await evaluate('window.checkRoot.unmount()')

  await send('Page.navigate', { url: url + '?preference' })
  const waitFor = async (expression, message) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await evaluate(expression)) return
      await pause(50)
    }
    assert.fail(message)
  }
  const checkbox = `document.querySelector('[role="checkbox"][aria-label="Show file changes list"]')`
  const navCheckbox = `document.querySelector('[role="checkbox"][aria-label="Show turn navigation"]')`
  const list = `document.querySelector('#preference-chat [data-row="text"] [data-written-files]')`
  const rail = `document.querySelector('#preference-chat nav[aria-label="Turn navigation"] button')`
  const transcript = `document.querySelector('#preference-chat [role="log"]')`
  const checked = value => `${checkbox}?.getAttribute('aria-checked') === '${value}'`
  const navChecked = value => `${navCheckbox}?.getAttribute('aria-checked') === '${value}'`
  await waitFor(`${checked(true)} && !!${list}`, 'the file changes preference starts on and lists the committed write beneath the reply')
  await waitFor(`${navChecked(true)} && !!${rail}`, 'turn navigation starts on in a scrollable conversation')
  const layouts = `document.querySelectorAll('[role="radiogroup"][aria-label="Default diff layout"] [role="radio"]')`
  const markdownToggle = `document.querySelector('#preference-chat [data-code-block] [data-diff-layout-toggle]')`
  const reviewSplit = `document.querySelector('[data-diff-layout-toggle]:not(#preference-chat *)')?.getAttribute('aria-pressed')`
  const markdownSplit = `document.querySelector('#preference-chat [data-code-block] [data-diff-split]')`
  await waitFor(`${layouts}[0]?.getAttribute('aria-checked')==='true' && ${reviewSplit}==='false' && ${markdownToggle}?.getAttribute('aria-pressed')==='false'`, 'Review and Markdown start stacked')
  await evaluate(`${layouts}[1].click()`)
  await waitFor(`${reviewSplit}==='true' && !!${markdownSplit}`, 'changing the default updates both mounted diffs')
  await evaluate(`${markdownToggle}.click()`)
  await waitFor(`!${markdownSplit} && ${reviewSplit}==='true' && ${layouts}[1].getAttribute('aria-checked')==='true'`, 'the Markdown override affects neither Review nor the default')
  const widthWithRail = await evaluate(`${transcript}.getBoundingClientRect().width`)
  await evaluate(`window.preferenceTranscript = ${transcript}; ${navCheckbox}.click()`)
  await waitFor(`${navChecked(false)} && !${rail}`, 'turn navigation disappears immediately when switched off')
  assert.equal(await evaluate(`${transcript} === window.preferenceTranscript`), true, 'hiding navigation preserves the mounted transcript')
  assert.ok(await evaluate(`${transcript}.getBoundingClientRect().width`) > widthWithRail, 'hiding navigation gives its gutter back to the transcript')
  const content = `({
    reply: document.querySelector('#preference-chat [data-row="text"] [data-markdown]')?.textContent,
    delivered: document.querySelector('#preference-chat [data-presented-file]')?.dataset.presentedFile,
    review: document.querySelector('[data-review-file-header]')?.textContent
  })`
  const before = await evaluate(content)
  assert.match(before.reply, /The update is complete/)
  assert.equal(before.delivered, '/fixture/report.txt', 'the footer includes the delivered report')
  assert.match(before.review, /surface-0\.ts/)
  await evaluate(`${checkbox}.click()`)
  await waitFor(`${checked(false)} && !${list}`, 'turning the preference off hides the mounted list')
  assert.deepEqual(await evaluate(content), before, 'the reply, delivered file, and Review stay available')
  const priorDocument = await evaluate('performance.timeOrigin')
  await send('Page.reload')
  await waitFor(`performance.timeOrigin !== ${priorDocument} && ${checked(false)} && ${navChecked(false)}`, 'reloading restores both off preferences')
  await waitFor(`${layouts}[1]?.getAttribute('aria-checked')==='true' && ${reviewSplit}==='true' && !!${markdownSplit}`, 'reload restores the saved layout without the local override')
  await evaluate(`${layouts}[0].click()`)
  await waitFor(`${reviewSplit}==='false' && !${markdownSplit}`, 'both diffs return to stacked')
  assert.equal(await evaluate(`!!${list}`), false, 'the reloaded chat starts with the list hidden')
  assert.equal(await evaluate(`!!${rail}`), false, 'the reloaded chat starts with turn navigation hidden')
  await evaluate(`${checkbox}.click(); ${navCheckbox}.click()`)
  await waitFor(`${checked(true)} && !!${list}`, 're-enabling the preference brings back the same list')
  await waitFor(`${navChecked(true)} && !!${rail}`, 're-enabling turn navigation brings back the rail')
  console.log('PASS: file changes and turn navigation visibility update live and persist across reloads.')

  console.log('Transcript and review diffs preserve hunk headings, correctly color changed words and switch to the original simple layout.')
  console.log(`Large write/edit diffs populate on first paint in ${largeOpenMs.toFixed(1)}ms, keep a bounded DOM, and skip whole-patch highlighting.`)
  console.log('Passed inert hover, click navigation, diff geometry, scroll, keyboard and cleanup checks.')
} finally {
  ws?.close()
  if (child && child.exitCode===null) {
    const exited=new Promise(r=>child.once('exit',r));child.kill();await exited
  }
  await server?.close()
  await rm(temporary,{recursive:true,force:true})
}
