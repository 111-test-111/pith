/** Built renderer + native window chrome, synthetic sessions and isolated storage.
 * Run after build. PI_WINDOW_SCREENSHOT_DIR retains the visual checks. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import electron from 'electron'
import { checkWorkspacePanels } from './lib/check-workspace-panels.mjs'
import { checkSessionPanel } from './lib/check-session-panel.mjs'
import { CHAT_MIN, RIGHT_PANEL_MIN } from '../src/shared/workspace-layout.ts'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-window-'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
let child, ws
try {
  const preload = join(temporary, 'preload.mjs')
  await writeFile(preload, `import ${JSON.stringify(pathToFileURL(join(repo, 'out/preload/index.mjs')).href)};
import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('fixture',{window:()=>ipcRenderer.invoke('fixture:window'),alpha:rect=>ipcRenderer.invoke('fixture:alpha',rect),resize:(width,height,edge)=>ipcRenderer.invoke('fixture:resize',width,height,edge),probeResize:width=>ipcRenderer.invoke('fixture:probeResize',width),fullscreen:value=>ipcRenderer.invoke('fixture:fullscreen',value),scenario:value=>ipcRenderer.invoke('fixture:scenario',value),event:event=>ipcRenderer.invoke('fixture:event',event),startupChoices:()=>ipcRenderer.invoke('fixture:startupChoices'),reloads:()=>ipcRenderer.invoke('fixture:reloads'),compacts:()=>ipcRenderer.invoke('fixture:compacts'),opens:()=>ipcRenderer.invoke('fixture:opens'),log:()=>ipcRenderer.invoke('fixture:log')});`)
  const main = join(temporary, 'main.cjs')
  await build({ stdin: { contents: `
import {app,BrowserWindow,ipcMain,nativeTheme} from 'electron';
import {WINDOW_MIN_WIDTH} from ${JSON.stringify(join(repo, 'src/shared/workspace-layout.ts'))};
import {windowChromeOptions,setWindowTheme,installWindowAppearanceWiring,installWindowResizeWiring} from ${JSON.stringify(join(repo, 'src/main/window-chrome.ts'))};
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{
 let scenario='project';
 let running=false;
 let compactionQueue={queued:false,revision:0};
 let queue={steering:[],followUp:[]};
 let startupChoice='resume';
 const startupChoices=[];
 const reloads=[];
 const compacts=[];
 const opens=[];
 const model={providerId:'deepseek',providerName:'DeepSeek',id:'fixture',name:'DeepSeek V4.1 Flash',reasoning:true,input:['text'],contextWindow:128000,maxTokens:8192,available:true,costInputPerM:0,costOutputPerM:0};
 const labels=['统一窗口标题栏与页面布局','梳理项目结构与入口','实现一个新的工具面板','检查最近的界面改动'];
 const sessions=labels.map((label,i)=>({id:'chat-'+i,path:'/fixture/chat-'+i,cwd:'/workspace/pi-app',projectless:false,label,created:new Date().toISOString(),modified:new Date().toISOString(),messageCount:2}));
 const longMessages=Array.from({length:4},(_,index)=>[
  {role:'user',content:'Please review layout step '+(index+1)+'.',timestamp:2*index+1},
  {role:'assistant',content:[{type:'text',text:'The window controls and workspace share one title row.\\n\\n'.repeat(8)}],timestamp:2*index+2,stopReason:'stop'}
 ]).flat();
 const panelSession={
  messages:[
   {role:'user',timestamp:1,content:'检查窗口布局，确认窄窗口下输入框和侧边栏都能正常使用。'},
   {role:'assistant',timestamp:2,stopReason:'stop',content:[{type:'text',text:'已检查顶栏和侧边栏的布局。接下来会在几种窗口宽度下测试输入框，并核对键盘操作。'}]}
  ],
  todos:{toolCallId:'list',items:[{id:'one',status:'completed',content:'检查顶栏布局'},{id:'two',status:'in_progress',content:'验证窄窗口下的输入框'},{id:'three',status:'pending',content:'核对键盘操作'}]},
  subagents:[{sessionId:'child',runId:'run-1',sessionPath:'/fixture/child',parentToolCallId:'agent',profile:'reviewer',description:'检查侧边栏的键盘导航',status:'running',createdAt:new Date(Date.now()-65000).toISOString(),seq:1}],
  askUserRecords:[{toolCallId:'scope',at:Date.now()-185000,status:'answered',questions:[{question:'需要覆盖哪些平台？',options:[{label:'macOS'}]}],answers:[{question:'需要覆盖哪些平台？',selected:['macOS']}]}]
 };
 const job={logPath:'/fixture/job.log',sessionId:'fixture',sessionPath:'/fixture/chat-0',id:'job',toolCallId:'cmd',command:'npm run typecheck',status:'running',background:true,revision:1,startedAt:Date.now()-17000,outputChars:0};
 const finished={...job,id:'last',logPath:'/fixture/last.log',status:'succeeded',exitCode:0,command:'npm run build',startedAt:Date.now()-143000,endedAt:Date.now()-130000};
 const failed={...finished,id:'lint',logPath:'/fixture/lint.log',status:'failed',exitCode:1,command:'npm run lint',endedAt:Date.now()-180000,startedAt:Date.now()-195000};
 const snapshot=(cwd='/workspace/pi-app')=>({sessionId:'fixture',sessionPath:'/fixture/chat-0',cwd,projectless:scenario==='projectless',messages:scenario==='long'?longMessages:[],model,thinkingLevel:'high',availableThinkingLevels:['off','high'],isStreaming:running,queue,compactionQueue,...(scenario==='panel'?panelSession:{})});
 ipcMain.handle('app:info',()=>({cwd:'/workspace/pi-app',folders:['/workspace/pi-app','/workspace/piws'],version:'fixture',contextFiles:true,bashMaxWaitMs:10000,startup:startupChoice}));
 ipcMain.handle('app:setStartup',(_,mode)=>{startupChoices.push(mode);startupChoice=mode;return mode});
 ipcMain.handle('pi:init',()=>snapshot(scenario==='projectless'?'/internal/private-workspace':'/workspace/pi-app'));
 ipcMain.handle('pi:newSession',(_,cwd)=>{scenario=cwd?'project':'projectless';return snapshot(cwd??'/internal/private-workspace')});
 ipcMain.handle('pi:listSessions',()=>scenario==='long'?[{...sessions[0],label:'A very long session title / 很长的会话标题 '.repeat(12)},...sessions.slice(1)]:sessions);
 ipcMain.handle('pi:openSession',(_,path)=>{opens.push(path);return {...snapshot(),sessionPath:path}});ipcMain.handle('pi:models',()=>[model]);ipcMain.handle('bash:list',(_,path)=>scenario==='panel'&&path===job.sessionPath?[failed,finished,job]:[]);ipcMain.handle('pi:providers',()=>[]);
 let openedLog=null;
 ipcMain.handle('shell:openPath',(_,path)=>{openedLog=path;return ''});
 ipcMain.handle('fixture:log',()=>openedLog);
 ipcMain.handle('git:summary',async(_,request)=>{
  if(scenario!=='panel'||request.cwd!=='/workspace/pi-app')return {ok:false,code:'not-repository'};
  await new Promise(resolve=>setTimeout(resolve,250));
  return {ok:true,value:{branch:'main',head:'7d9848',linked:false,count:5,added:128,removed:36,excluded:0}};
 });
 const changes=[['Workspace.tsx',42,12],['ChatView.tsx',21,5],['SessionPanel.tsx',48,9],['styles.css',10,8],['README.md',7,2]]
  .map(([path,added,removed])=>({path,index:'.',worktree:'M',worktreeStats:{added,removed,binary:false}}));
 ipcMain.handle('git:status',()=>({ok:true,value:{branch:'main',head:'7d9848',root:'/workspace/pi-app',files:changes,remotes:[],revision:'v1'}}));
 ipcMain.handle('git:branches',()=>({ok:true,value:[]}));
 ipcMain.handle('git:history',()=>({ok:true,value:{commits:[],head:'7d9848',next:null}}));
 ipcMain.handle('goal:action',()=>({ok:false,code:'stale'}));
 ipcMain.handle('bash:output',(_,request)=>{
  const task=[job,finished,failed].find(task=>task.id===request.taskId&&task.sessionPath===request.sessionPath);
  if(!task)throw Error('unknown task');
  const output={job:'Checking application types',last:'Build completed successfully',lint:'Lint failed'}[task.id];
  return {task,output:output.slice(request.cursor??0),cursor:output.length,truncated:false};
 });
 ipcMain.handle('bash:stop',(_,request)=>{
  if(request.sessionPath!==job.sessionPath || request.taskId!==job.id) throw Error('wrong job');
  Object.assign(job,{status:'cancelled',endedAt:Date.now(),revision:2});
  w.webContents.send('pi:bash-task',job);
  return job;
 });
 ipcMain.handle('scheduled:snapshot',()=>({tasks:[],runs:[],serverTime:new Date().toISOString(),defaultPermissionMode:'workspace-write',dedicatedRoot:'/fixture/scheduled',unreadCount:0}));
 ipcMain.handle('rewind:list',()=>({value:{checkpoints:[],operations:[],pending:[],enabled:true,busy:false,bytes:0}}));
 ipcMain.handle('pi:reload',(_,sessionPath)=>{reloads.push(sessionPath);return snapshot()});
 ipcMain.handle('pi:compact',(_,sessionPath)=>{
  compacts.push(sessionPath);
  if(scenario==='compact-small') throw new Error('Nothing to compact (session too small)');
  if(running&&!compactionQueue.queued){
   compactionQueue={queued:true,revision:compactionQueue.revision+1};
   w.webContents.send('pi:event',{type:'compaction_queue_update',sessionPath,sessionId:'fixture',compactionQueue});
  }
  return snapshot();
 });
 ipcMain.handle('files:listRecent',()=>[]);
 ipcMain.handle('pi:searchSessions',()=>({sessions:[],groups:[],total:0,hasMore:false}));
 const w=new BrowserWindow({...windowChromeOptions(),width:1320,height:880,minWidth:WINDOW_MIN_WIDTH,minHeight:560,title:'Pith · Layout check',webPreferences:{preload:${JSON.stringify(preload)},contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
 installWindowAppearanceWiring(w);installWindowResizeWiring(w);
 ipcMain.on('window:setTheme',(event,theme)=>setWindowTheme(BrowserWindow.fromWebContents(event.sender),theme));
 ipcMain.handle('fixture:window',()=>({bounds:w.getBounds(),content:w.getContentBounds(),minimum:w.getMinimumSize()[0],buttons:process.platform==='darwin'?w.getWindowButtonPosition():null,fullscreen:w.isFullScreen(),shadow:w.hasShadow(),dark:nativeTheme.shouldUseDarkColors,theme:nativeTheme.themeSource}));
 ipcMain.handle('fixture:alpha',async(_,rect)=>{
  const image=await w.webContents.capturePage(rect);
  const bytes=image.toBitmap();
  let min=255,max=0;
  for(let i=3;i<bytes.length;i+=4){min=Math.min(min,bytes[i]);max=Math.max(max,bytes[i])}
  const pixels=bytes.length/4;
  const sample=Array.from({length:Math.min(3,pixels)},(_,i)=>bytes.readUInt32LE(i*4));
  return{min,max,pixels,sample};
 });
 ipcMain.handle('fixture:resize',(_,width,height,edge)=>{
   const before=w.getBounds();
   w.setBounds({width,height,...(edge==='left'?{x:before.x+before.width-width}:{})});
 });
 ipcMain.handle('fixture:probeResize',(_,width)=>{
   let held=false;
   const bounds=w.getBounds();
   w.emit('will-resize',{preventDefault:()=>{held=true}}, {...bounds,width:width+bounds.width-w.getContentBounds().width}, {edge:'right'});
   return held;
 });
 ipcMain.handle('fixture:fullscreen',(_,value)=>w.setFullScreen(value));
 ipcMain.handle('fixture:scenario',(_,value)=>{scenario=value});
 ipcMain.handle('fixture:event',(_,event)=>{
  if(event.type==='agent_start') running=true;
  if(event.type==='agent_settled') running=false;
  if(event.type==='compaction_queue_update') compactionQueue=event.compactionQueue;
  if(event.type==='queue_update') queue={steering:event.steering,followUp:event.followUp};
  w.webContents.send('pi:event',event);
 });
 ipcMain.handle('fixture:startupChoices',()=>startupChoices);
 ipcMain.handle('fixture:reloads',()=>reloads);
 ipcMain.handle('fixture:compacts',()=>compacts);
 ipcMain.handle('fixture:opens',()=>opens);
 w.loadFile(${JSON.stringify(join(repo, 'out/renderer/index.html'))});
});app.on('window-all-closed',()=>app.quit());`, resolveDir: repo, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', outfile: main })
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  let output = ''
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(output)), 15000)
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited: ' + code)) })
    child.stderr.on('data', chunk => {
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) { clearTimeout(timer); resolve('http://127.0.0.1:' + match[1]) }
    })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find(p => p.type === 'page')
    if (!page) await pause(50)
  }
  assert(page)
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), exceptions = []
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data)
    if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) }
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, msg => msg.error ? reject(msg.error) : resolve(msg.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const waitFor = async expression => {
    for (let i = 0; i < 150; i++) { if (await evaluate(`(async()=>Boolean(await (${expression})))()`)) return; await pause(100) }
    throw new Error('Timed out: ' + expression + '\n' + JSON.stringify(exceptions) + '\n' + output.slice(-2000))
  }
  const ready = () => waitFor(`document.querySelector('[data-prompt-editor]') && document.querySelector('[data-slot="sidebar-trigger"]')`)
  const centerOf = selector => evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  const hover = async selector => send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await centerOf(selector) })
  const press = async selector => {
    const point = await centerOf(selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const click = async selector => {
    await press(selector)
    await pause(400)
  }
  const screenshot = async name => {
    if (!process.env.PI_WINDOW_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_WINDOW_SCREENSHOT_DIR, { recursive: true })
    await writeFile(join(process.env.PI_WINDOW_SCREENSHOT_DIR, name + '.png'), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'))
  }
  const reload = async () => {
    await send('Page.reload'); await pause(300); await ready()
    // An occluded native window can expose DOM before Viz has a backing frame.
    // Commit that frame before sampling WebContents alpha through main.
    await send('Page.captureScreenshot')
  }
  const navigation = '.workspace-navigation'
  const scheduledButton = `${navigation} button[aria-label="定时任务"]`
  const settingsButton = `${navigation} button[aria-label="设置"]`
  const activeDestination = () => evaluate(`document.querySelector('${navigation} [aria-current="page"]')?.getAttribute('aria-label')`)
  const sidebarTrigger = '[data-slot="sidebar-trigger"]'
  const railToggle = 'button[aria-label="切换侧边栏"][aria-pressed],button[aria-label="Toggle sidebar"][aria-pressed]'
  // CDP dispatches directly to the renderer, bypassing Electron's native
  // drag filter. Check the last app region covering each button as well.
  const checkToggleHits = async () => {
    for (const selector of [sidebarTrigger, railToggle]) {
      const reachable = await evaluate(`(() => {
        const button = document.querySelector('${selector}')
        const r = button.getBoundingClientRect()
        const x = r.left + r.width / 2, y = r.top + r.height / 2
        const region = [...document.querySelectorAll('.window-titlebar, button')].findLast(el => {
          const box = el.getBoundingClientRect()
          return x >= box.left && x < box.right && y >= box.top && y < box.bottom &&
            el.checkVisibility({visibilityProperty: true}) && getComputedStyle(el).webkitAppRegion !== 'none'
        })
        return button.contains(document.elementFromPoint(x, y)) && region === button && getComputedStyle(button).webkitAppRegion === 'no-drag'
      })()`)
      assert.ok(reachable, selector + ' receives input above the native drag regions')
    }
  }
  await send('Runtime.enable')
  await ready()
  await evaluate(`localStorage.setItem('pi-app:locale','zh-CN');localStorage.setItem('theme','dark')`)
  await reload()
  const native = await evaluate('fixture.window()')
  assert.equal(native.content.height, native.bounds.height, 'native title bar consumes no extra height')
  if (process.platform === 'darwin') assert.deepEqual(native.buttons, { x: 16, y: 19 })
  assert.equal(native.dark, true, 'native controls follow the chosen app theme')
  if (process.platform === 'darwin') assert.equal(native.shadow, true, 'the OS supplies the window shadow')
  assert.equal(await evaluate(`document.querySelector('[data-window-titlebar]').getBoundingClientRect().height`), 52)
  const triggerPoint = await centerOf(sidebarTrigger)
  assert.equal(triggerPoint.y, 26, 'the session toggle lines up with the native controls')
  assert.ok(triggerPoint.x >= (process.platform === 'darwin' ? 92 : 12) + 16)
  assert.equal(await evaluate(`document.querySelector('[data-slot="sidebar-content"]').getBoundingClientRect().top`), 0, 'the session surface extends behind the native buttons')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'drag')
  await checkToggleHits()
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), true)
  assert.equal(await activeDestination(), undefined, 'the workspace opens at Home')
  assert.equal(await evaluate(`document.querySelectorAll('button[aria-label="设置"], button[aria-label="定时任务"]').length`), 2, 'destination controls each have one entry point')
  // Capture the composited alpha, including all ancestors and the native backing.
  const regionAlpha = (selector, bottomInset = 24) => evaluate(`(()=>{
    const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return fixture.alpha({x:Math.floor(r.right-24),y:Math.floor(r.bottom-${bottomInset}),width:8,height:8});
  })()`)
  const assertPlainTitlebar = async () => {
    const matchesConversation = await evaluate(`(()=>{
      const header=[...document.querySelectorAll('[data-window-titlebar]')].find(el=>getComputedStyle(el).visibility==='visible'&&el.getBoundingClientRect().height>0);
      const title=getComputedStyle(header);
      const probe=document.createElement('div');document.body.append(probe);
      probe.style.backgroundColor=window.pi.platform==='win32'?'var(--surface-sidebar)':'var(--surface-base)';
      const expected=getComputedStyle(probe).backgroundColor;probe.remove();
      return title.backgroundColor===expected && title.backgroundImage==='none';
    })()`)
    assert.ok(matchesConversation, 'the visible title row matches the platform caption background')
    // Sample empty strips across the full width, below the controls and above
    // the bottom border. Pick the visible page title when the workspace is covered.
    for (const position of [0.125, 0.5, 0.875]) {
      const title = await evaluate(`(()=>{
        const header=[...document.querySelectorAll('[data-window-titlebar]')].find(el=>getComputedStyle(el).visibility==='visible'&&el.getBoundingClientRect().height>0);
        const r=header.getBoundingClientRect();
        return fixture.alpha({x:Math.floor(r.left+r.width*${position}),y:Math.floor(r.bottom-4),width:8,height:2});
      })()`)
      assert.ok(title.pixels > 0, 'the title-row capture contains pixels')
      assert.equal(title.min, 255, 'the entire title row is opaque')
    }
  }
  const assertWorkspaceTint = async enabled => {
    const sidebar = await regionAlpha('[data-slot="sidebar"]')
    const nav = await regionAlpha(navigation, 80)
    assert.ok(sidebar.pixels > 0, 'the sidebar capture contains pixels')
    const { gradient, opaque, reduced } = await evaluate(`(()=>{
      const css=getComputedStyle(document.querySelector('[data-slot="sidebar-content"]'));
      const ctx=document.createElement('canvas').getContext('2d');ctx.fillStyle=css.backgroundColor;ctx.fillRect(0,0,1,1);
      return {gradient:css.backgroundImage!=='none',opaque:ctx.getImageData(0,0,1,1).data[3]===255,
        reduced:matchMedia('(prefers-reduced-transparency: reduce)').matches};
    })()`)
    const nativeMaterial = process.platform === 'darwin' && enabled !== false
    assert.equal(opaque, !nativeMaterial, 'only docked macOS material admits vibrancy')
    if (!nativeMaterial) {
      assert.equal(sidebar.min, 255, 'the sidebar has a solid base')
      assert.equal(nav.min, 255, 'navigation has the same solid base')
    }
    assert.equal(gradient, nativeMaterial ? !reduced : enabled === true, 'the sidebar respects material and tint preferences')
    assert.equal((await regionAlpha('main')).min, 255, 'the conversation keeps its opaque background')
    await assertPlainTitlebar()
  }
  await assertWorkspaceTint()
  // One chrome canvas: every title-row control draws the same 16px compact
  // glyph the sessions sidebar's own controls draw (AGENTS.md · workspace).
  const chromeGlyphs = await evaluate(`(()=>{const sizes=sel=>Array.from(document.querySelectorAll(sel)).map(svg=>[svg.dataset.appIcon,svg.getBoundingClientRect().width,svg.getBoundingClientRect().height]);return{titleRow:sizes(':is([data-window-titlebar], .workspace-sidebar-toggles) button svg[data-app-icon]'),sidebar:sizes('[data-slot="sidebar"] .session-sidebar > div:first-child button svg[data-app-icon]')}})()`)
  assert.ok(chromeGlyphs.sidebar.length >= 2 && chromeGlyphs.sidebar.every(([, width, height]) => width === 16 && height === 16), 'the sessions sidebar draws the compact 16px canvas: ' + JSON.stringify(chromeGlyphs))
  assert.ok(chromeGlyphs.titleRow.length >= 4, 'the title row renders its control glyphs: ' + JSON.stringify(chromeGlyphs))
  assert.ok(chromeGlyphs.titleRow.every(([, width, height]) => width === 16 && height === 16), 'every title-row control glyph matches the sidebar canvas: ' + JSON.stringify(chromeGlyphs))
  assert.ok(!chromeGlyphs.titleRow.some(([name]) => ['Sun', 'Moon', 'Monitor'].includes(name)), 'the title row leaves theme selection to Appearance settings')
  await screenshot('dark-home')
  await checkSessionPanel({ evaluate, send, waitFor, click, hover, pause, screenshot, reload, sidebarTrigger, railToggle })
  // The row's pocket for later actions: it rests collapsed and keeps nothing
  // tabbable, unfolds to the LEFT of the chevron that leads the right-hand
  // action group, leaves the controls beside it in place, and a pick reaches
  // main and closes it again.
  const pocket = () => evaluate(`(() => {
    const menu = document.querySelector('[data-titlebar-overflow]')
    const more = menu.querySelector('[data-titlebar-more]')
    const reload = menu.querySelector('[data-titlebar-action="reload"]')
    const compact = menu.querySelector('[data-titlebar-action="compact"]')
    const pin = document.querySelector('[data-titlebar-action="always-on-top"]')
    return {
      state: menu.dataset.titlebarOverflow,
      actions: menu.querySelectorAll('[data-titlebar-action]').length,
      expanded: more.getAttribute('aria-expanded'),
      chevron: more.getBoundingClientRect().toJSON(),
      neighbour: pin.getBoundingClientRect().toJSON(),
      action: reload?.getBoundingClientRect().toJSON(),
      compact: compact?.getBoundingClientRect().toJSON(),
      compactGlyph: compact?.querySelector('svg[data-app-icon]').dataset.appIcon
    }
  })()`)
  const fullAction = '[data-titlebar-action="sidebar-fullscreen"]'
  assert.equal(await evaluate(`document.querySelector('${fullAction}') === null`), true, 'a closed rail has no fullscreen control')
  const resting = await pocket()
  assert.equal(resting.state, 'closed')
  assert.equal(resting.actions, 0, 'a collapsed pocket keeps no tabbable button')
  assert.equal(resting.expanded, 'false')
  assert.ok(resting.chevron.left < resting.neighbour.left, 'the chevron leads the right-hand action group')
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="reload"]')`)
  const unfolded = await pocket()
  assert.equal(unfolded.state, 'open')
  assert.equal(unfolded.expanded, 'true')
  assert.deepEqual(
    await evaluate(`[...document.querySelectorAll('[data-titlebar-overflow] [data-titlebar-action]')].map(button => button.dataset.titlebarAction)`),
    ['compact', 'reload', 'rewind'],
    'all later actions are in the pocket'
  )
  assert.equal(await evaluate(`document.querySelector('[data-titlebar-overflow] [data-titlebar-action="rewind"] svg')?.dataset.appIcon`), 'Rewind', 'the healthy checkpoint entry uses its dedicated glyph')
  assert.equal(unfolded.action.width, 32, 'the revealed button keeps its full size')
  assert.equal(unfolded.compact.width, 32)
  assert.ok(unfolded.compact.right <= unfolded.action.left, 'the pocket lays its actions out in order')
  assert.ok(Math.abs(unfolded.action.right - unfolded.compact.left - 68) < 0.5, 'two 32px buttons and their 4px gaps, nothing squeezed')
  assert.ok(unfolded.action.right <= unfolded.chevron.left + 1, 'the pocket unfolds to the left of the chevron')
  // Sub-pixel: Motion measures the pocket's `auto` width, so the row settles a
  // fraction of a pixel from where it rested.
  assert.ok(Math.abs(unfolded.chevron.left - resting.chevron.left) < 0.5, 'the chevron holds its place while the pocket opens')
  assert.equal(unfolded.neighbour.left, resting.neighbour.left, 'the controls beside the chevron never move')
  assert.ok(unfolded.chevron.right <= await evaluate('innerWidth'), 'the whole pocket stays inside the row')
  await screenshot('dark-titlebar-pocket')
  await click('[data-titlebar-action="reload"]')
  assert.deepEqual(await evaluate('fixture.reloads()'), ['/fixture/chat-0'])
  assert.equal((await pocket()).actions, 0, 'picking an action closes the pocket')
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="compact"]')`)
  await click('[data-titlebar-action="compact"]')
  assert.deepEqual(await evaluate('fixture.compacts()'), ['/fixture/chat-0'])
  assert.equal((await pocket()).actions, 0, 'the second action closes it too')
  await evaluate(`fixture.event({type:'agent_start',sessionPath:'/fixture/chat-0'})`)
  await pause(50)
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="compact"]')`)
  await click('[data-titlebar-action="compact"]')
  await waitFor(`document.querySelector('[data-queue-compaction]')?.textContent.includes('等待压缩上下文')`)
  assert.deepEqual(await evaluate('fixture.compacts()'), ['/fixture/chat-0', '/fixture/chat-0'], 'live clicks reach main instead of being refused in the renderer')
  await pause(250)
  assert.equal(await evaluate(`document.querySelector('[data-queue-compaction]').closest('[data-queue-panel]')!==null`), true, 'the action uses the existing composer queue')
  assert.equal(await evaluate(`document.querySelector('[data-queue-panel]').getBoundingClientRect().bottom<=document.querySelector('[contenteditable="plaintext-only"]').getBoundingClientRect().top`), true, 'the queue remains above the input')
  assert.match(await evaluate(`document.querySelector('[data-queue-compaction]').textContent`), /当前回复与工具调用完成后执行/)
  assert.equal(await evaluate(`document.querySelector('[data-queue-panel]').querySelectorAll('button:not([data-queue-toggle])').length`), 0, 'the action has no message recall or promotion controls')
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="compact"]')`)
  await click('[data-titlebar-action="compact"]')
  assert.equal(await evaluate(`document.querySelectorAll('[data-queue-compaction]').length`), 1, 'repeated clicks keep one pending row')
  await evaluate(`fixture.event({type:'queue_update',sessionPath:'/fixture/chat-0',steering:[{text:'Check the current tool result',originalText:'Check the current tool result',imageCount:0,filePaths:[]}],followUp:[{text:'Review after finishing',originalText:'Review after finishing',imageCount:0,filePaths:[]}]})`)
  await waitFor(`document.querySelectorAll('[data-queue-row]').length===2`)
  assert.match(await evaluate(`document.querySelector('[data-queue-panel]').textContent`), /已排队 · 3/)
  // Queue styling: header preview matches the composer font size; expanded
  // rows are plain labels without a fill; Send now uses normal icon colours;
  // the header chevron and recall align with the row's Send now and Remove.
  await click('[data-queue-toggle]')
  await pause(450)
  const { root: queueDoc } = await send('DOM.getDocument', { depth: 1 })
  await send('CSS.enable')
  const readQueueStyle = () => evaluate(`(() => {
    const panel = document.querySelector('[data-queue-panel]');
    const toggle = panel.querySelector('[data-queue-toggle]');
    const chevron = toggle.querySelector('svg').getBoundingClientRect();
    const recallBtn = [...panel.querySelectorAll('button')].find(b => b !== toggle && !b.closest('[data-queue-row]'));
    const recallIcon = recallBtn.querySelector('svg').getBoundingClientRect();
    const rows = [...panel.querySelectorAll('[data-queue-row]')];
    const followRow = rows.find(r => [...r.querySelectorAll('button')].length === 2) ?? rows[0];
    const rowButtons = followRow.querySelectorAll('button');
    const sendBtn = rowButtons.length === 2 ? rowButtons[0] : null;
    const removeBtn = rowButtons[rowButtons.length - 1];
    const preview = panel.querySelector('[data-queue-preview]');
    const editor = document.querySelector('[data-prompt-editor]');
    const ri = removeBtn.querySelector('svg').getBoundingClientRect();
    return {
      previewFs: getComputedStyle(preview).fontSize,
      editorFs: getComputedStyle(editor).fontSize,
      rowBg: getComputedStyle(followRow).backgroundColor,
      rowBorder: getComputedStyle(followRow).borderWidth,
      sendColor: sendBtn ? getComputedStyle(sendBtn).color : null,
      removeColor: getComputedStyle(removeBtn).color,
      recallColor: getComputedStyle(recallBtn).color,
      chevronVsSend: sendBtn ? { left: +(chevron.left - sendBtn.querySelector('svg').getBoundingClientRect().left).toFixed(2), right: +(chevron.right - sendBtn.querySelector('svg').getBoundingClientRect().right).toFixed(2) } : null,
      recallVsRemove: { left: +(recallIcon.left - ri.left).toFixed(2), right: +(recallIcon.right - ri.right).toFixed(2) },
      headerIconGap: +(recallIcon.left - chevron.right).toFixed(2),
      rowIconGap: sendBtn ? +(ri.left - sendBtn.querySelector('svg').getBoundingClientRect().right).toFixed(2) : null
    };
  })()`)
  assert.deepEqual(await (async () => { const q = await readQueueStyle(); return q.previewFs === q.editorFs })(), true, 'queue preview font size matches the composer input')
  const qRest = await readQueueStyle()
  assert.equal(qRest.rowBg, 'rgba(0, 0, 0, 0)', 'queue row has no resting background box')
  assert.equal(qRest.sendColor, qRest.removeColor, 'Send now uses the normal icon colour')
  assert.equal(qRest.sendColor, qRest.recallColor, 'Send now matches the header recall icon colour')
  const firstRowNode = (await send('DOM.querySelector', { nodeId: queueDoc.nodeId, selector: '[data-queue-panel] [data-queue-row]' })).nodeId
  await send('CSS.forcePseudoState', { nodeId: firstRowNode, forcedPseudoClasses: ['hover', 'focus-within'] })
  await pause(120)
  const qHover = await readQueueStyle()
  await send('CSS.forcePseudoState', { nodeId: firstRowNode, forcedPseudoClasses: [] })
  assert.equal(qHover.rowBg, 'rgba(0, 0, 0, 0)', 'queue row keeps no background fill on hover or focus-within')
  assert.ok(qRest.chevronVsSend && Math.abs(qRest.chevronVsSend.left) <= 0.5 && Math.abs(qRest.chevronVsSend.right) <= 0.5, 'header chevron aligns vertically with row Send now icon: ' + JSON.stringify(qRest))
  assert.ok(Math.abs(qRest.recallVsRemove.left) <= 0.5 && Math.abs(qRest.recallVsRemove.right) <= 0.5, 'header recall aligns vertically with row Remove icon: ' + JSON.stringify(qRest))
  assert.ok(qRest.rowIconGap !== null && Math.abs(qRest.headerIconGap - qRest.rowIconGap) <= 0.5, 'header icon gap matches the row button icon gap: ' + JSON.stringify(qRest))
  await screenshot('dark-compaction-queue')
  await evaluate(`fixture.event({type:'compaction_queue_update',sessionPath:'/fixture/chat-0',compactionQueue:{queued:false,revision:2}})`)
  await evaluate(`fixture.event({type:'compaction_start',sessionPath:'/fixture/chat-0',reason:'manual'})`)
  await waitFor(`!document.querySelector('[data-queue-compaction]')`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-queue-row]').length`), 2, 'starting compaction preserves ordinary queued messages')
  await evaluate(`fixture.event({type:'compaction_end',sessionPath:'/fixture/chat-0',reason:'manual'})`)
  // A consumed queued message: the card's removal and the user bubble land in
  // the same update, and the persisted message replaces the echo (no duplicate).
  await evaluate(`fixture.event({type:'queue_update',sessionPath:'/fixture/chat-0',steering:[],followUp:[{text:'Review after finishing',originalText:'Review after finishing',imageCount:0,filePaths:[]}],delivered:[{text:'Check the current tool result',originalText:'Check the current tool result',imageCount:0,filePaths:[],queuedDelivery:'steer'}]})`)
  await waitFor(`document.querySelectorAll('[data-queue-row]').length===1`)
  const deliveredBubble = `(() => {const bubbles=[...document.querySelectorAll('[data-user-bubble-body]')];return {count:bubbles.length,text:bubbles.at(-1)?.textContent??''}})()`
  const echoed = await evaluate(deliveredBubble)
  assert.equal(echoed.count, 1, 'the consumed message renders as a user row with the card removal: ' + JSON.stringify(echoed))
  assert.match(echoed.text, /Check the current tool result/)
  await evaluate(`fixture.event({type:'message_end',sessionPath:'/fixture/chat-0',message:{role:'user',timestamp:Date.now(),queuedDelivery:'steer',content:'Check the current tool result'}})`)
  const settled = await evaluate(deliveredBubble)
  assert.equal(settled.count, 1, 'the persisted message replaces the echo instead of duplicating it: ' + JSON.stringify(settled))
  await evaluate(`fixture.event({type:'queue_update',sessionPath:'/fixture/chat-0',steering:[],followUp:[]})`)
  await waitFor(`!document.querySelector('[data-queue-panel]')`)
  await evaluate(`fixture.scenario('compact-small')`)
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="compact"]')`)
  await click('[data-titlebar-action="compact"]')
  await waitFor(`document.body.textContent.includes('当前会话内容较少，无需总结')`)
  assert.equal((await evaluate('fixture.compacts()')).length, 4, 'too-small live requests also reach main and show its rejection')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-queue-compaction]'))`), false, 'too-small rejection adds no queued action')
  await evaluate(`fixture.scenario('project')`)
  await evaluate(`fixture.event({type:'agent_settled',sessionPath:'/fixture/chat-0'})`)
  // Escape is the pocket's own key: it closes the surface and claims the event —
  // the flag the composer's Esc-to-stop reads.
  await click('[data-titlebar-more]')
  await waitFor(`document.querySelector('[data-titlebar-action="reload"]')`)
  await evaluate(`window.__esc=null;window.addEventListener('keydown',e=>{if(e.key==='Escape')window.__esc=e.defaultPrevented},false)`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await pause(400)
  assert.equal((await pocket()).actions, 0, 'Escape closes the pocket')
  assert.equal(await evaluate('window.__esc'), true, 'the pocket claims Escape before the rest of the page')
  assert.equal(await evaluate(`document.activeElement===document.querySelector('[data-titlebar-more]')`), true, 'closing hands focus back to the chevron')
  // The rail fills the inset, which starts at the session sidebar's live edge.
  // Read geometry before releasing a drag: checking only the final width would
  // miss a panel that follows React commits but ignores the direct CSS path.
  const toggleFull = async () => {
    assert.equal(await evaluate(`document.querySelector('${fullAction}').disabled`), false)
    await click(fullAction)
  }
  const railGeometry = () => evaluate(`(()=>{
    const rail=document.querySelector('[data-panel="right"]'), main=document.querySelector('main');
    const sidebar=document.querySelector('aside[data-slot="sidebar"]');
    const r=rail.getBoundingClientRect(), m=main.getBoundingClientRect(), s=sidebar.getBoundingClientRect();
    return {rail:r.toJSON(),main:m.toJSON(),sidebar:s.toJSON(),viewport:innerWidth,
      fullscreen:rail.dataset.panelFullscreen==='true',
      covered:rail.contains(document.elementFromPoint(m.left+10,m.top+80)),
      sidebarCovered:rail.contains(document.elementFromPoint(s.right-10,s.top+80))};
  })()`)
  const assertFull = async () => {
    // An occluded native window can defer Motion's first rendered frame even
    // with a zero-duration transition. Check compositor-visible geometry,
    // rather than reading the newly mounted aside's initial width of zero.
    await send('Page.captureScreenshot')
    const g = await railGeometry()
    assert.equal(g.fullscreen, true)
    assert.ok(Math.abs(g.rail.left-g.main.left)<1, 'fullscreen starts at the chat boundary: ' + JSON.stringify(g))
    assert.ok(Math.abs(g.rail.right-g.viewport)<1, 'fullscreen reaches the window edge')
    assert.equal(g.rail.top, 0, 'fullscreen covers the conversation title too')
    assert.deepEqual(await centerOf(sidebarTrigger), triggerPoint, 'the sessions toggle remains fixed in fullscreen')
    await checkToggleHits()
    assert.ok(await evaluate(`document.querySelector('[data-panel="right"]').contains(document.elementFromPoint(innerWidth / 2, 24))`), 'the fullscreen rail owns its title row')
    assert.equal(g.rail.bottom, g.main.bottom)
    assert.equal(g.covered, true, 'the rail owns pointer input over the chat')
    assert.equal(g.sidebarCovered, false, 'the session sidebar stays accessible')
    // One VISIBLE rule at the seam. Fullscreen anchors the rail's left edge
    // exactly on the session sidebar's right border, so a painted rail border
    // there stacked a second 1px line against that sidebar rule — a 2px double
    // seam. The rail keeps its 1px box (the pane's width must not change with
    // the mode) but paints nothing: the session sidebar's own rule is the
    // boundary, exactly as it is against the chat when the rail is folded.
    const seam = await evaluate(`(()=>{
      const rail=document.querySelector('[data-panel="right"]');
      const panel=document.querySelector('aside[data-slot="sidebar"] > div:last-child');
      const r=getComputedStyle(rail.firstElementChild), s=getComputedStyle(panel);
      return {railWidth:r.borderLeftWidth,railRule:r.borderLeftColor,sidebarWidth:s.borderRightWidth,sidebarRule:s.borderRightColor};
    })()`)
    assert.equal(seam.railWidth, '1px', 'the fullscreen rail keeps its 1px border box: ' + JSON.stringify(seam))
    assert.equal(seam.railRule, 'rgba(0, 0, 0, 0)', 'the fullscreen rail paints no rule of its own: ' + JSON.stringify(seam))
    assert.equal(seam.sidebarWidth, '1px')
    assert.equal(seam.sidebarRule === 'rgba(0, 0, 0, 0)', process.platform === 'win32', 'only Windows separates by surface alone: ' + JSON.stringify(seam))
    return g
  }
  await checkWorkspacePanels({ evaluate, send, pause, waitFor, click, railToggle, fullAction, screenshot })
  const toggleRailWithMotion = async open => {
    await evaluate(`(() => {
      const button = document.querySelector('${railToggle}')
      const start = button.getBoundingClientRect()
      const x = start.left + start.width / 2, y = start.top + start.height / 2
      window.railToggleFrames = new Promise(resolve => {
        const since = performance.now(), frames = []
        const sample = () => {
          const rect = button.getBoundingClientRect()
          frames.push({
            width: document.querySelector('[data-panel="right"]')?.getBoundingClientRect().width ?? 0,
            fixed: rect.left === start.left && rect.top === start.top,
            visible: button.querySelector('svg')?.checkVisibility({opacityProperty: true, visibilityProperty: true}),
            reachable: button.contains(document.elementFromPoint(x, y))
          })
          if (performance.now() - since < 480) requestAnimationFrame(sample)
          else resolve(frames)
        }
        sample()
      })
    })()`)
    await press(railToggle)
    const frames = await evaluate('window.railToggleFrames')
    const width = Math.max(frames[0].width, frames.at(-1).width)
    assert.ok(frames.some(frame => frame.width > 0 && frame.width < width), 'sampled the moving rail')
    assert.ok(frames.every(frame => frame.fixed && frame.visible && frame.reachable),
      'the same rail toggle stays visible and clickable throughout the transition ' + JSON.stringify(frames))
    assert.equal(await evaluate(`document.querySelector('${railToggle}').getAttribute('aria-pressed')`), String(open))
    await checkToggleHits()
  }
  await toggleRailWithMotion(true)
  const docked = await railGeometry()
  assert.equal(docked.rail.top, 0)
  assert.equal(docked.rail.bottom, docked.main.bottom)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-sidebar-tabs]')).webkitAppRegion`), 'drag')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${fullAction}')).webkitAppRegion`), 'no-drag')
  assert.notEqual(await evaluate(`document.querySelector('${fullAction} svg').dataset.appIcon`), unfolded.compactGlyph, 'fullscreen and summarize use distinct glyphs')
  await screenshot('dark-docked-picker')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-panel="right"]').firstElementChild).borderLeftWidth`), '1px', 'the docked rail draws its own left rule')
  assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('[data-panel="right"]').firstElementChild).borderLeftColor`), 'rgba(0, 0, 0, 0)', 'the docked rail paints its own left rule')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('aside[data-slot="sidebar"] > div:last-child')).borderRightWidth`), '1px', 'the session sidebar keeps its right rule')
  const split = await evaluate(`(() => {
    const rail = getComputedStyle(document.querySelector('[data-panel="right"]').firstElementChild)
    return { width: matchMedia('(min-resolution: 2dppx)').matches ? '0.5px' : '1px',
      rail: rail.borderImageSource,
      window: getComputedStyle(document.querySelector('.workspace-window')).boxShadow }
  })()`)
  assert.ok(split.rail.startsWith('linear-gradient(to right') && split.rail.includes(' ' + split.width), 'a hairline inside the fixed rail slot: ' + split.rail)
  if (process.platform !== 'win32' && await evaluate('devicePixelRatio === 2')) {
    // At 2x the 1 CSS px slot contains a single bright pixel on the dark theme.
    // Painting it on the outer edge leaves a dark gap against the sidebar.
    const { sample } = await evaluate(`(() => {
      const edge = document.querySelector('.app-sidebar-rule').getBoundingClientRect()
      return fixture.alpha({x: Math.round(edge.right) - 1, y: Math.floor(edge.height / 2), width: 2, height: 1})
    })()`)
    assert.ok(sample[0] > sample[1] && sample[1] === sample[2], 'one hairline directly against the sidebar: ' + sample)
  }
  assert.equal(split.window, 'none', 'no second shadow on the renderer shell')
  await evaluate(`window.__railBeforeFullscreen=document.querySelector('[data-panel="right"]');window.__composerBeforeFullscreen=document.querySelector('[data-prompt-editor]');void 0`)
  await toggleFull()
  await assertFull()
  assert.equal(await evaluate(`document.querySelector('[data-prompt-editor]').closest('[inert]')!==null`), true, 'the covered composer cannot receive keyboard focus')
  assert.equal(await evaluate(`document.querySelector('[data-panel-handle="left"]')===null`), true, 'the docked divider is absent in fullscreen')
  await screenshot('dark-sidebar-fullscreen')
  const sessionTab = '[data-sidebar-tab="session"] [role="tab"]'
  await click(sessionTab)
  assert.ok(await evaluate(`document.querySelector('${sessionTab}').ariaSelected === 'true' &&
    !document.querySelector('[data-sidebar-tab-picker]') && !window.__composerBeforeFullscreen.closest('[inert]')`),
    'the session can replace the empty picker without leaving fullscreen')
  await click('[data-sidebar-tabs] button[aria-label="新建标签页"]')
  await waitFor(`document.querySelector('[data-sidebar-tab-picker]') && window.__composerBeforeFullscreen.closest('[inert]')`)
  await toggleFull()
  assert.ok(Math.abs((await railGeometry()).rail.width-docked.rail.width)<1, 'leaving fullscreen restores docked width')
  assert.equal(await evaluate(`document.querySelector('[data-panel="right"]')===window.__railBeforeFullscreen && document.querySelector('[data-prompt-editor]')===window.__composerBeforeFullscreen`), true, 'fullscreen retains rail and composer DOM')
  await toggleFull()
  for (const width of [1100, 1400, 1320]) {
    await evaluate(`fixture.resize(${width},880)`)
    await pause(400)
    await assertFull()
  }
  const beforeDrag = await railGeometry()
  const handle = await evaluate(`(()=>{const r=document.querySelector('[data-panel-handle="right"]').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+120}})()`)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...handle, button: 'left', clickCount: 1 })
  for (const dx of [16, 48, -24, 64]) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x+dx, y: handle.y, button: 'left', buttons: 1 })
    await pause(80)
    const g = await railGeometry()
    assert.ok(Math.abs(g.rail.left-g.main.left)<1, 'fullscreen follows every drag frame')
    assert.ok(Math.abs(g.rail.right-g.viewport)<1)
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: handle.x+64, y: handle.y, button: 'left', clickCount: 1 })
  await pause(400)
  assert.ok((await assertFull()).rail.left > beforeDrag.rail.left+40, 'session resize really changed the fullscreen boundary')
  await click('[data-slot="sidebar-trigger"]')
  assert.ok(Math.abs((await assertFull()).rail.left) < 1, 'fullscreen meets the window edge when sessions collapse')
  await click('[data-slot="sidebar-trigger"]')
  await assertFull()
  await click(railToggle)
  await click(railToggle)
  assert.equal((await railGeometry()).fullscreen, false, 'folding and reopening never restores fullscreen')
  await evaluate(`[...document.querySelectorAll('[data-panel="right"] button')].find(b=>b.textContent.includes('审查')).click()`)
  await pause(400)
  const reviewTab = '[data-sidebar-tab="review"] [role="tab"]'
  const addTab = '[data-sidebar-tabs] button[aria-label="新建标签页"]'
  assert.ok((await centerOf(reviewTab)).y < 52, 'tabs occupy the window title row')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${reviewTab}')).webkitAppRegion`), 'no-drag')
  await click(addTab)
  await waitFor(`document.querySelector('[data-sidebar-tab-picker]')`)
  await click(reviewTab)
  await waitFor(`!document.querySelector('[data-sidebar-tab-picker]')`)
  await screenshot('dark-three-columns')
  // Interrupt the fill before it settles. Keep the pointer off both tabs so
  // hover paint cannot mask a stale selection on the previous tab.
  await click(addTab)
  await click('[data-sidebar-pane-choices] button[aria-label="上下文"]')
  await hover(addTab)
  const tabFrames = await evaluate(`(async () => {
    const review = document.querySelector('${reviewTab}')
    const context = document.querySelector('[data-sidebar-tab="context"] [role="tab"]')
    const fill = tab => getComputedStyle(tab).backgroundColor
    const idle = fill(review)
    const frames = []
    for (const target of [review, context, review, context, review]) {
      const previous = target === review ? context : review
      target.click()
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame)
        frames.push({ selected: target.ariaSelected, cleared: fill(previous) === idle, painted: fill(target) !== idle })
      }
    }
    return frames
  })()`)
  assert.ok(tabFrames.every(frame => frame.selected === 'true' && frame.cleared), 'rapid tab switches clear the previous fill on the first frame')
  assert.ok(tabFrames.some(frame => frame.painted), 'the selected tab paints in place even during interrupted switches')
  await click('[data-sidebar-tab="context"] button[aria-label]')
  // Exercise the right-side caption inset even on the macOS UI test host.
  const narrowWidth = Math.round((await railGeometry()).sidebar.width) + CHAT_MIN + RIGHT_PANEL_MIN
  await evaluate(`fixture.resize(${narrowWidth}, 880, 'left')`)
  await waitFor(`document.querySelector('[data-panel="right"]').offsetWidth === ${RIGHT_PANEL_MIN}`)
  const clearsCaption = await evaluate(`(() => {
    const root = document.documentElement
    const platform = root.dataset.platform
    root.dataset.platform = 'win32'
    try {
      return ['${reviewTab}', '${addTab}', '${fullAction}', '${railToggle}'].every(selector => {
        const control = document.querySelector(selector)
        const r = control.getBoundingClientRect()
        return (r.top >= 52 || r.right <= innerWidth - 138) &&
          control.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    } finally {
      root.dataset.platform = platform
    }
  })()`)
  assert.ok(clearsCaption, 'the tabs, new tab and rail controls remain reachable beside native caption buttons')
  await evaluate(`fixture.resize(1320, 880, 'left')`)
  await waitFor(`document.querySelector('[data-panel="right"]').offsetWidth === ${docked.rail.width}`)
  await toggleFull()
  await click(sidebarTrigger)
  assert.ok(await evaluate(`document.querySelector('${reviewTab}').getBoundingClientRect().left >= document.querySelector('${sidebarTrigger}').getBoundingClientRect().right`), 'fullscreen tabs clear the fixed sessions toggle')
  await click(sidebarTrigger)
  assert.ok(await evaluate(`document.querySelector('[data-sidebar-tabs] [role="tab"]') === document.querySelector('${sessionTab}')`))
  await click(sessionTab)
  await waitFor(`document.querySelector('[data-sidebar-tabs] [data-session-panel-toggle]')`)
  assert.equal((await railGeometry()).fullscreen, true)
  await screenshot('dark-fullscreen-session')
  await click(reviewTab)
  assert.ok(await evaluate(`document.querySelector('${reviewTab}').ariaSelected === 'true' && !!window.__composerBeforeFullscreen.closest('[inert]')`))
  const previousTabKey = { key: 'ArrowLeft', code: 'ArrowLeft', modifiers: process.platform === 'darwin' ? 5 : 3 }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...previousTabKey })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...previousTabKey })
  await waitFor(`document.querySelector('${sessionTab}').ariaSelected === 'true'`)
  await toggleFull()
  assert.ok(await evaluate(`!document.querySelector('${sessionTab}') && document.querySelector('${reviewTab}').ariaSelected === 'true' &&
    window.__composerBeforeFullscreen === document.querySelector('[data-main-chat] [data-prompt-editor]')`),
    'docking restores the previous pane beside the original composer')
  await toggleFull()
  await click('[data-sidebar-tab="review"] button[aria-label]')
  await waitFor(`!document.querySelector('[data-panel="right"]')`)
  await click(railToggle)
  assert.equal((await railGeometry()).fullscreen, false, 'closing the last tab also clears fullscreen')
  await toggleRailWithMotion(false)
  console.log('PASS: sidebar fullscreen bounds, live resize, retained DOM, restored width and fold reset')
  // Copy-session-ID follows Rename and precedes destructive Delete, alongside
  // the other session actions, and copies the session's own ID — not its file
  // path. `navigator.clipboard` refuses an unfocused document, so the write is
  // wrapped in the focus emulation the other CDP checks use.
  const rowMenuTrigger = '[data-resource-id="/fixture/chat-0"] button[aria-label$="的操作"]'
  const rowMenuPoint = await evaluate(`(()=>{const r=document.querySelector('${rowMenuTrigger}').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...rowMenuPoint })
  await waitFor(`document.querySelector('${rowMenuTrigger}').matches(':hover')`)
  await click(rowMenuTrigger)
  const rowMenu = '[data-sidebar-resource-menu="/fixture/chat-0"]'
  await waitFor(`document.querySelector('${rowMenu}')`)
  const menuRows = await evaluate(`[...document.querySelectorAll('${rowMenu} button')].map((b) => b.innerText.trim())`)
  const renameIndex = menuRows.indexOf('重命名'), copyIndex = menuRows.indexOf('复制会话 ID'), deleteIndex = menuRows.indexOf('删除会话')
  assert.ok(renameIndex >= 0 && renameIndex < copyIndex && copyIndex < deleteIndex, `the ID action follows Rename and precedes Delete: ${JSON.stringify(menuRows)}`)
  assert.equal(menuRows.at(-1), '删除会话', 'Delete remains the final, destructive action')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await evaluate(`navigator.clipboard.writeText('__NOT_COPIED__')`)
  const copyButtonCenter = () => evaluate(`(()=>{const b=[...document.querySelectorAll('${rowMenu} button')].find((n) => n.innerText.trim()==='复制会话 ID');const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  const copyPoint = await copyButtonCenter()
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...copyPoint, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...copyPoint, button: 'left', clickCount: 1 })
  await pause(400)
  assert.equal(await evaluate('navigator.clipboard.readText()'), 'chat-0', 'the action copies the session ID, not the file path')
  assert.deepEqual(await evaluate('fixture.opens()'), [], 'a menu action must not select the session it belongs to')
  await waitFor(`!document.querySelector('${rowMenu}')`)
  await send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const sidebar = 'aside[data-slot="sidebar"]'
  const sidebarPanel = `${sidebar} > div:last-child`
  const sidebarPreviewOpen = `!document.querySelector('${sidebar}').closest('[inert]')`
  const sidebarOpacity = `Number(getComputedStyle(document.querySelector('${sidebarPanel}')).opacity)`
  const sidebarBounds = () => evaluate(`document.querySelector('${sidebarPanel}').getBoundingClientRect().toJSON()`)
  const checkPreviewMotion = async (action, phase) => {
    await evaluate(`(()=>{
      const panel = document.querySelector('${sidebarPanel}');
      const elements = [panel, panel.querySelector('.session-sidebar-heading .truncate'), panel.querySelector('[data-session-row] [data-resource-label] > span')];
      window.sidebarMotionFrames = new Promise(resolve => {
        const start = performance.now();
        const frames = [];
        const sample = () => {
          const r = panel.getBoundingClientRect()
          frames.push({
            time: performance.now() - start, opacity: Number(getComputedStyle(panel).opacity),
            chatLeft: document.querySelector('main').getBoundingClientRect().left,
            // The transparent resize target crosses this sample as the chat moves.
            visible: panel.contains(document.elementsFromPoint(r.right - 24, r.top + 32)
              .find(element => !element.closest('[data-panel-handle]'))),
            bounds: elements.map(element => {
              const {x, y, width, height} = element.getBoundingClientRect();
              return [x, y, width, height];
            })
          });
          if (performance.now() - start < 540) requestAnimationFrame(sample);
          else resolve(frames);
        };
        requestAnimationFrame(sample);
      });
    })()`)
    await action()
    const frames = await evaluate('window.sidebarMotionFrames')
    const resting = frames.find(frame => frame.opacity === 1)
    if (phase === 'docking') {
      const right = frames[0].bounds[0][2]
      assert.ok(frames.some(frame => frame.chatLeft > 0 && frame.chatLeft < right - 1), 'the chat makes room smoothly')
      assert.ok(Math.abs(frames.at(-1).chatLeft - right) < 1, 'the chat settles against the docked panel')
      for (const frame of frames) {
        assert.ok(frame.visible && frame.opacity === 1, 'the panel stays in front throughout docking')
        assert.deepEqual(frame.bounds, frames[0].bounds, 'pinning never slides the panel or its rows')
      }
      return
    }
    const fading = frames.filter(frame => frame.opacity > 0 && frame.opacity < 1)
    assert.ok(resting && fading.length, `the sidebar visibly fades when ${phase}`)
    if (phase === 'opening') {
      assert.ok(resting.time - fading[0].time > 240, 'hover uses a slower fade than a normal popover')
    }
    for (const frame of fading) {
      assert.deepEqual(frame.bounds, resting.bounds, `the sidebar and its text stay at rest when ${phase}`)
    }
  }
  await hover(scheduledButton)
  const expandedSidebar = await sidebarBounds()
  assert.equal(await evaluate(`document.querySelector('${sidebar}').getBoundingClientRect().width`), expandedSidebar.width, 'Hovering a destination leaves the docked sidebar in place')
  await evaluate(`window.sidebarBeforeHover = document.querySelector('.session-sidebar'); void 0`)
  // Real mouse events exercise the controls inside the draggable strip.
  await click('[data-slot="sidebar-trigger"]')
  assert.equal(await evaluate(`document.querySelector('[data-slot="sidebar-trigger"]').getAttribute('aria-expanded')`), 'false')
  await waitFor(`document.querySelector('${sidebar}').getBoundingClientRect().width === 0`)
  const collapsedChat = await evaluate(`document.querySelector('main').getBoundingClientRect().toJSON()`)
  assert.ok(Math.abs(collapsedChat.left) < 1, 'the chat meets the window edge when sessions collapse')
  assert.ok(Math.abs(collapsedChat.right - await evaluate('innerWidth')) < 1, 'the chat takes the rest of the window')
  await screenshot('collapsed-sidebar')
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: collapsedChat.right - 40, y: collapsedChat.bottom - 20 })

  await checkToggleHits()
  await checkPreviewMotion(() => hover(sidebarTrigger), 'opening')
  await waitFor(`${sidebarPreviewOpen} && ${sidebarOpacity} === 1`)
  await checkToggleHits()
  const previewBounds = await sidebarBounds()
  assert.ok(Math.abs(previewBounds.width - expandedSidebar.width) < 1, 'the floating sidebar follows the fitted docked width')
  assert.equal(previewBounds.left, 0, 'the preview starts at the window edge')
  assert.equal(previewBounds.top, 0, 'the preview reaches the top of the window')
  assert.deepEqual(await centerOf(sidebarTrigger), triggerPoint, 'the preview keeps the trigger fixed')
  assert.equal(previewBounds.bottom, expandedSidebar.bottom, 'the preview reaches the bottom edge')
  assert.equal(await evaluate(`document.querySelector('main').getBoundingClientRect().left`), collapsedChat.left, 'hovering does not move the conversation')
  assert.equal(await evaluate(`document.querySelector('.session-sidebar') === window.sidebarBeforeHover`), true, 'both surfaces use the same mounted session tree')
  await screenshot('collapsed-sidebar-trigger-hover')
  await checkPreviewMotion(() => press(sidebarTrigger), 'docking')
  assert.ok(await evaluate(`document.querySelector('.session-sidebar') === window.sidebarBeforeHover`), 'pinning preserves the mounted list')
  await click(sidebarTrigger)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: previewBounds.right + 40, y: previewBounds.bottom - 20 })
  await hover(sidebarTrigger)
  await waitFor(`${sidebarPreviewOpen} && ${sidebarOpacity} === 1`)

  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (await centerOf(sidebarTrigger)).x, y: triggerPoint.y + 20 })
  await pause(160)
  assert.ok(await evaluate(sidebarPreviewOpen), 'the gutter stays connected to the titlebar trigger during a slow pointer crossing')

  await hover(rowMenuTrigger)
  await click(rowMenuTrigger)
  await waitFor(`document.querySelector('${rowMenu}')`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: previewBounds.right + 40, y: previewBounds.bottom - 20 })
  await pause(160)
  assert.ok(await evaluate(sidebarPreviewOpen), 'the row menu keeps the preview open across the pointer gap')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await evaluate(`navigator.clipboard.writeText('__NOT_COPIED__')`)
  const previewCopyPoint = await copyButtonCenter()
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...previewCopyPoint })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...previewCopyPoint, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...previewCopyPoint, button: 'left', clickCount: 1 })
  await waitFor(`navigator.clipboard.readText().then(text => text === 'chat-0')`)
  await waitFor(`!(${sidebarPreviewOpen}) && ${sidebarOpacity} === 0`)
  await send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await checkPreviewMotion(() => hover(sidebarTrigger), 'reopening')
  await waitFor(`${sidebarPreviewOpen} && ${sidebarOpacity} === 1`)
  const nextSession = '[data-resource-id="/fixture/chat-1"]'
  await hover(nextSession)
  await click(nextSession)
  await waitFor(`document.querySelector('${nextSession}').getAttribute('aria-selected') === 'true'`)
  assert.deepEqual(await evaluate('fixture.opens()'), ['/fixture/chat-1'], 'a conversation opens directly from the floating list')
  assert.ok(await evaluate(sidebarPreviewOpen), 'the preview stays available while the pointer operates the list')
  await checkPreviewMotion(() => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: previewBounds.right + 40, y: previewBounds.bottom - 20 }), 'closing')
  await waitFor(`!(${sidebarPreviewOpen}) && ${sidebarOpacity} === 0`)
  assert.equal(await evaluate(`document.querySelector('[data-slot="sidebar-trigger"]').getAttribute('aria-expanded')`), 'false', 'the preview leaves the sidebar collapsed')
  console.log('PASS: Titlebar hover fades in place, matches the docked list, keeps menus usable, opens a session and releases the overlay on leave')

  await send('Runtime.evaluate', { expression: `document.querySelector('[data-prompt-editor]').focus()` })
  await send('Input.insertText', { text: '保留这份草稿 / keep this draft' })
  const showNavigation = async () => {
    // Back and the workspace toggle occupy the same point. Approach the
    // toggle from the chat so the pointer actually crosses its boundary.
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: previewBounds.right + 40, y: previewBounds.bottom - 20 })
    await hover(sidebarTrigger)
    await waitFor(`${sidebarPreviewOpen} && ${sidebarOpacity} === 1`)
  }
  await showNavigation()
  await click(scheduledButton)
  assert.equal(await activeDestination(), '定时任务')
  await waitFor(`document.querySelector('[data-scheduled-tasks-view] h1')?.textContent.trim()==='定时任务'`)
  await screenshot('scheduled-navigation')
  const checkBackButton = async label => {
    const titlebar = '.window-page:not([inert]) [data-window-titlebar]'
    assert.equal(await evaluate(`document.querySelector('${titlebar} button')?.getAttribute('aria-label')`), label)
    assert.equal(await evaluate(`document.querySelector('${titlebar} ${sidebarTrigger}') === null`), true, 'full pages have no workspace sidebar toggle')
    assert.ok(await evaluate(`!!document.querySelector('[data-prompt-editor]').closest('[inert]')`), 'the covered conversation is inert')
  }
  await checkBackButton('返回')
  await click('[data-scheduled-tasks-view] button[aria-label="返回"]')
  assert.equal(await activeDestination(), undefined)
  await showNavigation()
  await click(settingsButton)
  await checkBackButton('返回对话')
  assert.equal(await activeDestination(), '设置')
  assert.ok(await evaluate(`document.querySelector('button[aria-label="返回对话"]').getBoundingClientRect().left>=${process.platform === 'darwin' ? 92 : 12}`))
  await assertPlainTitlebar()
  for (const selector of ['[data-main-chat] [data-window-titlebar]', sidebarTrigger, railToggle]) {
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('${selector}')).visibility`), 'hidden', 'the covered title controls stay hidden during navigation')
  }
  // Startup preference: the saved choice is the selected radio, and picking the
  // other one writes it back through the bridge.
  const startupRadio = label => `(()=>{const l=[...document.querySelectorAll('label')].find(n=>n.innerText.trim()===${JSON.stringify(label)});return l?l.querySelector('[role="radio"]'):null})()`
  assert.equal(await evaluate(`${startupRadio('打开上次的会话')}.getAttribute('aria-checked')`), 'true', 'the persisted choice is selected')
  const startupPoint = await evaluate(`(()=>{const r=${startupRadio('总是新建会话')}.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...startupPoint, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...startupPoint, button: 'left', clickCount: 1 })
  await pause(400)
  assert.equal(await evaluate(`${startupRadio('总是新建会话')}.getAttribute('aria-checked')`), 'true')
  assert.deepEqual(await evaluate('fixture.startupChoices()'), ['new'])
  await screenshot('settings')
  await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(button=>button.textContent.trim()==='外观').click()`)
  const tintCheckbox = '[role="checkbox"][aria-label="侧栏着色"]'
  await waitFor(`document.querySelector('${tintCheckbox}')`)
  await evaluate(`document.querySelector('${tintCheckbox}').scrollIntoView({block:'center'})`)
  await pause(300)
  assert.equal(await evaluate(`document.querySelector('${tintCheckbox}').getAttribute('aria-checked')`), 'false', 'user tint is opt-in')
  await click(tintCheckbox)
  assert.equal(await evaluate(`document.querySelector('${tintCheckbox}').getAttribute('aria-checked')`), 'true')
  await click(tintCheckbox)
  assert.equal(await evaluate(`document.querySelector('${tintCheckbox}').getAttribute('aria-checked')`), 'false')
  await assertPlainTitlebar()
  await screenshot('settings-tint-off')
  await click('button[aria-label="返回对话"]')
  assert.equal(await activeDestination(), undefined)
  assert.equal(await evaluate(`document.querySelector('[data-slot="sidebar-trigger"]').getAttribute('aria-expanded')`), 'false', 'returning Home keeps the sessions sidebar collapsed')
  await click('[data-slot="sidebar-trigger"]')
  await assertWorkspaceTint(false)
  await click(settingsButton)
  await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(button=>button.textContent.trim()==='外观').click()`)
  await evaluate(`document.querySelector('${tintCheckbox}').scrollIntoView({block:'center'})`)
  await pause(300)
  await click(tintCheckbox)
  await assertPlainTitlebar()
  await screenshot('settings-tint-on')
  await click('button[aria-label="返回对话"]')
  assert.equal(await activeDestination(), undefined)
  assert.equal(await evaluate(`document.querySelector('[data-prompt-editor]').textContent`), '保留这份草稿 / keep this draft')
  await assertWorkspaceTint(true)
  const settingsShortcut = async () => {
    const key = { key: ',', code: 'Comma', modifiers: process.platform === 'darwin' ? 4 : 2 }
    await send('Input.dispatchKeyEvent', { ...key, type: 'keyDown' })
    await send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
  }
  await settingsShortcut()
  await waitFor(`document.querySelector('${settingsButton}[aria-current="page"]')`)
  await settingsShortcut()
  await waitFor(`!document.querySelector('.window-page') && !document.querySelector('${navigation} [aria-current="page"]')`)
  await click('button[aria-label="搜索会话"]')
  await waitFor(`document.querySelector('[aria-modal="true"]')`)
  // The "exclude tools, files and thinking" filter starts checked and uses
  // a circular check-mark box sized to the row's text.
  const detailsBox = await evaluate(`(()=>{const dialog=document.querySelector('[aria-modal="true"]');const box=dialog.querySelector('[role="checkbox"]');if(!box)return null;const label=document.querySelector('label[for="'+box.id+'"]');const r=box.getBoundingClientRect();return {switches:dialog.querySelectorAll('[role="switch"]').length,checked:box.getAttribute('aria-checked'),label:label?label.innerText.trim():null,width:r.width,radius:getComputedStyle(box).borderTopLeftRadius}})()`)
  assert.ok(detailsBox, 'the search filter renders a checkbox')
  assert.equal(detailsBox.switches, 0, 'and no switch next to it')
  assert.equal(detailsBox.checked, 'true', 'it starts ON — details are excluded and search covers prose only')
  assert.ok(detailsBox.label?.includes('排除'), `its label reads as an exclusion and is associated: ${JSON.stringify(detailsBox)}`)
  assert.equal(detailsBox.width, 14, `the box is text-sized: ${JSON.stringify(detailsBox)}`)
  assert.ok(parseFloat(detailsBox.radius) >= detailsBox.width / 2, 'the filter has a circular frame')
  await screenshot('search-details')
  await click('[role="checkbox"]')
  assert.equal(await evaluate(`document.querySelector('[role="checkbox"]').getAttribute('aria-checked')`), 'false', 'clicking the box toggles the exclusion off')
  await click('[role="checkbox"]')
  assert.equal(await evaluate(`document.querySelector('[role="checkbox"]').getAttribute('aria-checked')`), 'true', 'and back on')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'no-drag')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await pause(400)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'drag')
  await evaluate(`fixture.resize(800,600)`)
  await pause(400)
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), true)
  await screenshot('compact-home')
  await evaluate(`fixture.resize(720,560)`)
  await pause(400)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'drag', 'closed mobile sidebar must not own the title row')
  await click('[data-slot="sidebar-trigger"]')
  assert.deepEqual(await centerOf('[data-mobile="true"] button'), triggerPoint, 'the sheet can close from the same point')
  assert.ok(await evaluate(`document.querySelector('[data-mobile="true"] ${navigation}').getBoundingClientRect().top>=52`), 'mobile navigation clears the native controls')
  assert.ok(await evaluate(`Math.abs(document.querySelector('[data-mobile="true"]').getBoundingClientRect().left)<1 && !!document.querySelector('[data-mobile="true"] ${navigation}')`), 'the mobile sheet includes navigation and starts at the window edge')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'no-drag')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await pause(400)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-window-titlebar]')).webkitAppRegion`), 'drag')
  await click(sidebarTrigger)
  await click('[data-mobile="true"] button')
  await waitFor(`document.querySelector('[data-mobile="true"]').inert`)
  await click(sidebarTrigger)
  await click(settingsButton)
  await waitFor(`document.querySelector('button[aria-label="返回对话"]') && document.querySelector('[data-mobile="true"]').inert`)
  await checkBackButton('返回对话')
  await click('button[aria-label="返回对话"]')
  await waitFor(`!document.querySelector('.window-page') && document.querySelector('[data-mobile="true"]').inert`)
  await evaluate(`fixture.resize(800,600)`)
  await pause(400)
  await evaluate(`fixture.scenario('long');localStorage.setItem('pi-app:locale','en');localStorage.setItem('theme','light')`)
  // The installed Motion hook samples the OS preference when mounted. Set
  // this scenario before reload so it actually exercises reduced motion.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await reload()
  assert.equal((await evaluate('fixture.window()')).dark, false)
  await assertWorkspaceTint(true)
  await waitFor(`document.querySelector('[data-window-titlebar]').innerText.includes('A very long session title')`)
  // Long labels must keep window controls reachable; a private fade marker is
  // an implementation detail rather than an observable layout contract.
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), true, 'long labels do not overflow the window')
  assert.ok(await evaluate(`document.querySelector('[aria-label="Toggle sidebar"][aria-pressed]').getBoundingClientRect().right<=innerWidth`))
  await screenshot('light-long-title')
  // Give both docked panels and the minimum chat room for the explicit toggle.
  await evaluate(`fixture.resize(1100,600)`)
  await pause(400)
  await click(railToggle)
  assert.equal(await evaluate(`document.querySelector('${fullAction}').getAttribute('aria-label')`), 'Expand sidebar over chat')
  await click(fullAction)
  await assertFull()
  await screenshot('light-sidebar-fullscreen-reduced')
  assert.ok(await evaluate(`(() => {
    const tab = document.querySelector('${sessionTab}')
    return tab.textContent === 'A very long session title / 很长的会话标题 '.repeat(12) && tab.offsetWidth < tab.closest('[data-sidebar-tabs]').offsetWidth / 2
  })()`), 'the tab keeps the full session name without the project and constrains long titles')
  await click(sessionTab)
  assert.ok(await evaluate(`(() => {
    const chat = document.querySelector('[data-main-chat]')
    const log = chat.querySelector('[role="log"]')
    const rect = log.parentElement.getBoundingClientRect()
    return log.textContent.includes('Please review layout step 4.') &&
      chat.getBoundingClientRect().top === document.querySelector('[data-sidebar-tabs]').getBoundingClientRect().bottom &&
      chat.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })()`), 'the full transcript receives input immediately below the tabs')
  await click('[data-main-chat] [data-prompt-editor]')
  await send('Input.insertText', { text: 'fullscreen draft' })
  await screenshot('light-fullscreen-session')
  await click('[data-sidebar-tabs] button[aria-label="New tab"]')
  await click(sessionTab)
  assert.equal(await evaluate(`document.querySelector('[data-main-chat] [data-prompt-editor]').textContent`), 'fullscreen draft')
  await toggleFull()
  assert.equal((await railGeometry()).fullscreen, false, 'fullscreen exits under reduced motion too')
  await click(railToggle)

  await evaluate(`fixture.resize(800,600)`)
  await pause(400)
  const turnNav = '[data-main-chat] [data-slot="preview-rail-nav"]'
  const turnPreview = '[data-main-chat] [data-slot="preview-rail-card"]'
  const turnNavPosition = () => evaluate(`(()=>{
    const nav=document.querySelector('${turnNav}').getBoundingClientRect();
    const sidebar=document.querySelector('aside[data-slot="sidebar"]').getBoundingClientRect();
    const column=document.querySelector('[data-main-chat] [role="log"]').getBoundingClientRect();
    return {left:nav.left,right:nav.right,seam:sidebar.right,bodyLeft:column.left};
  })()`)
  await waitFor(`document.querySelector('${turnNav} button')`)
  const narrowTurnNav = await turnNavPosition()
  await evaluate(`fixture.resize(1320,880)`)
  await waitFor('innerWidth > 1200')
  await send('Page.captureScreenshot')
  const expandedTurnNav = await turnNavPosition()
  const inset = expandedTurnNav.left - expandedTurnNav.seam
  assert(inset >= 0 && inset < 16, 'the turn rail stays next to the session sidebar on wide windows')
  assert(Math.abs(narrowTurnNav.left - narrowTurnNav.seam - inset) < 1, 'resizing keeps the same inset from the sidebar')
  assert(expandedTurnNav.bodyLeft - expandedTurnNav.left > narrowTurnNav.bodyLeft - narrowTurnNav.left, 'the reading column can move independently of the rail')
  await click('[data-slot="sidebar-trigger"]')
  const collapsedTurnNav = await turnNavPosition()
  assert(Math.abs(collapsedTurnNav.left - inset) < 1, 'collapsing keeps the turn rail at the same inset from the window edge')
  const turnTickPoint = await evaluate(`(()=>{const r=document.querySelector('${turnNav} button').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...turnTickPoint })
  await waitFor(`document.querySelector('${turnPreview}')`)
  const previewGap = await evaluate(`document.querySelector('${turnPreview}').getBoundingClientRect().left - ${collapsedTurnNav.right}`)
  assert(previewGap >= 0 && previewGap < 28, 'the preview stays next to the turn rail after collapse')
  await screenshot('light-turn-navigation-collapsed')
  await hover(sidebarTrigger)
  await waitFor(`${sidebarPreviewOpen} && ${sidebarOpacity} === 1`)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${sidebarPanel}')).transform`), 'none', 'the hover preview respects the reduced-motion preference')
  await click('[data-slot="sidebar-trigger"]')

  // In a narrow bar the folder icon, directory name, arrow and both 8px gaps
  // stay whole while the session title alone is clipped.
  await evaluate(`fixture.resize(560,600)`)
  await pause(400)
  const breadcrumbFit = await evaluate(`(() => {
    const bar = [...document.querySelectorAll('[data-window-titlebar]')].find(el => el.getBoundingClientRect().height > 0 && el.querySelector('[data-window-interactive]'));
    if (!bar) return null;
    const row = bar.querySelector('.flex-1');
    const wrapper = row.querySelector('span.relative.inline-flex');
    const crumb = bar.querySelector('[data-window-interactive]');
    const folder = crumb.querySelector('svg');
    const dir = crumb.querySelector('.truncate');
    const chevron = wrapper.nextElementSibling;
    const title = chevron.nextElementSibling;
    const wr = wrapper.getBoundingClientRect(), fr = folder.getBoundingClientRect(), dr = dir.getBoundingClientRect(), cr = chevron.getBoundingClientRect(), tr = title.getBoundingClientRect();
    return {
      folderW: fr.width,
      chevronW: cr.width,
      dirText: dir.textContent,
      dirClipped: dir.scrollWidth > dir.clientWidth + 1,
      gap1: +(cr.left - wr.right).toFixed(2),
      gap2: +(tr.left - cr.right).toFixed(2),
      titleClipped: title.hasAttribute('data-overflow') && title.querySelector('span').getBoundingClientRect().width > tr.width + 1,
      noWindowOverflow: document.documentElement.scrollWidth <= innerWidth
    };
  })()`)
  assert.ok(breadcrumbFit, 'narrow titlebar renders the project breadcrumb')
  assert.equal(breadcrumbFit.dirText, 'pi-app')
  assert.ok(breadcrumbFit.folderW >= 13.5 && breadcrumbFit.chevronW >= 11.5, 'folder and arrow icons keep full size: ' + JSON.stringify(breadcrumbFit))
  assert.equal(breadcrumbFit.dirClipped, false, 'directory name stays complete: ' + JSON.stringify(breadcrumbFit))
  assert.ok(Math.abs(breadcrumbFit.gap1 - 8) <= 0.5 && Math.abs(breadcrumbFit.gap2 - 8) <= 0.5, 'both breadcrumb gaps stay intact: ' + JSON.stringify(breadcrumbFit))
  assert.ok(breadcrumbFit.titleClipped && breadcrumbFit.noWindowOverflow, 'the session title gives up space first: ' + JSON.stringify(breadcrumbFit))
  await evaluate(`fixture.resize(800,600)`)
  await pause(400)

  await send('Emulation.setEmulatedMedia', { features: [] })
  await evaluate(`fixture.scenario('projectless')`)
  await reload()
  assert.doesNotMatch(await evaluate(`document.querySelector('[data-window-titlebar]').innerText`), /internal|private-workspace|pi-app/)
  await click('[data-session-panel-toggle]')
  assert.doesNotMatch(await evaluate(`document.querySelector('[data-session-panel]').outerHTML`), /private-workspace|\/internal|npm run typecheck/)
  await click('[data-session-panel-toggle]')
  await evaluate(`fixture.resize(1320,880)`)
  await pause(400)
  await screenshot('light-projectless')
  await evaluate(`fixture.fullscreen(true)`)
  await waitFor(`fixture.window().then(w=>w.fullscreen)`)
  await waitFor(`document.documentElement.hasAttribute('data-window-fullscreen')`)
  assert.equal((await regionAlpha('[data-slot="sidebar"]')).min, 255, 'native fullscreen restores a solid sidebar')
  await pause(800)
  assert.ok(await evaluate(`document.querySelector('[data-slot="sidebar-trigger"]').getBoundingClientRect().left>=${process.platform === 'darwin' ? 92 : 12}`))
  await evaluate(`fixture.fullscreen(false)`)
  await waitFor(`fixture.window().then(w=>!w.fullscreen)`)
  await waitFor(`!document.documentElement.hasAttribute('data-window-fullscreen')`)
  assert.deepEqual(exceptions, [])
  console.log('PASS: native title row, integrated navigation, composited chrome, control hit targets, titlebar pocket, session row menu, settings/draft, modal ownership, narrow layout, long titles, projectless privacy and fullscreen')
  if (process.env.PI_WINDOW_INSPECT) {
    console.log('Inspection endpoint: ' + endpoint)
    await evaluate(`fixture.scenario('project');localStorage.setItem('pi-app:locale','zh-CN');localStorage.setItem('theme','dark')`)
    await reload()
    await pause(60000)
  }
} finally {
  ws?.close()
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 3000) }) }
  await rm(temporary, { recursive: true, force: true })
}
