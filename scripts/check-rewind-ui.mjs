/** Real beUI rows/settings in isolated Electron; no model calls or user data. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electron from 'electron'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const repo = resolve('.')
const temporary = await mkdtemp(join(tmpdir(), 'pith-rewind-ui-'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const fixturePath = '/__rewind-check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {RewindDialog} from '/src/components/app/RewindDialog.tsx';
import {setDiffStyle} from '/src/lib/diff-style.ts';
import {ModelEditorDialog} from '/src/components/app/settings/providers/ModelEditorDialog.tsx';
import {Button} from '/src/components/motion/button/index.tsx';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
window.outside=false;window.statsReads=0;window.filePreviews=[];window.binaryIndex=false;window.large=false;window.patchReads=0;window.restores=[];window.commitMode='success';window.operations=[];window.previewActions={};window.pending=[];window.busy=false;window.busyReason=undefined;window.listError=undefined;window.empty=false;let listener;
const cp={id:'checkpoint',sessionId:'session',timestamp:1700000000000,trigger:'before-turn',entryId:'before',messageEntryId:'msg-1',description:'Fixture change',files:2,bytes:30,excluded:[],branch:'main',messageTimestamp:42};
window.checkpoint=cp;window.checkpoints=[cp];
window.setDiffStyle=setDiffStyle;
window.statsBatches=[];window.failTotals=false;window.statsDelay=0;window.deck=false;window.patchDelay=0;window.patchFiles=[];window.previewReads=[];window.mixedCoverage=false;window.filePreviewDelay=0;
window.pi={configuredModels:async()=>[{providerId:'fixture',providerName:'Fixture provider',id:'source',name:'Fixture source',reasoning:true,input:['text'],contextWindow:32768,maxTokens:4096}],
rewindList:async()=>({value:{checkpoints:window.empty?[]:window.checkpoints,operations:window.operations,pending:window.pending,enabled:true,busy:window.busy,busyReason:window.busyReason,bytes:30,error:window.listError}}),
onRewind:fn=>{listener=fn;return()=>{listener=undefined}},
rewindPreview:async(path,id,action)=>{const token='preview-'+Date.now();window.previewActions[token]={id,action};return{value:{token,checkpointId:id,operationId:action?id:undefined,action,scopeRoot:'/standalone/workspace',conversationUnavailable:!action&&window.conversationUnavailable,uncovered:action?window.operations.find(op=>op.id===id)?.skipped:window.outside||window.mixedCoverage?[{path:'/project/Workspace.tsx',reason:'outside-workspace'}]:[],blocked:window.restoreBlock,changes:window.outside?[]:window.large||window.deck?Array.from({length:window.deck?40:1000},(_,i)=>({path:'file-'+i+'.txt',area:'worktree',singleFile:true,kind:'modified',binary:false,bytes:100000})):[{path:'file.txt',area:'worktree',singleFile:true,kind:'modified',binary:false,beforeMode:420,afterMode:493,bytes:30},{path:'file.txt',area:'index',kind:'modified',binary:false,bytes:20}],excluded:[{path:'.env',reason:'ignored'}]}}},
rewindPreviewFile:async(path,token,file)=>{window.filePreviews.push({token,file});await new Promise(resolve=>setTimeout(resolve,window.filePreviewDelay));return{value:{token:'single-'+Date.now(),checkpointId:'checkpoint',file,changes:[{path:file,area:'worktree',kind:'modified',binary:false,bytes:30}],excluded:[]}}},
rewindStats:async(path,token,file,area)=>{window.previewReads.push({token,kind:'stats',file});window.statsReads++;return{value:{added:window.large?6000:1,removed:window.large?0:1,binary:window.binaryIndex&&area==='index'}}},
rewindStatsBatch:async(path,token,targets)=>{window.previewReads.push({token,kind:'totals'});window.statsBatches.push(targets.length);if(window.failTotals)return{error:{code:'storage'}};const value=targets.map(target=>({added:window.large?6000:1,removed:window.large?0:1,binary:window.binaryIndex&&target.area==='index'}));await new Promise(resolve=>setTimeout(resolve,window.statsDelay));return{value}},
rewindPatch:async(path,token,file,area)=>{window.previewReads.push({token,kind:'patch',file});window.patchReads++;window.patchFiles.push(file);await new Promise(resolve=>setTimeout(resolve,window.patchDelay));if(window.binaryIndex&&area==='index')return{value:{patch:'',truncated:false,binary:true}};return{value:{patch:window.large||window.deck?'diff --git a/x b/x\\nindex 111..222 100644\\n--- a/x\\n+++ b/x\\n@@ -0,0 +1,6000 @@\\n'+Array.from({length:6000},(_,i)=>'+row '+i).join('\\n'):'--- before\\n+++ after\\n@@ -1,4 +1,4 @@\\n unchanged one\\n unchanged two\\n unchanged three\\n-old '+area+'\\n+new '+area,truncated:false}}},
rewindRestore:async request=>{window.restores.push(request);if(window.commitMode==='hold')await new Promise(resolve=>window.releaseRestore=resolve);if(window.commitMode==='changed')return{error:{code:'changed',paths:['file.txt']}};const source=window.previewActions[request.token];const op={undoOf:source?.action==='undo'?source.id:undefined,redoOf:source?.action==='redo'?source.id:undefined,skipped:request.skipUncovered&&request.mode!=='conversation'?[{path:'/project/Workspace.tsx',reason:'outside-workspace'}]:undefined,file:request.token.startsWith('single-')?'file.txt':undefined,id:request.operationId,timestamp:Date.now(),sessionId:'session',targetId:'checkpoint',mode:request.mode,status:'committed',beforeEntryId:'before',afterEntryId:'after',canUndo:source?.action!=='undo',canRedo:source?.action==='undo'};window.operations=[op,...window.operations.map(previous=>({...previous,canUndo:false,canRedo:false}))];return{value:{operation:op}}},
rewindRecover:async()=>{window.pending=[];window.busy=false;return{value:{operation:{id:'recover',timestamp:Date.now(),status:'rolled-back'}}}},openPath:async()=>''};
window.refresh=()=>listener?.({sessionPath:'/fixture/session'});
function Fixture(){const [open,setOpen]=React.useState(false);const [anchor,setAnchor]=React.useState(null);const [editorTarget,setEditorTarget]=React.useState(null);window.setEditorTarget=setEditorTarget;const {setLocale}=useI18n();window.setLocale=setLocale;window.setOpen=value=>{setOpen(value);if(!value)setAnchor(null)};window.openAnchored=mode=>{setAnchor({messageTimestamp:42,messageEntryId:'msg-1',initialMode:mode});setOpen(true)};return React.createElement('div',{className:'p-8'},React.createElement(Button,{id:'open',onClick:()=>setOpen(true)},'Open rewind'),React.createElement(RewindDialog,{sessionPath:open?'/fixture/session':null,messageTimestamp:anchor?.messageTimestamp,messageEntryId:anchor?.messageEntryId,initialMode:anchor?.initialMode,onClose:React.useCallback(()=>{setOpen(false);setAnchor(null)},[]),onCommitted:()=>{}}),React.createElement(ModelEditorDialog,{target:editorTarget,providerId:'fixture',mutate:()=>{throw new Error('Unexpected config write')},flush:async()=>{},onClose:()=>setEditorTarget(null)}));}
createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(I18nProvider,null,React.createElement(Fixture))));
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
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary,'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');app.whenReady().then(()=>{const w=new BrowserWindow({show:false,width:1100,height:1100,title:'Rewind regression',webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});});app.on('window-all-closed',()=>app.quit());`)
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
  await send('Emulation.setFocusEmulationEnabled',{enabled:true})
  const until = async (expression) => { for(let i=0;i<300;i++){if(await evaluate(expression))return;await pause(30)}throw Error('Timed out: '+expression) }
  const clickText = async text => { assert(await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)});if(!button)return false;button.click();return true})()`), text);await pause(100) }
  const restoreSelector = mode => `[data-rewind-restore="${mode}"]`
  const restoreFocused = mode => `document.activeElement.matches('${restoreSelector(mode)}')`
  const clickRestore = mode => evaluate(`document.querySelector('${restoreSelector(mode)}').click()`)
  const restoreControls = () => evaluate(`Array.from(document.querySelectorAll('[data-rewind-restore]'), button => [button.dataset.rewindRestore, button.ariaLabel, button.querySelector('svg')?.dataset.appIcon, button.textContent.trim()])`)
  const disabledModes = () => evaluate(`Array.from(document.querySelectorAll('[data-rewind-restore]:disabled'), button => button.dataset.rewindRestore)`)
  const restoreClick = async (mode = 'all') => {
    await clickRestore(mode)
    await until(`document.body.innerText.includes('Replace current file changes?')`)
    await clickText('Force restore with backup')
  }
  const rememberPreview = async () => {
    await pause(250)
    await evaluate(`(()=>{const panel=document.querySelector('[data-rewind-panel]');const scroll=document.querySelector('[data-rewind-scroll]');window.retainedPreview={panel,scroll,body:document.querySelector('[data-review-diff]'),top:scroll.scrollTop,width:panel.getBoundingClientRect().width,reads:window.patchReads}})()`)
  }
  const assertPreviewRetained = async () => {
    const retained = await evaluate(`(()=>{const saved=window.retainedPreview;return {panel:saved.panel===document.querySelector('[data-rewind-panel]'),scroll:saved.scroll===document.querySelector('[data-rewind-scroll]'),body:saved.body===document.querySelector('[data-review-diff]'),top:saved.scroll.scrollTop===saved.top,width:Math.abs(saved.panel.getBoundingClientRect().width-saved.width)<1}})()`)
    assert(Object.values(retained).every(Boolean),'confirmation retains the exact panel, diff DOM, scroll position and width: '+JSON.stringify(retained))
    assert.equal(await evaluate('window.patchReads'),await evaluate('window.retainedPreview.reads'),'confirm/cancel does not reload diff bodies')
  }
  await until(`!!document.querySelector('#open')`)
  await evaluate(`(() => {
    const preview = window.pi.rewindPreview
    window.pi.rewindPreview = (...args) => new Promise(resolve => {
      window.releaseInitialPreview = () => {
        window.pi.rewindPreview = preview
        resolve(preview(...args))
      }
    })
    const opener = document.querySelector('#open')
    opener.focus()
    opener.click()
  })()`)
  await until(`typeof window.releaseInitialPreview === 'function'`)
  await evaluate(`(() => {
    const toolbar = document.querySelector('[data-rewind-toolbar]')
    const count = () => toolbar.querySelectorAll('button').length
    const counts = new Set([count()])
    const observer = new MutationObserver(() => counts.add(count()))
    observer.observe(toolbar, { childList: true, subtree: true })
    window.readToolbarAppearance = () => { observer.disconnect(); return [...counts] }
    window.releaseInitialPreview()
  })()`)
  await until(`document.querySelectorAll('[data-rewind-toolbar] button').length === 6`)
  assert.deepEqual(await evaluate('window.readToolbarAppearance()'), [0, 6], 'restore and diff controls appear in the same update when the preview resolves')
  const select = async () => {
    await evaluate(`document.querySelector('[data-rewind-checkpoint]').click()`)
    await until(`!!document.querySelector('[data-rewind-change-count]')`)
  }
  await until(`document.querySelectorAll('[data-review-diff]').length===2`)
  assert(await evaluate(`[...document.querySelectorAll('[data-review-diff]')].every(diff => {
    const body = diff.getBoundingClientRect(), parent = diff.parentElement.getBoundingClientRect()
    const left = body.left - parent.left, right = parent.right - body.right
    return left > 0 && Math.abs(left - right) < 1
  })`), 'expanded diffs leave equal space on both sides')
  assert.equal(await evaluate(`document.querySelectorAll('[data-review-diff] [data-diff-fold]').length`), 2, 'both rewind diffs start with unchanged lines folded')
  const checkpointLayouts = '[data-rewind-panel] [data-diff-layout-toggle]'
  const checkpointWrap = '[data-rewind-toolbar] button[aria-label="Wrap lines"]'
  const splitDiffs = '[data-rewind-panel] [data-review-diff] [data-diff-layout="side-by-side"]'
  const stackedDiffs = '[data-rewind-panel] [data-review-diff] [data-diff-layout="stacked"]'
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(checkpointWrap)}).getAttribute('aria-pressed')`), 'true', 'checkpoint diff wrapping is on by default')
  assert.equal(await evaluate(`document.querySelectorAll('${checkpointLayouts}').length`),1,'the file list shares one layout control')
  assert(await evaluate(`!!document.querySelector('${checkpointLayouts}').closest('[data-rewind-toolbar]')`),'the layout control belongs to the toolbar')
  assert(await evaluate(`(()=>{
    const toolbar=document.querySelector('[data-rewind-toolbar]');
    const buttons=[...toolbar.querySelectorAll('button')];
    const boxes=buttons.map(button=>button.getBoundingClientRect());
    const gaps=boxes.slice(1).map((box,index)=>box.left-boxes[index].right);
    return buttons.length===6 && buttons[0].ariaLabel==='Collapse all files' && buttons[1].ariaLabel==='Wrap lines'
      && buttons[2].matches('[data-diff-layout-toggle]') && boxes[0].left-toolbar.querySelector('[data-rewind-totals]').getBoundingClientRect().right>50
      && gaps[0]>0 && gaps.every(gap=>Math.abs(gap-gaps[0])<0.5)
      && boxes.every(box=>Math.abs(box.width-boxes[0].width)<0.5 && Math.abs(box.height-boxes[0].height)<0.5)
      && Math.abs(boxes.at(-1).right-toolbar.firstElementChild.getBoundingClientRect().right)<1;
  })()`),'wrapping precedes layout in the evenly spaced right-hand controls')
  assert.deepEqual(await restoreControls(), [
    ['files', 'Restore files only', 'RestoreFiles', ''],
    ['conversation', 'Restore conversation only', 'RestoreConversation', ''],
    ['all', 'Restore conversation and files', 'Rewind', '']
  ],'each checkpoint scope has one labeled, icon-only action')
  const beforeLayoutReads = await evaluate('window.patchReads')
  await evaluate(`window.checkpointToggle=document.querySelector('${checkpointLayouts}'); checkpointToggle.focus(); checkpointToggle.click()`)
  await until(`checkpointToggle.getAttribute('aria-pressed')==='true' && document.querySelectorAll(${JSON.stringify(splitDiffs)}).length===2`)
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(splitDiffs)}), diff=>Array.from(diff.querySelectorAll('[data-diff-side]'), side=>[side.dataset.diffSide,side.querySelector('[data-diff-inline]').textContent]))`), [[['before','old'],['after','new']],[['before','old'],['after','new']]], 'both checkpoint diffs switch together and keep their inline highlights')
  assert.equal(await evaluate(`document.activeElement===checkpointToggle && document.querySelector('[data-rewind-panel] [data-diff-hunk]').textContent==='@@ -1,4 +1,4 @@'`),true,'the same control keeps focus and the detailed hunk is visible')
  await evaluate(`window.setDiffStyle('simple')`)
  await until(`!document.querySelector('[data-rewind-panel] [data-diff-hunk], [data-rewind-panel] [data-diff-inline]')`)
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(splitDiffs)}).length`),2,'simplified mode keeps the chosen checkpoint layout for both files')
  await evaluate(`document.querySelector('button[aria-label="Collapse all files"]').click()`)
  await until(`!document.querySelector('[data-rewind-panel] [data-review-diff]')`)
  await evaluate(`window.setDiffStyle('detailed'); checkpointToggle.click()`)
  await until(`checkpointToggle.getAttribute('aria-pressed')==='false'`)
  await evaluate(`document.querySelector('button[aria-label="Expand all files"]').click()`)
  await until(`document.querySelectorAll(${JSON.stringify(stackedDiffs)}).length===2 && document.querySelectorAll('[data-rewind-panel] [data-diff-hunk]').length===2`)
  assert.equal(await evaluate('window.patchReads'),beforeLayoutReads,'view and display style changes reuse the loaded checkpoint patch')
  console.log('PASS: one right-hand checkpoint toolbar switches every diff, including collapsed files, and retains cached patches and display style')
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+2−2'`)
  await evaluate('checkpointToggle.focus()')
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab'})
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab'})
  await until(restoreFocused('files'))
  await until(`document.getElementById(document.activeElement.getAttribute('aria-describedby'))?.textContent==='Restore files only'`)
  await rememberPreview()
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await until(`document.querySelector('[aria-modal="true"]')?.ariaLabel==='Replace current file changes?'`)
  assert(await evaluate(`document.querySelector('[aria-modal="true"]').textContent.includes('Restore only the listed files.')`),'keyboard activation asks for the files-only confirmation')
  assert.equal(await evaluate('window.restores.length'),0,'file-changing actions require confirmation before submission')
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await until(restoreFocused('files'))
  await assertPreviewRetained()
  assert.equal(await evaluate('window.restores.length'),0,'Escape cancels the restore')
  await until('window.patchReads>=2')
  assert.equal(await evaluate(`document.querySelector('[role="dialog"][aria-modal="true"]').getAttribute('aria-label')`),'Rewind')
  await until(`document.body.innerText.includes('old worktree')&&document.body.innerText.includes('old index')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-review-file-header]').length`),2)
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+2−2'`)
  assert.equal(await evaluate(`document.querySelector('[data-rewind-toolbar]').contains(document.querySelector('[data-rewind-restore]'))`),true)
  assert.equal(await evaluate(`[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Close').length`),0,'redundant bottom Close is removed')
  assert(await evaluate(`parseFloat(getComputedStyle(document.querySelector('[data-rewind-checkpoint-title]')).fontSize)>parseFloat(getComputedStyle(document.querySelector('[data-rewind-checkpoint] time')).fontSize)`),'turn content has visual priority')

  assert.equal(await evaluate(`document.querySelectorAll('[data-slot="file-diff-viewport"]').length`),2,'same beUI diff as Review')
  await evaluate(`document.querySelector('button[aria-label="Collapse all files"]').click()`)
  await until(`document.querySelectorAll('[data-review-diff]').length===0`)
  await until(`[...document.querySelectorAll('[data-review-stats]')].every(node=>node.textContent.includes('+1')&&node.textContent.includes('−1'))`)
  const readCount = await evaluate('window.patchReads')
  await evaluate(`document.querySelector('button[aria-label="Expand all files"]').click()`)
  await until(`document.querySelectorAll('[data-review-diff]').length===2`)
  assert.equal(await evaluate('window.patchReads'),readCount,'folding reuses the bounded preview cache')
  await pause(80)
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await until(`!document.querySelector('[role="dialog"][aria-modal="true"]')`)
  assert.equal(await evaluate('document.activeElement.id'),'open','focus returns to the trigger')
  await evaluate(`document.querySelector('#open').click()`);await until(`document.body.innerText.includes('Fixture change')`);await select()
  await until(`document.querySelectorAll('[data-review-diff]').length===2`)
  await rememberPreview()
  await clickRestore('all')
  await until(`document.body.innerText.includes('Replace current file changes?')`)
  assert(await evaluate(`document.querySelector('[aria-modal="true"]').textContent.includes('switch back to the saved conversation and task list')`),'combined confirmation discloses the conversation restore')
  assert.equal(await evaluate('window.restores.length'),0,'warning is mandatory before overwriting current contents')
  await pause(200)
  await assertPreviewRetained()
  assert(await evaluate(`document.querySelector('[data-rewind-panel]').closest('[inert]')!==null`),'background preview is inert while the child owns interaction')
  assert.equal(await evaluate(`document.querySelectorAll('[aria-modal="true"]').length`),1,'only the confirmation is announced as the active modal')
  const warningShot = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-force-warning.png'),Buffer.from(warningShot.data,'base64'))
  assert.equal(await evaluate('document.activeElement.textContent.trim()'),'Cancel','safe initial focus')
  for (const shift of [false,true]) for (let index=0;index<4;index++) {
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',modifiers:shift?8:0})
    assert(await evaluate(`document.activeElement.closest('[aria-modal="true"]')?.getAttribute('aria-label')==='Replace current file changes?'`),'Tab cannot escape the child into the preview')
  }
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await until(`document.querySelector('[role="dialog"][aria-modal="true"]')?.getAttribute('aria-label')==='Rewind'`)
  await until(restoreFocused('all'))
  await assertPreviewRetained()
  assert.equal(await evaluate('document.body.style.overflow'),'hidden','closing child retains the parent scroll lock')
  for (const closeWith of ['button','backdrop']) {
    await clickRestore('all')
    await until(`document.querySelector('[aria-modal="true"]')?.getAttribute('aria-label')==='Replace current file changes?'`)
    await evaluate(closeWith==='button'?`document.querySelector('[aria-modal="true"] button[aria-label="Close"]').click()`:`document.querySelector('button[aria-label="Dismiss modal"]:not(:disabled):not([inert])').click()`)
    await until(restoreFocused('all'))
    await assertPreviewRetained()
  }
  assert.equal(await evaluate('window.restores.length'),0,'cancelling warning performs no operation')
  await restoreClick()
  await until(`document.body.innerText.includes('Operation completed and verified')`)
  assert.equal(await evaluate('window.restores.length'),1)
  assert.equal(await evaluate('window.restores[0].mode'),'all')
  await evaluate(`document.querySelector('[data-rewind-history-preview="undo"]').click()`)
  await until(`!!document.querySelector('[data-rewind-history-action="undo"]')`)
  assert.equal(await evaluate('window.restores.length'),1,'clicking the history row only opens its preview')
  assert(await evaluate(`document.querySelector('[data-rewind-history-preview="undo"]').getAttribute('aria-current')==='true'`),'history selection follows the actual preview operation')
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-checkpoint][aria-pressed="true"]').length`),0,'history and checkpoint selection are distinct')
  assert.deepEqual(await restoreControls(), [['all', 'Undo restore (Files and conversation)', 'Rewind', '']], 'Undo uses the rewind icon for the original scope')
  assert.equal(await evaluate(`document.querySelector('[data-rewind-history-action="undo"] svg').getBoundingClientRect().width`), await evaluate(`document.querySelector('${checkpointLayouts} svg').getBoundingClientRect().width`), 'Undo matches the adjacent layout icon')
  await restoreClick();await until(`!!document.querySelector('[data-rewind-history-preview="redo"]')`)
  assert.equal(await evaluate('window.restores[1].mode'),'all','Undo executes the original scope')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-rewind-history-status]')].map(node=>node.textContent)`),['Undone','Restored'],'history distinguishes the completed Undo from the original restore')
  await evaluate(`document.querySelector('[data-rewind-history-preview="redo"]').focus()`)
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await until(`document.querySelector('[data-rewind-history-preview="redo"]')?.getAttribute('aria-current')==='true'`)
  assert.equal(await evaluate('window.restores.length'),2,'keyboard activation also previews without executing')
  assert(!await evaluate(`document.querySelector('[data-rewind-sidebar]').innerText.includes('Preview Redo')`),'no separate preview label or button remains in the sidebar')
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-history-entry] button').length`),1,'older entries remain passive history records')
  assert.deepEqual(await restoreControls(), [['all', 'Redo restore (Files and conversation)', 'LinkForward', '']], 'Redo has one forward arrow for the original scope')
  await restoreClick();await until(`document.querySelector('[data-rewind-history-status]')?.textContent==='Redone'`)
  assert.equal(await evaluate('window.restores.length'),3)
  assert.equal(await evaluate('window.restores[2].mode'),'all','Redo executes the original scope')
  console.log('PASS: direct icon actions, keyboard labels, scoped confirmation, focus return and single-action Undo/Redo')
  await select();await evaluate(`window.commitMode='changed'`);await restoreClick()
  await until(`document.querySelector('[role="alert"]')?.textContent.includes('changed after preview')`)
  assert(!await evaluate(`document.body.innerText.includes('Operation completed and verified')`))
  assert.deepEqual(await disabledModes(), ['files', 'conversation', 'all'], 'a stale preview disables every restore action')
  await clickText('Refresh diff before force restore');await until(`!!document.querySelector('${restoreSelector('all')}:not(:disabled)')`);await evaluate(`window.commitMode='hold'`);await restoreClick();await until(`typeof window.releaseRestore==='function'`)
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await pause(150);assert(await evaluate(`!!document.querySelector('[role="dialog"][aria-modal="true"]')`),'running restore owns the dialog')
  await evaluate(`window.commitMode='success';window.releaseRestore()`);await until(`document.body.innerText.includes('Operation completed and verified')`)
  await evaluate(`window.pending=[{id:'pending',sessionId:'session',timestamp:Date.now(),mode:'all',status:'conflict',beforeEntryId:'before',afterEntryId:'after',recoveryPath:'/preserved',conflicts:['file.txt']}];window.busy=true;window.refresh()`)
  await until(`document.body.innerText.includes('An interrupted restore needs recovery')`)
  await clickText('Recover pre-operation state');await until('window.pending.length===0')
  console.log('PASS: stale preview rejection, in-flight Escape protection and recovery while checkout is blocked')
  // Historical capture failures and current restore blockers are distinct
  // facts, even when both carry the same busy error code.
  await evaluate(`window.busy=true;window.listError=undefined;window.refresh()`)
  await select()
  await until(`!!document.querySelector('[data-rewind-error="busy"]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-error="busy"]').length`),1,'the busy notice renders exactly once')
  assert.deepEqual(await disabledModes(), ['files', 'conversation', 'all'], 'a busy checkout disables every restore action')
  // The banner names the one fact that refuses the restore: an in-flight turn
  // is calm and self-resolving, a writer is not, and a reasonless payload (an
  // older shape) keeps the generic sentence.
  const busySentence = () => evaluate(`document.querySelector('[data-rewind-error="busy"]').innerText`)
  assert.match(await busySentence(),/active work or queued messages/,'without a reason the generic busy sentence stays')
  await evaluate(`window.listError={code:'busy'};window.refresh()`)
  await until(`document.querySelectorAll('[data-rewind-error="busy"]').length===2`)
  assert(await evaluate(`document.body.innerText.includes('folder was in use when the turn started')`),'capture contention explains the missed backup as a past event')
  assert(await evaluate(`document.body.innerText.includes('active work or queued messages')`),'the independent current restore blocker stays visible')
  await evaluate(`window.busyReason='turn';window.listError=undefined;window.refresh()`)
  await until(`/still answering/.test(document.querySelector('[data-rewind-error="busy"]')?.innerText||'')`)
  await evaluate(`window.busyReason='queued';window.refresh()`)
  await until(`/still queued/.test(document.querySelector('[data-rewind-error="busy"]')?.innerText||'')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-error="busy"]').length`),1,'the named reason still renders once')
  await evaluate(`window.busyReason='terminal';window.refresh()`)
  await until(`/interactive terminal is open/.test(document.querySelector('[data-rewind-error="busy"]')?.innerText||'')`)
  await evaluate(`window.busyReason='work';window.refresh()`)
  await until(`/is changing files in this folder/.test(document.querySelector('[data-rewind-error="busy"]')?.innerText||'')`)
  await evaluate(`window.busyReason='recovery';window.refresh()`)
  await until(`/unfinished recovery/.test(document.querySelector('[data-rewind-error="busy"]')?.innerText||'')`)
  await evaluate(`window.busyReason=undefined;window.refresh()`)
  await until(`document.querySelector('[data-rewind-error="busy"]').innerText.includes('active work or queued messages')`)
  await evaluate(`window.listError={code:'storage'};window.refresh()`)
  await until(`!!document.querySelector('[data-rewind-error="storage"]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-error="storage"]').length`),1,'the capture failure renders once')
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-error="busy"]').length`),1,'distinct capture and restore facts both render')
  await evaluate(`window.busy=false;window.listError={code:'busy'};window.empty=true;window.refresh()`)
  await until(`document.body.innerText.includes('could not be saved')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-checkpoint]').length`),0,'a failed capture explains the empty list instead of promising the next turn')
  assert.match(await busySentence(),/folder was in use when the turn started/)
  assert(!await evaluate(`document.body.innerText.includes('active work or queued messages')`),'an idle checkout must not be described as currently busy by an old capture error')
  await evaluate(`window.listError={code:'busy',capture:{kind:'process',owner:{name:'Build settings',child:true},taskId:'12345678-abcd',waitMs:30000}};window.empty=false;window.refresh()`)
  await until(`document.querySelector('[data-rewind-error="busy"]')?.innerText.includes('Build settings')`)
  assert.match(await busySentence(), /30 seconds[\s\S]*Subagent.*Build settings.*#12345678[\s\S]*next message/)
  assert.deepEqual(await disabledModes(), [], 'an old capture failure does not block restoration of an existing checkpoint')
  await evaluate(`window.listError={code:'busy',capture:{...window.listError.capture,kind:'unstable'}};window.refresh()`)
  await until(`document.querySelector('[data-rewind-error="busy"]')?.innerText.includes('files or Git state changed')`)
  assert.match(await busySentence(), /30 seconds[\s\S]*Build settings.*files or Git state changed.*#12345678[\s\S]*still running/)
  await evaluate(`window.empty=false;window.listError=undefined;window.refresh()`)
  await until(`!!document.querySelector('[data-rewind-checkpoint]')`)
  console.log('PASS: capture failures describe past contention; current restore blockers stay independent and existing backups remain usable')
  await evaluate('window.binaryIndex=true');await select()
  await until(`document.body.innerText.includes('Binary contents or metadata')`)
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+1−11 binary entries'`)
  assert(!await evaluate(`document.body.innerText.includes('Only file type, permissions or metadata changed.')`),'binary index is not labelled metadata-only')
  await evaluate('window.binaryIndex=false')
  await evaluate('window.large=true;window.patchReads=0;window.previewStart=performance.now()')
  await select()
  await until(`!!document.querySelector('[data-review-lines="6000"]')`)
  const loadedMs = await evaluate('Math.round(performance.now()-window.previewStart)')
  assert(await evaluate('window.patchReads<20'),'offscreen files do not request patches on expand-all')
  assert.equal(await evaluate(`document.querySelectorAll('[data-review-file-header]').length`),100,'file list is paged')
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+6000000−0'`)
  assert(await evaluate('window.statsBatches.every(size=>size<=4)'),'one totals batch processes at most four files, including files beyond the current page')
  const rows = await evaluate(`document.querySelectorAll('[data-review-diff] .grid').length`)
  assert(rows<400,'long diffs keep bounded row DOM: '+rows)
  assert(!await evaluate(`document.querySelector('[data-review-diff]').textContent.includes('diff --git')`),'Git headers are not source lines')
  const toolbarBefore = await evaluate(`document.querySelector('[data-rewind-toolbar]').getBoundingClientRect().toJSON()`)
  await evaluate(`(()=>{const diff=document.querySelector('[data-review-diff]');const root=diff.closest('.overflow-y-auto');root.scrollTop+=diff.getBoundingClientRect().top-root.getBoundingClientRect().top+3000*20})()`)
  await until(`document.querySelector('[data-review-diff]')?.textContent.includes('row 3000')`)
  const toolbarAfter = await evaluate(`document.querySelector('[data-rewind-toolbar]').getBoundingClientRect().toJSON()`)
  assert.deepEqual(toolbarAfter, toolbarBefore, 'mode, count, collapse and restore controls stay fixed while the diff scrolls')
  assert(await evaluate(`(()=>{const root=document.querySelector('[data-rewind-scroll]');const header=document.querySelector('[data-review-file-header]');return Math.abs(root.getBoundingClientRect().top-header.getBoundingClientRect().top)<2})()`),'sticky file header meets the scrollport edge')
  const scrolled = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-scrolled.png'),Buffer.from(scrolled.data,'base64'))

  // A diagonal swipe moves the inner diff and its owning vertical page;
  // changes of direction take effect without an idle gap.
  await evaluate(`document.querySelector(${JSON.stringify(checkpointWrap)}).click()`)
  await evaluate(`(()=>{const diff=document.querySelector('[data-review-diff]');diff.style.width='80px';diff.scrollLeft=10})()`)
  await pause(250)
  const diffPosition=()=>evaluate(`(()=>{const diff=document.querySelector('[data-review-diff]');return {left:diff.scrollLeft,top:document.querySelector('[data-rewind-scroll]').scrollTop}})()`)
  const diffWheel=events=>evaluate(`(()=>{const diff=document.querySelector('[data-review-diff]');for(const event of ${JSON.stringify(events)})diff.dispatchEvent(new WheelEvent('wheel',{...event,bubbles:true,cancelable:true}))})()`)
  const diffBefore=await diffPosition()
  await diffWheel([{deltaX:8,deltaY:6},{deltaX:6,deltaY:9},{deltaX:5,deltaY:80}])
  const diffHorizontal=await diffPosition()
  assert.equal(diffHorizontal.left,diffBefore.left+19,'diagonal input scrolls the inner diff horizontally')
  assert.equal(diffHorizontal.top,diffBefore.top+95,'the same input scrolls the owning review vertically')
  await diffWheel([{deltaX:-6,deltaY:8},{deltaX:-9,deltaY:6},{deltaX:-10,deltaY:5}])
  const diffVertical=await diffPosition()
  assert.equal(diffVertical.top,diffHorizontal.top+19,'vertical scrolling continues when horizontal direction reverses')
  assert.equal(diffVertical.left,diffHorizontal.left-25,'horizontal direction reverses immediately')
  await evaluate(`document.querySelector('[data-review-diff]').style.removeProperty('width')`)
  console.log('PASS: nested Review diff scrolls both axes and changes direction immediately')

  await evaluate(`document.querySelector('button[aria-label="Collapse all files"]').click()`)
  await until(`document.querySelectorAll('[data-review-diff]').length===0`)
  const collapsedReads = await evaluate('window.patchReads')
  await pause(150)
  assert.equal(await evaluate('window.patchReads'),collapsedReads)
  await evaluate(`document.querySelectorAll('[data-review-file-header]')[80].scrollIntoView({block:'center'})`)
  await until(`document.querySelectorAll('[data-review-file-header]')[80].textContent.includes('+6000')`)
  assert.equal(await evaluate('window.patchReads'),collapsedReads,'a file never expanded gets full stats without loading its diff body')
  const hover = await evaluate(`(()=>{const r=document.querySelectorAll('[data-review-file-header]')[80].getBoundingClientRect();return{x:r.left+120,y:r.top+16}})()`)
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...hover});await pause(650)
  assert.equal(await evaluate(`document.querySelectorAll('[role="tooltip"]').length`),0,'checkpoint file headers have no tooltip')
  const folded = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-folded-counts.png'),Buffer.from(folded.data,'base64'))
  console.log('PASS: shared Review headers/diffs, collapse/expand, 1,000-file lazy preview and 6,000-line window; first diff '+loadedMs+' ms, mounted rows '+rows)

  await evaluate('window.failTotals=true');await select()
  await until(`document.querySelector('[data-rewind-totals]')?.textContent.includes('Retry totals')`)
  assert(!await evaluate(`document.querySelector('[data-rewind-totals]').textContent.includes('+')`),'a failed batch never publishes a partial total')
  await evaluate('window.failTotals=false');await clickText('Retry totals')
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+6000000−0'`)
  await evaluate('window.statsDelay=200;window.statsBatches=[]');await select()
  await until('window.statsBatches.length>0')
  await evaluate('window.large=false;window.statsDelay=0');await select()
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+2−2'`)
  await pause(250)
  assert.equal(await evaluate(`document.querySelector('[data-rewind-totals]').textContent`),'Total+2−2','late totals from a replaced preview cannot overwrite its successor')
  console.log('PASS: full paginated totals, binary exclusion, bounded batches and explicit retry without partial totals')

  // Probe every animation frame with deliberately slow patch IPC. A cached
  // body must be ready in the same frame that collapsing its neighbor reveals
  // it; virtual row windows must also follow position-only layout changes.
  await evaluate('window.large=false;window.deck=true;window.patchDelay=90;window.patchReads=0;window.patchFiles=[];window.previewReads=[];window.previewStart=performance.now()')
  await select();await until(`document.querySelector('[data-review-diff] .grid')?.textContent.includes('row 0')`)
  const coldMs = await evaluate('Math.round(performance.now()-window.previewStart)')
  assert(coldMs<1000,'visible cold diff loads within a second with 90 ms IPC: '+coldMs)
  const firstRequest = await evaluate(`(()=>{const firstPatch=window.previewReads.find(read=>read.kind==='patch');const first=window.previewReads.find(read=>read.token===firstPatch.token);return [first.kind,first.file]})()`)
  assert.deepEqual(firstRequest,['patch','file-0.txt'],'the first visible diff reaches IPC ahead of header statistics and totals')
  await until(`window.patchFiles.includes('file-2.txt')`);await pause(200)
  await evaluate(`window.probeRewind=async(action)=>{const start=performance.now();action();const frames=[];for(let i=0;i<15;i++){await new Promise(requestAnimationFrame);const root=document.querySelector('[data-rewind-scroll]'),bounds=root.getBoundingClientRect();const intersects=r=>r.bottom>bounds.top+32&&r.top<bounds.bottom&&r.height>0;const pending=[...root.querySelectorAll('[role="status"],[data-rewind-placeholder]')].filter(node=>intersects(node.getBoundingClientRect())).length;const blank=[...root.querySelectorAll('[data-review-diff]')].filter(body=>{const r=body.getBoundingClientRect();return intersects(r)&&Math.min(r.bottom,bounds.bottom)-Math.max(r.top,bounds.top+32)>24&&![...body.querySelectorAll('.grid')].some(row=>intersects(row.getBoundingClientRect()))}).length;frames.push({ms:Math.round(performance.now()-start),pending,blank});}return frames;}`)
  const collapseFrames = await evaluate(`window.probeRewind(()=>document.querySelector('[data-review-file-header] button[aria-expanded]').click())`)
  assert(collapseFrames.every(frame=>!frame.pending&&!frame.blank),'collapsing an expanded file has no loading or blank body frame: '+JSON.stringify(collapseFrames))
  const foldMs = await evaluate(`(async()=>{
    const start=performance.now();document.querySelector('button[aria-label="Collapse all files"]').click();
    await new Promise(requestAnimationFrame);
    return document.querySelector('[data-review-diff], [data-review-file-header] button[aria-expanded="true"]') ? null : Math.round(performance.now()-start);
  })()`)
  assert(foldMs!==null && foldMs<1000,'collapse-all closes every checkpoint file on the first frame')
  await evaluate(`document.querySelector('[data-rewind-scroll]').scrollTop=0`);await pause(80)
  const warmReads = await evaluate('window.patchReads')
  const expandFrames = await evaluate(`window.probeRewind(()=>document.querySelector('button[aria-label="Expand all files"]').click())`)
  assert(expandFrames.every(frame=>!frame.pending&&!frame.blank),'warm expand-all has no loading or blank frame: '+JSON.stringify(expandFrames))
  assert(expandFrames[0].ms<1000,'warm expand-all responds within one second')
  assert(await evaluate(`window.patchReads<20`),'expand-all never requests all 40 bodies')
  // Move naturally across the end of a tall file into a prefetched neighbor.
  await evaluate(`(()=>{const root=document.querySelector('[data-rewind-scroll]'),diff=root.querySelector('[data-review-diff]');root.scrollTop+=diff.getBoundingClientRect().bottom-root.getBoundingClientRect().top-450})()`)
  await pause(200)
  const scrollFrames = await evaluate(`window.probeRewind(()=>document.querySelector('[data-rewind-scroll]').scrollTop+=300)`)
  assert(scrollFrames.every(frame=>!frame.pending&&!frame.blank),'nearby scrolling has no loading or blank body frame: '+JSON.stringify(scrollFrames))
  // Both bodies are now mounted at nonzero scroll. Collapsing the first must
  // refresh the second's row window even though its size stays unchanged.
  const movedFrames = await evaluate(`window.probeRewind(()=>document.querySelector('[data-review-file-header] button[aria-expanded]').click())`)
  assert(movedFrames.every(frame=>!frame.pending&&!frame.blank),'position-only virtual row changes have no blank frame: '+JSON.stringify(movedFrames))
  console.log('PASS: StrictMode, 90 ms IPC, adjacent prefetch and frame-by-frame collapse/expand/scroll; cold '+coldMs+' ms, warm first frame '+expandFrames[0].ms+' ms, collapse '+foldMs+' ms, cached reads '+warmReads)
  await evaluate(`document.querySelector('[data-rewind-scroll]').scrollTop=2400`);await pause(150)
  await rememberPreview()
  assert(await evaluate('window.retainedPreview.top>1000'),'retention probe uses a genuinely scrolled diff')
  await clickRestore('all');await until(`document.querySelector('[aria-modal="true"]')?.getAttribute('aria-label')==='Replace current file changes?'`)
  await pause(250);await assertPreviewRetained()
  await clickText('Cancel');await until(restoreFocused('all'));await assertPreviewRetained()
  // Closing the whole flow in one commit must release both scroll leases.
  await clickRestore('all');await until(`document.querySelector('[aria-modal="true"]')?.getAttribute('aria-label')==='Replace current file changes?'`)
  await evaluate('window.setOpen(false)');await until(`!document.querySelector('[data-rewind-panel]')`)
  assert.equal(await evaluate('document.body.style.overflow'),'')
  await evaluate(`window.setOpen(true)`);await until(`!!document.querySelector('[data-rewind-checkpoint]')`)
  await evaluate('window.deck=false;window.patchDelay=0')
  await select();await until(`!!document.querySelector('[data-rewind-file-restore]')`)
  await until(`document.querySelectorAll('[data-review-diff]').length===2`)
  await rememberPreview()
  await evaluate('window.filePreviewDelay=180')
  const restoresBeforeFile = await evaluate('window.restores.length')
  await evaluate(`document.querySelector('[data-rewind-file-restore]').click()`)
  await pause(60);await assertPreviewRetained()
  await until(`document.body.innerText.includes('Restore this file to the start of the selected turn?')`)
  assert.equal(await evaluate('window.restores.length'),restoresBeforeFile,'single-file action also requires overwrite confirmation')
  assert(await evaluate(`document.querySelector('[role="dialog"][aria-modal="true"]').textContent.includes('file.txt')`),'confirmation names the exact file')
  await pause(200)
  await assertPreviewRetained()
  assert.equal(await evaluate('document.activeElement.textContent.trim()'),'Cancel')
  const single = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-single-confirm.png'),Buffer.from(single.data,'base64'))
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await until(`document.activeElement?.dataset.rewindFileRestore==='file.txt'`)
  await assertPreviewRetained()
  await evaluate('window.filePreviewDelay=0')
  assert.equal(await evaluate('window.restores.length'),restoresBeforeFile)
  await evaluate(`document.querySelector('[data-rewind-file-restore]').click()`)
  await until(`document.body.innerText.includes('Restore this file to the start of the selected turn?')`)
  await clickText('Force restore with backup')
  await until(`window.restores.length===${restoresBeforeFile+1}&&!!document.querySelector('[data-review-file-header]')`)
  assert.equal(await evaluate('window.restores.at(-1).mode'),'files','single-file action ignores the whole-checkpoint conversation mode')
  assert(await evaluate(`window.restores.at(-1).token.startsWith('single-')`),'only the immutable subset token is submitted')
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-file-restore]').length`),1,'staging rows never offer a misleading whole-index restore')
  console.log('PASS: counts before first expansion, tooltip-free file headers and confirmed single-file restore with focus return')
  await evaluate('window.outside=true');await select()
  await until(`!!document.querySelector('[data-rewind-uncovered]')`)
  assert(await evaluate(`document.body.innerText.includes('/project/Workspace.tsx')`))
  assert(!await evaluate(`document.body.innerText.includes('No file changes.')`),'outside edits are not reported as no changes')
  assert.deepEqual(await disabledModes(), ['files'], 'without covered changes the combined and conversation-only actions are still available')
  await clickRestore('all')
  await until(`!!document.querySelector('[data-rewind-partial-confirm]')`)
  assert(await evaluate(`document.querySelector('[role="dialog"][aria-modal="true"]').textContent.includes('replace 0 file changes')`),'zero covered changes are stated honestly')
  await clickText('Cancel')
  const uncovered = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-uncovered.png'),Buffer.from(uncovered.data,'base64'))
  assert(await evaluate(`!!document.querySelector('[data-rewind-uncovered]')`),'cancelling preserves the coverage warning')
  console.log('PASS: fixed toolbar, no footer, prioritized turn titles and honest uncovered-file state')
  // The checkpoint can include both backed-up and uncovered changes.
  await evaluate('window.outside=false;window.mixedCoverage=true')
  await select()
  await until(`!!document.querySelector('[data-rewind-uncovered]')&&document.querySelectorAll('[data-review-diff]').length===2`)
  await until(`document.querySelector('[data-rewind-totals]')?.textContent==='Total+2−2'`)
  assert.deepEqual(await disabledModes(), [], 'with covered changes all three scopes remain available')
  assert(!await evaluate(`document.querySelector('[data-rewind-file-restore]').disabled`),'an independently backed-up file remains restorable')
  await evaluate(`window.setLocale('zh-CN')`);await pause(80)
  const mixed = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-default-with-uncovered.png'),Buffer.from(mixed.data,'base64'))
  await evaluate(`window.setLocale('en')`)
  console.log('PASS: mixed coverage retains covered diffs, totals and per-file restore')
  for (const partialMode of ['files','all']) {
    await evaluate(`window.operations=[];window.refresh()`);await select()
    const beforePartial = await evaluate('window.restores.length')
    await clickRestore(partialMode)
    await until(`!!document.querySelector('[data-rewind-partial-confirm]')`)
    assert.equal(await evaluate('window.restores.length'),beforePartial,'opening the partial confirmation performs no write')
    await until(`document.activeElement.textContent.trim()==='Cancel'`)
    assert.equal(await evaluate('document.activeElement.textContent.trim()'),'Cancel','partial restore defaults to cancel')
    assert(await evaluate(`document.querySelector('[data-rewind-partial-confirm]').textContent.includes('/project/Workspace.tsx')`),'confirmation lists the exact skipped path')
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
    await until(`!document.querySelector('[data-rewind-partial-confirm]')`)
    assert.equal(await evaluate('window.restores.length'),beforePartial,'cancelling partial restore performs no write')
    await until(restoreFocused(partialMode))
    await clickRestore(partialMode);await until(`!!document.querySelector('[data-rewind-partial-confirm]')`)
    for (const locale of ['en','zh-CN']) {
      await evaluate(`window.setLocale(${JSON.stringify(locale)})`);await pause(100)
      const partialShot = await send('Page.captureScreenshot',{format:'png'})
      await writeFile(join(temporary,'rewind-partial-'+partialMode+'-'+locale+'.png'),Buffer.from(partialShot.data,'base64'))
    }
    await evaluate(`window.setLocale('en')`);await pause(60)
    await clickText('Skip these files and restore')
    await until(`document.body.innerText.includes('The backed-up portion was restored and verified')`)
    assert.equal(await evaluate('window.restores.at(-1).skipUncovered'),true)
    assert.equal(await evaluate('window.restores.at(-1).mode'),partialMode)
    await clickText('Files skipped: 1')
    assert(await evaluate(`document.querySelector('[data-rewind-skipped]').textContent.includes('/project/Workspace.tsx')`),'history exposes the durable skipped paths')
    const restored = await evaluate('window.operations[0].id')
    await evaluate(`document.querySelector('[data-rewind-history-preview="undo"]').click()`);await until(`!!document.querySelector('[data-rewind-uncovered]')`)
    assert.deepEqual((await restoreControls()).map(([mode, , icon]) => [mode, icon]), [[partialMode, 'Rewind']])
    await clickRestore(partialMode);await until(`!!document.querySelector('[data-rewind-partial-confirm]')`)
    assert(await evaluate(`document.querySelector('[data-rewind-partial-confirm]').textContent.includes('/project/Workspace.tsx')`),'Undo retains the skipped-path warning')
    await clickText('Skip these files and restore')
    await until(`document.body.innerText.includes('The backed-up portion was restored and verified')`)
    assert.equal(await evaluate('window.operations[0].undoOf'),restored,'Undo targets the original transaction')
    assert.equal(await evaluate('window.restores.at(-1).mode'),partialMode,'Undo restores the original scope')
    assert.equal(await evaluate('window.restores.at(-1).skipUncovered'),true,'Undo carries explicit partial consent')
  }
  await evaluate(`window.restoreBlock={code:'unsupported',paths:['protected']}`);await select()
  assert.deepEqual(await disabledModes(), ['files', 'all'], 'a file protection conflict disables both file-changing actions')
  await evaluate(`window.restoreBlock=undefined;window.mixedCoverage=false;window.conversationUnavailable=true`);await select()
  assert.deepEqual(await disabledModes(), ['conversation', 'all'], 'without a saved conversation only files can be restored')
  await evaluate('window.conversationUnavailable=false')
  console.log('PASS: explicit partial confirmation, safe cancellation, both execution modes, skipped history/Undo and retained hard safety blocks')
  await select()
  const beforeConversation = await evaluate('window.restores.length')
  await clickRestore('conversation')
  await until(`window.restores.length===${beforeConversation+1}`)
  assert.equal(await evaluate('window.restores.at(-1).mode'),'conversation','conversation icon restores only the conversation')
  assert.equal(await evaluate('window.restores.at(-1).skipUncovered'),undefined,'conversation-only does not grant file skip consent')
  await until(`document.body.innerText.includes('Operation completed and verified')`)
  await evaluate(`document.querySelector('[data-rewind-history-preview="undo"]').click()`)
  await until(`!!document.querySelector('[data-rewind-history-action="undo"]')`)
  assert.deepEqual(await restoreControls(), [['conversation', 'Undo restore (Conversation only)', 'Rewind', '']])
  await clickRestore('conversation')
  await until(`window.restores.length===${beforeConversation+2}`)
  assert.equal(await evaluate('window.restores.at(-1).mode'),'conversation','Undo keeps the conversation-only scope')
  await until(`document.body.innerText.includes('Operation completed and verified')`)
  console.log('PASS: conversation-only restore and Undo submit without file confirmation or consent')

  await evaluate(`window.setLocale('zh-CN');document.documentElement.classList.add('dark')`);await pause(100);await select()
  assert.equal(await evaluate(`document.querySelector('[role="dialog"][aria-modal="true"]').getAttribute('aria-label')`),'\u56de\u9000')
  await pause(300)
  const dark = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-zh-dark.png'),Buffer.from(dark.data,'base64'))
  await evaluate(`window.setLocale('en');document.documentElement.classList.remove('dark')`);await pause(300)
  const light = await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(temporary,'rewind-light.png'),Buffer.from(light.data,'base64'))
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[role="dialog"][aria-modal="true"]')).scrollbarWidth`),'none')
  // Both layouts must retain usable controls and a separate diff scrollport.
  await evaluate(`window.checkpoint.description='Fixture change: align the checkpoint preview with Review and keep restore controls visible while scrolling';window.refresh()`)
  for (const [locale, labels] of Object.entries({
    en: ['Restore files only', 'Restore conversation only', 'Restore conversation and files'],
    'zh-CN': ['仅还原文件', '仅还原会话', '还原会话与文件'],
    'zh-TW': ['僅還原檔案', '僅還原會話', '還原會話與檔案']
  })) {
    await evaluate(`window.setLocale(${JSON.stringify(locale)})`)
    await until(`document.querySelector('${restoreSelector('files')}').ariaLabel===${JSON.stringify(labels[0])}`)
    assert.deepEqual((await restoreControls()).map(([, label]) => label), labels)
    for (const width of [850,700,640,560]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:760,deviceScaleFactor:1,mobile:false})
      await pause(250)
      if(width===850) assert(await evaluate(`(()=>{const summary=document.querySelector('[data-rewind-totals]').parentElement;return summary.scrollWidth<=summary.clientWidth})()`),locale+' '+width+': change count and line totals fit alongside the restore controls')
      assert(await evaluate(`(()=>{const toolbar=document.querySelector('[data-rewind-toolbar]');const box=toolbar.getBoundingClientRect();const controls=toolbar.querySelectorAll('button');const scroll=document.querySelector('[data-rewind-scroll]').getBoundingClientRect();return scroll.height>100&&[...controls].every(node=>{const r=node.getBoundingClientRect();return r.left>=box.left&&r.right<=box.right&&r.top>=box.top&&r.bottom<=box.bottom&&r.bottom<=scroll.top})})()`),locale+' '+width+': every mode and action stays within the fixed toolbar')
      assert(await evaluate(`document.querySelector('[role="dialog"][aria-modal="true"]').scrollWidth<=document.querySelector('[role="dialog"][aria-modal="true"]').clientWidth`),locale+' '+width+': no horizontal panel overflow')
      assert(await evaluate(`(()=>{const toolbar=document.querySelector('[data-rewind-toolbar]');const controls=[...toolbar.querySelectorAll('button')].map(button=>button.getBoundingClientRect());return toolbar.clientHeight<=56&&Math.max(...controls.map(r=>r.top+r.height/2))-Math.min(...controls.map(r=>r.top+r.height/2))<1})()`),'all toolbar actions occupy exactly one row')
      const narrow = await send('Page.captureScreenshot',{format:'png'})
      await writeFile(join(temporary,'rewind-'+locale+'-'+width+'.png'),Buffer.from(narrow.data,'base64'))
    }
  }
  console.log('PASS: localized restore actions and totals fit across four viewport widths')
  await send('Emulation.setDeviceMetricsOverride',{width:1100,height:1000,deviceScaleFactor:1,mobile:false})
  await evaluate(`window.setLocale('en')`)
  await evaluate(`(()=>{const base={sessionId:'session',targetId:'checkpoint',mode:'files',status:'committed',beforeEntryId:'before',afterEntryId:'after',timestamp:1700000000000};window.operations=[{...base,id:'undo-readme',file:'README.md',undoOf:'restore-readme',canRedo:true},{...base,id:'restore-readme',file:'README.md',timestamp:base.timestamp-60000},{...base,id:'restore-batch',mode:'all',timestamp:base.timestamp-120000,skipped:[{path:'/tmp/rewind-fixture.mjs',reason:'outside-workspace'}]},{...base,id:'failed-file',file:'src/renderer/components/a-long-folder-for-path-overflow/Workspace.tsx',status:'rolled-back',timestamp:base.timestamp-180000},{...base,id:'conflicted',file:'index.ts',status:'conflict',timestamp:base.timestamp-240000}];window.refresh()})()`)
  await until(`!!document.querySelector('[data-rewind-history-entry="undo-readme"]')`)
  const historyWrites = await evaluate('window.restores.length')
  await evaluate(`document.querySelector('[data-rewind-history-preview="redo"]').click()`)
  await until(`document.querySelector('[data-rewind-history-preview="redo"]')?.getAttribute('aria-current')==='true'`)
  assert.equal(await evaluate('window.restores.length'),historyWrites)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-history-entry] button button').length`),0,'skipped-path disclosures never nest inside a preview button')
  assert.equal(await evaluate(`document.querySelector('[data-rewind-history-entry="failed-file"] [data-rewind-history-status]').textContent`),'Rolled back','failed restore never claims it was restored')
  assert.equal(await evaluate(`document.querySelector('[data-rewind-history-entry="conflicted"] [data-rewind-history-status]').textContent`),'Recovery required')
  for (const locale of ['en','zh-CN']) {
    await evaluate(`window.setLocale(${JSON.stringify(locale)})`);await pause(250)
    assert(await evaluate(`(()=>{const sidebar=document.querySelector('[data-rewind-sidebar]');return sidebar.scrollWidth<=sidebar.clientWidth&&[...sidebar.querySelectorAll('[data-rewind-history-entry]')].every(row=>row.scrollWidth<=row.clientWidth)})()`),'long file paths fit without widening history rows in '+locale)
    assert(await evaluate(`(()=>{const row=document.querySelector('[data-rewind-history-entry="undo-readme"]'),button=row.querySelector('button');return button.offsetWidth>=row.clientWidth-2&&row.getBoundingClientRect().height<100})()`),'the compact history row itself is the preview target')
    const historyShot=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(temporary,'rewind-history-'+locale+'.png'),Buffer.from(historyShot.data,'base64'))
  }
  await evaluate(`document.querySelector('[data-rewind-skipped] button').click()`)
  await until(`document.querySelector('[data-rewind-skipped]').textContent.includes('/tmp/rewind-fixture.mjs')`)
  assert(await evaluate(`document.querySelector('[data-rewind-history-preview="redo"]').getAttribute('aria-current')==='true'`),'opening skipped paths does not change the selected history preview')
  assert.equal(await evaluate('window.restores.length'),historyWrites,'history details perform no restore')
  console.log('PASS: compact history rows, pointer/keyboard preview, Undo/Redo identity, passive older entries, long paths and independent skipped-file details')
  await evaluate(`window.setOpen(false);window.setLocale('en')`);await until(`!document.querySelector('[data-rewind-panel]')`)
  assert.equal(await evaluate('document.body.style.overflow'),'')
  // The two anchored entrances — the user bubble's Rewind (conversation) and the
  // changed-files card's Undo (files) — land on their checkpoint and select the
  // entry point's action without executing a restore. The restore buttons keep
  // one normal colour; selection is exposed through aria-pressed instead.
  const highlightedModes = () => evaluate(`[...document.querySelectorAll('[data-rewind-restore][aria-pressed="true"]')].map(button => button.dataset.rewindRestore)`)
  const restoreColors = () => evaluate(`[...document.querySelectorAll('[data-rewind-restore]')].map(button => getComputedStyle(button).color)`)
  const restoresBeforeAnchored = await evaluate('window.restores.length')
  await evaluate(`window.listError={code:'busy',capture:{kind:'tool',tool:'edit',messageEntryId:'later-turn',waitMs:30000}};window.openAnchored('files')`)
  await until(`!!document.querySelector('[data-rewind-checkpoint][aria-pressed="true"]')`)
  await until(`!!document.querySelector('[data-review-diff]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-error="busy"]').length`), 0, 'a later timeout does not apply to the selected turn')
  await evaluate(`window.listError=undefined`)
  assert.equal(new Set(await restoreColors()).size, 1, 'all checkpoint restore buttons share the same normal colour')
  assert.deepEqual(await highlightedModes(), ['files'], 'the changed-files Undo selects the files-only restore button')
  await evaluate(`window.setOpen(false)`);await until(`!document.querySelector('[data-rewind-panel]')`)
  await evaluate(`window.openAnchored('conversation')`)
  await until(`!!document.querySelector('[data-rewind-checkpoint][aria-pressed="true"]')`)
  assert.deepEqual(await highlightedModes(), ['conversation'], 'the user bubble selects the conversation-only restore button')
  assert.equal(await evaluate('window.restores.length'),restoresBeforeAnchored,'anchored opens only select the checkpoint and its restore action')
  await evaluate(`window.setOpen(false)`);await until(`!document.querySelector('[data-rewind-panel]')`)
  console.log('PASS: anchored opens auto-select their checkpoint and the matching restore action')
  // An ordinary open (the title-row checkpoint action) starts on the NEWEST
  // checkpoint with no click: the list arrives already previewed, and the
  // automatic choice never executes anything.
  await evaluate(`window.checkpoints=[window.checkpoint,{...window.checkpoint,id:'older-checkpoint',timestamp:1690000000000,description:'Older checkpoint'}];window.refresh()`)
  await evaluate(`window.setOpen(true)`);await until(`!!document.querySelector('[data-rewind-checkpoint][aria-pressed="true"]')`)
  await until(`!!document.querySelector('[data-review-diff]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-rewind-checkpoint][aria-pressed="true"]').length`),1,'exactly one checkpoint is selected')
  assert(await evaluate(`document.querySelector('[data-rewind-checkpoint][aria-pressed="true"]').textContent.includes('Fixture change')`),'the newest checkpoint is the one being previewed')
  assert.equal(await evaluate('window.restores.length'),restoresBeforeAnchored,'opening the window never executes a restore')
  await evaluate(`window.setOpen(false)`);await until(`!document.querySelector('[data-rewind-panel]')`)
  console.log('PASS: a plain open auto-selects the newest checkpoint')
  await send('Emulation.setDeviceMetricsOverride',{width:1100,height:1000,deviceScaleFactor:1,mobile:false})
  await evaluate(`window.setEditorTarget({kind:'new'})`)
  await until(`document.body.innerText.includes('Add model')`);await pause(300)
  await evaluate(`window.modelInput=document.querySelector('input');window.modelInput.focus();void 0`)
  await send('Input.insertText',{text:'retained-model-draft'})
  await clickText('Copy from model');await until(`document.body.innerText.includes('Fixture source')`);await pause(300)
  assert(await evaluate(`window.modelInput.isConnected&&window.modelInput.value==='retained-model-draft'`),'copy dialog keeps the editor and unsaved draft mounted')
  assert.equal(await evaluate(`(()=>{const heading=[...document.querySelectorAll('h2')].find(node=>node.textContent==='Copy from model');let layer=heading;while(layer&&getComputedStyle(layer).position!=='fixed')layer=layer.parentElement;return layer?.parentElement===document.body})()`),true,'copy picker escapes the editor transform and clipping at the viewport level')
  const copyShot=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(temporary,'model-copy-over-editor.png'),Buffer.from(copyShot.data,'base64'))
  await evaluate(`[...document.querySelectorAll('button')].filter(button=>button.textContent.trim()==='Cancel').at(-1).click()`)
  await until(`!document.body.innerText.includes('Fixture source')`)
  assert(await evaluate(`window.modelInput.isConnected&&window.modelInput.value==='retained-model-draft'`))
  assert.equal(await evaluate('document.body.style.overflow'),'hidden','copy dismissal preserves the editor scroll lease')
  await clickText('Copy from model');await until(`document.body.innerText.includes('Fixture source')`)
  await evaluate('window.setEditorTarget(null)');await until(`!document.body.innerText.includes('Add model')`)
  assert.equal(await evaluate('document.body.style.overflow'),'','simultaneously closing nested model dialogs releases scrolling')
  console.log('PASS: confirmation layers retain scrolled diff DOM/state; copy-config overlay retains its model editor and draft; nested scroll ownership cleans up in either order')
  assert.deepEqual(exceptions,[],'no renderer exceptions')
  console.log('PASS: English/Chinese, both themes and invisible scrollbars')
  console.log('UI artifacts: '+temporary)
} finally {
  ws?.close();child?.kill();await server?.close()
  if (!process.env.PI_REWIND_KEEP_TEST) await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100})
}
