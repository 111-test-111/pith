/**
 * Built-app smoke check for the scheduled view, editor and menus.
 * Uses an isolated Electron profile and synthetic IPC; no user tasks run.
 * Run after npm run build. PI_SCHEDULED_SCREENSHOT_DIR retains screenshots.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-scheduled-ui-'))
const runDate = (daysAgo, hour) => {
  const date = new Date()
  date.setHours(hour, 0, 0, 0)
  date.setDate(date.getDate() - daysAgo)
  return date.toISOString()
}
const runDates = { latest: runDate(0, 2), earlier: runDate(0, 1), yesterday: runDate(1, 2), oldest: runDate(2, 2) }
const localDateKey = (iso) => {
  const date = new Date(iso)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const faviconRequests = []
const faviconSvg = theme => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="${theme === 'light' ? '#123945' : '#f1e082'}"/></svg>`
const faviconData = theme => `data:image/svg+xml;base64,${Buffer.from(faviconSvg(theme)).toString('base64')}`
let faviconOffline = false
const faviconSite = createServer((request, response) => {
  faviconRequests.push(request.url)
  if (faviconOffline) {
    response.writeHead(503).end()
  } else if (request.url === '/mono') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end('<link rel="icon" href="/mono.svg">')
  } else if (request.url === '/mono.svg') {
    response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' })
      .end('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="5" fill="black"/></svg>')
  } else if (request.url === '/docs') {
    response.writeHead(302, { Location: '/project/docs' }).end()
  } else if (request.url === '/project/docs') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><html><head>
      <link rel="icon" href="light.svg" media="(prefers-color-scheme: light)">
      <link rel="icon" href="dark.svg" media="screen and (prefers-color-scheme: dark)">
      <link rel="icon" href="missing.svg" media="(prefers-color-scheme: light)">
      <script src="../script.js"></script>
    </head><body><img src="../unrelated.png"></body></html>`)
  } else if (request.url === '/project/light.svg' || request.url === '/project/dark.svg') {
    response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' })
      .end(faviconSvg(request.url === '/project/light.svg' ? 'light' : 'dark'))
  } else {
    response.writeHead(404).end()
  }
})
let child, ws

try {
  faviconSite.listen(0, '127.0.0.1')
  await once(faviconSite, 'listening')
  const faviconOrigin = `http://127.0.0.1:${faviconSite.address().port}`
  const website = `${faviconOrigin}/docs`
  const monoWebsite = `${faviconOrigin}/mono`
  const sampleRunOutput = ['## Full output', '', `A **rendered** run result. [Open run link](${website}).`, '', ...Array.from({ length: 180 }, (_, index) => `Paragraph ${index + 1}: This complete scheduled run paragraph is retained beyond the shortened history excerpt.`), '', 'FINAL_OUTPUT_SENTINEL'].join('\n\n')
  assert.ok(sampleRunOutput.length > 12_000)
  const samplePrompt = [
    '## Overview', '',
    `A **rendered** task instruction. See ${website} and [the overview](#overview).`, '',
    `Open[local notes](notes.md)for context. See [a monochrome site](${monoWebsite}).`, '',
    ...Array.from({ length: 48 }, (_, index) => `- Item ${index + 1}: Review the scheduled task output.`)
  ].join('\n')
  const main = join(temporary, 'main.cjs')
  const preload = join(temporary, 'preload.mjs')
  await writeFile(preload, `import {contextBridge,ipcRenderer} from 'electron';
import ${JSON.stringify(join(repo, 'out/preload/index.mjs'))};
contextBridge.exposeInMainWorld('__scheduledFixture',{
  mutationCalls:()=>ipcRenderer.invoke('fixture:mutationCalls'),
  openedWebLinks:()=>ipcRenderer.invoke('fixture:openedWebLinks'),
  promptUpdates:()=>ipcRenderer.invoke('fixture:promptUpdates'),
  replacePrompt:prompt=>ipcRenderer.invoke('fixture:replacePrompt',prompt)
});`)
  await build({ stdin: { contents: `
import {app,BrowserWindow,ipcMain} from 'electron';
import {windowChromeOptions,setWindowTheme} from ${JSON.stringify(join(repo, 'src/main/window-chrome.ts'))};
import {registerBrowserFaviconIpc} from ${JSON.stringify(join(repo, 'src/main/browser/favicon.ts'))};
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{
 registerBrowserFaviconIpc();
 const model={providerId:'fixture',providerName:'Fixture',id:'reasoning',name:'Reasoning model',reasoning:true,thinkingLevels:['off','low','high'],input:['text'],contextWindow:128000,maxTokens:8192,available:true,costInputPerM:0,costOutputPerM:0};
 const models=[model,...Array.from({length:63},(_,index)=>({...model,id:'extra-'+index,name:'Fixture model '+(index+1),reasoning:index%2===0,thinkingLevels:index%2===0?['off','low','high']:['off']}))];
 const usage={tokens:42,contextWindow:128000,percent:0.033,sessionCost:0,cacheHitRate:null};
 const snapshot=(path='/fixture/session.jsonl')=>({sessionId:path==='/fixture/run.jsonl'?'fixture-run-session':'fixture',sessionPath:path,cwd:'/workspace/pi-app',projectless:false,messages:path==='/fixture/run.jsonl'?[{role:'user',content:'Scheduled task',timestamp:Date.now()-2000},{role:'assistant',content:[{type:'text',text:'## Run conversation'}],provider:'fixture',model:'reasoning',stopReason:'stop',timestamp:Date.now()-1000}]:[],model,thinkingLevel:'high',availableThinkingLevels:['off','low','high'],contextUsage:usage,isStreaming:false,scheduledTaskSession:path==='/fixture/run.jsonl',eventSequence:0});
 let sampleTask={id:'fixture-task',revision:1,name:'Fixture task',prompt:${JSON.stringify(samplePrompt)},target:{type:'new_session',cwd:'/workspace/pi-app',environment:'local'},schedule:{type:'interval',minutes:60},status:'active',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),nextRunAt:new Date(Date.now()+3600000).toISOString()};
 const promptUpdates=[];
 ipcMain.handle('fixture:promptUpdates',()=>promptUpdates);
 ipcMain.handle('fixture:replacePrompt',(_,prompt)=>{
   sampleTask={...sampleTask,prompt,revision:sampleTask.revision+1};
 });
 ipcMain.handle('scheduled:update',(_,id,patch,revision)=>{
   promptUpdates.push({id,patch,revision});
   if(id!==sampleTask.id || revision!==sampleTask.revision) return {ok:false,status:409,error:'Stale task'};
   sampleTask={...sampleTask,...patch,revision:revision+1};
   return {ok:true,value:sampleTask};
 });
 const runDates=${JSON.stringify(runDates)};
 const sampleRun={id:'fixture-run',taskId:'fixture-task',taskName:'Fixture task',status:'succeeded',trigger:'schedule',scheduledFor:runDates.latest,createdAt:runDates.latest,startedAt:runDates.latest,finishedAt:runDates.latest,sessionId:'fixture-run-session',sessionPath:'/fixture/run.jsonl',cwd:'/workspace/pi-app',summary:${JSON.stringify(sampleRunOutput.slice(0, 12_000))}};
 const olderRun=(id,time)=>({...sampleRun,id,taskName:id,scheduledFor:time,createdAt:time,startedAt:time,finishedAt:time,sessionId:undefined,sessionPath:undefined,summary:'Older result',readAt:time});
 const runs=[olderRun('fixture-oldest',runDates.oldest),sampleRun,olderRun('fixture-yesterday',runDates.yesterday),olderRun('fixture-earlier',runDates.earlier)];
 const tasks=()=>({tasks:[sampleTask],runs,serverTime:new Date().toISOString(),defaultPermissionMode:'workspace-write',dedicatedRoot:'/fixture/home/pi-workspace/scheduled_tasks',unreadCount:runs.filter(run=>!run.readAt).length});
 const setRunRead=(id,read)=>{
   const run=runs.find(run=>run.id===id);
   if(!run) return {ok:false,status:404,error:'Unknown run'};
   if(read) run.readAt ??= new Date().toISOString();
   else delete run.readAt;
   return {ok:true,value:run};
 };
 ipcMain.handle('scheduled:markRead',(_,id)=>setRunRead(id,true));
 ipcMain.handle('scheduled:markUnread',(_,id)=>setRunRead(id,false));
 ipcMain.handle('app:info',()=>({cwd:'/workspace/pi-app',folders:['/workspace/pi-app'],version:'fixture',contextFiles:true,bashMaxWaitMs:10000}));
 ipcMain.handle('pi:init',()=>snapshot());
 ipcMain.handle('pi:newSession',()=>snapshot());
 ipcMain.handle('pi:openSession',(_,path)=>snapshot(path));
 ipcMain.handle('pi:contextDetail',(_,path)=>({
   sessionPath:path,sessionId:snapshot(path).sessionId,provider:'fixture',model:model.id,thinkingLevel:'high',
   usage,breakdown:{user:12,assistant:10,toolResults:0,other:20,total:42},categories:[],
   tokens:{input:32,output:10,reasoning:0,imageOutput:null,cacheRead:0,cacheWrite:0,total:42},cost:0,
   userMessages:1,assistantMessages:1,toolCalls:0,toolResults:0,totalMessages:2,createdAt:null,lastActivity:null
 }));
 ipcMain.handle('pi:systemPrompt',(_,path)=>{
   if(path!=='/fixture/run.jsonl')throw new Error('Expected the selected scheduled conversation');
   return 'Scheduled session system prompt';
 });
 ipcMain.handle('pi:listSessions',()=>[]);
 ipcMain.handle('pi:models',()=>models);
 ipcMain.handle('pi:providers',()=>[]);
 ipcMain.handle('bash:list',()=>[]);
 ipcMain.handle('pi:searchSessions',()=>({sessions:[],groups:[],total:0,hasMore:false}));
 ipcMain.handle('scheduled:snapshot',()=>({ok:true,value:tasks()}));
 ipcMain.handle('scheduled:runOutput',(_,runId)=>({ok:true,value:{text:runId==='fixture-run'?${JSON.stringify(sampleRunOutput)}:'Older result'}}));
 ipcMain.handle('scheduled:pickDirectory',()=>({path:'/fixture/picked-folder'}));
 const openedWebLinks=[];
 ipcMain.handle('shell:openExternal',(_,url)=>{openedWebLinks.push(url)});
 ipcMain.handle('fixture:openedWebLinks',()=>openedWebLinks);
 ipcMain.handle('files:read',(_,path)=>({path,relPath:path,kind:'text',size:12}));
 const mutations=[];
 ipcMain.handle('fixture:mutationCalls',()=>[...mutations]);
 for(const channel of ['pi:compact','pi:reload','pi:prompt','pi:setModel','pi:setThinkingLevel','sandbox:setMode','pi:resendMessage','rewind:restore']){
   ipcMain.handle(channel,()=>{mutations.push(channel);throw new Error('Read-only scheduled conversation attempted '+channel)});
 }
 const w=new BrowserWindow({...windowChromeOptions(),width:1280,height:800,minWidth:760,minHeight:560,title:'Scheduled UI check',backgroundColor:'#0b0b0d',webPreferences:{preload:${JSON.stringify(preload)},contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
 ipcMain.on('window:setTheme',(event,theme)=>setWindowTheme(BrowserWindow.fromWebContents(event.sender),theme));
 w.loadFile(${JSON.stringify(join(repo, 'out/renderer/index.html'))});
});app.on('window-all-closed',()=>app.quit());`, resolveDir: repo, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', outfile: main })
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
  for (let index = 0; index < 100 && !page; index++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find((entry) => entry.type === 'page')
    if (!page) await pause(50)
  }
  assert(page)
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map()
  const exceptions = []
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id) }
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, (message) => message.error ? reject(message.error) : resolve(message.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const waitFor = async (expression) => {
    for (let index = 0; index < 100; index++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await pause(100)
    }
    throw new Error(`Timed out: ${expression}\n${JSON.stringify(exceptions)}\n${JSON.stringify(await evaluate("({body:document.body.innerText.slice(0,500),buttons:[...document.querySelectorAll('button')].map(b=>({aria:b.getAttribute('aria-label'),text:b.textContent?.trim().slice(0,50)})).slice(0,30)})"))}\n${output.slice(-2000)}`)
  }
  const click = async (expression) => {
    const point = await evaluate(`(()=>{const r=(${expression}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const screenshot = async (name, clip) => {
    if (!process.env.PI_SCHEDULED_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_SCHEDULED_SCREENSHOT_DIR, { recursive: true })
    await writeFile(join(process.env.PI_SCHEDULED_SCREENSHOT_DIR, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { clip })).data, 'base64'))
  }

  await send('Runtime.enable')
  const emulateTheme = theme => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })
  await emulateTheme('light')
  const scheduledButton = `document.querySelector('.workspace-navigation button[aria-label="Scheduled tasks"], .workspace-navigation button[aria-label="定时任务"], .workspace-navigation button[aria-label="排程任務"]')`
  const navUnreadCount = `(${scheduledButton}?.querySelector('[data-unread-count]')?.textContent ?? '')`
  await waitFor(`${navUnreadCount} === '1'`)
  await click(scheduledButton)
  await waitFor(`[...document.querySelectorAll('button')].some(b=>/^(New task|新建任务)$/.test(b.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-scheduled-prompt] h2')`)
  const taskFilters = await evaluate(`(() => {
    const view = document.querySelector('[data-scheduled-tasks-view]')
    const search = view.querySelector('input[aria-label="Search tasks"],input[aria-label="搜索任务"],input[aria-label="搜尋任務"]')
    const filter = view.querySelector('button[aria-haspopup="listbox"][aria-label="All"],button[aria-haspopup="listbox"][aria-label="全部"]')
    const left = search.parentElement.getBoundingClientRect()
    const right = filter.getBoundingClientRect()
    return {
      search: {font:getComputedStyle(search).fontSize,top:left.top,bottom:left.bottom},
      filter: {font:getComputedStyle(filter).fontSize,top:right.top,bottom:right.bottom},
      clip: {x:left.left-4,y:left.top-4,width:right.right-left.left+8,height:left.height+8,scale:1}
    }
  })()`)
  assert.deepEqual(taskFilters.search,taskFilters.filter,'the task search and status filter share the same text size and frame edges')
  await screenshot('task-filters', taskFilters.clip)
  const promptFacts = await evaluate(`(()=>{const p=document.querySelector('[data-scheduled-prompt]'),r=p.getBoundingClientRect();return{client:p.clientHeight,scroll:p.scrollHeight,tabIndex:p.tabIndex,label:p.getAttribute('aria-label'),heading:p.querySelector('h2')?.textContent,strong:p.querySelector('strong')?.textContent,items:p.querySelectorAll('li').length,runHistoryVisible:!!document.querySelector('[data-scheduled-run-detail]'),x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  assert.ok(promptFacts.scroll > promptFacts.client + 300 && promptFacts.client < 800, `long prompt is independently scrollable: ${JSON.stringify(promptFacts)}`)
  assert.ok(promptFacts.tabIndex === 0 && promptFacts.label && promptFacts.heading === 'Overview' && promptFacts.strong === 'rendered' && promptFacts.items === 48 && !promptFacts.runHistoryVisible, `task detail contains rendered instructions without run history: ${JSON.stringify(promptFacts)}`)
  const { promptBorder, promptFill, darkPrompt } = await evaluate(`(() => {
    const field = getComputedStyle(document.querySelector('[data-scheduled-prompt]').parentElement)
    return { promptBorder: field.borderWidth, promptFill: field.backgroundColor, darkPrompt: document.documentElement.classList.contains('dark') }
  })()`)
  assert.equal(promptFill, darkPrompt ? 'rgb(35, 35, 36)' : 'rgb(255, 255, 255)', 'prompt preview uses the input surface')
  assert.match(promptBorder, /^(0\.5|1)px$/, 'the read-only prompt has a thin border on all four sides')
  const promptLink = href => `document.querySelector(${JSON.stringify(`[data-scheduled-prompt] a[href="${href}"]`)})`
  const siteLink = promptLink(website)
  const monoLink = promptLink(monoWebsite)
  const monoIcon = `${monoLink}?.querySelector('[data-markdown-link-icon]')?.firstElementChild`
  const favicon = `${siteLink}?.firstElementChild?.querySelector('img')`
  const expectFavicon = theme => waitFor(`${favicon}?.src === ${JSON.stringify(faviconData(theme))} && ${favicon}.naturalWidth > 0`)
  await expectFavicon('light')
  await click(siteLink)
  assert.deepEqual(await evaluate('window.__scheduledFixture.openedWebLinks()'), [website], 'the By view default opens a task prompt link in the system browser')
  assert.ok(await evaluate('Boolean(document.querySelector("[data-scheduled-tasks-view]"))'), 'the task page stays open')
  assert.equal(await evaluate(`${siteLink}.textContent`), website, 'the decorated autolink keeps its label')
  assert.equal(await evaluate(`${promptLink('#overview')}.querySelector('img')`), null, 'a fragment link has no icon')
  const fileLink = promptLink('notes.md')
  await waitFor(`${fileLink}.querySelector('img').naturalWidth > 0`)
  const iconLayout = link => evaluate(`(() => {
    const anchor = ${link};
    const image = anchor.querySelector('[data-markdown-link-icon]').firstElementChild;
    const box = image.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(image).paddingRight);
    const label = document.createRange();
    label.setStart(anchor.lastChild, 0);
    label.setEnd(anchor.lastChild, 1);
    return {
      width: box.width - padding, height: box.height, leadingSpace: anchor.previousSibling.textContent,
      gap: label.getBoundingClientRect().left - box.right + padding
    };
  })()`)
  const webLayout = await iconLayout(siteLink)
  const fileLayout = await iconLayout(fileLink)
  assert.deepEqual(webLayout, fileLayout, 'web and file images share the same canvas and surrounding spacing')
  const expectMonoFavicon = async theme => {
    await waitFor(monoIcon)
    assert.deepEqual(await iconLayout(monoLink), webLayout, `the ${theme} monochrome icon preserves the link canvas and spacing`)
    // Sample the painted disc and its transparent corner, not just the declared
    // color: a failed mask or an unmasked solid square must not pass. Allow for
    // the first compositor frames after a theme change or offline reload.
    let pixels
    for (let attempt = 0; attempt < 10; attempt++) {
      const clip = await evaluate(`(() => {
        const box = ${monoIcon}.getBoundingClientRect();
        const side = Math.round(box.height);
        return { x: Math.round(box.left), y: Math.round(box.top), width: side, height: side, scale: 1 };
      })()`)
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip })
      pixels = await evaluate(`(async () => {
        const image = new Image();
        image.src = 'data:image/png;base64,${data}';
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 5;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0, 5, 5);
        const rgb = i => [...ctx.getImageData(i, i, 1, 1).data].slice(0, 3);
        return { center: rgb(2), corner: rgb(0) };
      })()`)
      const light = theme === 'light'
      if (pixels.center.every(c => light ? c < 40 : c > 215) && pixels.corner.every(c => light ? c > 175 : c < 80)) return
      await pause(50)
    }
    assert.fail(`expected a visible ${theme === 'light' ? 'black' : 'white'} favicon on the ${theme} surface: ${JSON.stringify(pixels)}`)
  }
  await expectMonoFavicon('light')
  const clips = await evaluate(`(() => {
    const image = ${favicon};
    const box = image.getBoundingClientRect();
    const trailing = parseFloat(getComputedStyle(image).paddingRight);
    return [box.left - 1, box.left + 1.5, box.right - trailing / 2].map(x => ({
      x: Math.floor(x), y: Math.ceil(box.top) + 1, width: 1, height: 1, scale: 1
    }));
  })()`)
  const capturedPixels = async () => {
    const pixels = []
    for (const clip of clips) pixels.push((await send('Page.captureScreenshot', { format: 'png', clip })).data)
    return pixels
  }
  const unselected = await capturedPixels()
  const selectedLabel = await evaluate(`(() => {
    const selection = getSelection();
    selection.selectAllChildren(${siteLink});
    return selection.toString();
  })()`)
  assert.equal(selectedLabel, website, 'selection preserves the URL text')
  await evaluate(`getSelection().selectAllChildren(${siteLink}.parentElement)`)
  const selected = await capturedPixels()
  for (const [index, part] of ['leading space', 'favicon', 'trailing space'].entries()) {
    assert.notEqual(selected[index], unselected[index], `native selection highlights the ${part}`)
  }
  await evaluate('getSelection().removeAllRanges()')
  await emulateTheme('dark')
  await expectFavicon('dark')
  await expectMonoFavicon('dark')
  assert.deepEqual(await iconLayout(siteLink), webLayout, 'choosing the dark favicon preserves the native link box')
  assert.equal(faviconRequests.filter(path => path === '/docs').length, 1, 'theme changes reuse the page icon declarations')
  assert.ok(!faviconRequests.includes('/script.js') && !faviconRequests.includes('/unrelated.png'), 'reading favicon declarations leaves the rest of the page inert')
  await emulateTheme('light')
  await expectFavicon('light')
  await expectMonoFavicon('light')
  for (const path of ['/mono', '/mono.svg']) {
    assert.equal(faviconRequests.filter(url => url === path).length, 1, `theme changes reuse ${path} without another request`)
  }
  await screenshot('task-prompt-top')
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: promptFacts.x, y: promptFacts.y, deltaX: 0, deltaY: 420 })
  await waitFor(`document.querySelector('[data-scheduled-prompt]').scrollTop > 50`)
  await screenshot('task-prompt')

  const taskButton = (label, scope = '[data-scheduled-tasks-view]') =>
    `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(button => ${label}.test(button.textContent.trim()))`
  const editContent = taskButton(/^(Edit task content|编辑任务内容|編輯任務內容)$/)
  const editConfig = taskButton(/^(Edit task configuration|编辑任务配置|編輯任務設定)$/)
  const cancelEdit = taskButton(/^(Cancel|取消)$/)
  const saveContent = taskButton(/^(Save|保存|儲存)$/)
  const source = `document.querySelector('textarea[data-scheduled-prompt-source]')`
  const header = `document.querySelector('[data-scheduled-task-detail="fixture-task"] > header')`
  const assertEditRow = async (...edits) => {
    const { tops, gaps, inHeader } = await evaluate(`(() => {
      const header = ${header};
      const actions = [${edits.join(', ')}, ${editConfig}];
      const boxes = actions.map(action => action.getBoundingClientRect());
      return {
        inHeader: actions.every(action => header.contains(action)),
        tops: Array.from(header.querySelectorAll('button'), button => button.getBoundingClientRect().top),
        gaps: boxes.slice(1).map((box, index) => box.left - boxes[index].right)
      };
    })()`)
    assert.ok(inHeader && Math.max(...tops) - Math.min(...tops) < 1, 'the edit actions stay in the task header row')
    assert.ok(gaps.every(gap => gap >= 0 && gap <= 12), 'the content controls sit beside the configuration action')
  }
  const enterSource = async () => {
    await click(editContent)
    await waitFor(`${source} && document.activeElement === ${source}`)
    await assertEditRow(cancelEdit, saveContent)
  }
  const replaceSource = async (value) => {
    await evaluate(`${source}.focus(); ${source}.select()`)
    await send('Input.insertText', { text: value })
    await waitFor(`${source}.value === ${JSON.stringify(value)}`)
  }
  const submitted = () => evaluate('window.__scheduledFixture.promptUpdates()')
  await assertEditRow(editContent)
  const detailLayout = selector => evaluate(`(() => {
    const detail = document.querySelector(${JSON.stringify(selector)});
    const header = detail.querySelector('header');
    const body = header.nextElementSibling;
    const style = getComputedStyle(header);
    return {
      separator: parseFloat(style.borderBottomWidth),
      separatorStyle: style.borderBottomStyle,
      separatorColor: style.borderBottomColor,
      headerInset: header.querySelector('h2').getBoundingClientRect().left - detail.getBoundingClientRect().left,
      bodyInset: body.firstElementChild.getBoundingClientRect().left - detail.getBoundingClientRect().left,
      contentGap: body.firstElementChild.getBoundingClientRect().top - header.getBoundingClientRect().bottom
    };
  })()`)
  const taskLayout = await detailLayout('[data-scheduled-task-detail="fixture-task"]')
  assert.ok(taskLayout.separator > 0 && taskLayout.separatorStyle === 'solid', 'the task header has a horizontal separator')
  const promptFontSize = await evaluate(`getComputedStyle(document.querySelector('[data-scheduled-prompt] [data-markdown] p')).fontSize`)
  await enterSource()
  assert.equal(await evaluate(`${source}.value`), samplePrompt, 'only the task instructions open as raw Markdown')
  assert.equal(await evaluate(`getComputedStyle(${source}).fontSize`), promptFontSize, 'Markdown preview and source editing use the same body font size')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-scheduled-prompt], [role="dialog"]'))`), false, 'source edits take place in the detail without opening the full editor')
  const sourceStyle = await evaluate(`(() => {
    const field = ${source}.parentElement;
    const style = getComputedStyle(field);
    return {
      border: style.borderWidth,
      fill: style.backgroundColor,
      wrapper: getComputedStyle(field.parentElement).backgroundColor
    };
  })()`)
  assert.deepEqual(sourceStyle, { border: promptBorder, fill: promptFill, wrapper: 'rgba(0, 0, 0, 0)' }, 'the source editor shares the four-sided preview frame')
  await screenshot('task-prompt-source')
  await replaceSource('  ')
  await click(saveContent)
  await waitFor(`${source}?.getAttribute('aria-invalid') === 'true'`)
  assert.deepEqual(await submitted(), [], 'blank instructions are blocked before dispatch')
  await replaceSource('# Discarded draft')
  await click(cancelEdit)
  await waitFor(`document.activeElement === ${editContent}`)
  assert.equal(await evaluate(`document.querySelector('[data-scheduled-prompt] h2').textContent`), 'Overview', 'cancelling restores the saved preview')
  assert.deepEqual(await submitted(), [], 'cancelling makes no write')

  const editedPrompt = '    indented Markdown\n\n' + samplePrompt.replace('## Overview', '## Saved instructions') + '  \n'
  await enterSource()
  await replaceSource(editedPrompt)
  await click(saveContent)
  await waitFor(`document.querySelector('[data-scheduled-prompt] h2')?.textContent === 'Saved instructions'`)
  assert.deepEqual(await submitted(), [{ id: 'fixture-task', revision: 1, patch: { prompt: editedPrompt } }], 'save sends only the exact Markdown and the selected task revision')

  await enterSource()
  assert.equal(await evaluate(`${source}.value`), editedPrompt, 'saved indentation and trailing whitespace round-trip')
  await replaceSource('## Local draft')
  const newerPrompt = editedPrompt.replace('## Saved instructions', '## Updated elsewhere')
  await evaluate(`window.__scheduledFixture.replacePrompt(${JSON.stringify(newerPrompt)})`)
  await click(saveContent)
  await waitFor(`[...document.querySelectorAll('[role="alert"]')].some(alert => /changed elsewhere|在别处修改|在別處修改/.test(alert.textContent))`)
  assert.equal(await evaluate(`${source}.value`), '## Local draft', 'a revision conflict preserves the source draft')
  assert.deepEqual((await submitted()).at(-1), { id: 'fixture-task', revision: 2, patch: { prompt: '## Local draft' } })
  await click(cancelEdit)
  await waitFor(`document.querySelector('[data-scheduled-prompt] h2')?.textContent === 'Updated elsewhere'`)

  const modal = `[role="dialog"][aria-modal="true"]`
  await click(editConfig)
  await waitFor(`document.querySelector('${modal} textarea')`)
  assert.equal(await evaluate(`document.querySelector('${modal} textarea').value`), newerPrompt, 'the full editor opens the same saved source')
  assert.ok(await evaluate(`Boolean(document.querySelector('${modal} button[aria-label="Schedule"],${modal} button[aria-label="时间规则"],${modal} button[aria-label="時間規則"]'))`), 'the full editor also opens the schedule fields')
  await evaluate(`${taskButton(/^(Cancel|取消)$/, modal)}.click()`)
  await waitFor(`!document.querySelector('${modal}')`)

  await pause(250)
  const start = await evaluate('performance.now()')
  await click(`[...document.querySelectorAll('button')].find(b=>/^(New task|新建任务)$/.test(b.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[role="dialog"][aria-modal="true"]')`)
  const openMs = (await evaluate('performance.now()')) - start
  await pause(350)
  await screenshot('editor')

  const layout = await evaluate(`(()=>{const d=document.querySelector(${JSON.stringify(modal)}),s=d.querySelector('[data-fade-scroll]'),r=d.getBoundingClientRect();return{width:r.width,height:r.height,scroll:s.scrollHeight,client:s.clientHeight,model:!!d.querySelector('button[aria-controls="scheduled-model-picker-panel"]'),sandbox:!!d.querySelector('button[aria-label="Sandbox mode"],button[aria-label="沙箱模式"]')}})()`)
  assert.ok(layout.width > 800 && layout.height < 700, `compact wide dialog: ${JSON.stringify(layout)}`)
  assert.ok(layout.scroll <= layout.client + 2, `default editor fits without body scrolling: ${JSON.stringify(layout)}`)
  assert.ok(layout.model && layout.sandbox, 'editor uses the shared composer model and permission controls')
  const pickerFaces = await evaluate(`(() => {
    const editor = document.querySelector(${JSON.stringify(modal)})
    return [...editor.querySelectorAll('button[aria-haspopup="listbox"],button[aria-controls="scheduled-model-picker-panel"],[data-scheduled-time] button[aria-haspopup="dialog"]')]
      .map(button => {
        const style = getComputedStyle(button)
        return { height:button.getBoundingClientRect().height, fill:style.backgroundColor, border:style.borderWidth, shadow:style.boxShadow }
      })
  })()`)
  assert.ok(pickerFaces.length >= 6 && new Set(pickerFaces.map(face=>face.height)).size === 1,
    `the form's selects, model, permission and time pickers share one height: ${JSON.stringify(pickerFaces)}`)
  assert.ok(pickerFaces.every(face => face.border === promptBorder && face.fill === promptFill && face.shadow === 'none'),
    `form pickers share the flat, single prompt frame: ${JSON.stringify(pickerFaces)}`)
  // The model trigger is elastic: it shows the whole label whenever the row has
  // room and only truncates inside the row's width.
  const modelFit = () => evaluate(`(()=>{const trigger=document.querySelector(${JSON.stringify(`${modal} button[aria-controls="scheduled-model-picker-panel"]`)}),field=trigger.closest('div.flex.flex-col'),box=trigger.getBoundingClientRect(),fieldBox=field.getBoundingClientRect(),labels=[...trigger.querySelectorAll('span.truncate')];return{button:+box.width.toFixed(1),field:+fieldBox.width.toFixed(1),inside:+(fieldBox.right-box.right).toFixed(1),labels:labels.map(label=>({client:label.clientWidth,scroll:label.scrollWidth}))}})()`)
  const compactModel = await modelFit()
  assert.ok(compactModel.labels.length >= 1 && compactModel.labels.every(label => label.client === label.scroll) && compactModel.button < compactModel.field - 20, `the default model labels are shown in full: ${JSON.stringify(compactModel)}`)
  const modelLabel = `${modal} button[aria-controls="scheduled-model-picker-panel"] span.truncate`
  await evaluate(`(()=>{const label=document.querySelector(${JSON.stringify(modelLabel)});label.dataset.original=label.textContent;label.textContent='A long model name that keeps growing until the row runs out of room';return 'ok'})()`)
  const grownModel = await modelFit()
  assert.ok(grownModel.button > compactModel.button + 40 && grownModel.inside >= -1 && grownModel.labels[0].scroll > grownModel.labels[0].client, `a long model label grows to the row and truncates inside it: ${JSON.stringify(grownModel)}`)
  await evaluate(`(()=>{const label=document.querySelector(${JSON.stringify(modelLabel)});label.textContent=label.dataset.original;delete label.dataset.original;return 'ok'})()`)
  // Field titles sit flush with the control below them (no label inset of their
  // own), share one colour, and keep one gap to that control; edit items keep one
  // roomier rhythm, measured from each field wrapper to the next one that starts
  // below it (a side-by-side pair is not a vertical step). Insets are measured
  // against the parent's CONTENT box, so a padded column never reads as an indent.
  const titleFacts = await evaluate(`(()=>{const d=document.querySelector(${JSON.stringify(modal)}),titles=[...d.querySelectorAll('[data-scheduled-field-title]')],box=e=>({l:e.getBoundingClientRect().left,p:parseFloat(getComputedStyle(e).paddingLeft)}),inset=e=>{const a=box(e),b=box(e.parentElement);return Math.round(a.l+a.p-b.l-b.p)},gap=e=>Math.round(e.nextElementSibling.getBoundingClientRect().top-e.getBoundingClientRect().bottom),fields=titles.map(t=>({name:t.textContent?.trim(),r:t.parentElement.getBoundingClientRect()})),steps=[];for(const f of fields){const next=fields.filter(o=>o.r.top>=f.r.bottom-1).sort((a,b)=>a.r.top-b.r.top)[0];if(next)steps.push({from:f.name,to:next.name,gap:Math.round(next.r.top-f.r.bottom)})};return{count:titles.length,insets:[...new Set(titles.map(inset))],colors:[...new Set(titles.map(e=>getComputedStyle(e).color))],gaps:[...new Set(titles.map(gap))],steps}})()`)
  assert.ok(titleFacts.count >= 6 && titleFacts.insets.length === 1 && titleFacts.insets[0] === 0, `every field title is flush with its control: ${JSON.stringify(titleFacts)}`)
  assert.equal(titleFacts.colors.length, 1, `every field title shares one colour: ${JSON.stringify(titleFacts.colors)}`)
  assert.ok(titleFacts.gaps.length === 1 && titleFacts.gaps[0] >= 8, `every field title keeps one gap to its control: ${JSON.stringify(titleFacts.gaps)}`)
  const byGap = new Map()
  for (const step of titleFacts.steps) byGap.set(step.gap, (byGap.get(step.gap) ?? 0) + 1)
  const commonGap = [...byGap.entries()].sort((a, b) => b[1] - a[1])[0][0]
  // The model field sits behind a divider, so its own step is the one wider one
  // (rhythm + the divider's 12px padding); everything else is the shared rhythm.
  assert.ok([...byGap.keys()].every(gap => gap >= 16) && commonGap === 20, `edit items keep a 20px rhythm: ${JSON.stringify(titleFacts.steps)}`)
  const editorAlignment = () => evaluate(`(()=>{const d=document.querySelector(${JSON.stringify(modal)}),labels=[...d.querySelectorAll('span')],top=(en,zh)=>labels.find(e=>[en,zh].includes(e.textContent?.trim()))?.getBoundingClientRect().top;return{target:top('Run in','执行位置'),permission:top('Permissions','权限'),project:top('Project directory','项目目录'),status:top('Save as','保存状态'),projectHint:/Each run uses a folder named|每次运行使用当天日期命名的子目录/.test(d.textContent??'')}})()`)
  const assertAligned = async (schedule) => {
    const rows = await editorAlignment()
    assert.ok(Number.isFinite(rows.target) && Number.isFinite(rows.permission) && Math.abs(rows.target - rows.permission) <= 2, `${schedule}: permission aligns with run location: ${JSON.stringify(rows)}`)
    assert.ok(Number.isFinite(rows.project) && Number.isFinite(rows.status) && Math.abs(rows.project - rows.status) <= 2, `${schedule}: save status aligns with project directory: ${JSON.stringify(rows)}`)
    assert.equal(rows.projectHint, false, `${schedule}: project selector has no explanatory line`)
  }
  await assertAligned('daily')

  // The right column shares its rows with the left one, so the schedule controls
  // must keep one height: the interval number field may not be shorter than the
  // daily time/zone row, or the dialog visibly shrinks on switching kind.
  const chooseSchedule = async (pattern, ready) => {
    await click(`document.querySelector(${JSON.stringify(`${modal} button[aria-label="Schedule"],${modal} button[aria-label="时间规则"]`)})`)
    await waitFor(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].some(button => ${pattern}.test(button.textContent?.trim() ?? ''))`)
    await click(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(button => ${pattern}.test(button.textContent?.trim() ?? ''))`)
    await waitFor(ready)
    await pause(600)
  }
  const dialogHeight = () => evaluate(`document.querySelector(${JSON.stringify(modal)}).getBoundingClientRect().height`)
  const dailyHeight = await dialogHeight()
  await chooseSchedule(/^(Interval|间隔)$/, `document.querySelector(${JSON.stringify(modal)})?.querySelector('input[inputmode="numeric"]')`)
  const intervalHeight = await dialogHeight()
  assert.ok(Math.abs(intervalHeight - dailyHeight) <= 1, `daily → interval keeps the editor height: ${dailyHeight} → ${intervalHeight}`)
  await chooseSchedule(/^(Daily|每天)$/, `document.querySelector(${JSON.stringify(modal)})?.querySelector('[data-scheduled-time]')`)

  const recurringTrigger = `document.querySelector(${JSON.stringify(`${modal} [data-scheduled-time] button[aria-haspopup="dialog"]`)})`
  assert.equal(await evaluate(`getComputedStyle(${recurringTrigger}).fontSize`), '14px')
  await evaluate(`(()=>{window.__timeFrames=[];const until=performance.now()+500;const sample=()=>{if(performance.now()>until)return;const p=[...document.querySelectorAll('[data-morph-popover-portal]')].find(e=>e.querySelector('[data-time-picker-grid]'));if(p){const surface=p.querySelector('[role=dialog]');window.__timeFrames.push({visible:getComputedStyle(p).visibility==='visible',width:surface.offsetWidth,height:surface.offsetHeight,populated:p.querySelectorAll('[data-time-picker-grid=hour] button').length,opacity:+getComputedStyle(p).opacity})}requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`)
  await click(recurringTrigger)
  await waitFor(`document.querySelector('[data-time-picker-grid="hour"]')`)
  await pause(520)
  const timeFrames = await evaluate(`window.__timeFrames.filter(frame=>frame.visible)`)
  assert.ok(timeFrames.length > 1 && timeFrames.every((frame) => frame.width===timeFrames[0].width && frame.height===timeFrames[0].height && frame.populated===24), `time picker has complete content and resting layout from its first frame: ${JSON.stringify(timeFrames.slice(0,3))}`)
  assert.equal(timeFrames.at(-1).opacity, 1, 'the time picker finishes its shared entrance')
  assert.equal(await evaluate(`document.querySelectorAll('[data-time-picker-grid="hour"] button').length`), 24)

  // Switching phase swaps the pressed number. A cell from the hour grid may not
  // keep its fill on the same index while the minute grid's selection appears.
  await evaluate(`(()=>{window.__phaseFrames=[];const until=performance.now()+450;const filled=button=>[button,...button.querySelectorAll('span')].some(node=>{const color=getComputedStyle(node).backgroundColor;return color!=='rgba(0, 0, 0, 0)'&&color!=='transparent'});const sample=()=>{const grid=document.querySelector('[data-time-picker-grid="minute"]');if(grid)window.__phaseFrames.push([...grid.querySelectorAll('button')].filter(filled).map(button=>button.textContent?.trim()));if(performance.now()<until)requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`)
  await click(`[...document.querySelectorAll('[data-time-picker-phase] [role="tab"]')].find(tab=>/^(Minute|分)$/.test(tab.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-time-picker-grid="minute"]')`)
  await pause(500)
  const phaseFrames = await evaluate(`window.__phaseFrames`)
  assert.ok(phaseFrames.length > 2 && phaseFrames.every(labels => labels.length === 1 && labels[0] === '00'), `phase switch highlights only the selected minute: ${JSON.stringify(phaseFrames.slice(0, 8))}`)
  await click(`[...document.querySelectorAll('[data-time-picker-phase] [role="tab"]')].find(tab=>/^(Hour|时)$/.test(tab.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-time-picker-grid="hour"]')`)
  await pause(300)

  const minuteStart = await evaluate('performance.now()')
  await click(`document.querySelectorAll('[data-time-picker-grid="hour"] button')[10]`)
  await waitFor(`document.querySelector('[data-time-picker-grid="minute"]')`)
  const minuteMs = (await evaluate('performance.now()')) - minuteStart
  assert.ok(minuteMs < 700, `60-minute grid responds promptly (${Math.round(minuteMs)}ms)`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-time-picker-grid="minute"] button').length`), 60)
  await click(`document.querySelectorAll('[data-time-picker-grid="minute"] button')[15]`)
  await waitFor(`${recurringTrigger}.textContent.includes('10:15')`)
  assert.ok(await evaluate(`!document.querySelector(${JSON.stringify(modal)}).querySelector('[data-scheduled-time] input,[data-scheduled-time] button[aria-haspopup="listbox"]')`), 'recurring time uses one dedicated picker')

  const menuFacts = async (trigger) => {
    await evaluate(`(()=>{const t=${trigger},p=document.getElementById(t.getAttribute('aria-controls'));window.__scheduledMenuFrames=[];const until=performance.now()+550;const sample=()=>{if(performance.now()>until)return;const inner=p.firstElementChild;window.__scheduledMenuFrames.push({visible:getComputedStyle(p).visibility!=='hidden'&&p.getAttribute('aria-hidden')==='false',width:p.offsetWidth,naturalHeight:inner?.offsetHeight??0});requestAnimationFrame(sample)};requestAnimationFrame(sample)})()`)
    await click(trigger)
    await pause(570)
    return evaluate(`(()=>{const t=${trigger},p=document.getElementById(t.getAttribute('aria-controls')),m=document.querySelector(${JSON.stringify(modal)}),r=p.getBoundingClientRect(),b=m?.getBoundingClientRect(),hit=document.elementFromPoint(r.left+Math.min(20,r.width/2),r.top+Math.min(20,r.height/2)),frames=window.__scheduledMenuFrames.filter(f=>f.visible);return{open:p.getAttribute('aria-hidden')==='false',outside:b?r.bottom>b.bottom||r.top<b.top:null,topmost:!!hit&&p.contains(hit),position:getComputedStyle(p).position,width:r.width,height:r.height,first:frames[0],last:frames.at(-1)}})()`)
  }
  const stableFirstFrame = (name, facts) => {
    assert.ok(facts.first && facts.last, `${name}: sampled first visible frame`)
    assert.ok(Math.abs(facts.first.width - facts.last.width) <= 1, `${name}: width does not flash on first open: ${JSON.stringify(facts)}`)
    assert.ok(Math.abs(facts.first.naturalHeight - facts.last.naturalHeight) <= 1, `${name}: content height does not flash on first open: ${JSON.stringify(facts)}`)
  }
  const permissionTrigger = `document.querySelector(${JSON.stringify(`${modal} button[aria-label="Sandbox mode"],${modal} button[aria-label="沙箱模式"]`)})`

  // The project directory is a plain dropdown — no typing surface — and the
  // folder dialog is its own row, set apart from the known folders.
  const projectTrigger = `document.querySelector(${JSON.stringify(`${modal} button[aria-label="Project directory"],${modal} button[aria-label="项目目录"]`)})`
  const projectField = await evaluate(`(()=>{const t=${projectTrigger};return{tag:t.tagName,typed:!!document.querySelector(${JSON.stringify('input[aria-label="Project directory"],input[aria-label="项目目录"]')}),font:getComputedStyle(t).fontSize}})()`)
  assert.ok(projectField.tag === 'BUTTON' && !projectField.typed && projectField.font === '14px', `project directory is a dropdown button, not a text field: ${JSON.stringify(projectField)}`)
  const projectMenu = await menuFacts(projectTrigger)
  assert.ok(projectMenu.open && projectMenu.topmost && projectMenu.position === 'fixed', `project directory menu escapes the dialog: ${JSON.stringify(projectMenu)}`)
  stableFirstFrame('project directory', projectMenu)
  const projectRows = await evaluate(`(()=>{const p=document.getElementById(${projectTrigger}.getAttribute('aria-controls')),rows=[...p.querySelectorAll('[role="option"]')],browse=rows.at(-1);return{options:rows.map(r=>r.textContent?.trim()),separated:browse?.parentElement?.previousElementSibling?.getAttribute('role')==='separator',folders:rows.length-1}})()`)
  assert.ok(projectRows.folders >= 1 && projectRows.separated && /^(Choose a folder|选择目录)/.test(projectRows.options.at(-1) ?? ''), `folder picker is a separated row below the known folders: ${JSON.stringify(projectRows)}`)
  await screenshot('project-directory')
  await click(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(b=>/^(Choose a folder|选择目录)/.test(b.textContent?.trim()??''))`)
  await waitFor(`${projectTrigger}.textContent.includes('/fixture/picked-folder')`)
  const permission = await menuFacts(permissionTrigger)
  assert.ok(permission.open && permission.topmost && permission.position === 'fixed', `permission menu escapes the dialog: ${JSON.stringify(permission)}`)
  stableFirstFrame('permissions', permission)
  await screenshot('permissions')
  await click(permissionTrigger)

  // The project directory and schedule selects are both listbox buttons, so the
  // schedule one is addressed by name rather than by form order.
  const scheduleTrigger = `document.querySelector(${JSON.stringify(`${modal} button[aria-label="Schedule"],${modal} button[aria-label="时间规则"]`)})`
  const schedule = await menuFacts(scheduleTrigger)
  assert.ok(schedule.open && schedule.topmost && schedule.position === 'fixed', `schedule select escapes the dialog: ${JSON.stringify(schedule)}`)
  stableFirstFrame('schedule', schedule)
  const scheduleOptions = await evaluate(`[...document.getElementById(${scheduleTrigger}.getAttribute('aria-controls')).querySelectorAll('[role="option"]')].map(e=>e.textContent?.trim())`)
  assert.ok(!scheduleOptions.some(label => /^(Weekly|每周)$/.test(label ?? '')), `new tasks offer no weekly schedule: ${JSON.stringify(scheduleOptions)}`)
  await click(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(b=>/^(Once|单次)$/.test(b.textContent?.trim()??''))`)
  await waitFor(`document.querySelector(${JSON.stringify(modal)})?.querySelector('[data-scheduled-datetime]')`)
  await assertAligned('once')
  const dateTimeTrigger = `document.querySelector(${JSON.stringify(`${modal} [data-scheduled-datetime] button[aria-haspopup="dialog"]`)})`
  assert.equal(await evaluate(`getComputedStyle(${dateTimeTrigger}).fontSize`), '14px')
  assert.ok(await evaluate(`!document.querySelector(${JSON.stringify(modal)}).querySelector('[data-scheduled-datetime] input,[data-scheduled-datetime] button[aria-haspopup="listbox"]')`), 'one-time date and HH:mm use one dedicated picker')
  await click(dateTimeTrigger)
  await waitFor(`document.querySelector('[data-scheduled-calendar]')`)
  // The beUI calendar always renders a 6×7 grid of cells; only real dates get buttons.
  assert.equal(await evaluate(`document.querySelectorAll('[data-scheduled-calendar] td[role="gridcell"]').length`), 42)
  await click(`document.querySelector('button[data-scheduled-datetime-tab="time"]')`)
  await waitFor(`document.querySelector('[data-time-picker-grid="hour"]')`)
  await click(`document.querySelectorAll('[data-time-picker-grid="hour"] button')[11]`)
  await waitFor(`document.querySelector('[data-time-picker-grid="minute"]')`)
  await pause(250)
  await screenshot('date-time')
  await click(`document.querySelectorAll('[data-time-picker-grid="minute"] button')[20]`)
  await waitFor(`${dateTimeTrigger}.textContent.includes('11:20')`)

  const modelTrigger = `document.querySelector(${JSON.stringify(`${modal} button[aria-controls="scheduled-model-picker-panel"]`)})`
  const modelStart = await evaluate('performance.now()')
  await click(modelTrigger)
  await waitFor(`document.getElementById('scheduled-model-picker-panel')?.getAttribute('aria-hidden')==='false'&&getComputedStyle(document.getElementById('scheduled-model-picker-panel')).visibility==='visible'`)
  const modelMs = (await evaluate('performance.now()')) - modelStart
  const modelFacts = await evaluate(`(()=>{const p=document.getElementById('scheduled-model-picker-panel'),r=p.getBoundingClientRect(),hit=document.elementFromPoint(r.left+20,r.top+20);return{count:p.querySelectorAll('[data-model-option]').length,height:r.height,topmost:!!hit&&p.contains(hit),position:getComputedStyle(p).position}})()`)
  assert.ok(modelFacts.count === 64 && modelFacts.topmost && modelFacts.position === 'fixed', `shared model picker opens above the dialog with the full catalog: ${JSON.stringify(modelFacts)}`)
  assert.ok(modelMs < 700, `64-model picker becomes visible promptly (${Math.round(modelMs)}ms)`)
  await screenshot('model')
  await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`)
  await waitFor(`document.getElementById('scheduled-model-picker-panel').getAttribute('aria-hidden')==='true'`)
  assert.ok(await evaluate(`document.querySelector(${JSON.stringify(modal)})?.closest('[inert]')===null`), 'Escape dismisses the picker and leaves the editor interactive')
  await click(`[...document.querySelector(${JSON.stringify(modal)}).querySelectorAll('button')].find(b=>/^(Cancel|取消)$/.test(b.textContent?.trim()??''))`)
  await waitFor(`!document.querySelector(${JSON.stringify(modal)})`)
  await click(`[...document.querySelectorAll('nav button')].find(b=>/^(History|历史)/.test(b.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('button[aria-label="Filter runs"],button[aria-label="筛选运行记录"]')`)
  const history = await menuFacts(`document.querySelector('button[aria-label="Filter runs"],button[aria-label="筛选运行记录"]')`)
  assert.ok(history.open && history.topmost && history.position === 'fixed', `history filter opens outside its clipped view: ${JSON.stringify(history)}`)
  stableFirstFrame('history', history)
  await click(`document.querySelector('button[aria-label="Filter runs"],button[aria-label="筛选运行记录"]')`)
  const groupOrder = async () => evaluate(`[...document.querySelectorAll('[data-scheduled-run-group]')].map(group=>({key:group.getAttribute('data-scheduled-run-group'),label:group.querySelector('h3')?.textContent,ids:[...group.querySelectorAll('[data-scheduled-run]')].map(row=>row.getAttribute('data-scheduled-run'))}))`)
  const expectedNewest = [
    { key: localDateKey(runDates.latest), ids: ['fixture-run', 'fixture-earlier'] },
    { key: localDateKey(runDates.yesterday), ids: ['fixture-yesterday'] },
    { key: localDateKey(runDates.oldest), ids: ['fixture-oldest'] }
  ]
  const newestGroups = await groupOrder()
  assert.deepEqual(newestGroups.map(({ key, ids }) => ({ key, ids })), expectedNewest, `history groups local dates newest first: ${JSON.stringify(newestGroups)}`)
  assert.ok(newestGroups.every(({ label }) => label?.trim()), 'every date group has a visible localized heading')
  const historyAlignment = await evaluate(`(() => {
    const textLeft = element => {
      const range = document.createRange();
      range.selectNodeContents(document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode());
      return range.getBoundingClientRect().left;
    };
    return [...document.querySelectorAll('[data-scheduled-run-group]')].every(group => {
      const left = textLeft(group.querySelector('h3'));
      return [...group.querySelectorAll('[data-scheduled-run]')].every(row =>
        [textLeft(row), textLeft(row.lastElementChild)].every(edge => Math.abs(edge - left) < 1));
    });
  })()`)
  assert.ok(historyAlignment, 'history titles and timestamps align with their date heading')
  const sortTrigger = `document.querySelector('button[aria-label="Sort runs by date"],button[aria-label="按日期排序运行记录"]')`
  const sortMenu = await menuFacts(sortTrigger)
  assert.ok(sortMenu.open && sortMenu.topmost && sortMenu.position === 'fixed', `history sort opens above the view: ${JSON.stringify(sortMenu)}`)
  stableFirstFrame('history sort', sortMenu)
  await screenshot('run-history-sort-menu')
  await click(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(button=>/^(Oldest first|最早优先)$/.test(button.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-scheduled-run-group]')?.getAttribute('data-scheduled-run-group')===${JSON.stringify(localDateKey(runDates.oldest))}`)
  const oldestGroups = await groupOrder()
  assert.deepEqual(oldestGroups.map(({ key, ids }) => ({ key, ids })), [...expectedNewest].reverse().map(({ key, ids }) => ({ key, ids: [...ids].reverse() })), `history groups and rows sort oldest first: ${JSON.stringify(oldestGroups)}`)
  await screenshot('run-history-oldest-first')
  const newestMenu = await menuFacts(sortTrigger)
  assert.ok(newestMenu.open && newestMenu.topmost, `history sort reopens: ${JSON.stringify(newestMenu)}`)
  await click(`[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(button=>/^(Newest first|最新优先)$/.test(button.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-scheduled-run-group]')?.getAttribute('data-scheduled-run-group')===${JSON.stringify(localDateKey(runDates.latest))}`)
  await waitFor(`document.querySelector('[data-scheduled-run-output]')?.textContent?.includes('FINAL_OUTPUT_SENTINEL')`)
  const runLink = `document.querySelector('[data-scheduled-run-output] a')`
  await evaluate(`${runLink}.click()`)
  assert.deepEqual(await evaluate('window.__scheduledFixture.openedWebLinks()'), [website, website], 'the By view default opens a rendered run output link in the system browser')
  const historyFacts = await evaluate(`(()=>{const row=document.querySelector('[data-scheduled-run="fixture-run"]'),detail=document.querySelector('[data-scheduled-run-detail="fixture-run"]'),output=detail?.querySelector('[data-scheduled-run-output]'),a=row?.getBoundingClientRect(),b=detail?.getBoundingClientRect();return{row:!!row,detail:!!detail,split:!!a&&!!b&&a.right<=b.left+1,heading:output?.querySelector('h2')?.textContent,strong:output?.querySelector('strong')?.textContent,full:output?.textContent?.includes('FINAL_OUTPUT_SENTINEL'),scroll:output?.scrollHeight,client:output?.clientHeight}})()`)
  assert.ok(historyFacts.row && historyFacts.detail && historyFacts.split && historyFacts.heading === 'Full output' && historyFacts.strong === 'rendered' && historyFacts.full && historyFacts.scroll > historyFacts.client, `history uses list/detail layout and full markdown output: ${JSON.stringify(historyFacts)}`)
  assert.deepEqual(await detailLayout('[data-scheduled-run-detail="fixture-run"]'), taskLayout, 'task and run details share the separator and content spacing')
  const runSurface = await evaluate(String.raw`(() => {
    const detail = document.querySelector('[data-scheduled-run-detail="fixture-run"]');
    const output = detail.querySelector('[data-scheduled-run-output]');
    const label = output.getAttribute('aria-label');
    const backgrounds = [];
    for (let element = output.querySelector('[data-markdown]'); element && element !== detail; element = element.parentElement) {
      backgrounds.push(getComputedStyle(element).backgroundColor);
    }
    return {
      hasAccessibleLabel: Boolean(label),
      hasVisibleLabel: detail.innerText.split('\n').some(line => line.trim() === label),
      transparent: backgrounds.every(color => color === 'rgba(0, 0, 0, 0)')
    };
  })()`)
  assert.deepEqual(runSurface, { hasAccessibleLabel: true, hasVisibleLabel: false, transparent: true }, 'the run output is a labelled scroll region with no visible heading or background panel')
  const historyMetadata = await evaluate(`Array.from(document.querySelectorAll('[data-scheduled-run-detail="fixture-run"] header p'), entry => entry.textContent.trim())`)
  assert.ok(historyMetadata.some(text => /Scheduled for|计划于|計畫於/.test(text)), 'the run header retains scheduled timing')
  assert.ok(historyMetadata.every(text => !/^(Succeeded|成功)\s*·/.test(text)), 'the run header omits the status and trigger line')
  await screenshot('run-history')

  const runRow = `document.querySelector('[data-scheduled-run="fixture-run"]')`
  const runDetail = '[data-scheduled-run-detail="fixture-run"]'
  const unreadDot = `${runRow}?.querySelector('[aria-label]')`
  const markRead = taskButton(/^(Mark read|标为已读|標為已讀)$/, runDetail)
  const markUnread = taskButton(/^(Mark unread|标为未读|標為未讀)$/, runDetail)
  const historyTab = `document.querySelector('[data-scheduled-tasks-view] nav button[aria-current="page"]')`
  const totalRuns = expectedNewest.flatMap(group => group.ids).length
  const showsTotalRuns = `${historyTab}.textContent.trim().endsWith('· ${totalRuns}')`
  const expectUnread = () => waitFor(`${unreadDot} && ${markRead} && ${showsTotalRuns} && ${navUnreadCount} === '1'`)
  const expectRead = () => waitFor(`!(${unreadDot}) && ${markUnread} && ${showsTotalRuns} && ${navUnreadCount} === ''`)
  await expectUnread()
  assert.equal(await evaluate(`Boolean(${markUnread})`), false, 'an unread run only offers Mark read')
  await click(runRow)
  await expectRead()
  await click(markUnread)
  await expectUnread()
  assert.ok(await evaluate(`document.querySelector('${runDetail} [data-scheduled-run-output]').textContent.includes('FINAL_OUTPUT_SENTINEL')`), 'marking unread preserves the opened detail')
  await click(markRead)
  await expectRead()
  await click(markUnread)
  await expectUnread()
  await click(runRow)
  await expectRead()

  await click(markUnread)
  await expectUnread()
  const chooseHistoryFilter = async pattern => {
    await click(`document.querySelector('button[aria-label="Filter runs"],button[aria-label="筛选运行记录"],button[aria-label="篩選執行記錄"]')`)
    const option = `[...document.querySelectorAll('[role="listbox"] button[role="option"]')].find(button => ${pattern}.test(button.textContent.trim()))`
    await waitFor(option)
    await click(option)
  }
  await chooseHistoryFilter(/^(Unread|未读|未讀)$/)
  await waitFor(`${runRow} && !document.querySelector('[data-scheduled-run="fixture-earlier"]')`)
  await click(runRow)
  await waitFor(`!${runRow} && ${markUnread} && ${showsTotalRuns}`)
  assert.ok(await evaluate(`document.querySelector('${runDetail} [data-scheduled-run-output]').textContent.includes('FINAL_OUTPUT_SENTINEL')`), 'reading under the unread filter keeps the opened run in the detail pane')
  await chooseHistoryFilter(/^(All runs|全部运行|全部執行)$/)
  await waitFor(runRow)

  await click(`[...document.querySelectorAll('nav button')].find(b=>/^(Tasks|任务)/.test(b.textContent?.trim()??''))`)
  await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false })
  await waitFor(`document.querySelector('[data-scheduled-task="fixture-task"]')`)
  await click(`document.querySelector('[data-scheduled-task="fixture-task"]')`)
  await waitFor(`document.querySelector('[data-scheduled-prompt]')?.getBoundingClientRect().height > 0`)
  const narrow = await evaluate(`(()=>{const p=document.querySelector('[data-scheduled-prompt]'),r=p.getBoundingClientRect();return{client:p.clientHeight,scroll:p.scrollHeight,top:r.top,bottom:r.bottom,viewport:innerHeight,runHistoryVisible:!!document.querySelector('[data-scheduled-run-detail]')}})()`)
  assert.ok(narrow.scroll > narrow.client && narrow.top >= 0 && narrow.bottom < narrow.viewport && !narrow.runHistoryVisible, `narrow task detail retains an independent prompt scrollport without run history: ${JSON.stringify(narrow)}`)
  await screenshot('task-prompt-narrow')
  await enterSource()
  assert.ok(await evaluate(`(() => {
    const editor = ${source};
    return editor.scrollHeight > editor.clientHeight && editor.getBoundingClientRect().bottom < innerHeight;
  })()`), 'the source scrolls inside the narrow task detail')
  await click(cancelEdit)
  await click(`[...document.querySelectorAll('nav button')].find(b=>/^(History|历史)/.test(b.textContent?.trim()??''))`)
  await waitFor(`document.querySelector('[data-scheduled-run="fixture-run"]')`)
  await click(`document.querySelector('[data-scheduled-run="fixture-run"]')`)
  await waitFor(`document.querySelector('[data-scheduled-run-detail="fixture-run"]')?.getBoundingClientRect().height > 0`)
  await click(`[...document.querySelectorAll('[data-scheduled-run-detail="fixture-run"] button')].find(b=>/^(View conversation|查看对话)$/.test(b.textContent?.trim()??''))`)
  const readOnlyLabel = /^(Read-only · owned by the scheduler|只读 · 由调度器管理|唯讀 · 由排程器管理)$/
  await waitFor(`!document.querySelector('[data-scheduled-tasks-view]') && ${readOnlyLabel}.test(document.querySelector('[data-prompt-editor]')?.textContent.trim())`)
  // The checkpoint entry lives behind the pocket's chevron now, so the pocket
  // has to be open for its absence to mean anything: a scheduled run owns its
  // conversation and must show no rewind affordance at all.
  await click(`document.querySelector('[data-titlebar-more]')`)
  await waitFor(`document.querySelector('[data-titlebar-overflow] [data-titlebar-action="compact"]')`)
  const conversation = await evaluate(`(() => {
    const action = id => document.querySelector('[data-titlebar-overflow] [data-titlebar-action="' + id + '"]');
    const editor = document.querySelector('[data-prompt-editor]');
    const label = editor.textContent.trim();
    const composer = editor.closest('.chat-gutter');
    const send = document.querySelector('button[aria-label="Send prompt"]');
    const model = document.querySelector('button[aria-label="Choose model"],button[aria-label="选择模型"]');
    const permission = document.querySelector('button[aria-label="Sandbox mode"],button[aria-label="沙箱模式"]');
    const messageActions = Array.from(document.querySelectorAll('[data-message-actions] button'), button => button.getAttribute('aria-label') ?? '');
    return {
      composerNotice: ${readOnlyLabel}.test(label) && composer.innerText.split(label).length === 2,
      mainTranscript: document.body.textContent.includes('Run conversation'),
      title: /Scheduled run conversation|定时任务会话/.test(document.body.textContent),
      mutatingActions: ['compact', 'reload'].map(id => ({ id, disabled: action(id)?.disabled === true })),
      inspectionEnabled: action('system-prompt')?.disabled === false,
      editorDisabled: editor.contentEditable === 'false' && editor.getAttribute('aria-disabled') === 'true',
      sendDisabled: send?.disabled === true,
      modelDisabled: model?.disabled === true,
      permissionDisabled: permission?.disabled === true,
      messageMutations: messageActions.filter(label => /^(Edit and resend|Retry response|Continue response|Fork from here|Rewind|编辑并重新发送|重试此回答|从中断处继续|从此处分叉会话|回退)$/.test(label)),
      copyAvailable: messageActions.some(label => /^(Copy message|复制消息)$/.test(label)),
      rewind: Boolean(action('rewind')),
      rail: Boolean(document.querySelector('[data-scheduled-pane]'))
    };
  })()`)
  assert.ok(conversation.composerNotice, 'the scheduler message appears once as content in the disabled editor')
  assert.ok(conversation.mainTranscript && conversation.title && !conversation.rewind && !conversation.rail, `View conversation opens the main read-only transcript without a checkpoint entry: ${JSON.stringify(conversation)}`)
  assert.deepEqual(conversation.mutatingActions, [{ id: 'compact', disabled: true }, { id: 'reload', disabled: true }], 'scheduled conversations disable compaction and reload independently of harmless titlebar additions')
  assert.ok(conversation.editorDisabled && conversation.sendDisabled && conversation.modelDisabled && conversation.permissionDisabled, `scheduled conversations prevent prompt and configuration changes: ${JSON.stringify(conversation)}`)
  assert.deepEqual(conversation.messageMutations, [], 'scheduled transcript offers no edit, retry, continue, fork or rewind actions')
  assert.ok(conversation.copyAvailable && !conversation.inspectionEnabled, 'read-only conversations retain copy and use the rail for prompt inspection')
  await evaluate(`(()=>{for(const selector of ['[data-titlebar-action="compact"]','[data-titlebar-action="reload"]','button[aria-label="Send prompt"]','button[aria-label="Choose model"],button[aria-label="选择模型"]','button[aria-label="Sandbox mode"],button[aria-label="沙箱模式"]'])document.querySelector(selector)?.click();document.querySelector('[data-prompt-editor]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`)
  await pause(100)
  assert.deepEqual(await evaluate('window.__scheduledFixture.mutationCalls()'), [], 'disabled controls and Enter cannot dispatch scheduled-session mutations')
  await click(`document.querySelector('[data-titlebar-more]')`)
  const contextRing = `document.querySelector('button[aria-label="Context usage"],button[aria-label="上下文用量"]')`
  await click(contextRing)
  // The ring shows an estimate. System prompt inspection lives in the Context rail.
  await waitFor(`${contextRing}.getAttribute('aria-controls')`)
  const contextId = await evaluate(`${contextRing}.getAttribute('aria-controls')`)
  const contextPopover = `document.getElementById(${JSON.stringify(contextId)})`
  await waitFor(`${contextPopover}?.innerText.includes('~42 / 128.0K')`)
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor(`!${contextPopover}`)
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'C', code: 'KeyC', modifiers: 10, windowsVirtualKeyCode: 67 })
  await waitFor(`document.querySelector('[data-sidebar-tab="context"] [role=tab][aria-selected="true"]')`)
  const promptToggle = "document.querySelector('[data-context-system-prompt] button[aria-expanded]')"
  await waitFor(`(() => {
    const button = ${promptToggle};
    if (button?.getAttribute('aria-expanded') !== 'false') return false;
    const rect = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })()`)
  await click(promptToggle)
  await waitFor(`document.querySelector('[data-system-prompt-text]')?.textContent==='Scheduled session system prompt'`)
  await screenshot('run-conversation')

  const requestsBeforeReload = faviconRequests.length
  faviconOffline = true
  await send('Emulation.clearDeviceMetricsOverride')
  // The live media change is exercised above. Select each app theme at startup
  // here so the offline cache check uses the same theme from the first render.
  for (const theme of ['light', 'dark']) {
    await evaluate(`localStorage.setItem('theme', ${JSON.stringify(theme)}); window.__beforeFaviconReload = true`)
    await send('Page.reload')
    await waitFor(`!window.__beforeFaviconReload && ${scheduledButton}`)
    await evaluate(`(() => {
      window.__firstScheduledFavicon = null;
      const observer = new MutationObserver(() => {
        if (!${siteLink}) return;
        window.__firstScheduledFavicon = ${favicon}?.src ?? '';
        window.__firstScheduledMonoIcon = Boolean(${monoIcon});
        observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    })()`)
    await click(scheduledButton)
    await waitFor(`window.__firstScheduledFavicon !== null`)
    assert.equal(await evaluate('window.__firstScheduledFavicon'), faviconData(theme), `the cached ${theme} icon is present in the first render after reloading the app`)
    assert.equal(await evaluate('window.__firstScheduledMonoIcon'), true, `the cached monochrome icon is present on the first ${theme} render`)
    await expectFavicon(theme)
    await expectMonoFavicon(theme)
  }
  assert.equal(faviconRequests.length, requestsBeforeReload, 'cached themed and monochrome images render offline without rereading the site')

  assert.deepEqual(exceptions, [], 'no renderer exception while opening editor and dropdowns')
  console.log(`ok   scheduled editor: ${Math.round(openMs)}ms to mount, ${Math.round(layout.width)}×${Math.round(layout.height)}, 64-model menu ${Math.round(modelMs)}ms, 60-minute grid ${Math.round(minuteMs)}ms, stable first frames`)
} finally {
  ws?.close()
  child?.kill()
  faviconSite.close()
  faviconSite.closeAllConnections()
  await rm(temporary, { recursive: true, force: true })
}
