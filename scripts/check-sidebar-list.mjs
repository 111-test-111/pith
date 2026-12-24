/**
 * The session list's bottom edge, in the built renderer with synthetic sessions
 * and an isolated profile (no model calls, no user data).
 *
 * The list carries NO bottom padding — neither its own scrollport nor the
 * sidebar content shell around it — so the last row reaches the panel's bottom
 * line instead of stopping 44px short of it. And because the list is flush, the
 * edge that hides content is marked with the app's shared 12px ramp (the same
 * one `AgentActivity`, the task panels and the tool-output viewport use), so a
 * row the fold cuts in half fades out instead of ending in a hard chop: the
 * ramp is absent while the list sits at its end, appears at the bottom while
 * more rows are below, and at both ends once the list is scrolled.
 *
 * Run after `npm run build`.
 * PI_SIDEBAR_LIST_SCREENSHOT_DIR retains the top/middle/bottom views.
 */
import assert from 'node:assert/strict'
import { interfaceIconFamily } from './lib/icon-families.mjs'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-sidebar-list-'))
const childAttachment = join(temporary, 'child-notes.txt')
const childImage = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let child, focusPeer, ws
try {
  await writeFile(childAttachment, 'Child attachment fixture')
  // Reloads must keep the same production assets if another build replaces out/.
  const built = join(temporary, 'out')
  await cp(join(repo, 'out/renderer'), join(built, 'renderer'), { recursive: true })
  await cp(join(repo, 'out/preload'), join(built, 'preload'), { recursive: true })
  const preload = join(temporary, 'preload.mjs')
  await writeFile(preload, `import ${JSON.stringify(join(built, 'preload/index.mjs'))};
import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('fixture',{
  resize:(width,height)=>ipcRenderer.invoke('fixture:resize',width,height),
  state:()=>ipcRenderer.invoke('fixture:state'),
  emit:(event)=>ipcRenderer.invoke('fixture:emit',event),
  releaseStartup:()=>ipcRenderer.invoke('fixture:releaseStartup'),
  delayDeletes:()=>ipcRenderer.invoke('fixture:delayDeletes'),
  releaseDelete:(fail=false)=>ipcRenderer.invoke('fixture:releaseDelete',fail),
  dockBadge:()=>ipcRenderer.invoke('fixture:dockBadge'),
  focusWorkspace:()=>ipcRenderer.invoke('fixture:focusWorkspace'),
  nativeFocus:()=>ipcRenderer.invoke('fixture:nativeFocus')
});`)
  const main = join(temporary, 'main.cjs')
  await build({
    stdin: {
      contents: `
import {app,BrowserWindow,ipcMain} from 'electron';
import {installWindowFocusWiring,registerDockUnreadCountIpc} from './src/main/window-chrome.ts';
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{
 const projects=['/workspace/pi-app','/workspace/piws','/workspace/desktop'];
 const labels=['统一窗口标题栏与页面布局','梳理项目结构与入口','实现一个新的工具面板','检查最近的界面改动'];
 const long='这是一条非常非常长的会话标题用来观察文本溢出时的表现方式';
 const now=Date.now();
 const summary=(id,cwd,label,age,projectless=false)=>({id,path:'/fixture/'+id,cwd,projectless,label,
   created:new Date(now-age*86400000).toISOString(),modified:new Date(now-age*1000).toISOString(),messageCount:2,running:id==='chat-3'});
 const sessions=Array.from({length:24},(_,i)=>summary('chat-'+i,projects[i%3],i===0?long:labels[i%labels.length]+' '+i,i));
 const rosterParent=sessions[12];
 rosterParent.subagents=Array.from({length:14},(_,i)=>({path:rosterParent.path+'/child-'+i,
   description:'协作者 '+i,status:i===0?'running':'completed',createdAt:new Date(now-i*1000).toISOString()}));
 // Two full pages and a partial third page in Tasks and in the first project.
 sessions.push(...Array.from({length:12},(_,i)=>summary('task-'+i,'/internal/projectless','独立任务 '+i,i+30,true)),
   ...Array.from({length:4},(_,i)=>summary('project-extra-'+i,projects[0],'项目会话 '+i,i+50)));
 for (const id of ['chat-6', 'task-0']) {
   const parent=sessions.find(session=>session.id===id);
   parent.subagents=rosterParent.subagents.slice(0,2).map((agent,i)=>({...agent,path:parent.path+'/child-'+i}));
 }
 let activePath='/fixture/chat-0',contextReads=[];const opened=[],deleted=[],renamed=[],newChats=[],subagentMessages=[],sideQuestions=[],sideAborts=[],modelChanges=[];
 let childRun={...rosterParent.subagents[0],sessionId:'child-0',sessionPath:rosterParent.subagents[0].path,runId:'run-live',seq:1,
   profile:'worker',task:'Do the delegated work',runInBackground:true,model:'deepseek/fixture'};
 const model={providerId:'deepseek',providerName:'DeepSeek',id:'fixture',name:'DeepSeek V4.1 Flash',reasoning:true,input:['text'],contextWindow:128000,maxTokens:8192,available:true,costInputPerM:0,costOutputPerM:0};
 const imageModel={...model,id:'fixture-vision',name:'Fixture Vision',input:['text','image'],reasoning:false,contextWindow:64000};
 const childUsage={tokens:58880,contextWindow:500000,percent:11.776,sessionCost:0.3,cacheHitRate:0.5};
 const childMessages=['first','second'].flatMap((name,index)=>{
   const timestamp=10+index*10,toolCallId='write-'+name;
   return [{role:'user',content:'Write '+name+' fixture',timestamp},
     {role:'assistant',content:[{type:'toolCall',id:toolCallId,name:'write',arguments:{path:name+'.ts',content:'export const '+name+' = true;'}}],timestamp:timestamp+1,stopReason:'toolUse'},
     {role:'toolResult',toolName:'write',toolCallId,content:[],timestamp:timestamp+2,isError:false},
     {role:'assistant',content:[{type:'text',text:'Wrote '+name}],timestamp:timestamp+3,stopReason:'stop'}];
 });
 let delayDeletes=false,pendingDelete;
 const snapshot=(path=activePath)=>{
   const session=sessions.find(s=>s.path===path);
   const child=rosterParent.subagents.find(agent=>agent.path===path);
   const parent=path===rosterParent.path;
   return {sessionId:child?.path===childRun.sessionPath?childRun.sessionId:'fixture',sessionPath:path,cwd:session?.cwd??rosterParent.cwd,projectless:session?.projectless??false,
     ...(child?{subagentChild:true,subagentParentPath:rosterParent.path,contextUsage:childUsage,
       subagentRun:{runId:childRun.runId,status:childRun.status,seq:childRun.seq,model:childRun.model}}:{}),
     ...(parent?{subagents:[childRun]}:{}),messages:parent?[{role:'user',content:'Delegate the work',timestamp:1}]:child?.path===childRun.sessionPath?childMessages:
       delayDeletes&&session?[{role:'user',content:'Transcript '+path,timestamp:1}]:[],
     model,thinkingLevel:'high',availableThinkingLevels:['off','high'],isStreaming:false};
 };
 // Only gate the first document's background reads. Boot needs app:info before
 // init; after init the folder refresh must not race the cached-folder check.
 let startup={...Promise.withResolvers(),initialized:false,listPending:false};
 ipcMain.handle('app:info',async()=>{
   if(startup?.initialized)await startup.promise;
   return {cwd:'/workspace/pi-app',folders:projects,version:'fixture',contextFiles:true,bashMaxWaitMs:10000,startup:'resume'};
 });
 ipcMain.handle('pi:init',(_,cwd,includeSidebar)=>{
   if(!startup||includeSidebar!==true||cwd!==projects[0])return snapshot();
   startup.initialized=true;
   return {...snapshot(),sidebar:{
     sessions:[sessions[0],{...sessions[9],label:'Cached title'},summary('cached-only',projects[0],'Cached only',0)],
     folders:[projects[0],'/workspace/cached-empty']
   }};
 });
 ipcMain.handle('fixture:releaseStartup',()=>{startup.resolve();startup=undefined});
 ipcMain.handle('pi:newSession',(_,cwd)=>{
   newChats.push(cwd);
   if(delayDeletes){activePath='/fixture/fresh';return {...snapshot(),cwd}}
   return snapshot();
 });
 ipcMain.handle('pi:listSessions',async()=>{
   if(startup){startup.listPending=true;await startup.promise}
   return sessions;
 });
 ipcMain.handle('pi:openSession',(_,path)=>{activePath=path;opened.push(path);return snapshot()});
 ipcMain.handle('pi:peekSession',(_,path)=>snapshot(path));
 ipcMain.handle('subagents:list',(_,path)=>path===rosterParent.path?[childRun]:[]);
 ipcMain.handle('subagents:action',(_,request)=>{
   subagentMessages.push(request);
   if(request.expectedRunId!==childRun.runId || request.message==='草稿保留')throw Error('fixture send rejected');
   return {accepted:true};
 });
 ipcMain.handle('files:read',(_,path)=>({path,relPath:'child-notes.txt',kind:'text',size:24,text:'Child attachment fixture',truncated:false}));
 ipcMain.handle('files:search',(_,query)=>query==='child-notes.txt'?[{path:${JSON.stringify(childAttachment)},relPath:query,name:query,kind:'text',size:24}]:[]);
 ipcMain.handle('files:document',(_,request)=>({path:request.path,relativePath:'child-notes.txt',gitRoot:null,text:'Child attachment fixture',size:24,truncated:false}));
 ipcMain.handle('files:recordRecent',()=>{});
 ipcMain.handle('pi:contextDetail',(_,path)=>{contextReads.push(path);return {request:null,breakdown:{user:100,assistant:200,toolResults:300,other:400,total:1000}}});
 ipcMain.handle('pi:renameSession',(_,path,name)=>{if(name==='reject rename')throw Error('fixture rename rejected');const session=sessions.find(s=>s.path===path);if(session)session.label=name;renamed.push(path);});
 // Keep the old index and folders readable until cleanup finishes. Capture the
 // reply before waiting, so it cannot follow a newer selection by accident.
 ipcMain.handle('fixture:delayDeletes',()=>{delayDeletes=true});
 ipcMain.handle('fixture:releaseDelete',(_,fail)=>pendingDelete.release(fail));
 const remove=async (id,folder)=>{
   const matches=s=>folder?s.cwd===id:s.path===id;
   const current=sessions.find(s=>s.path===activePath);
   const fallback=current&&matches(current)?sessions.find(s=>s.cwd===current.cwd&&!matches(s))?.path:activePath;
   const reply=fallback?snapshot(fallback):{...snapshot('/fixture/fresh'),cwd:current.cwd};
   if(delayDeletes){
     const fail=await new Promise(release=>{pendingDelete={id,release}});
     pendingDelete=undefined;
     if(fail)throw Error('fixture Trash rejected');
   }
   for(let i=sessions.length-1;i>=0;i--)if(matches(sessions[i]))sessions.splice(i,1);
   if(folder&&projects.includes(id))projects.splice(projects.indexOf(id),1);
   if(activePath===current?.path)activePath=reply.sessionPath;
   return reply;
 };
 ipcMain.handle('pi:deleteSession',(_,path)=>{deleted.push(path);return remove(path,false)});
 ipcMain.handle('pi:deleteFolder',(_,cwd)=>remove(cwd,true));
 ipcMain.handle('pi:models',()=>[model,imageModel]);ipcMain.handle('bash:list',()=>[]);ipcMain.handle('pi:providers',()=>[]);
 ipcMain.handle('pi:setModel',(_,request)=>{modelChanges.push(request);return snapshot()});
 ipcMain.handle('pi:sideChatAsk',(_,request)=>{
   sideQuestions.push(request);
   if(request.images?.length && request.model?.id!==imageModel.id)return {accepted:false,code:'model-text-only'};
   if(request.question!=='停止这次回答')setTimeout(()=>{
     win.webContents.send('pi:side-chat',{type:'delta',exchangeId:request.exchangeId,text:'旁路回答已完成'});
     win.webContents.send('pi:side-chat',{type:'done',exchangeId:request.exchangeId});
   },10);
   return {accepted:true,exchangeId:request.exchangeId};
 });
 ipcMain.handle('pi:sideChatAbort',(_,id)=>{sideAborts.push(id);return {accepted:true}});
 ipcMain.handle('pi:reload',()=>snapshot());ipcMain.handle('pi:compact',()=>snapshot());
 ipcMain.handle('pi:searchSessions',(_,{query})=>{
   const hits=sessions.filter(s=>s.label.includes(query)).map(s=>({...s,title:{text:s.label,ranges:[]},snippet:null}));
   return {hits,total:hits.length};
 });
 ipcMain.handle('fixture:resize',(_,width,height)=>win.setBounds({width,height}));
 const openedFolders=[];
 ipcMain.handle('shell:openPath',(_,path)=>{openedFolders.push(path);return ''});
 ipcMain.handle('fixture:state',()=>({sessions,startupListPending:startup?.listPending,opened,openedFolders,deleted,pendingDelete:pendingDelete?.id,renamed,newChats,subagentMessages,contextReads,sideQuestions,sideAborts,modelChanges}));
 ipcMain.handle('fixture:emit',(_,event)=>{
   const session=sessions.find(s=>s.path===event.sessionPath);
   if(session){
     if(event.type==='agent_start')session.running=true;
     else if(event.type==='agent_settled')session.running=Boolean(event.continuing);
   }
   if(event.type==='subagents_update'&&event.sessionPath===rosterParent.path)childRun=event.subagents[0];
   win.webContents.send('pi:event',event);
 });
 const win=new BrowserWindow({width:1100,height:700,show:false,webPreferences:{preload:${JSON.stringify(preload)},contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
 // Keep the layout checks in a hidden window before exercising native activation.
 const fixtureFocus=()=>win.webContents.send('window:focusState',{focused:true});
 if(process.platform==='darwin')win.webContents.ipc.on('window:requestFocusState',fixtureFocus);
 let nativeFocusInstalled=false;
 ipcMain.handle('fixture:focusWorkspace',()=>{
   if(!nativeFocusInstalled){
     win.webContents.ipc.off('window:requestFocusState',fixtureFocus);
     installWindowFocusWiring(win);
     nativeFocusInstalled=true;
   }
   win.show();
   app.focus({steal:true});
   win.focus();
 });
 registerDockUnreadCountIpc(()=>win);
 ipcMain.handle('fixture:dockBadge',()=>app.dock?.getBadge());
 ipcMain.handle('fixture:nativeFocus',()=>({active:app.isActive(),focused:win.isFocused()}));
 win.loadFile(${JSON.stringify(join(built, 'renderer/index.html'))});
});
app.on('window-all-closed',()=>app.quit());`,
      resolveDir: repo,
      loader: 'ts'
    },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', outfile: main
  })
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
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page' && p.url === pathToFileURL(join(built, 'renderer/index.html')).href)
    if (!page) await pause(50)
  }
  assert(page, 'the fixture renderer navigated to its file origin')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), exceptions = []
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) }
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, (msg) => msg.error ? reject(msg.error) : resolve(msg.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const waitFor = async (expression) => {
    for (let i = 0; i < 150; i++) { if (await evaluate(`(async()=>Boolean(await (${expression})))()`)) return; await pause(100) }
    const state = await evaluate(`({lang:document.documentElement.lang,locale:localStorage.getItem('pi-app:locale'),sidebar:!!document.querySelector('.session-sidebar'),body:document.body.innerText.slice(0,800)})`)
    throw new Error('never settled: ' + expression + '\n' + JSON.stringify({ state, exceptions }))
  }
  const waitForDockBadge = async (badge) => {
    if (process.platform === 'darwin') await waitFor(`(await window.fixture.dockBadge())===${JSON.stringify(badge)}`)
  }
  const switchFocus = async (focused) => {
    if (process.platform !== 'darwin') {
      await send('Emulation.setFocusEmulationEnabled', { enabled: focused })
      await waitFor(`document.hasFocus()===${focused}`)
      return
    }
    if (focused) {
      await evaluate('window.fixture.focusWorkspace()')
      await waitFor('window.fixture.nativeFocus().then(({ active, focused }) => active && focused)')
      return
    }
    if (focusPeer) {
      focusPeer.stdin.write('focus\n')
    } else {
      const peerMain = join(temporary, 'focus-peer.cjs')
      await writeFile(peerMain, `
const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary, 'focus-peer-profile'))});
app.whenReady().then(async()=>{
  const peer=new BrowserWindow({width:280,height:160,show:false,title:'Focus fixture'});
  await peer.loadURL('about:blank');
  const focus=()=>{peer.show();app.focus({steal:true});peer.focus()};
  focus();
  process.stdin.on('data',focus);
  process.stdin.on('end',()=>app.quit());
});`)
      focusPeer = spawn(electron, [peerMain], { stdio: ['pipe', 'ignore', 'ignore'] })
      focusPeer.stdin.on('error', () => {})
    }
    await waitFor('!(await window.fixture.nativeFocus()).active')
    assert(await evaluate("document.hasFocus() && document.visibilityState === 'visible'"),
      'Chromium still reports focus while a separate macOS app is active')
  }
  const shotDir = process.env.PI_SIDEBAR_LIST_SCREENSHOT_DIR
  const shoot = async (name, clip) => {
    if (!shotDir) return
    await mkdir(shotDir, { recursive: true })
    const image = await send('Page.captureScreenshot', clip ? { clip } : {})
    await writeFile(join(shotDir, name + '.png'), Buffer.from(image.data, 'base64'))
  }

  await send('Runtime.enable')
  // CDP owns keyboard and pointer input. The unread checks also exercise native focus.
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await waitFor(`window.fixture && document.readyState !== 'loading'`)
  // An empty project cannot be inferred from session paths. Both it and the
  // inactive session must be visible before the background list can reply.
  const row = (id) => `document.querySelector(${JSON.stringify(`[data-resource-id="${id}"]`)})`
  const cachedProject = row('folder:/workspace/cached-empty')
  const cachedOnly = row('/fixture/cached-only')
  const bootTitle = `${row('/fixture/chat-9')}?.querySelector('[data-resource-label]')`
  await waitFor(`(await window.fixture.state()).startupListPending`)
  await waitFor(`${bootTitle}?.textContent.trim()==='Cached title' &&
    [${bootTitle},${cachedOnly},${cachedProject}].every(node=>node?.checkVisibility({visibilityProperty:true,opacityProperty:true}))`)
  const startupState = await evaluate('window.fixture.state()')
  assert.equal(startupState.startupListPending, true, 'init renders cached sessions and projects while listSessions is pending')
  const refreshedTitle = startupState.sessions.find(session => session.path === '/fixture/chat-9').label
  await evaluate('window.fixture.releaseStartup()')
  await waitFor(`${bootTitle}?.textContent.trim()===${JSON.stringify(refreshedTitle)} &&
    !${cachedOnly} && !${cachedProject} && ${row('/fixture/chat-3')} && ${row('folder:/workspace/piws')}`)

  await evaluate(`localStorage.setItem('pi-app:locale','zh-CN');localStorage.setItem('theme','light')`)
  await send('Page.reload')
  await waitFor(`performance.getEntriesByType('navigation')[0]?.type==='reload' &&
    document.querySelector('[data-prompt-editor]') && document.querySelector('[role="tree"]')`)
  await pause(600)

  /** The list, its content shell and the row at its foot, as the DOM has them. */
  const read = `(()=>{
    const tree=document.querySelector('[role="tree"]');
    const viewport=tree.parentElement;
    const shell=document.querySelector('[data-slot="sidebar-content"]');
    const panel=viewport.closest('[data-slot="sidebar"],aside');
    const rows=[...tree.querySelectorAll('[role="treeitem"]')];
    const last=rows[rows.length-1];
    const longLabel=tree.querySelector('[data-resource-id="/fixture/chat-0"] [data-resource-label]');
    const overflow=viewport.scrollHeight-viewport.clientHeight;
    return {
      viewportPadding:getComputedStyle(viewport).paddingBottom,
      shellPadding:getComputedStyle(shell).paddingBottom,
      scrollTop:Math.round(viewport.scrollTop),overflow:Math.round(overflow),
      atEnd:Math.abs(overflow-viewport.scrollTop)<1,
      viewportBottom:viewport.getBoundingClientRect().bottom,
      panelBottom:panel.getBoundingClientRect().bottom,
      lastRowBottom:last.getBoundingClientRect().bottom,
      rows:rows.length,
      labelOverflows:longLabel.scrollWidth>longLabel.clientWidth,
      mask:getComputedStyle(viewport).maskImage
    };
  })()`
  const scrollTo = async (value) => {
    await evaluate(`document.querySelector('[role="tree"]').parentElement.scrollTop=${value}`)
    await pause(300)
  }

  // 1. No bottom padding anywhere on the way out: the list reaches the panel's
  //    bottom line. 44px of dead space (a 32px list padding over a 12px shell
  //    padding) is exactly what the owner reported as the gap under the text.
  const atTop = await evaluate(read)
  assert.equal(atTop.viewportPadding, '0px', 'the session list scrollport carries no bottom padding')
  assert.equal(atTop.shellPadding, '0px', 'the sidebar content shell carries no bottom padding (the vendored py-2 is overridden)')
  assert.ok(atTop.overflow > 0, 'the fixture overflows, so the edges below are real')
  assert.equal(atTop.viewportBottom, atTop.panelBottom, 'the scrollport ends on the panel\'s bottom line')
  assert.ok(atTop.lastRowBottom > atTop.viewportBottom, 'a row is cut by the bottom edge at rest — this is what must fade')

  // 2. At the top of the list the bottom edge hides content: the 12px ramp (the
  //    shared one) fades the cut row, and the top edge — hiding nothing — keeps
  //    its text crisp.
  assert.equal(atTop.mask, 'linear-gradient(rgb(0, 0, 0) calc(100% - 12px), rgba(0, 0, 0, 0))', 'the bottom edge carries the shared 12px ramp: ' + atTop.mask)
  await shoot('top', { x: 0, y: 540, width: 260, height: 160, scale: 2 })

  // 3. Scrolled into the middle both edges hide content: a ramp at each end.
  await scrollTo(Math.floor(atTop.overflow / 2))
  const middle = await evaluate(read)
  assert.equal(middle.mask, 'linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0) 12px, rgb(0, 0, 0) calc(100% - 12px), rgba(0, 0, 0, 0))', 'a scrolled list ramps both ends: ' + middle.mask)
  await shoot('middle', { x: 0, y: 540, width: 260, height: 160, scale: 2 })

  // 4. At the end of the list nothing is hidden below it: the last row is
  //    fully opaque AND flush with the panel's bottom line — text no longer
  //    stops short of the app's bottom edge.
  await scrollTo(1e6)
  const atEnd = await evaluate(read)
  assert.equal(atEnd.atEnd, true, 'the list did reach its end')
  assert.ok(atEnd.scrollTop > 0, 'the list really scrolled')
  assert.equal(atEnd.lastRowBottom, atEnd.viewportBottom, 'the last row ends on the bottom line')
  assert.equal(atEnd.viewportBottom, atEnd.panelBottom, 'and that line is the panel\'s own bottom edge')
  assert.doesNotMatch(atEnd.mask, /calc\(100% - 12px\)/, 'the bottom ramp is gone once nothing is hidden below: ' + atEnd.mask)
  assert.match(atEnd.mask, /rgb\(0, 0, 0\) 12px\)$/, 'only the top ramp remains')
  await shoot('bottom', { x: 0, y: 540, width: 260, height: 160, scale: 2 })
  await shoot('full', null)

  // 5. The overflowing title is clipped within its row; its full text remains
  //    available through the title tooltip exercised below.
  assert.equal(atTop.labelOverflows, true, 'the fixture\'s first title really is wider than its row')

  // Exercise the application sidebar through the production renderer/preload.
  const preferences = `JSON.parse(localStorage.getItem('pi-app:session-sidebar:v1')||'{}')`
  const sessionIds = `[...document.querySelectorAll('.session-sidebar [data-session-row]')].map(node=>node.closest('[data-resource-id]').dataset.resourceId)`
  const button = (label, scope = '.session-sidebar') => `[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(node=>!node.closest('[inert]')&&(node.getAttribute('aria-label')===${JSON.stringify(label)}||node.textContent.trim()===${JSON.stringify(label)}))`
  const click = async (expression) => { await waitFor(expression); await evaluate(`(${expression}).click()`); await pause(100) }
  // A real pointer press resolves the hover paint under the stationary cursor,
  // which programmatic clicks cannot exercise.
  const mouseClickAt = async (expression, ratio = 0.5) => {
    const point = await evaluate(`(()=>{const r=(${expression}).getBoundingClientRect();return{x:r.left+r.width*${ratio},y:r.top+r.height/2}})()`)
    assert(await evaluate(`(()=>{const node=(${expression});const hit=document.elementFromPoint(${point.x},${point.y});return hit===node||node.contains(hit)})()`), 'the pointer target is the intended element')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await pause(30)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    await pause(20)
  }
  const pressKey = async (key, windowsVirtualKeyCode) => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode })
  }
  const type = async (selector, value) => {
    await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  }
  // Menu panels are portalled beside their trigger: the sidebar's row menus and
  // the options popover must grow toward the content area, never back over the
  // list they belong to.
  const menuOpensRight = async (trigger, content, label) => {
    const geometry = await evaluate(`(()=>{
      const anchor=(${trigger}).getBoundingClientRect()
      const panel=[...document.querySelectorAll(${JSON.stringify(content)})].map(node=>node.closest('[role="dialog"]')).find(Boolean)?.getBoundingClientRect()
      return panel?{anchorRight:anchor.right,menuLeft:panel.left,menuRight:panel.right,viewportWidth:innerWidth}:null
    })()`)
    assert.ok(geometry, `${label} is open`)
    await waitFor(`(()=>{
      const panel=document.querySelector(${JSON.stringify(content)}).closest('[role="dialog"]').getBoundingClientRect();
      const row=(${trigger}).closest('[role="treeitem"]')?.getBoundingClientRect();
      const right=row?.right ?? document.querySelector('.sessions-tree [role="treeitem"]').getBoundingClientRect().right;
      const top=row && Math.max(8,Math.min(row.top,innerHeight-panel.height-8));
      return Math.abs(panel.left-right-8)<=1 && (!row || Math.abs(panel.top-top)<=1);
    })()`)
    assert.ok(geometry.menuLeft >= geometry.anchorRight - 1, `${label} opens to the right of its trigger: ${JSON.stringify(geometry)}`)
    assert.ok(geometry.menuLeft - geometry.anchorRight <= 24, `${label} keeps the shared gap from its trigger: ${JSON.stringify(geometry)}`)
    assert.ok(geometry.menuRight <= geometry.viewportWidth + 1, `${label} stays inside the window: ${JSON.stringify(geometry)}`)
  }
  const menuAction = async (id, label) => {
    await waitFor(row(id))
    await evaluate(`(${row(id)}).scrollIntoView({block:'center'})`)
    await click(`(${row(id)}).querySelector('button[aria-label$="的操作"]')`)
    await menuOpensRight(`(${row(id)}).querySelector('button[aria-label$="的操作"]')`, `[data-sidebar-resource-menu="${id}"]`, `the ${id} row menu`)
    await click(`[...document.querySelectorAll(${JSON.stringify(`[data-sidebar-resource-menu="${id}"] button`)})].find(node=>node.textContent.trim()===${JSON.stringify(label)})`)
  }
  const radio = async (label) => click(`[...document.querySelectorAll('[data-session-options] label')].find(node=>node.textContent.trim()===${JSON.stringify(label)})?.querySelector('[role="radio"]')`)
  const setOption = async (label) => { await click(button('会话视图选项')); await radio(label); await click(button('会话视图选项')) }
  const optionAction = async (label) => { await click(button('会话视图选项')); await click(button(label, '[data-session-options]')); await waitFor(`!document.querySelector('[data-session-options]:not([inert])')`) }
  const saveEditor = async () => { await click(button('保存', '[data-session-editor]')); await waitFor(`!document.querySelector('[data-session-editor]')`) }

  await scrollTo(0)
  // Selecting a session from another project leaves the project rows in place:
  // activity only sorts the sessions inside each project.
  const projectIds = `[...document.querySelectorAll('.session-sidebar [data-resource-id^="folder:"]')].map(node=>node.dataset.resourceId)`
  const projectsBefore = await evaluate(projectIds)
  await click(row('/fixture/chat-1'))
  assert.deepEqual((await evaluate('window.fixture.state()')).opened, ['/fixture/chat-1'], 'the other project\u2019s session really opened')
  assert.deepEqual(await evaluate(projectIds), projectsBefore, 'opening another project\u2019s session does not reorder the project rows')

  const tasks = 'section:chats', projects = 'section:projects', header = 'folder:/workspace/pi-app'
  const expand = (id) => `${row(id)}.getAttribute('aria-expanded')`
  const heading = (id) => `(()=>{
    const node=${row(id)}, label=node.querySelector('[data-resource-label]'), chevron=node.querySelector('[data-section-chevron]');
    const range=document.createRange();range.selectNodeContents(label);
    return {text:label.textContent,y:node.getBoundingClientRect().top,gap:chevron.getBoundingClientRect().left-range.getBoundingClientRect().right};
  })()`
  const taskHeading = await evaluate(heading(tasks)), projectHeading = await evaluate(heading(projects))
  assert.equal(taskHeading.text, '任务')
  assert.equal(projectHeading.text, '项目')
  assert.ok(taskHeading.y < projectHeading.y, 'Tasks precedes Projects by default')
  assert.ok(taskHeading.gap > 0 && taskHeading.gap <= 8 && Math.abs(taskHeading.gap - projectHeading.gap) < 1,
    'both heading chevrons follow the text with the same small gap: ' + JSON.stringify({taskHeading, projectHeading}))

  const sessionHeading = `document.querySelector('.session-sidebar [data-slot="sidebar-group-label"] .truncate')`
  const sectionGaps = await evaluate(`(()=>{
    const toolbar=${sessionHeading}.closest('[data-slot="sidebar-group-label"]');
    const tasks=${row(tasks)},projects=${row(projects)};
    return [tasks.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom,
      projects.getBoundingClientRect().top-projects.previousElementSibling.getBoundingClientRect().bottom];
  })()`)
  assert(sectionGaps[0] > 9 && Math.abs(sectionGaps[0]-sectionGaps[1]) < 0.5, 'both sections have the same raised spacing above them: ' + JSON.stringify(sectionGaps))
  const titleLabel = (id) => `${row(id)}.querySelector('[data-resource-label]')`
  const titleLeft = (id) => `${titleLabel(id)}.getBoundingClientRect().left`
  const folderIconLeft = await evaluate(`[...${row(header)}.querySelectorAll('[data-session-gutter] > svg')].find(icon=>icon.getBoundingClientRect().width>0).getBoundingClientRect().left`)
  const leadingTitles = await evaluate(`[${sessionHeading}.getBoundingClientRect().left,${[tasks, projects, '/fixture/task-0', `more:${tasks}`].map(titleLeft)}]`)
  assert(leadingTitles.every(x => Math.abs(x - folderIconLeft) < 1), 'Sessions, Tasks, Projects and standalone tasks align with the folder icon, not the row edge: ' + JSON.stringify({folderIconLeft, leadingTitles}))
  const titleColumn = await evaluate(`[${[header, '/fixture/chat-0', '/fixture/chat-3', `more:${header}`].map(titleLeft)}]`)
  assert(titleColumn[0] > folderIconLeft && titleColumn.every(x => Math.abs(x - titleColumn[0]) < 1), 'project names, their sessions and Show more keep the same leading gutter: ' + JSON.stringify(titleColumn))
  const titleSizes = await evaluate(`[${[sessionHeading, ...[tasks, projects, '/fixture/task-0', '/fixture/chat-0'].map(titleLabel)].map(label => `getComputedStyle(${label}).fontSize`)}]`)
  assert.equal(new Set(titleSizes).size, 1, 'all three headings use the session title font size: ' + JSON.stringify(titleSizes))
  const gutterMark = (id, selector) => `(()=>{
    const node=${row(id)}, marks=[...node.querySelectorAll(${JSON.stringify(selector)})];
    const title=node.querySelector('[data-resource-label]').getBoundingClientRect();
    return marks.some(mark=>{
      const rect=mark.getBoundingClientRect();
      return mark.closest('[data-session-gutter]')&&rect.width>0&&rect.right<=title.left&&Math.abs(rect.y+rect.height/2-title.y-title.height/2)<1;
    });
  })()`
  assert(await evaluate(gutterMark(header, `[data-sidebar-group="${header}"] svg`)), 'the project icon is visible in the leading gutter')

  const fixtures = (await evaluate('window.fixture.state()')).sessions
  const taskPaths = fixtures.filter(s => s.projectless).map(s => s.path)
  const folderPaths = fixtures.filter(s => s.cwd === '/workspace/pi-app').map(s => s.path)
  const visibleRoots = (paths) => evaluate(`${sessionIds}.filter(id=>${JSON.stringify(paths)}.includes(id))`)
  for (const [group, paths] of [[tasks, taskPaths], [header, folderPaths]]) {
    const more = row(`more:${group}`)
    assert.deepEqual(await visibleRoots(paths), paths.slice(0, 5), `${group} starts at five roots`)
    assert.equal(await evaluate(`${more}.textContent.trim()`), '显示更多')
    await click(more)
    assert.deepEqual(await visibleRoots(paths), paths.slice(0, 10), `${group} adds five roots at a time`)
    if (group === header) {
      await click(row(projects))
      assert.deepEqual(await visibleRoots(paths), [], 'folding Projects hides its folders and roots')
      await click(row(projects))
      assert.deepEqual(await visibleRoots(paths), paths.slice(0, 10), 'folding Projects preserves the folder’s page')
    }
    await click(more)
    assert.deepEqual(await visibleRoots(paths), paths, `${group} shows the remaining roots`)
    assert.equal(await evaluate(`Boolean(${more})`), false, 'Show more disappears on the final page')
    const selection = paths.at(-1)
    await click(row(selection))
    await waitFor(`${row(selection)}?.getAttribute('aria-selected')==='true'`)
    await click(row(group))
    assert.deepEqual(await visibleRoots(paths), [], `${group} hides its roots while folded`)
    await click(row(group))
    assert.deepEqual(await visibleRoots(paths), [...paths.slice(0, 5), selection], `${group} resets its own page but retains an out-of-page selection`)
    assert.equal(await evaluate(`${row(selection)}.getAttribute('aria-selected')`), 'true')
    assert(await evaluate(`Boolean(${more})`), 'the kept selection does not consume an ordinary page slot')
    await click(row('/fixture/chat-1'))
    await waitFor(`${row('/fixture/chat-1')}?.getAttribute('aria-selected')==='true'`)
    assert.deepEqual(await visibleRoots(paths), paths.slice(0, 5))
    if (group === tasks) await click(row(tasks))
  }

  // The active chat belongs to piws. Project actions must target the clicked row instead.
  await menuAction(header, '打开项目文件夹')
  assert.deepEqual((await evaluate('window.fixture.state()')).openedFolders, ['/workspace/pi-app'])
  await evaluate(`Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.copiedPath=text}});true`)
  await menuAction(header, '复制项目路径')
  assert.equal(await evaluate('window.copiedPath'), '/workspace/pi-app')
  await evaluate('delete navigator.clipboard.writeText')
  await menuAction(header, '仅展开此项目')
  assert.deepEqual(await visibleRoots(folderPaths), folderPaths.slice(0, 5))
  assert.deepEqual(await visibleRoots(taskPaths), [], 'Tasks stays collapsed')
  assert.deepEqual(await visibleRoots(fixtures.filter(s => !s.projectless && s.cwd !== '/workspace/pi-app').map(s => s.path)), [])
  for (const id of projectsBefore) if (id !== header) await click(row(id))

  const rosterGeometry = (parent, following) => `(()=>{
    const row=${row(`subagents:${parent}`)};
    const strip=row.querySelector('[data-session-subagents]');
    const arrow=strip.querySelector('[data-subagents-disclosure]').getBoundingClientRect();
    const content=strip.querySelector('[data-subagents-content]').getBoundingClientRect();
    const layoutTop=(el)=>{let top=0;for(;el;el=el.offsetParent)top+=el.offsetTop;return top;};
    const avatarTops=[...strip.querySelectorAll('[data-sidebar-subagent]')].map(layoutTop);
    return {height:row.offsetHeight, nextTop:layoutTop(${row(following)}),
      arrowLeft:arrow.left, contentLeft:content.left, avatarLines:new Set(avatarTops).size};
  })()`
  const sameRosterStart = (before, after) => {
    assert(Math.abs(after.arrowLeft - before.arrowLeft) < 0.5, 'disclosure stays on the same leading column')
    assert(Math.abs(after.contentLeft - before.contentLeft) < 0.5, 'avatars start on the count’s content column')
  }
  const checkSingleLineRoster = async (parent, following) => {
    const disclosure = row(`subagents:${parent}`)
    const geometry = rosterGeometry(parent, following)
    const before = await evaluate(geometry)
    await click(disclosure)
    const after = await evaluate(geometry)
    assert.equal(after.avatarLines, 1, `${parent} fits its two avatars on one line`)
    sameRosterStart(before, after)
    assert.equal(after.height, before.height, `${parent} expands without changing row height`)
    assert.equal(after.nextTop, before.nextTop, `${parent} expands without pushing down the next conversation`)
    await click(disclosure)
  }
  await click(row(tasks))
  await checkSingleLineRoster('/fixture/task-0', '/fixture/task-1')
  await click(row(tasks))
  await checkSingleLineRoster('/fixture/chat-6', '/fixture/chat-9')

  const rosterId = 'subagents:/fixture/chat-12'
  const roster = row(rosterId)
  const avatars = `${roster}.querySelectorAll('button[data-sidebar-subagent]')`
  const moreAgents = `(${roster}).querySelector('button[aria-label="显示更多子智能体"]')`
  const fewerAgents = `(${roster}).querySelector('button[aria-label="收起更多子智能体"]')`
  assert(await evaluate(`(()=>{const rows=[...${roster}.closest('[role="tree"]').querySelectorAll('[role="treeitem"]')];return rows[rows.indexOf(${row('/fixture/chat-12')})+1]===${roster}})()`), 'the child roster is its own tree row directly after the parent session')
  assert.equal(await evaluate(expand(rosterId)), 'false')
  assert.equal(await evaluate(`${roster}.textContent.trim()`), '14 个子智能体')
  assert.equal(await evaluate(`${avatars}.length`), 0)
  const rosterPaint = `(()=>{
    const node=${roster};
    return {background:getComputedStyle(node).backgroundColor,
      text:getComputedStyle(node.querySelector('[data-subagents-content]')).color,
      arrow:getComputedStyle(node.querySelector('[data-subagents-disclosure] svg')).color};
  })()`
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
  await evaluate(`${roster}.scrollIntoView({block:'center'})`)
  const rosterPoint = await evaluate(`(()=>{const rect=${roster}.getBoundingClientRect();return{x:rect.left+rect.width/2,y:rect.top+rect.height/2}})()`)
  const idleRosterPaint = await evaluate(rosterPaint)
  const titleColor = await evaluate(`getComputedStyle(${titleLabel('/fixture/chat-12')}).color`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...rosterPoint })
  await waitFor(`${roster}.matches(':hover')&&(${rosterPaint}).text===${JSON.stringify(titleColor)}`)
  const hoveredRoster = await evaluate(rosterPaint)
  assert.notEqual(idleRosterPaint.text, hoveredRoster.text, 'hover strengthens the count text')
  assert.equal(hoveredRoster.arrow, hoveredRoster.text, 'the left chevron follows the same hover color')
  assert.equal(hoveredRoster.background, idleRosterPaint.background, 'hover paints no row background')
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
  const manyAgentsGeometry = rosterGeometry('/fixture/chat-12', `more:${header}`)
  const collapsedRoster = await evaluate(manyAgentsGeometry)
  await click(roster)
  await waitFor(`${avatars}.length===12`)
  const wrappedRoster = await evaluate(manyAgentsGeometry)
  assert(wrappedRoster.avatarLines > 1, 'the capped roster wraps when wider than the sidebar')
  assert(wrappedRoster.height > collapsedRoster.height, 'a wrapped roster grows to fit its extra line')
  assert(wrappedRoster.nextTop > collapsedRoster.nextTop, 'only extra lines push following rows down')
  sameRosterStart(collapsedRoster, wrappedRoster)
  const avatarPaint = `Array.from(${avatars}, button => {
    const paths = button.querySelectorAll('[data-app-icon="PiMark"] path')
    return [button.dataset.sidebarSubagent, [...new Set(Array.from(paths, path => getComputedStyle(path).fill))]]
  })`
  const cappedAvatars = await evaluate(avatarPaint)
  assert(cappedAvatars.every(([, fills]) => fills.length === 1), 'each child avatar renders a solid Pi mark')
  assert.equal(new Set(cappedAvatars.flatMap(([, fills]) => fills)).size, 12, 'every visible child has a distinct color')
  const centeredAvatars = await evaluate(`Array.from(${avatars}, button => {
    const [mark, status] = button.querySelectorAll('svg')
    const frame = button.getBoundingClientRect()
    const ink = mark.querySelector('path').getBoundingClientRect()
    const badge = status.parentElement.getBoundingClientRect()
    const overlapX = ink.right - badge.left
    const overlapY = ink.bottom - badge.top
    return Math.abs(ink.x + ink.width / 2 - frame.x - frame.width / 2) < 0.5 &&
      Math.abs(ink.y + ink.height / 2 - frame.y - frame.height / 2) < 0.5 &&
      overlapX > 0 && overlapX < ink.width / 4 &&
      overlapY > 0 && overlapY < ink.height / 4
  })`)
  assert(centeredAvatars.every(Boolean), 'the Pi mark is centered with a small overlap at its lower right')
  if (shotDir) {
    const clip = await evaluate(`(() => {
      const { left: x, top: y, width, height } = ${roster}.getBoundingClientRect()
      return { x, y: y - 4, width, height: height + 8, scale: 2 }
    })()`)
    await shoot('subagent-avatars', clip)
  }
  await click(moreAgents)
  await waitFor(`${avatars}.length===14`)
  const allAvatars = await evaluate(avatarPaint)
  assert.deepEqual(allAvatars.slice(0, 12), cappedAvatars, 'showing more children preserves the visible colors')
  assert.equal(new Set(allAvatars.flatMap(([, fills]) => fills)).size, 14, 'expanded rosters continue assigning distinct colors')
  await click(fewerAgents)
  await waitFor(`${avatars}.length===12`)
  await evaluate(`${roster}.focus()`)
  await pressKey('Enter', 13)
  await waitFor(`${expand(rosterId)}==='false'&&${avatars}.length===0`)
  assert.deepEqual(await evaluate(manyAgentsGeometry), collapsedRoster, 'folding the wrapped roster restores the original geometry')
  await pressKey('Enter', 13)
  await waitFor(`${expand(rosterId)}==='true'&&${avatars}.length===12`)
  const parentPath = '/fixture/chat-12'
  const childPath = '/fixture/chat-12/child-0'
  const childButton = `${roster}.querySelector('[data-sidebar-subagent="${childPath}"]')`
  const typePrompt = async (selector, text) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`)
    await send('Input.insertText', { text })
  }
  const pasteImage = async (selector, fileName) => {
    await evaluate(`(()=>{
      const editor=document.querySelector(${JSON.stringify(selector)});
      editor.focus();
      const data=new DataTransfer();
      const bytes=Uint8Array.from(atob(${JSON.stringify(childImage)}),char=>char.charCodeAt(0));
      data.items.add(new File([bytes],${JSON.stringify(fileName)},{type:'image/png'}));
      editor.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    })()`)
    await waitFor(`document.querySelector(${JSON.stringify(`img[alt="${fileName}"]`)})`)
  }
  const viewportHeight = scope => evaluate(`document.querySelector(${JSON.stringify(scope + ' [data-prompt-viewport]')}).getBoundingClientRect().height`)
  const composerHeight = scope => evaluate(`document.querySelector(${JSON.stringify(scope + ' .composer-surface')}).getBoundingClientRect().height`)
  const checkCompactContext = async scope => {
    const ring = `document.querySelector(${JSON.stringify(scope + ' button[aria-label="上下文用量"]')})`
    const popover = `document.getElementById(${ring}.getAttribute('aria-controls'))`
    const checkLines = async () => {
      await waitFor(`${popover}?.querySelector('p')?.textContent.includes('11.8%')`)
      const lines = await evaluate(`Array.from(${popover}.querySelectorAll('p'),p=>{
        const text=p.cloneNode(true);
        text.querySelectorAll('[aria-hidden=true]').forEach(node=>node.remove());
        return [text.textContent,Math.round(p.offsetHeight/parseFloat(getComputedStyle(p).lineHeight)),p.offsetTop,p.offsetHeight];
      })`)
      assert.ok(lines[1][2] < lines[0][2] + lines[0][3], 'the two metrics share the header row')
      assert.deepEqual(lines.map(line=>line.slice(0,2)), [['已使用 11.8% 上下文', 1], ['~58,880 / 500.0K Token', 1]],
        'both localized metrics fit on a single line')
    }
    await waitFor(ring)
    const point = await evaluate(`(()=>{const rect=${ring}.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await pause(500)
    assert.equal(await evaluate(`!!${popover}`), false, 'hover does not open the child meter')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 100 })
    await waitFor(`!${popover}`)
    await click(ring)
    await checkLines()
    assert.deepEqual((await evaluate('window.fixture.state()')).contextReads, [],
      'the compact summary shows the child snapshot without requesting the full context breakdown')
    await click(ring)
    await waitFor(`!${popover}`)
  }
  await click(row(parentPath))
  const normalHeight = await viewportHeight('[data-main-chat]')
  const normalComposerHeight = await composerHeight('[data-main-chat]')
  await click(childButton)
  const mainChildEditor = '[data-subagent-composer] [data-main-composer]'
  const mainChildModel = button('选择模型', '[data-subagent-composer]')
  await waitFor(`${childButton}.getAttribute('aria-current')==='true'&&document.querySelector('${mainChildEditor}')?.isContentEditable`)
  assert.equal(await evaluate(`!!document.querySelector('[data-composer-readonly]')`), false)
  assert.equal(await viewportHeight('[data-subagent-composer]'), normalHeight, 'the main child uses the ordinary editor height')
  assert.equal(await evaluate(`${mainChildModel}.disabled`), true)
  await checkCompactContext('[data-subagent-composer]')
  assert.equal((await evaluate('window.fixture.state()')).opened.at(-1), childPath, 'roster selection uses the usual session-opening IPC')
  await typePrompt(mainChildEditor, '调整当前任务')
  await pressKey('Enter', 13)
  await waitFor(`document.querySelector('${mainChildEditor}').innerText.trim()===''`)
  assert.deepEqual((await evaluate('window.fixture.state()')).subagentMessages.at(-1), {
    action: 'send', childPath, expectedRunId: 'run-live', message: '调整当前任务'
  })
  await pasteImage(mainChildEditor, 'main-child.png')
  await pressKey('Enter', 13)
  assert.deepEqual((await evaluate('window.fixture.state()')).subagentMessages.at(-1), {
    action: 'send', childPath, expectedRunId: 'run-live', message: '',
    images: [{ type: 'image', mimeType: 'image/png', data: childImage }]
  }, 'the main child can send a pasted image without a text caption')

  const settled = {
    sessionId: 'child-0', sessionPath: childPath, runId: 'run-settled', seq: 2, status: 'completed',
    profile: 'worker', description: '协作者 0', task: 'Do the delegated work', runInBackground: true,
    createdAt: new Date().toISOString(), model: 'deepseek/fixture'
  }
  await evaluate(`window.fixture.emit(${JSON.stringify({ type: 'subagents_update', sessionPath: parentPath, subagents: [settled] })})`)
  await waitFor(`${mainChildModel}?.disabled === false`)
  await typePrompt(mainChildEditor, '主聊天区继续')
  await pressKey('Enter', 13)
  await waitFor(`document.querySelector('${mainChildEditor}').innerText.trim()===''`)
  assert.equal((await evaluate('window.fixture.state()')).subagentMessages.at(-1).expectedRunId, 'run-settled', 'the open child follows the latest parent roster')
  await click(row(parentPath))
  const panelButton = `document.querySelector('[data-session-panel-toggle]')`
  await waitFor(panelButton)
  if (await evaluate(`${panelButton}.getAttribute('aria-expanded') === 'false'`)) await click(panelButton)
  await waitFor(`document.querySelector('[data-subagent-open=child-0]')`)
  await click(`document.querySelector('[data-subagent-open=child-0]')`)
  const rail = `[data-subagent-pane="${childPath}"]`
  const railComposer = `${rail} [data-subagent-composer]`
  const railEditor = `${rail} [data-prompt-editor]`
  const railModel = button('选择模型', railComposer)
  const visionOption = trigger => `document.getElementById(${trigger}.getAttribute('aria-controls')).querySelector('[data-model-option="deepseek/fixture-vision"]')`
  await waitFor(`document.querySelector('${railEditor}')?.isContentEditable`)
  const [childColor] = new Map(cappedAvatars).get(childPath)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${rail} header [data-app-icon="PiMark"] path')).fill`),
    childColor, 'the child pane uses the same Pi color as the session sidebar')
  assert.equal(await evaluate(`document.querySelector('${railEditor}').hasAttribute('data-main-composer')`), false)
  assert.equal(await viewportHeight(railComposer), normalHeight, 'the rail child uses the ordinary editor height')
  await checkCompactContext(railComposer)
  const firstReview = `document.querySelector('${rail} [data-written-files]:has([data-written-file$="/first.ts"]) [data-written-files-action=review]')`
  await waitFor(firstReview)
  await evaluate(`(${firstReview}).focus({preventScroll:true})`)
  await click(firstReview)
  await waitFor(`document.querySelector('${rail} [data-review-file-header]')?.textContent.includes('first.ts')`)
  await waitFor(`document.querySelector('${rail} [data-review-diff]')`)
  assert.match(await evaluate(`document.querySelector('${rail} [data-review-diff]').textContent`), /export const first = true;/)
  assert.doesNotMatch(await evaluate(`document.querySelector('${rail} [data-review-file-header]').textContent`), /second\.ts/)
  assert.equal(await evaluate(`!!document.querySelector('${rail} [data-written-files-action=undo]')`), false)
  assert.equal(await evaluate(`document.activeElement.getAttribute('aria-label')`), '返回子代理会话')
  await click(`document.querySelector('${rail} button[aria-label="返回子代理会话"]')`)
  await waitFor(`${firstReview}===document.activeElement && !document.querySelector('${rail} [data-review-diff]')`)
  await click(railModel)
  await click(visionOption(railModel))
  await waitFor(`${railModel}.innerText.includes('Fixture Vision')`)
  await click(`document.querySelector('${railComposer} [data-composer-actions-trigger]')`)
  await waitFor(`document.querySelector('[data-composer-actions-menu] [data-composer-action=attach-file]')`)
  await pressKey('Escape', 27)
  const fileDom = await send('DOM.getDocument')
  const fileInput = await send('DOM.querySelector', { nodeId: fileDom.root.nodeId, selector: `${railComposer} input[type=file]:not([accept])` })
  assert.ok(fileInput.nodeId, 'the rail has the regular file picker')
  await send('DOM.setFileInputFiles', { files: [childAttachment], nodeId: fileInput.nodeId })
  const fileFrame = `document.querySelector('${railComposer} [data-attachment-card] [data-attachment-frame]')`
  const attachedFile = `${fileFrame}?.getAttribute('aria-label').includes('child-notes.txt')`
  await waitFor(attachedFile)
  await pasteImage(railEditor, 'rail-child.png')
  await typePrompt(railEditor, '草稿保留')
  await click(fileFrame)
  await waitFor(`!document.querySelector('${rail}')`)
  await click(`document.querySelector('[data-sidebar-tab="agent:${childPath}"] [role=tab]')`)
  await waitFor(`${attachedFile} && document.querySelector('img[alt="rail-child.png"]')`)
  assert.equal(await evaluate(`document.querySelector('${railEditor}').innerText.trim()`), '草稿保留', 'previewing a file preserves the child draft')
  assert.match(await evaluate(`${railModel}.innerText`), /Fixture Vision/)
  await evaluate(`document.querySelector('${railEditor}').focus()`)
  await pressKey('Enter', 13)
  await waitFor(`document.querySelector('${rail} [role=alert]')?.textContent.includes('消息发送失败')`)
  await waitFor(`${attachedFile} && document.querySelector('img[alt="rail-child.png"]')`)
  assert.equal(await evaluate(`document.querySelector('${railEditor}').innerText.trim()`), '草稿保留')
  await evaluate(`getSelection().selectAllChildren(document.querySelector('${railEditor}'))`)
  await send('Input.insertText', { text: '侧栏继续' })
  await click(`document.querySelector('${rail} button[aria-label="发送消息"]')`)
  await waitFor(`document.querySelector('${railEditor}').innerText.trim()===''`)
  const afterChildSend = await evaluate('window.fixture.state()')
  const railSend = afterChildSend.subagentMessages.at(-1)
  assert.equal(railSend.files.length, 1)
  assert.equal(railSend.files[0].split('/').at(-1), 'child-notes.txt')
  assert.deepEqual({ ...railSend, files: undefined }, {
    action: 'send', childPath, expectedRunId: 'run-settled', message: '侧栏继续', files: undefined,
    model: { providerId: 'deepseek', id: 'fixture-vision' },
    images: [{ type: 'image', mimeType: 'image/png', data: childImage }]
  })
  assert.equal(afterChildSend.opened.at(-1), parentPath, 'sending from the rail leaves the parent active')

  await click(`document.querySelector('[data-sidebar-tabs] button[aria-label="新建标签页"]')`)
  await click(`document.querySelector('[data-sidebar-tab-picker] button[aria-label="侧边聊天"]')`)
  const sidePane = '[data-side-chat-pane]'
  const sideEditor = `${sidePane} [data-prompt-editor]`
  const sideModel = button('选择模型', sidePane)
  await waitFor(`document.querySelector('${sideEditor}')?.isContentEditable`)
  assert.equal(await viewportHeight(sidePane), normalHeight)
  assert.equal(await composerHeight(sidePane), normalComposerHeight, 'the empty side composer and ordinary composer have the same height')
  assert.match(await evaluate(`${sideModel}.innerText`), /DeepSeek V4.1 Flash/)
  const emptyPosition = await evaluate(`(()=>{
    const log=document.querySelector('${sidePane} [role=log]');
    const content=log.firstElementChild.getBoundingClientRect(),port=log.parentElement.getBoundingClientRect();
    return {text:log.innerText,dx:(content.left+content.right-port.left-port.right)/2,dy:(content.top+content.bottom-port.top-port.bottom)/2};
  })()`)
  assert.equal(emptyPosition.text, '旁路问答')
  assert.ok(Math.abs(emptyPosition.dx) <= 1 && Math.abs(emptyPosition.dy) <= 1, JSON.stringify(emptyPosition))

  const sideInput = await send('DOM.querySelector', { nodeId: (await send('DOM.getDocument')).root.nodeId, selector: `${sidePane} input[type=file]:not([accept])` })
  assert.ok(sideInput.nodeId)
  await send('DOM.setFileInputFiles', { files: [childAttachment], nodeId: sideInput.nodeId })
  const sideFile = `document.querySelector('${sidePane} [data-attachment-card]')`
  await waitFor(sideFile)
  await click(`document.querySelector('${sidePane} button[aria-label="移除 child-notes.txt"]')`)
  await waitFor(`!${sideFile}`)
  await evaluate(`(()=>{
    const editor=document.querySelector('${sideEditor}'), data=new DataTransfer();
    data.items.add(new File(['notes'],'child-notes.txt',{type:'text/plain'}));
    editor.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  })()`)
  await waitFor(sideFile)
  await pasteImage(sideEditor, 'side-question.png')
  await pressKey('Enter', 13)
  await waitFor(`document.querySelector('${sidePane} [role=alert]')?.innerText.includes('图片输入') && document.querySelector('img[alt="side-question.png"]') && ${sideFile}`)
  await click(sideModel)
  await click(visionOption(sideModel))
  await waitFor(`${sideModel}.innerText.includes('Fixture Vision')`)
  await click(`document.querySelector('${sidePane} button[aria-label="发送旁路问题"]')`)
  await waitFor(`document.querySelector('${sidePane} [role=log]').innerText.includes('旁路回答已完成')`)
  const sideSent = await evaluate('window.fixture.state()')
  const { exchangeId, ...sideRequest } = sideSent.sideQuestions.at(-1)
  assert.ok(exchangeId)
  assert.deepEqual(sideRequest, {
    sessionPath: parentPath, question: '', history: [], model: { providerId: 'deepseek', id: 'fixture-vision' },
    images: [{ type: 'image', mimeType: 'image/png', data: childImage }], files: [childAttachment]
  })
  assert.deepEqual(sideSent.modelChanges, [], 'the pane selects its model without touching the parent model')
  assert.equal(sideSent.opened.at(-1), parentPath)
  await typePrompt(sideEditor, '停止这次回答')
  await pressKey('Enter', 13)
  await waitFor(`document.querySelector('${sidePane} button[aria-label="停止旁路回答"]')`)
  await pressKey('Escape', 27)
  await waitFor(`document.querySelector('${sidePane} [role=log]').innerText.includes('已停止')`)
  const sideStopped = await evaluate('window.fixture.state()')
  assert.deepEqual(sideStopped.sideAborts, [sideStopped.sideQuestions.at(-1).exchangeId])
  await click(row('/fixture/chat-1'))
  await send('Page.reload')
  await waitFor(`${roster}?.getAttribute('aria-expanded')==='true'&&${avatars}.length===12`)
  assert.equal(await evaluate(`${expand(tasks)}`), 'false', 'Tasks stays collapsed for the project checks below')
  await click(roster)
  await scrollTo(0)

  // Hover reveals more of a title in a bounded tooltip without moving the row
  // or its text. Sample the actual text, rather than just its clipping box.
  const titleProbe = `(()=>{
    const row=${row('/fixture/chat-0')};
    const title=row.querySelector('[data-resource-label]');
    const range=document.createRange();range.selectNodeContents(title);
    const rect=range.getBoundingClientRect(),box=title.getBoundingClientRect();
    return {text:title.textContent,x:rect.x,y:rect.y,width:rect.width,height:rect.height,
      rowHeight:row.getBoundingClientRect().height,boxWidth:box.width,boxRight:box.right,
      overflow:title.hasAttribute('data-overflow'),clipped:title.scrollWidth>title.clientWidth,mask:getComputedStyle(title).maskImage};
  })()`
  const tooltipProbe = `(()=>{
    const content=document.querySelector('[data-session-title-tooltip]');
    const tooltip=content?.closest('[role="tooltip"]');
    if(!tooltip)return null;
    const style=getComputedStyle(tooltip),rect=tooltip.getBoundingClientRect();
    return {text:content.textContent,visible:style.visibility==='visible'&&Number(style.opacity)>.99,
      lines:content.clientHeight/parseFloat(getComputedStyle(content).lineHeight),
      truncated:content.scrollHeight>content.clientHeight,
      inViewport:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight};
  })()`
  const originalTitle = (await evaluate(titleProbe)).text
  const renameInline = async (name) => {
    await evaluate(`${row('/fixture/chat-0')}.focus()`)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F2', code: 'F2' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2' })
    await waitFor(`${row('/fixture/chat-0')}.querySelector('input')`)
    await waitFor(`!document.querySelector('[data-session-title-tooltip]')`)
    await type('[data-resource-id="/fixture/chat-0"] input', name)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' })
    await waitFor(`!${row('/fixture/chat-0')}.querySelector('input')&&(${titleProbe}).text===${JSON.stringify(name)}`)
    await pause(350)
  }
  const assertDoubleClickRenamesOnly = async () => {
    const before = (await evaluate('window.fixture.state()')).opened.length
    await evaluate(`(${row('/fixture/chat-0')}).scrollIntoView({block:'center'})`)
    const point = await evaluate(`(()=>{const r=(${row('/fixture/chat-0')}).querySelector('[data-resource-label]').getBoundingClientRect();return{x:r.left+16,y:r.top+r.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await pause(50)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 2 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 2 })
    await waitFor(`${row('/fixture/chat-0')}.querySelector('input')===document.activeElement`)
    await pause(350)
    assert.equal((await evaluate('window.fixture.state()')).opened.length, before, 'a double-click renames the title without opening the session')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await waitFor(`!${row('/fixture/chat-0')}.querySelector('input')`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
    await pause(100)
  }
  const assertInlineRenameGeometry = async () => {
    const resting = await evaluate(`(()=>{const row=${row('/fixture/chat-0')};const title=row.querySelector('[data-resource-label]');const style=getComputedStyle(title);return {height:row.getBoundingClientRect().height,fontSize:style.fontSize,lineHeight:style.lineHeight}})()`)
    await evaluate(`${row('/fixture/chat-0')}.focus()`)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F2', code: 'F2' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2' })
    await waitFor(`${row('/fixture/chat-0')}.querySelector('input')===document.activeElement`)
    const editing = await evaluate(`(()=>{const row=${row('/fixture/chat-0')};const input=row.querySelector('input');const style=getComputedStyle(input);const px=value=>parseFloat(value);return {height:row.getBoundingClientRect().height,fontSize:style.fontSize,lineHeight:style.lineHeight,borders:[style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth].map(px),paddings:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].map(px),marginLeft:px(style.marginLeft)}})()`)
    assert(Math.abs(editing.height - resting.height) < 0.5, 'inline rename keeps the row height')
    assert.equal(editing.fontSize, resting.fontSize, 'inline rename keeps the title font size')
    assert.equal(editing.lineHeight, resting.lineHeight, 'inline rename keeps the title line box')
    assert(editing.borders.every(value => value === 0), 'inline rename removes the field border')
    assert(editing.paddings.every(value => value === 0), 'inline rename removes the field padding')
    assert.equal(editing.marginLeft, 0, 'inline rename starts on the title edge')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
    await waitFor(`!${row('/fixture/chat-0')}.querySelector('input')`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
    await pause(100)
  }
  const hoverTitle = async (part = 'title', id = '/fixture/chat-0') => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
    await pause(100)
    const point = await evaluate(`(()=>{
      const node=${row(id)};
      const target=${JSON.stringify(part)}==='status'?node.querySelector('[role="status"]'):
        ${JSON.stringify(part)}==='padding'?node:node.querySelector('[data-resource-label]');
      const rect=target.getBoundingClientRect();return{x:rect.x+(${JSON.stringify(part)}==='padding'?3:${JSON.stringify(part)}==='status'?rect.width/2:12),y:rect.y+rect.height/2};
    })()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x+1, y: point.y })
    try { await waitFor(`${row(id)}.matches(':hover')`) }
    catch(error) {
      const state=await evaluate(`(()=>{const node=${row(id)};const title=node.querySelector('[data-resource-label]');return{row:node.getBoundingClientRect().toJSON(),title:title.getBoundingClientRect().toJSON(),hit:document.elementFromPoint(${point.x+1},${point.y})?.outerHTML?.slice(0,500),scrollTop:node.closest('[role="tree"]').parentElement.scrollTop}})()`)
      throw new Error(`${error.message}\nHover geometry: ${JSON.stringify({point,state})}`)
    }
  }
  const assertTitleStable = async (before) => {
    const after = await evaluate(titleProbe)
    for (const key of ['x', 'y', 'width', 'height', 'rowHeight']) {
      assert(Math.abs(after[key]-before[key])<.5, `replacing the date with actions keeps title ${key} stable: ${JSON.stringify({before,after})}`)
    }
  }
  const leaveTitle = async () => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
    await waitFor(`!document.querySelector('[data-session-title-tooltip]')`)
  }
  const dateProbe = (id) => `(()=>{
    const node=${row(id)}, time=node.querySelector('time');
    const date=time.getBoundingClientRect(), title=node.querySelector('[data-resource-label]').getBoundingClientRect(), edge=node.getBoundingClientRect().right;
    return {timestamp:time.dateTime,text:time.textContent,visible:getComputedStyle(time).visibility==='visible',trailing:title.right<=date.left&&date.right<=edge};
  })()`
  const date0 = dateProbe('/fixture/chat-0')
  const date3 = dateProbe('/fixture/chat-3')
  await waitFor(`(${titleProbe}).overflow&&(${date0}).visible`)
  const restingTitle = await evaluate(titleProbe)
  const restingDate = await evaluate(date0)
  assert(restingTitle.clipped && restingTitle.overflow, 'the long title is clipped and marked for a fade')
  assert.match(restingTitle.mask, /linear-gradient/, 'the clipped title is faded at rest')
  assert(restingDate.visible && restingDate.trailing && restingDate.text, 'the resting session displays a trailing date')
  assert.equal((await evaluate(date3)).timestamp, fixtures[3].modified, 'default activity sort displays the modified time')
  await hoverTitle()
  await assertTitleStable(restingTitle)
  assert.equal((await evaluate(date0)).visible, false, 'hover replaces the date with the row menu')
  assert.ok((await evaluate(titleProbe)).boxWidth < restingTitle.boxWidth, 'a short timestamp leaves more room for the title than the two visible actions')
  await waitFor(`(${tooltipProbe})?.visible`)
  const titleTooltip = await evaluate(tooltipProbe)
  assert.equal(titleTooltip.text, originalTitle, 'the tooltip shows the session title')
  assert(titleTooltip.lines>1 && titleTooltip.inViewport, 'long titles wrap in a tooltip inside the window')
  await pause(600)
  await assertTitleStable(restingTitle)
  await shoot('title-tooltip', null)
  await leaveTitle()
  await assertTitleStable(restingTitle)
  // Row actions carry no frame: the row's own hover fill shows through, only
  // the glyph darkens, and the control still owns the pointer — a transparent
  // button must never end up underneath the title it floats over. It stays
  // pinned to the row's trailing edge either way.
  const actionProbe = (id, selector) => `(()=>{
    const node=${row(id)};const button=node.querySelector(${JSON.stringify(selector)});
    if(!button) return null;
    const r=button.getBoundingClientRect(),style=getComputedStyle(button);
    const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {covered:!(hit===button||button.contains(hit)),bg:style.backgroundColor,color:style.color,opacity:Number(style.opacity),right:Math.round(node.getBoundingClientRect().right-r.right)};
  })()`
  const hoverAction = async (id, selector) => {
    const point = await evaluate(`(()=>{const r=(${row(id)}).querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x+1, y: point.y })
    await waitFor(`(${row(id)}).querySelector(${JSON.stringify(selector)}).matches(':hover')`)
    await pause(120)
    return evaluate(actionProbe(id, selector))
  }
  const luminance = color => evaluate(`(()=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.fillStyle=${JSON.stringify(color)};ctx.fillRect(0,0,1,1);const [r,g,b]=ctx.getImageData(0,0,1,1).data;return 0.2126*r+0.7152*g+0.0722*b})()`)
  const tokenColor = name => evaluate(`(()=>{const probe=document.createElement('span');probe.style.color=${JSON.stringify(name)};document.body.appendChild(probe);const value=getComputedStyle(probe).color;probe.remove();return value})()`)
  const mutedLuminance = await luminance(await tokenColor('var(--muted-foreground)'))
  const selectedFill = await evaluate(`getComputedStyle(document.querySelector('.sessions-tree [aria-selected="true"]')).backgroundColor`)
  assert.equal(selectedFill, await tokenColor('var(--interactive-hover)'), 'ordinary selection uses the neutral hover fill')
  const hoveredMenu = await hoverAction('/fixture/chat-0', 'button[aria-haspopup="dialog"]')
  assert.ok(hoveredMenu, 'the session row reveals its menu action')
  assert.equal(hoveredMenu.covered, false, 'the revealed menu action stays above the row title: ' + JSON.stringify(hoveredMenu))
  assert.equal(hoveredMenu.bg, 'rgba(0, 0, 0, 0)', 'the menu action paints no frame on hover: ' + JSON.stringify(hoveredMenu))
  assert.ok(await luminance(hoveredMenu.color) < mutedLuminance, 'hovering the menu action only strengthens its glyph: ' + JSON.stringify(hoveredMenu))
  assert.ok(hoveredMenu.right >= 8 && hoveredMenu.right <= 20, 'the menu action stays pinned to the row edge: ' + JSON.stringify(hoveredMenu))
  const quickArchive = 'button[aria-label="归档会话"]'
  const titleClearOfMenu = `(()=>{const node=${row('/fixture/chat-0')};
    const archive=node.querySelector('${quickArchive}').getBoundingClientRect();
    return node.querySelector('[data-resource-label]').getBoundingClientRect().right<=archive.left+1 && archive.right<=node.querySelector('button[aria-haspopup="dialog"]').getBoundingClientRect().left;
  })()`
  assert(await evaluate(titleClearOfMenu), 'the hovered title ends before the floated menu')
  assert.match((await evaluate(titleProbe)).mask, /linear-gradient/, 'the hovered long title keeps its gradient fade')
  await leaveTitle()
  assert.equal((await evaluate(date0)).visible, true, 'moving the pointer away restores the date')
  assert.equal((await evaluate(titleProbe)).boxRight, restingTitle.boxRight, 'leaving the row restores the full title area')
  await evaluate(`${row(header)}.focus({preventScroll:true})`)
  await pressKey('ArrowDown', 40)
  await waitFor(`${row('/fixture/chat-0')}.matches(':focus-visible')`)
  await waitFor(`(${actionProbe('/fixture/chat-0', 'button[aria-haspopup="dialog"]')}).opacity===1`)
  assert.equal((await evaluate(date0)).visible, false, 'keyboard focus replaces the date with the row menu')
  assert(await evaluate(titleClearOfMenu), 'the keyboard-revealed menu does not overlap the title')
  await assertTitleStable(restingTitle)
  await evaluate(`${row('/fixture/chat-0')}.blur()`)
  await waitFor(`(${date0}).visible`)
  const runningMenu = await hoverAction('/fixture/chat-3', 'button[aria-haspopup="dialog"]')
  assert.equal(runningMenu.covered, false, 'the running session still reveals its row menu')
  assert(await evaluate(gutterMark('/fixture/chat-3', '[role="status"]')), 'the spinner is centered in the leading gutter, clear of the title and menu')
  await shoot('row-action-hover', null)
  await leaveTitle()

  const projectCount = `(()=>{const count=${row(header)}.querySelector('.session-project-count');
    return {visible:!!count&&count.getClientRects().length>0&&getComputedStyle(count).visibility==='visible',text:count?.textContent};
  })()`
  assert.equal((await evaluate(projectCount)).visible, false, 'an expanded project does not show its count at rest')

  assert.equal(await evaluate(`document.querySelectorAll('.session-sidebar [title]').length`), 0, 'the sidebar has no competing native tooltip triggers')
  await hoverTitle('padding')
  await waitFor(`(${tooltipProbe})?.visible`)
  assert.equal((await evaluate(tooltipProbe)).text, originalTitle, 'row padding opens the same session title tooltip')
  assert.match(await evaluate(`document.querySelector('[data-session-details-tooltip]').textContent`), /2\s*条消息.*\/workspace\/pi-app/, 'message count and project path remain available in the beUI tooltip')
  // Measure the settled tooltip, not its horizontal entrance animation.
  await waitFor(`Math.abs(document.querySelector('[data-session-title-tooltip]').closest('[role="tooltip"]').getBoundingClientRect().left - ${row('/fixture/chat-0')}.getBoundingClientRect().right - 8) < 0.5`)
  await assertTitleStable(restingTitle)
  await leaveTitle()
  // Moving between the title and row padding keeps the same bubble open.
  await hoverTitle()
  await waitFor(`(${tooltipProbe})?.visible`)
  const bubbleId = await evaluate(`document.querySelector('[data-session-title-tooltip]').closest('[role="tooltip"]').id`)
  for(const part of ['padding','title']) {
    const point=await evaluate(`(()=>{const node=${row('/fixture/chat-0')};const target=${JSON.stringify(part)}==='padding'?node:node.querySelector('[data-resource-label]');const rect=target.getBoundingClientRect();return{x:rect.x+(${JSON.stringify(part)}==='padding'?3:10),y:rect.y+rect.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await pause(150)
    assert.equal(await evaluate(`document.querySelector('[data-session-title-tooltip]')?.closest('[role="tooltip"]').id`), bubbleId, 'moving inside a row keeps its tooltip mounted')
    assert((await evaluate(tooltipProbe)).visible, 'moving between row regions does not restart the delay')
  }
  await hoverTitle('status','/fixture/chat-3')
  await waitFor(`(${tooltipProbe})?.visible&&(${tooltipProbe}).text==='检查最近的界面改动 3'`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-session-title-tooltip]').length`), 1, 'moving between sessions leaves one title tooltip')
  assert(await evaluate(`!${row('/fixture/chat-3')}.querySelector('[role="status"]').closest('[aria-hidden="true"]')`), 'the leading running status remains accessible')
  await leaveTitle()
  const projectPoint=await evaluate(`(()=>{const rect=${row('folder:/workspace/pi-app')}.querySelector('[data-session-group]').getBoundingClientRect();return{x:rect.x+12,y:rect.y+rect.height/2}})()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...projectPoint })
  await waitFor(`document.querySelector('[data-session-group-tooltip]')?.textContent==='/workspace/pi-app'`)
  await waitFor(`(()=>{
    const path=document.querySelector('[data-session-group-tooltip]'), tip=path?.closest('[role="tooltip"]');
    const count=tip?.querySelector('[data-session-group-count]');
    return count && Number(getComputedStyle(tip).opacity)>.99 &&
      Math.abs(tip.getBoundingClientRect().top-${row('folder:/workspace/pi-app')}.getBoundingClientRect().top)<=1 &&
      count.getBoundingClientRect().top>=path.getBoundingClientRect().bottom;
  })()`)
  assert.equal(await evaluate(`document.querySelector('[data-session-group-count]').textContent`),
    `共 ${(await evaluate(projectCount)).text} 条会话`, 'project tooltip counts all sessions, not just the visible page')
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x:900,y:100 })
  await waitFor(`!document.querySelector('[data-session-group-tooltip]')`)

  // A pointer click on a project header toggles its section and focuses the
  // row itself (the tree keeps a roving tabindex). With the pointer gone the
  // header's new-chat action must go with it, exactly like the row menu beside
  // it: gating the action on `:focus-within` left its glyph painted over the
  // resting row, because a mouse click focuses without matching
  // `:focus-visible`, which is what the menu button keys off.
  const headerProbe = `(()=>{const node=${row(header)};const action=node.querySelector('.session-group-action');const menu=node.querySelector('button[aria-haspopup="dialog"]');
    return {focused:document.activeElement===node,hover:node.matches(':hover'),expanded:node.getAttribute('aria-expanded'),
      action:action?Number(getComputedStyle(action).opacity):null,menu:menu?Number(getComputedStyle(menu).opacity):null}})()`
  const pointerClick = async (target, offset) => {
    const point = await evaluate(`(()=>{const rect=(${target}).getBoundingClientRect();return{x:rect.x+(${offset ?? 'rect.width/2'}),y:rect.y+rect.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point })
    await pause(200)
  }
  const pressHeader = () => pointerClick(row(header), 60)
  const expandedBefore = await evaluate(`(${headerProbe}).expanded`)
  await pressHeader()
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x:900,y:100 })
  await pause(300)
  const collapsed = await evaluate(headerProbe)
  assert.equal(collapsed.expanded, expandedBefore === 'true' ? 'false' : 'true', 'a pointer click on the project header toggles its section')
  assert(collapsed.focused && !collapsed.hover, 'the click leaves the row focused once the pointer has left it')
  assert.equal(collapsed.action, 0, 'the project new-chat action hides when the pointer leaves the focused row')
  assert.equal(collapsed.menu, 0, 'the row menu hides with it')
  assert.deepEqual(await evaluate(projectCount), { visible: true, text: String(folderPaths.length) }, 'a collapsed idle project shows its total root count, not its page size')
  const hoveredGroup = await hoverAction(header, '.session-group-action')
  assert.equal((await evaluate(projectCount)).visible, false, 'hovering a collapsed project replaces the count with its actions')
  assert.equal(hoveredGroup.covered, false, 'the revealed project action stays above the row title')
  assert.equal(hoveredGroup.bg, 'rgba(0, 0, 0, 0)', 'the project action paints no frame on hover')
  assert.ok(hoveredGroup.right >= 24 && hoveredGroup.right <= 56, 'the project new-chat action stays near the trailing edge')
  assert.ok(await luminance(hoveredGroup.color) < mutedLuminance, 'hovering the project action darkens its glyph')
  await shoot('group-row-hover', null)
  await pointerClick(`${row(header)}.querySelector('.session-group-action')`)
  await waitFor(`(await window.fixture.state()).newChats.at(-1)==='/workspace/pi-app'`)
  assert.equal(await evaluate(expand(header)), 'false', 'the project new-chat action does not toggle the folder')
  await hoverAction(header, 'button[aria-haspopup="dialog"]')
  const projectMenu = `${row(header)}.querySelector('button[aria-haspopup="dialog"]')`
  await pointerClick(projectMenu)
  await waitFor(`document.querySelector('[data-sidebar-resource-menu="${header}"]')`)
  await click(projectMenu)
  await waitFor(`!document.querySelector('[data-sidebar-resource-menu="${header}"]')`)
  assert.equal(await evaluate(expand(header)), 'false', 'the project menu is usable without toggling the folder')

  // Expanded again for the checks below, and keyboard focus (the tabbed-to
  // action inside the row) still reveals it.
  await pressHeader()
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x:900,y:100 })
  await waitFor(`(${headerProbe}).expanded===${JSON.stringify(expandedBefore)}`)
  assert.equal((await evaluate(projectCount)).visible, false, 'the count does not return after reopening the project')
  await pressKey('Tab', 9)
  await waitFor(`(${headerProbe}).action===1`)
  assert(await evaluate(`${row(header)}.querySelector('.session-group-action').matches(':focus-visible')`), 'the tabbed-to action holds keyboard focus')
  assert.equal((await evaluate(projectCount)).visible, false, 'focusing an expanded project action does not expose the count')
  await evaluate(`(${row(header)}).focus()`)

  await hoverTitle('padding')
  await waitFor(`(${tooltipProbe})?.visible`)
  await evaluate(`void(window.__tooltipRow=${row('/fixture/chat-0')})`)
  await click(`(${row('/fixture/chat-0')}).querySelector('button[aria-haspopup="dialog"]')`)
  await waitFor(`(${row('/fixture/chat-0')}).querySelector('button[aria-haspopup="dialog"]').getAttribute('aria-expanded')==='true'`)
  await waitFor(`!document.querySelector('[data-session-title-tooltip]')`)
  assert(await evaluate(`${row('/fixture/chat-0')}===window.__tooltipRow`), 'opening the menu preserves the row element')
  await click(`(${row('/fixture/chat-0')}).querySelector('button[aria-haspopup="dialog"]')`)
  await waitFor(`(${row('/fixture/chat-0')}).querySelector('button[aria-haspopup="dialog"]').getAttribute('aria-expanded')==='false'`)
  await leaveTitle()

  const oversizedTitle = originalTitle.repeat(30)
  // Imported/generated SDK titles can exceed the inline editor's name limit.
  await evaluate(`window.pi.renameSession('/fixture/chat-0',${JSON.stringify(oversizedTitle)})`)
  await send('Page.reload')
  await waitFor(`${row('/fixture/chat-0')}?.querySelector('[data-resource-label]')`)
  await waitFor(`(${titleProbe}).text===${JSON.stringify(oversizedTitle)}`)
  await evaluate('document.fonts.ready')
  await scrollTo(0)
  const oversizedResting = await evaluate(titleProbe)
  await hoverTitle()
  await waitFor(`(${tooltipProbe})?.visible`)
  const boundedTooltip = await evaluate(tooltipProbe)
  assert.equal(boundedTooltip.text, oversizedTitle, 'the tooltip retains the source title')
  assert(boundedTooltip.lines>5 && boundedTooltip.lines<=6.1 && boundedTooltip.truncated && boundedTooltip.inViewport, 'very long titles show up to six lines before truncating')
  await assertTitleStable(oversizedResting)
  await shoot('title-tooltip-truncated', null)
  await leaveTitle()
  await assertDoubleClickRenamesOnly()
  await assertInlineRenameGeometry()
  await renameInline('短标题')
  await evaluate(`${row('/fixture/chat-0')}.blur()`)
  await waitFor(`!(${titleProbe}).overflow&&(${date0}).visible`)
  const shortResting = await evaluate(titleProbe)
  assert(!shortResting.clipped && !shortResting.overflow && shortResting.mask === 'none', 'a title that fits has no overflow attribute or fade')
  await hoverTitle()
  await waitFor(`(${tooltipProbe})?.visible`)
  assert.equal((await evaluate(tooltipProbe)).text, '短标题', 'short titles also have a tooltip')
  assert.equal((await evaluate(titleProbe)).mask, 'none', 'revealing actions does not add a fade to a short title')
  assert(await evaluate(titleClearOfMenu), 'even short titles keep their text clear of actions')
  await assertTitleStable(shortResting)
  await leaveTitle()
  await renameInline(originalTitle)
  await shoot('projects-light', null)
  await shoot('navigation-light', await evaluate(`(()=>{
    const {width,height}=document.querySelector('[data-slot="sidebar"]').getBoundingClientRect()
    return {x:0, y:0, width, height:Math.min(height,480), scale:1}
  })()`))
  const sdkBefore = await evaluate('window.fixture.state()')
  // View, sorting and filtering remain in options; section toggling is a toolbar action.
  assert.equal(await evaluate(`document.querySelector('.session-sidebar input,[role="tablist"]')===null`), true)
  const navigation = await evaluate(`(()=>{
    const sidebar=document.querySelector('.session-sidebar')
    const nav=sidebar.closest('[data-slot="sidebar"]').querySelector('nav')
    const rows=[...nav.querySelectorAll('button')]
    const bounds=rows.map(row=>row.getBoundingClientRect())
    return {
      labels:rows.map(row=>row.innerText.trim()),
      icons:rows.map(row=>row.querySelector('svg').getBoundingClientRect().left),
      stacked:bounds.every((r,i)=>r.width>sidebar.clientWidth*0.8 && (!i || r.top>=bounds[i-1].bottom)),
      above:bounds.at(-1).bottom<=sidebar.getBoundingClientRect().top
    }
  })()`)
  assert.deepEqual(navigation.labels, ['聊天室', '定时任务', '设置'])
  assert(navigation.stacked && navigation.above, 'labelled navigation rows sit above the session list in the same sidebar')
  assert(navigation.icons.every(x => Math.abs(x-folderIconLeft)<1), 'navigation icons line up with project folders')
  assert.equal(await evaluate(`(${button('查看归档会话')})===undefined`), true, 'archive management lives in Settings')
  const searchButton = button('搜索会话')
  assert(await evaluate(`(()=>{
    const toggle=document.querySelector('.session-sidebar button:is([aria-label="收起全部分区"],[aria-label="展开全部分区"])')
    const search=(${searchButton}).getBoundingClientRect(), icon=toggle?.getBoundingClientRect()
    return toggle?.querySelector('svg') && !toggle.textContent.trim() && icon.width>0 && icon.right<=search.left && Math.abs(icon.y-search.y)<1
  })()`), 'the icon-only section toggle sits to the left of Search on the same row')
  await click(button('会话视图选项'))
  await menuOpensRight(button('会话视图选项'), '[data-session-options]', 'the session options popover')
  assert.equal(await evaluate(`document.querySelectorAll('[data-session-options] [role="radiogroup"]').length`), 3)
  for (const label of ['查看归档会话', '收起全部分区', '展开全部分区']) {
    assert.equal(await evaluate(`Boolean(${button(label, '[data-session-options]')})`), false, `${label} is not a view option`)
  }
  await radio('分组')
  await waitFor(`(${preferences}).view==='groups'`)
  await radio('项目')
  await click(button('会话视图选项'))
  await setOption('运行中')
  await waitFor(`JSON.stringify(${sessionIds})==='["/fixture/chat-3"]'`)
  await menuAction('/fixture/chat-3', '标记为未读')
  await waitForDockBadge('1')
  await setOption('未读')
  assert.deepEqual(await evaluate(sessionIds), ['/fixture/chat-3'])
  await click(row('/fixture/chat-3'))
  await waitFor(`(${preferences}).unread.length===0`)
  await waitForDockBadge('')
  assert.deepEqual(await evaluate(sessionIds), [], 'opening a session acknowledges its unread mark')
  await click(button('清除筛选'))

  await setOption('分组')
  await optionAction('新建分组')
  await waitFor(`document.querySelector('[data-session-editor="new-group"] input')===document.activeElement`)
  await type('[data-session-editor] input', '待办项目')
  await saveEditor()
  const groupId = await evaluate(`(${preferences}).groups[0].id`)
  await menuAction('/fixture/chat-0', '移至分组')
  await click(button('分组', '[data-session-editor]'))
  await click(`[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.trim()==='待办项目')`)
  await saveEditor()
  assert.deepEqual(await evaluate(`(${preferences}).groups[0].sessions`), ['/fixture/chat-0'])
  assert.equal((await evaluate('window.fixture.state()')).sessions.find(s => s.path === '/fixture/chat-0').cwd, '/workspace/pi-app', 'group assignment never changes project ownership')
  await click(row(groupId))
  await waitFor(`!${row('/fixture/chat-0')}`)
  assert(await evaluate(`(${preferences}).collapsed.includes(${JSON.stringify(groupId)})`))
  // A new group used to remount the whole tree and forget unrelated collapse state.
  await optionAction('新建分组'); await type('[data-session-editor] input', '其他'); await saveEditor()
  assert.equal(await evaluate(`(${row(groupId)}).getAttribute('aria-expanded')`), 'false')
  await send('Page.reload')
  await waitFor(row(groupId))
  assert.equal(await evaluate(`(${row(groupId)}).getAttribute('aria-expanded')`), 'false', 'collapse and selected view survive a reload')
  assert.equal(await evaluate(`(${preferences}).view`), 'groups')
  await click(row(groupId))
  await menuAction('/fixture/chat-0', '置顶会话')
  assert(await evaluate(`(${preferences}).pinned.includes('/fixture/chat-0')`))
  // The pinned section is a top-level heading like Tasks and Projects: same
  // title size, same leading column, and its arrow trails the label.
  await waitFor(row('section:pinned'))
  const pinnedHeading = await evaluate(heading('section:pinned'))
  assert.equal(pinnedHeading.text, '置顶会话')
  assert.ok(pinnedHeading.gap > 0 && pinnedHeading.gap <= 8 && Math.abs(pinnedHeading.gap - taskHeading.gap) < 1,
    'the pinned heading arrow follows its text with the Tasks gap: ' + JSON.stringify(pinnedHeading))
  const pinnedTitle = titleLabel('section:pinned')
  // The Tasks heading itself is not in the tree in this grouped view, so the
  // columns it settled on earlier are the reference.
  assert.equal(await evaluate(`getComputedStyle(${pinnedTitle}).fontSize`), titleSizes[1],
    'the pinned heading uses the Tasks font size')
  assert.ok(Math.abs(await evaluate(`(${pinnedTitle}).getBoundingClientRect().left`) - leadingTitles[1]) < 1,
    'the pinned heading starts on the Tasks column')
  await scrollTo(0); await shoot('groups-light', null)

  const archiveState = await evaluate(preferences)
  const beforeArchive = (await evaluate('window.fixture.state()')).opened
  const archiveAction = await hoverAction('/fixture/chat-0', quickArchive)
  assert(!archiveAction.covered && archiveAction.opacity > 0, 'hover reveals a clickable archive action')
  await pointerClick(`${row('/fixture/chat-0')}.querySelector('${quickArchive}')`)
  assert.deepEqual((await evaluate('window.fixture.state()')).opened, beforeArchive, 'quick archive does not open the session')
  await waitFor(`!${row('/fixture/chat-0')}`)
  assert.deepEqual((await evaluate('window.fixture.state()')).deleted, [], 'archive never invokes deletion')
  // The global history still includes archived sessions, both before and after a query.
  const archivedTitle = sdkBefore.sessions.find(s => s.path === '/fixture/chat-0').label
  const searchTitles = `[...document.querySelectorAll('[data-search-results] [data-search-title]')].map(node=>node.textContent)`
  await click(searchButton)
  await waitFor(`${searchTitles}.includes(${JSON.stringify(archivedTitle)})`)
  await type('input[aria-label="搜索会话"]', archivedTitle)
  await waitFor(`${searchTitles}.length===1 && ${searchTitles}[0]===${JSON.stringify(archivedTitle)}`)
  assert.equal(await evaluate(`document.querySelector('[data-search-results] [data-search-title]').closest('button').querySelector('svg').dataset.appIcon`), 'MessageSquare', 'search rows use the standalone session icon')
  await pressKey('Escape', 27)
  await waitFor(`!document.querySelector('[data-search-results]')`)

  const archiveRow = '[data-archived-session="/fixture/chat-0"]'
  const archivePaths = `[...document.querySelectorAll('[data-archived-session]')].map(node=>node.dataset.archivedSession)`
  const openArchive = async (expected = ['/fixture/chat-0']) => {
    await click(button('设置', 'body'))
    await click(`[...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim()==='归档')`)
    await waitFor(`${archivePaths}.length===${expected.length}`)
    assert.deepEqual(await evaluate(archivePaths), expected)
  }
  await openArchive()
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('${archiveRow} button')].map(button => [button.innerText.trim(), !!button.querySelector('svg')])`),
    [['打开会话', true], ['取消归档', true], ['删除会话', true]], 'archived sessions expose icon and text actions')
  await shoot('archive-light', null)
  const beforeTitleClick = (await evaluate('window.fixture.state()')).opened
  await click(`document.querySelector('${archiveRow} p')`)
  assert.deepEqual((await evaluate('window.fixture.state()')).opened, beforeTitleClick, 'archive titles are not navigation buttons')
  await click(button('打开会话', archiveRow))
  await waitFor(`(await window.fixture.state()).opened.at(-1)==='/fixture/chat-0' && !(${button('返回对话', 'body')})`)
  await waitFor(`document.querySelector('.session-sidebar') && !${row('/fixture/chat-0')}`)
  assert(await evaluate(`(${preferences}).archived.includes('/fixture/chat-0')`), 'opening an archive does not implicitly restore it')
  await send('Page.reload')
  await waitFor(`document.querySelector('.session-sidebar')`)
  await waitFor(`!${row('/fixture/chat-0')}`)
  await openArchive()
  await click(button('取消归档', archiveRow))
  await waitFor(`!document.querySelector('${archiveRow}') && document.body.innerText.includes('暂无归档会话')`)
  await click(button('返回对话', 'body'))
  await waitFor(row('/fixture/chat-0'))
  const restored = await evaluate(preferences)
  assert.deepEqual(restored.archived, archiveState.archived)
  assert.deepEqual(restored.pinned, archiveState.pinned)
  assert.deepEqual(restored.groups, archiveState.groups)
  assert.deepEqual(restored.order, archiveState.order)

  // Failed persistence must leave the row and saved state intact.
  const savedBeforeFailure = await evaluate(preferences)
  await evaluate(`window.fixtureSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('fixture storage blocked')}`)
  await menuAction('/fixture/chat-0', '归档会话')
  assert(await evaluate(`Boolean(${row('/fixture/chat-0')})`), 'failed archive keeps the original row')
  assert.deepEqual(await evaluate(preferences), savedBeforeFailure)
  assert(await evaluate(`document.querySelector('.session-sidebar [role="alert"]')?.textContent.includes('保存失败')`))
  await evaluate('Storage.prototype.setItem=window.fixtureSetItem')

  // Row menu and the one list-level context menu reuse the same actions —
  // and, being one menu, the same painted width.
  await evaluate(`(${row('/fixture/chat-0')}).scrollIntoView({block:'center'})`)
  const rowMenuTrigger = `(${row('/fixture/chat-0')}).querySelector('button[aria-label$="的操作"]')`
  await click(rowMenuTrigger)
  await waitFor(`document.querySelector('[data-sidebar-resource-menu="/fixture/chat-0"]')`)
  const rowMenuWidth = await evaluate(`(()=>{const menu=document.querySelector('[data-sidebar-resource-menu="/fixture/chat-0"]');return menu?parseFloat(getComputedStyle(menu.closest('[role="dialog"]')).width):null})()`)
  await click(rowMenuTrigger)
  await waitFor(`!document.querySelector('[data-sidebar-resource-menu="/fixture/chat-0"]')`)
  const openCount = (await evaluate('window.fixture.state()')).opened.length
  await evaluate(`(()=>{const node=${row('/fixture/chat-0')};node.scrollIntoView({block:'center'});const rect=node.getBoundingClientRect();node.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.x+30,clientY:rect.y+15}))})()`)
  await waitFor(`document.querySelector('[data-context-menu-portal]:not([inert]) [role="menu"]')`)
  const contextMenuWidth = await evaluate(`parseFloat(getComputedStyle(document.querySelector('[data-context-menu-portal]:not([inert]) [role="menu"]')).width)`)
  assert(rowMenuWidth > 0, `the row menu reports its painted width (${rowMenuWidth})`)
  assert.equal(contextMenuWidth, rowMenuWidth, 'the right-click menu is as wide as the row menu')
  await click(`[...document.querySelectorAll('[role="menuitem"]')].find(node=>node.textContent.trim()==='标记为未读')`)
  assert(await evaluate(`(${preferences}).unread.includes('/fixture/chat-0')`))
  assert.equal((await evaluate('window.fixture.state()')).opened.length, openCount, 'context actions do not select the session behind the menu')
  await evaluate(`(()=>{const node=${row('/fixture/chat-3')};node.scrollIntoView({block:'center'});const rect=node.getBoundingClientRect();node.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true,clientX:rect.x+30,clientY:rect.y+15}))})()`)
  await click(`[...document.querySelectorAll('[role="menuitem"]')].find(node=>node.textContent.trim()==='标记为未读')`)
  await evaluate(`(${row('/fixture/chat-3')}).dispatchEvent(new PointerEvent('pointerup',{pointerType:'touch',bubbles:true}))`)
  assert(await evaluate(`(${preferences}).unread.includes('/fixture/chat-3')`), 'long press resolves the current row instead of the preceding context target')
  await waitForDockBadge('2')
  await menuAction('/fixture/chat-0', '重命名')
  assert.equal(await evaluate(`document.querySelectorAll('[data-session-editor="session"] label').length`), 0, 'the session rename dialog has no label duplicating its title')
  const sessionEditorTitle = await evaluate(`document.querySelector('[data-session-editor="session"] h2').textContent.trim()`)
  assert.equal(await evaluate(`document.querySelector('[data-session-editor="session"] input').getAttribute('aria-label')`), sessionEditorTitle, 'the unlabeled field keeps the dialog title as its accessible name')
  await type('[data-session-editor] input', 'reject rename')
  await click(button('保存', '[data-session-editor]'))
  await waitFor(`document.querySelector('[data-session-editor] [role="alert"]')`)
  assert.equal((await evaluate('window.fixture.state()')).sessions[0].label, sdkBefore.sessions[0].label, 'failed SDK rename keeps the previous title')
  await click(button('取消', '[data-session-editor]'))
  await waitFor(`document.activeElement===${row('/fixture/chat-0')}`)
  await menuAction('/fixture/chat-0', '重命名'); await type('[data-session-editor] input', '已重新命名'); await saveEditor()
  assert((await evaluate(`(${row('/fixture/chat-0')}).textContent`)).includes('已重新命名'))

  await setOption('项目')
  await setOption('手动排序')
  await evaluate(`(${row('/fixture/chat-3')}).focus()`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', modifiers: 9, windowsVirtualKeyCode: 40 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', modifiers: 9, windowsVirtualKeyCode: 40 })
  await waitFor(`(${preferences}).order.indexOf('/fixture/chat-6')<(${preferences}).order.indexOf('/fixture/chat-3')&&(${preferences}).order.includes('/fixture/chat-3')`)
  assert.equal((await evaluate('window.fixture.state()')).sessions.find(s => s.path === '/fixture/chat-3').cwd, '/workspace/pi-app')
  await setOption('时间线')
  await setOption('创建时间')
  await waitFor(`document.querySelector('[data-session-group="yesterday"]')`)
  assert.equal((await evaluate(date3)).timestamp, fixtures[3].created, 'creation sort displays the created time instead of the modified time')
  await scrollTo(0); await shoot('timeline-light', null)
  await click(button('收起全部分区'))
  assert.deepEqual(await evaluate(sessionIds), [], 'collapse all also hides pinned rows')
  await click(button('展开全部分区'))
  await waitFor(row('/fixture/chat-0'))

  // Delete remains a separate, confirmed SDK/Trash operation from the archive.
  await setOption('项目')
  await click(row(`more:${header}`))
  await waitFor(row('/fixture/chat-6'))
  // A project's delete action uses the same in-menu confirmation; only the
  // label differs, and Cancel restores that original item without deleting.
  const projectDeleteRow = row(header)
  const projectDeleteMenu = `[data-sidebar-resource-menu="${header}"]`
  const projectDeleteItem = `[...document.querySelectorAll('${projectDeleteMenu} button')].find(node=>node.textContent.trim()==='删除项目')`
  await click(`(${projectDeleteRow}).querySelector('button[aria-label$="的操作"]')`)
  await waitFor(`document.querySelector('${projectDeleteMenu}')`)
  await click(`(${projectDeleteItem})`)
  await waitFor(`document.querySelector('${projectDeleteMenu} [data-delete-confirm]')`)
  await click(button('取消', projectDeleteMenu))
  await waitFor(`document.querySelector('${projectDeleteMenu}') && ${projectDeleteItem}`)
  await click(`(${projectDeleteRow}).querySelector('button[aria-label$="的操作"]')`)
  await waitFor(`!document.querySelector('${projectDeleteMenu}')`)
  // Deletion is available on normal rows. Pin this one to verify reference cleanup.
  await menuAction('/fixture/chat-6', '置顶会话')
  await waitFor(`(${preferences}).pinned.includes('/fixture/chat-6')`)
  // The delete action confirms inside the open menu: its row becomes Cancel
  // and Delete, same height and an even split, and Cancel restores it in place.
  const deleteMenu = `[data-sidebar-resource-menu="/fixture/chat-6"]`
  const deleteItem = `[...document.querySelectorAll('${deleteMenu} button')].find(node=>node.textContent.trim()==='删除会话')`
  await evaluate(`(${row('/fixture/chat-6')}).scrollIntoView({block:'center'})`)
  await click(`(${row('/fixture/chat-6')}).querySelector('button[aria-label$="的操作"]')`)
  await waitFor(`document.querySelector('${deleteMenu}')`)
  await pause(250)
  const deleteItemHeight = await evaluate(`(${deleteItem}).getBoundingClientRect().height`)
  await mouseClickAt(`(${deleteItem})`, 0.75)
  await waitFor(`document.querySelector('${deleteMenu} [data-delete-confirm][data-hover="cancel"]')`)
  const cancelPaint = await evaluate(`(()=>{const row=document.querySelector('${deleteMenu} [data-delete-confirm]');const cancel=row.querySelectorAll('button')[1];return {bg:getComputedStyle(cancel).backgroundColor,deleteBg:getComputedStyle(row.querySelectorAll('button')[0]).backgroundColor}})()`)
  await pause(220)
  const cancelPaintSettled = await evaluate(`getComputedStyle(document.querySelectorAll('${deleteMenu} [data-delete-confirm] button')[1]).backgroundColor`)
  assert.equal(cancelPaint.bg, cancelPaintSettled, 'the button under the pointer paints its hover immediately, without a fade')
  assert.equal(cancelPaint.deleteBg, 'rgba(0, 0, 0, 0)', 'only the button under the pointer owns the hover paint')
  const deleteMetrics = await evaluate(`(()=>{const row=document.querySelector('${deleteMenu} [data-delete-confirm]');const buttons=[...row.querySelectorAll('button')];return {height:row.getBoundingClientRect().height,widths:buttons.map(button=>button.getBoundingClientRect().width)}})()`)
  assert(Math.abs(deleteMetrics.height - deleteItemHeight) < 0.5, 'inline delete keeps the menu row height')
  assert.equal(deleteMetrics.widths.length, 2, 'inline delete shows both choices')
  assert(Math.abs(deleteMetrics.widths[0] - deleteMetrics.widths[1]) < 1, 'Cancel and Delete split the row evenly')
  await evaluate(`(${button('取消', deleteMenu)}).click()`)
  await waitFor(`document.querySelector('${deleteMenu}') && ${deleteItem}?.dataset.hover==='item'`)
  const restoredPaint = await evaluate(`getComputedStyle(${deleteItem}).backgroundColor`)
  await pause(220)
  const restoredPaintSettled = await evaluate(`getComputedStyle(${deleteItem}).backgroundColor`)
  assert.equal(restoredPaint, restoredPaintSettled, 'Cancel returns the delete item with its hover painted immediately')
  assert.deepEqual((await evaluate('window.fixture.state()')).deleted, [], 'cancel keeps the session')
  await mouseClickAt(`(${deleteItem})`, 0.25)
  await waitFor(`document.querySelector('${deleteMenu} [data-delete-confirm][data-hover="delete"]')`)
  const deletePaint = await evaluate(`(()=>{const row=document.querySelector('${deleteMenu} [data-delete-confirm]');const buttons=[...row.querySelectorAll('button')];return {bg:getComputedStyle(buttons[0]).backgroundColor,cancelBg:getComputedStyle(buttons[1]).backgroundColor}})()`)
  await pause(220)
  const deletePaintSettled = await evaluate(`getComputedStyle(document.querySelectorAll('${deleteMenu} [data-delete-confirm] button')[0]).backgroundColor`)
  assert.equal(deletePaint.bg, deletePaintSettled, 'the left-hand Delete button paints its hover immediately too')
  assert.equal(deletePaint.cancelBg, 'rgba(0, 0, 0, 0)', 'the right-hand Cancel button stays unlit')
  await click(button('删除', deleteMenu))
  await waitFor(`!${row('/fixture/chat-6')}`)
  assert.deepEqual((await evaluate('window.fixture.state()')).deleted, ['/fixture/chat-6'])
  assert(!(await evaluate(preferences)).pinned.includes('/fixture/chat-6'), 'deletion cleans up pinned references')
  assert.deepEqual((await evaluate(preferences)).archived, restored.archived, 'deletion does not archive the session')

  await menuAction('/fixture/chat-1', '归档会话')
  await menuAction('/fixture/chat-2', '归档会话')
  await openArchive(['/fixture/chat-2', '/fixture/chat-1'])
  const archiveInput = 'input[aria-label="搜索会话标题或项目路径"]'
  await type(archiveInput, '  PIWS  ')
  await waitFor(`${archivePaths}.length===1 && ${archivePaths}[0]==='/fixture/chat-1'`)
  await click(button('按项目筛选', 'body'))
  await click(`[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.trim()==='desktop')`)
  await waitFor(`${archivePaths}.length===0 && document.body.innerText.includes('没有匹配的会话')`)
  await type(archiveInput, '工具面板')
  await waitFor(`${archivePaths}.length===1 && ${archivePaths}[0]==='/fixture/chat-2'`)
  await type(archiveInput, '')
  const deleteArchived = button('删除会话', '[data-archived-session="/fixture/chat-2"]')
  await click(deleteArchived)
  const archiveConfirmation = `[...document.querySelectorAll('h2')].find(node=>node.textContent.trim()==='删除会话？')`
  await waitFor(archiveConfirmation)
  await click(button('取消', 'body'))
  assert.deepEqual((await evaluate('window.fixture.state()')).deleted, ['/fixture/chat-6'])
  await waitFor(`!(${archiveConfirmation})`)
  await click(deleteArchived)
  await waitFor(archiveConfirmation)
  await click(button('删除', 'body'))
  await waitFor(`${archivePaths}.length===1 && ${archivePaths}[0]==='/fixture/chat-1'`)
  assert.deepEqual((await evaluate('window.fixture.state()')).deleted, ['/fixture/chat-6', '/fixture/chat-2'])
  assert.deepEqual((await evaluate(preferences)).archived, ['/fixture/chat-1'])
  await click(button('取消归档', '[data-archived-session="/fixture/chat-1"]'))
  await click(button('返回对话', 'body'))
  await waitFor(row('/fixture/chat-1'))
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 100 })
  await setOption('分组')
  const sessionsBeforeRemove = (await evaluate('window.fixture.state()')).sessions.length
  await menuAction(groupId, '移除分组')
  await click(button('移除分组', 'body'))
  await waitFor(`!${row(groupId)}`)
  assert.equal((await evaluate('window.fixture.state()')).sessions.length, sessionsBeforeRemove, 'removing a group never deletes its sessions')

  // Completion unread marks use the production event bridge and Workspace.
  // Visiting during a run does not acknowledge a response that arrives later.
  await setOption('项目')
  await evaluate(`(${button('清除筛选')})?.click()`)
  await waitFor(row('/fixture/chat-0'))
  await click(row('/fixture/chat-0'))
  await click(row('/fixture/chat-3'))
  await click(row('/fixture/chat-0'))
  await waitFor(`(${preferences}).unread.length===0`)
  const emit = async (type, sessionPath = '/fixture/chat-3', flags = {}) => {
    await evaluate(`window.fixture.emit(${JSON.stringify({ type, sessionPath, ...flags })})`)
    await pause(100)
  }
  const unreadDot = (id) => `(${row(id)})?.querySelector('[data-session-unread]')`
  await emit('agent_settled', '/fixture/chat-0')
  assert.equal(await evaluate(`Boolean(${unreadDot('/fixture/chat-0')})`), false, 'a completion being viewed in the focused window stays read')
  await emit('agent_start')
  await waitFor(`(${row('/fixture/chat-3')})?.querySelector('[role="status"]')`)
  await click(row('/fixture/chat-3'))
  await click(row('/fixture/chat-0'))
  await emit('agent_end')
  assert.equal(await evaluate(`(${preferences}).unread.length`), 0, 'agent_end does not mark an intermediate response unread')
  await emit('agent_settled', '/fixture/chat-3', { continuing: true })
  assert.equal(await evaluate(`(${preferences}).unread.length`), 0, 'a continuing run does not mark its intermediate settlement unread')
  assert(await evaluate(`Boolean((${row('/fixture/chat-3')})?.querySelector('[role="status"]'))`), 'a continuing background run keeps its spinner')
  await emit('agent_settled', '/fixture/chat-3', { userAborted: true })
  await emit('agent_settled', '/fixture/chat-9', { subagentChild: true })
  assert.equal(await evaluate(`(${preferences}).unread.length`), 0, 'stopped runs and child turns do not create conversation unread marks')
  await emit('agent_start')
  await emit('agent_settled')
  await waitFor(unreadDot('/fixture/chat-3'))
  await waitForDockBadge('1')
  assert.equal(await evaluate(`Boolean((${row('/fixture/chat-3')})?.querySelector('[role="status"]'))`), false, 'settlement replaces the background running indication with an unread dot')
  assert(await evaluate(gutterMark('/fixture/chat-3', '[data-session-unread]')), 'the settled unread mark remains in the leading gutter')
  await emit('agent_settled')
  assert.deepEqual(await evaluate(`(${preferences}).unread`), ['/fixture/chat-3'], 'repeated completion delivery retains a single unread mark')
  await waitForDockBadge('1')
  const dotColor = `(()=>{const dot=${unreadDot('/fixture/chat-3')};const probe=document.createElement('span');probe.style.backgroundColor='var(--action-fill)';document.body.append(probe);const fill=getComputedStyle(probe).backgroundColor;probe.remove();return{color:getComputedStyle(dot).backgroundColor,fill}})()`
  const firstAccent = await evaluate(dotColor)
  assert.equal(firstAccent.color, firstAccent.fill, 'the unread dot uses the active theme accent')
  await shoot('unread-completed-light', null)
  await evaluate(`localStorage.setItem('pi-app:accent','emerald')`)
  if (process.platform === 'darwin') {
    await evaluate('window.pi.setDockUnreadCount({ count: 0 })')
    await waitForDockBadge('')
  }
  await send('Page.reload')
  await waitFor(unreadDot('/fixture/chat-3'))
  await waitForDockBadge('1')
  const changedAccent = await evaluate(dotColor)
  assert.equal(changedAccent.color, changedAccent.fill, 'the persisted unread dot follows an accent change')
  assert.notEqual(changedAccent.color, firstAccent.color)
  assert.deepEqual(await evaluate(`(${preferences}).unread`), ['/fixture/chat-3'], 'an unseen completion survives renderer reload')
  await shoot('unread-completed-emerald', null)
  await click(row('/fixture/chat-0'))
  assert(await evaluate(`Boolean(${unreadDot('/fixture/chat-3')})`), 'opening another conversation preserves the unread completion')
  await click(row('/fixture/chat-3'))
  await waitFor(`!(${unreadDot('/fixture/chat-3')})&&(${preferences}).unread.length===0`)
  await waitForDockBadge('')

  // The selected conversation is unseen while its window is unfocused, or
  // while Settings covers it. Focus alone cannot acknowledge a covered chat.
  if (process.platform === 'darwin') await switchFocus(true)
  await emit('agent_start')
  await switchFocus(false)
  await emit('agent_settled')
  await waitFor(unreadDot('/fixture/chat-3'))
  await waitForDockBadge('1')
  await switchFocus(true)
  await waitFor(`document.hasFocus()&&!(${unreadDot('/fixture/chat-3')})&&(${preferences}).unread.length===0`)
  await waitForDockBadge('')
  await click(button('设置', 'body'))
  await waitFor(button('返回对话', 'body'))
  await emit('agent_start')
  await emit('agent_settled')
  await waitFor(`(${preferences}).unread.includes('/fixture/chat-3')`)
  await switchFocus(false)
  await switchFocus(true)
  assert(await evaluate(`(${preferences}).unread.includes('/fixture/chat-3')`), 'regaining focus keeps an unread mark while Settings covers the conversation')
  await click(button('返回对话', 'body'))
  await waitFor(`(${preferences}).unread.length===0&&!(${unreadDot('/fixture/chat-3')})`)
  await waitFor(`!document.querySelector('button[aria-label="返回对话"]')`)

  // Check the same component in a second theme and locale.
  await evaluate(`localStorage.setItem('pi-app:locale','zh-TW');localStorage.setItem('theme','dark')`)
  await send('Page.reload')
  await waitFor(`document.documentElement?.lang==='zh-TW'&&document.querySelector('.session-sidebar')`)
  await click(button('會話檢視選項'))
  assert(await evaluate(`document.querySelector('.session-sidebar button:is([aria-label="展開全部區段"],[aria-label="收合全部區段"]) svg')?.dataset.iconFamily===${JSON.stringify(interfaceIconFamily())}`), 'section toggle glyph follows the active interface family')
  await shoot('options-dark-squircle', null)
  await click(button('會話檢視選項'))
  await scrollTo(0); await shoot('groups-dark-squircle', null)
  await evaluate(`window.fixture.resize(920,640)`)
  await pause(250)
  assert(await evaluate(`(()=>{const sidebar=document.querySelector('.session-sidebar');return [...sidebar.querySelectorAll('button:not([data-resource-id] button)')].every(node=>node.getBoundingClientRect().right<=sidebar.getBoundingClientRect().right+1)})()`), 'toolbar controls stay within the sidebar at a smaller window size')
  await shoot('smaller-window', null)

  // Hold real delete IPCs open, not the pointer or renderer. The old listings
  // are still readable and the reply will describe an earlier selection.
  await evaluate(`window.fixture.resize(1100,700)`)
  await evaluate(`localStorage.setItem('pi-app:locale','zh-CN');window.fixture.delayDeletes()`)
  await send('Page.reload')
  await waitFor(`document.documentElement?.lang==='zh-CN' && ${row('/fixture/chat-4')}`)
  const transcript = path => `[...document.querySelectorAll('[data-user-bubble-body]')].some(node=>node.innerText.trim()===${JSON.stringify('Transcript ' + path)})`
  const viewing = path => `${row(path)}?.getAttribute('aria-selected')==='true' && ${transcript(path)}`
  const visit = async path => {
    await click(row(path))
    await waitFor(`(${viewing(path)}) && (await window.fixture.state()).opened.at(-1)===${JSON.stringify(path)}`)
  }
  const checkPendingDelete = async (id, current, next) => {
    const folder = id.startsWith('folder:')
    const target = folder ? id.slice('folder:'.length) : id
    const removed = folder ? fixtures.filter(s => s.cwd === target).map(s => s.path) : [id]
    const hidden = (folder ? [id, ...removed] : removed).map(path => `!${row(path)}`).join(' && ')
    const moving = removed.includes(current)
    if (folder) assert((await visibleRoots(removed)).length > 1, 'the selected project also has unselected rows')
    await menuAction(id, folder ? '删除项目' : '删除会话')
    await click(button('删除', `[data-sidebar-resource-menu="${id}"]`))
    await waitFor(`(await window.fixture.state()).pendingDelete===${JSON.stringify(target)}`)
    await waitFor(`(${hidden}) && (${moving ? `!${transcript(current)}` : viewing(current)})`)
    await visit(next)

    // Observe a completed list refresh on each side of the gate. While the
    // gate is closed that refresh still includes the rows being deleted.
    for (const phase of ['pending', 'finished']) {
      if (phase === 'finished') await evaluate('window.fixture.releaseDelete()')
      const label = `${phase} ${next}`
      await evaluate(`window.pi.renameSession(${JSON.stringify(next)},${JSON.stringify(label)})`)
      await emit('session_info_changed', next)
      await waitFor(`${titleLabel(next)}.textContent.trim()===${JSON.stringify(label)}`)
      assert(await evaluate(hidden), `${id} remains absent during the ${phase} refresh`)
      assert(await evaluate(viewing(next)), `${id} cleanup leaves the newly opened ${next} selected and visible (${phase})`)
    }
  }
  await visit('/fixture/chat-4')
  await menuAction('/fixture/chat-7', '删除会话')
  await click(button('删除', '[data-sidebar-resource-menu="/fixture/chat-7"]'))
  await waitFor(`!${row('/fixture/chat-7')} && (await window.fixture.state()).pendingDelete==='/fixture/chat-7'`)
  await evaluate('window.fixture.releaseDelete(true)')
  await waitFor(`${row('/fixture/chat-7')} && (${viewing('/fixture/chat-4')}) && document.body.innerText.includes('无法删除会话')`)
  await checkPendingDelete('/fixture/chat-7', '/fixture/chat-4', '/fixture/chat-5')
  await checkPendingDelete('/fixture/chat-5', '/fixture/chat-5', '/fixture/chat-10')
  await checkPendingDelete('folder:/workspace/piws', '/fixture/chat-10', '/fixture/chat-8')

  assert.deepEqual(exceptions, [], 'no renderer exceptions: ' + JSON.stringify(exceptions.map((entry) => entry.exception?.description ?? entry)))
  console.log('check-sidebar-list: all assertions passed')
} finally {
  try { ws?.close() } catch { /* already closed */ }
  for (const fixture of [focusPeer, child]) {
    if (fixture && fixture.exitCode === null) {
      fixture.kill('SIGTERM')
      await new Promise((resolve) => { fixture.once('exit', resolve); setTimeout(resolve, 3000) })
    }
  }
  await rm(temporary, { recursive: true, force: true })
}
