/**
 * The right rail's context pane in isolated Electron; no model calls, no user
 * data. Mounts the real `SidebarPanel` (its registry has to know the pane) with
 * isolated statistics, prompt and memory reads. Statistics follow the live
 * ring, retain the last good readout on failure, and never load message bodies.
 * The prompt is lazy, and the selected session's memory read drives visibility.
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
const temporary = await mkdtemp(join(tmpdir(), 'pith-context-detail-ui-'))
const screenshots = process.env.PI_PANE_SCREENSHOT_DIR
if (screenshots) await mkdir(screenshots, { recursive: true })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const fixturePath = '/__context-detail-check.html'
const fixture = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';
import {SidebarPanel} from '/src/components/app/SidebarPanel.tsx';
import {setFontSizes} from '/src/lib/typography.ts';
window.setFontSizes=setFontSizes;
import {FileBrowserStore} from '/src/state/file-browser-store.ts';
import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
const DETAIL={sessionId:'fixture',sessionPath:'/ui/session',title:'Context pane fixture session',cwd:'/ui',projectless:false,
 provider:'anthropic',model:'claude-sonnet-4-5',thinkingLevel:'high',createdAt:1781622135000,lastActivity:1781622255000,
 userMessages:1,assistantMessages:19,toolCalls:12,toolResults:12,totalMessages:32,
 tokens:{input:821,output:206,reasoning:53,imageOutput:103,cacheRead:52224,cacheWrite:0,total:53454},cost:1.2345,
 usage:{tokens:53754,contextWindow:200000,percent:26.877,sessionCost:1.2345,cacheHitRate:0.9301,branchRevision:1},
 projectionEstimate:78000,
 categories:[{kind:'system',tokens:3500,items:[{name:'rules',tokens:2016},{name:'tools',tokens:644},{name:'addendum',tokens:489},{name:'docs',tokens:315},{name:'preamble',tokens:26},{name:'cwd',tokens:10}],omittedItems:0},
 {kind:'projectFiles',tokens:1000,items:[{name:'/fixture/project/AGENTS.md',tokens:1000}],omittedItems:0},
 {kind:'skills',tokens:1500,items:[],omittedItems:0},
 {kind:'toolSchemas',tokens:24000,items:[{name:'debug',tokens:9000},{name:'codemode',tokens:4000},{name:'web_search',tokens:3000},{name:'bash',tokens:2000},{name:'read',tokens:1500},{name:'edit',tokens:1500},{name:'mcp__long_extension_name__lookup_workspace_metadata',tokens:1000}],omittedItems:2},
 {kind:'userText',tokens:108,items:[],omittedItems:0},{kind:'assistantText',tokens:1000,items:[],omittedItems:0},
 {kind:'thinking',tokens:600,items:[],omittedItems:0},{kind:'toolCalls',tokens:400,items:[],omittedItems:0},
 {kind:'toolResults',tokens:20000,items:[{name:'read',tokens:15000},{name:'web_search',tokens:5000}],omittedItems:0},
 {kind:'summaries',tokens:1000,items:[],omittedItems:0},{kind:'requestOnly',tokens:646,items:[],omittedItems:0}],
 breakdown:{user:108,assistant:2000,toolResults:20000,other:31646,total:53754}};
DETAIL.request={shortenedEstimate:6200,evidence:{sources:3,autoLines:2,automatic:'timeout',reusedQueries:1,duplicateLines:5,searches:4,hits:3,lookupMs:41,insertedEstimate:350},id:'request-fixture',startedAt:1781622245000,provider:'anthropic',model:'fixture-physical-model',payloadCaptured:true,inputTokens:53000,prefix:{status:'preserved',matched:17,previous:17},cache:{input:3000,read:49000,write:1000},breakdown:DETAIL.breakdown,categories:DETAIL.categories};
DETAIL.warming={live:{mode:'idle',state:'scheduled',nextWarmAt:Date.now()+600000,estimatedCost:0.0042,expectedSavings:0.078},calls:2,cost:0.0084,totalFromProvider:true};
DETAIL.compaction={enabled:true,threshold:183616,keepRecentTokens:20000};
window.DETAIL=DETAIL;
window.calls=[];window.promptCalls=[];window.memoryCalls=[];window.failMode=false;
window.pi={
 contextDetail:()=>new Promise((res,rej)=>{window.calls.push({res,rej})}),
 systemPrompt:path=>new Promise((res,rej)=>{window.promptCalls.push({path,res,rej})}),
 contextMemories:path=>new Promise((res,rej)=>{window.memoryCalls.push({path,res,rej})})
};
window.fixturePrompt=['You are a coding assistant running inside pi.', '', '<rules>', '- Follow project guidance.', '</rules>', '', '<project_context>', '/fixture/'+('long-directory-name'.repeat(24)), '</project_context>'].join(String.fromCharCode(10));
window.fixtureMemories=[{id:'second',title:'Zebra <b>notes</b>',excerpt:['First line', '<b>Literal text</b>', '# Not markdown', 'long'.repeat(95), ...Array(16).fill('Another line')].join(String.fromCharCode(10))},
 {id:'first',title:'Alpha notes',excerpt:'Another observed excerpt'}];
Object.defineProperty(navigator,'clipboard',{value:{writeText:text=>{window.copiedPrompt=text;return Promise.resolve()}}});
window.answer=()=>{const calls=window.calls.splice(0);for(const call of calls){if(window.failMode)call.rej(new Error('fixture failure'));else call.res(JSON.parse(JSON.stringify(DETAIL)))}};
const listeners=new Set();
let shell={sessionPath:'/ui/session',isStreaming:false,contextUsage:DETAIL.usage};
const store={subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},getShell:()=>shell};
window.pushShell=patch=>{shell=Object.assign({},shell,patch);for(const fn of listeners)fn()};
window.fixtureShell=()=>shell;
// The stub serves the same readout main would: pushing a new ring payload also
// moves what the next contextDetail call answers with.
window.moveRing=usage=>{DETAIL.usage=usage;DETAIL.cost=usage.sessionCost;DETAIL.totalFromProvider=usage.totalFromProvider;window.pushShell({contextUsage:usage})};
const pane={files:new FileBrowserStore(),terminals:{},onNewTerminal:()=>{},onTerminalsEmpty:()=>{},
 store,reviewTurnId:null,sideChat:null,sideChatDraft:'',onSideChatDraftChange:()=>{},sideChatOnCurrentSession:true,onSideChatRebind:()=>{},agentRuns:new Map(),onOpenSessionInChat:()=>{}};
window.opened=[];
function Rail(props){return React.createElement(SidebarPanel,Object.assign({pane,
 onSelectTab:id=>window.opened.push('select:'+id),onOpenTab:kind=>window.opened.push('open:'+kind),
 onCloseTab:()=>{},onCloseOtherTabs:()=>{},onCloseAllTabs:()=>{}},props))}
function Fixture(){const {setLocale}=useI18n();window.setLocale=setLocale;
 return React.createElement(React.Fragment,null,
  React.createElement('div',{id:'rail-wrap',style:{width:420,height:900,display:'flex','--panel-right':'420px'}},
   React.createElement(Rail,{open:true,width:420,resizing:true,tabs:['context'],activeTab:'context'})),
  React.createElement('div',{id:'picker-wrap',style:{width:320,height:460,display:'flex'}},
   React.createElement(Rail,{open:true,width:320,tabs:[],activeTab:null})));}
window.checkRoot=createRoot(document.getElementById('root'));flushSync(()=>window.checkRoot.render(React.createElement(I18nProvider,null,React.createElement(Fixture))));
// Exercise the actual drag variable rather than overriding a motion width
// which the rail would restore during unrelated React commits.
window.resizeRail=width=>{const wrap=document.querySelector('#rail-wrap');wrap.style.width=width+'px';wrap.style.setProperty('--panel-right',width+'px')};
window.press=node=>{node.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,pointerType:'mouse',buttons:1}));node.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,pointerType:'mouse'}));node.click()};
window.stat=label=>{const cell=document.querySelector('#rail-wrap [data-context-stat="'+label+'"]');return cell?cell.querySelector('[data-context-stat-value]').textContent.trim():null};
window.stats=()=>[...document.querySelectorAll('#rail-wrap [data-context-stat]')].map(node=>[node.getAttribute('data-context-stat'),node.querySelector('[data-context-stat-value]').textContent.trim()]);
window.segments=()=>{const bar=document.querySelector('#rail-wrap [data-context-breakdown]');if(!bar)return null;const width=bar.getBoundingClientRect().width;
 return [...bar.querySelectorAll('[data-context-segment]')].map(node=>({key:node.getAttribute('data-context-segment'),ratio:node.getBoundingClientRect().width/width}))};
window.openPicker=()=>{const rows=[...document.querySelectorAll('#picker-wrap button')];window.press(rows.find(node=>node.textContent.trim().startsWith('Context')))};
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
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');app.whenReady().then(()=>{const w=new BrowserWindow({width:1400,height:1050,show:false,webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});});app.on('window-all-closed',()=>app.quit());`)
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
  const pending = new Map(), exceptions = [], consoleErrors = []
  ws.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) }
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params)
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map(arg=>arg.value??arg.description).join(' '))
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, (msg) => msg.error ? reject(msg.error) : resolve(msg.result)); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value }
  await send('Runtime.enable')
  // Hover chrome is CSS pseudo-class state, so it is forced through the DOM
  // agent instead of guessing at class strings. Colours settle after the
  // button's `transition-colors`.
  const hoverStyles = async (selector) => {
    const { root } = await send('DOM.getDocument', { depth: 1 })
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
    assert.ok(nodeId, 'hover target exists: ' + selector)
    const read = () => evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const s=getComputedStyle(el);const icon=el.querySelector('svg,span[aria-hidden=true]');return {background:s.backgroundColor,color:s.color,radius:s.borderRadius,iconColor:icon?getComputedStyle(icon).color:null}})()`)
    await send('CSS.enable')
    const rest = await read()
    await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
    await pause(350)
    const hover = await read()
    // A real mouse press holds both :hover and :active.
    await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover', 'active'] })
    await pause(350)
    const pressed = await read()
    await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
    return { rest, hover, pressed }
  }
  const promptSection = "document.querySelector('#rail-wrap [data-context-system-prompt]')"
  const promptToggle = `${promptSection}?.querySelector('button[aria-expanded]')`
  const promptBody = `${promptSection}?.querySelector('[data-system-prompt-text]')`
  const memorySection = "document.querySelector('#rail-wrap [data-context-memory]')"
  const memoryToggle = `${memorySection}?.querySelector('button[aria-expanded]')`
  const memoryBody = `${memorySection}?.querySelector('[role=region]')`
  const memoryStats = `${memorySection}?.querySelector('[data-context-disclosure-stats]')`
  for (let i = 0; i < 200; i++) { if (await evaluate(`!!(${promptToggle}) && window.calls.length === 1 && window.memoryCalls.length === 1`)) break; await pause(50) }
  const memoryChars = await evaluate(`window.fixtureMemories.reduce((n, m) => n + m.title.length + m.excerpt.length, 0)`)
  await evaluate(`document.fonts.ready`)
  await pause(200)

  // 1. The prompt and any acquired memory are available while statistics are pending.
  assert.equal(await evaluate(`window.calls.length`), 1, 'opening the tab reads the context once')
  assert.equal(
    await evaluate(`document.querySelectorAll('#rail-wrap [data-context-stat], #rail-wrap p, #rail-wrap button[aria-label="Retry"]').length`),
    0,
    'statistics paint no rows before the readout arrives'
  )
  assert.equal(await evaluate(`document.querySelector('[data-context-pane]').innerText.trim()`), 'System prompt', 'the pane starts directly with its first disclosure')
  assert.equal(await evaluate(`document.querySelectorAll('[data-context-pane] button').length`), 1, 'no separate refresh control')
  assert.equal(await evaluate(`(${promptToggle}).getAttribute('aria-expanded')`), 'false')
  assert.equal(await evaluate('window.promptCalls.length'), 0, 'the collapsed section makes no prompt read')
  assert.equal(await evaluate('window.memoryCalls[0]?.path'), '/ui/session', 'opening the pane checks the selected session for memory')
  assert.equal(await evaluate(`Boolean(${memorySection})`), false, 'no disclosure while memory availability is unknown')
  await evaluate(`window.memoryCalls.shift().res([])`)
  await pause(100)
  assert.equal(await evaluate(`Boolean(${memorySection})`), false, 'empty memory stays hidden')
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'first-recall'})`)
  await pause(100)
  assert.equal(await evaluate('window.memoryCalls.length'), 1, 'a new request checks for memory even if the disclosure was hidden')
  await evaluate(`window.memoryCalls.shift().res(window.fixtureMemories)`)
  await pause(100)
  assert.equal(await evaluate(`${promptSection}.nextElementSibling===${memorySection}`), true, 'From memory is immediately below System prompt, even before statistics arrive')
  assert.equal(await evaluate(`(${memoryToggle}).getAttribute('aria-expanded')`), 'false')
  assert.equal(await evaluate(`(${memoryToggle}).textContent.trim()`), 'From memory')
  assert.equal(await evaluate(`Boolean(${memoryStats})`), false, 'memory statistics appear only on expansion')
  await evaluate(`window.press(${promptToggle})`)
  await pause(100)
  assert.equal(await evaluate('window.promptCalls[0]?.path'), '/ui/session')
  await evaluate(`window.promptCalls.shift().rej(new Error('fixture prompt failure'))`)
  await pause(100)
  assert(await evaluate(`!!${promptSection}?.querySelector('[role=alert]')`), 'a failed prompt read is reported inline')
  await evaluate(`window.press([...(${promptSection}).querySelectorAll('button')].find(b=>b.textContent.trim()==='Retry'))`)
  await pause(100)
  await evaluate(`window.promptCalls.shift().res(window.fixturePrompt)`)
  await pause(250)
  assert.equal(await evaluate(`${promptBody}?.textContent`), await evaluate('window.fixturePrompt'))
  await evaluate(`window.press(${promptSection}?.querySelector('button[aria-label="Copy"]'))`)
  assert.equal(await evaluate('window.copiedPrompt'), await evaluate('window.fixturePrompt'), 'Copy copies the complete prompt')

  await evaluate(`window.press(${memoryToggle})`)
  await pause(250)
  assert.equal(await evaluate('window.memoryCalls.length'), 0, 'opening either disclosure does not re-fetch memory')
  assert.equal(await evaluate(`(${promptToggle}).getAttribute('aria-expanded')`), 'true', 'the two disclosures expand independently')
  const memoryText = await evaluate(`(()=>{const body=${memoryBody},prompt=(${promptBody}).closest('[data-fade-scroll]');const first=body.querySelector('li');
    const stats=${memoryStats},promptStats=${promptSection}.querySelector('[data-context-disclosure-stats]');return {
    entries:[...body.querySelectorAll('li')].map(li=>[...li.children].map(p=>p.textContent)),
    parsed:!!body.querySelector('pre,code,b'),font:getComputedStyle(first).fontFamily,mono:getComputedStyle(prompt).fontFamily,
    sizes:[first.firstElementChild,first.lastElementChild,${promptBody}].map(n=>getComputedStyle(n).fontSize),
    stats:stats.textContent,statsPosition:stats.getBoundingClientRect().bottom<=body.getBoundingClientRect().top &&
      promptStats.getBoundingClientRect().bottom<=prompt.getBoundingClientRect().top,
    whitespace:getComputedStyle(first.lastElementChild).whiteSpace,wrap:getComputedStyle(first.lastElementChild).overflowWrap,
    bounded:body.scrollHeight>body.clientHeight,
    labelled:body.getAttribute('aria-labelledby')===(${memoryToggle}).id,focusable:body.tabIndex===0}})()`)
  const expectedMemoryText = await evaluate(`window.fixtureMemories.map(m=>[m.title,m.excerpt])`)
  assert.deepEqual(memoryText.entries, expectedMemoryText, 'all titles and excerpts keep backend order, markup literals, and line breaks')
  assert.equal(memoryText.parsed, false, 'memory excerpts are plain text, not code or markup')
  assert.doesNotMatch(memoryText.font, /monospace|mono\b/i, 'memories use proportional text')
  assert.notEqual(memoryText.font, memoryText.mono, 'memory and the code-styled system prompt have different fonts')
  assert.deepEqual(memoryText.sizes, Array(3).fill(memoryText.sizes[2]), 'memory title and body use the same font size as the system prompt')
  assert.equal(memoryText.stats, `2 memories · ${memoryChars.toLocaleString('en')} chars`, 'count the displayed memories and characters in titles and excerpts')
  assert.equal(memoryText.statsPosition, true, 'the stats row shares the prompt position and style')
  assert.equal(memoryText.whitespace, 'pre-wrap', 'line breaks are rendered and wrapped')
  assert.equal(memoryText.wrap, 'anywhere', 'long unbroken excerpt text can wrap')
  assert(memoryText.bounded && memoryText.labelled && memoryText.focusable, 'memory uses the prompt’s bounded, labelled, keyboard-scrollable viewport')
  await evaluate(`window.press(${memorySection}?.querySelector('button[aria-label="Copy"]'))`)
  assert.equal(
    await evaluate('window.copiedPrompt'),
    await evaluate(`window.fixtureMemories.map(m=>m.title+String.fromCharCode(10,10)+m.excerpt).join(String.fromCharCode(10,10))`),
    'memory Copy copies every title and excerpt as plain text'
  )

  await evaluate('window.answer()')
  await pause(250)

  // The two interface sizes also cover expanded text when the code preference differs.
  await evaluate(`window.setFontSizes({code:19})`)
  const textSizes = () => evaluate(`(() => {
    const root = document.querySelector('[data-context-pane]')
    const sizes = new Set()
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement
      if (walker.currentNode.textContent.trim() && !el.closest('[aria-hidden=true]')) sizes.add(getComputedStyle(el).fontSize)
    }
    return [...sizes].sort()
  })()`)
  assert.deepEqual(await textSizes(), ['12px', '14px'], 'all pane text uses the two default interface sizes')

  // 2. Every displayed field of the DTO reaches the grid, at full precision:
  //    exact grouped counts (never `53.5k`), one decimal on the estimated
  //    percent, two on the cache rate and up to four on the cost.
  const stats = Object.fromEntries(await evaluate('window.stats()'))
  assert.equal(stats.Session, undefined, 'the session name row is gone')
  assert.equal(stats.Provider, 'anthropic')
  assert.equal(stats.Model, 'claude-sonnet-4-5')
  assert.equal(stats.Thinking, 'high')
  assert.equal(stats['Context limit'], '200,000', 'the window is the exact number')
  assert.equal(stats['Total tokens'], '53,454', 'and so is the cumulative billed total')
  assert.equal(stats.Usage, '26.9%', 'the estimated percent keeps one decimal')
  assert.equal(stats['Context tokens'], '~53,754', 'the live context size stays marked as an estimate')
  assert.equal(stats['Composition source'], 'Latest captured request')
  assert.equal(stats['Composition estimate'], '~53,754')
  assert.equal(stats['Reported request input'], '53,000')
  assert.equal(stats['Estimate − reported input'], '+754', 'reported input difference is separate from categories')
  assert.equal(stats['Provider payload'], 'Captured')
  assert.equal(stats['Request ID'], 'request-fixture')
  assert.equal(stats['Request model'], 'anthropic / fixture-physical-model')
  assert.match(await evaluate(`document.querySelector('[data-context-categories]').textContent`), /read/)
  assert.equal(stats['Input tokens'], '821')
  assert.equal(stats['Output tokens'], '206')
  assert.equal(stats['Reasoning tokens'], '53')
  assert.equal(stats['Image output tokens'], '103')
  assert.equal(stats['Cache hit'], '93.01%', 'the cache rate keeps its second decimal')
  assert.equal(stats['Cached tokens (read / write)'], '52,224 / 0')
  assert.equal(stats['Total cost'], '$1.2345 · Includes estimates', 'the cost is not rounded away')
  assert.equal(stats.Usage, '26.9%')
  assert.equal(stats['User messages'], '1')
  assert.equal(stats['Assistant messages'], '19')
  assert.equal(stats['Tool calls'], '12')
  assert.equal(stats['Tool results'], '12')
  assert.equal(stats.Messages, '32')
  assert.notEqual(stats.Created, '—', 'the creation time is shown')
  assert.notEqual(stats['Last activity'], '—', 'and so is the last activity')
  const scopes = await evaluate(`(()=>{const labels=scope=>[...document.querySelectorAll('[data-context-section="'+scope+'"] [data-context-stat]')].map(node=>node.dataset.contextStat);return {
    order:[...document.querySelectorAll('[data-context-pane] .context-section')].map(node=>node.dataset.contextSection),
    current:labels('current'),composition:labels('composition'),request:labels('request'),warming:labels('warming'),session:labels('session')}})()`)
  assert.deepEqual(scopes.order, ['current', 'composition', 'request', 'warming', 'session'], 'current context and its composition precede independent request/billing scopes')
  assert.deepEqual(scopes.current.slice(4), ['Provider', 'Model', 'Thinking', 'Compact at'])
  assert.equal(stats['Compact at'], '183,616', 'the active compaction threshold uses exact token counts')
  assert.deepEqual(scopes.current.slice(0, 4), ['Usage', 'Context tokens', 'Context limit', 'Cache hit'], 'the Current context grid ends on the live cache hit rate')
  assert.equal(await evaluate(`document.querySelector('[data-context-current] [data-context-stat="Cache hit"] [data-context-stat-value]').textContent.trim()`), '93.01%', 'the Current context cache rate keeps its second decimal')
  assert(scopes.current.includes('Context tokens') && !scopes.current.includes('Total tokens'), 'live context never sits among cumulative billing')
  assert.equal(scopes.composition.length, 2)
  assert(!scopes.composition.includes('Reported request input'), 'provider metadata has its own section')
  assert(scopes.request.includes('Reported request input') && scopes.request.includes('Added tokens · est.'))
  assert.equal(stats['Request prefix'], 'Preserved')
  assert.equal(stats['Matched / previous items'], '17 / 17')
  assert.equal(stats['Request cache hit'], '92.45%')
  assert.equal(stats['Omitted tokens · est.'], '6,200')
  assert.equal(stats['Added tokens · est.'], '350')
  assert.equal(stats['Automatic lookup'], 'Timed out')
  assert.equal(stats['Reused lookups this turn'], '1')
  assert.equal(stats['Duplicate lines omitted'], '5')
  assert.equal(stats['Search hits / calls this turn'], '3 / 4')
  assert.equal(stats['Warming mode'], 'During runs and idle')
  assert.equal(stats['Warming status'], 'Scheduled')
  assert.equal(stats['Recorded refreshes'], '2')
  assert.match(stats['Warming cost'], /^\$0\.0084/)
  assert.equal(stats['Estimated refresh cost'], '$0.0042')
  assert.equal(stats['Expected net savings'], '$0.078')
  assert.match(await evaluate("document.querySelector('[data-context-compaction]').innerText"), /20,000/)
  assert.equal(scopes.session.length, 15)
  assert(scopes.session.includes('Image output tokens'))
  assert(scopes.session.includes('Total tokens') && !scopes.session.includes('Context tokens'))
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-context-category-items]')].every(node=>node.getAttribute('aria-hidden')==='true')`), true, 'category summaries start compact')
  assert.equal(await evaluate(`document.querySelector('[data-context-estimate-notes]').getAttribute('aria-hidden')`), 'true', 'long explanations start folded')

  // Category fills span the full row. Plain disclosure toggles darken their content.
  await pause(120)
  const rowHover = await hoverStyles('#rail-wrap [data-context-category="toolSchemas"] button')
  assert.equal(rowHover.hover.radius, '0px', 'the category row hover fill keeps square corners: ' + JSON.stringify(rowHover))
  assert.notEqual(rowHover.hover.background, rowHover.rest.background, 'the category row still paints a hover fill: ' + JSON.stringify(rowHover))
  for (const [label, selector] of [
    ['system prompt', '#rail-wrap [data-context-system-prompt] button[aria-expanded]'],
    ['from memory', '#rail-wrap [data-context-memory] button[aria-expanded]'],
    ['estimate notes', '#rail-wrap [data-context-estimate-toggle]']
  ]) {
    const toggle = await hoverStyles(selector)
    assert.equal(toggle.hover.background, 'rgba(0, 0, 0, 0)', `the ${label} toggle paints no hover fill: ` + JSON.stringify(toggle))
    assert.notEqual(toggle.hover.color, toggle.rest.color, `the ${label} toggle darkens its label on hover: ` + JSON.stringify(toggle))
    assert.equal(toggle.hover.iconColor, toggle.hover.color, `and its chevron follows the label colour: ` + JSON.stringify(toggle))
    assert.equal(toggle.pressed.background, toggle.hover.background, `the ${label} toggle paints no pressed fill either: ` + JSON.stringify(toggle))
    assert.equal(toggle.pressed.color, toggle.hover.color, `and pressing keeps the hover label colour: ` + JSON.stringify(toggle))
  }
  await pause(120)

  // Native keyboard expansion stays in its own column and survives refreshes
  // and CSS resizing; a long tool list must not add gaps in the conversation.
  await evaluate(`window.resizeRail(1200)`)
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const peerOffset = () => evaluate(`document.querySelector('[data-context-category="toolResults"]').getBoundingClientRect().top-document.querySelector('[data-context-categories]').getBoundingClientRect().top`)
  const peerBefore = await peerOffset()
  await evaluate(`document.querySelector('[data-context-category="toolSchemas"] button').focus({preventScroll:true})`)
  assert.equal(await evaluate(`document.activeElement===document.querySelector('[data-context-category="toolSchemas"] button')`), true, 'the category control accepts keyboard focus')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await pause(250)
  assert.equal(await evaluate(`document.querySelector('[data-context-category="toolSchemas"] button').getAttribute('aria-expanded')`), 'true', 'Enter reveals category details')
  assert.equal(await evaluate(`document.querySelector('[data-context-category="toolSchemas"] [data-context-category-items]').getAttribute('aria-hidden')`), 'false')
  assert(Math.abs(await peerOffset() - peerBefore) < 1, 'expanding instructions does not move the conversation rows within their column')
  assert.match(await evaluate(`document.querySelector('[data-context-category="toolSchemas"]').textContent`), /2 more names/, 'omitted names retain their total')

  // The rail's own width controls column count, even inside a wide window.
  // CSS-only resizing must preserve the readout and never re-fetch it.
  await evaluate(`window.promptResizeNode=${promptBody};void 0`)
  await evaluate(`window.contextResizeNode=document.querySelector('[data-context-current]');window.contextCategoryNode=document.querySelector('[data-context-categories]');window.contextRequestNode=document.querySelector('[data-context-request]');window.contextExpandedNode=document.querySelector('[data-context-category="toolSchemas"] button');void 0`)
  // The live measurements determine when both rows fold into pairs.
  const measureCurrent = async () => {
    await evaluate(`window.resizeRail(1200)`)
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
    return evaluate(`(()=>{
      const row = document.querySelector('[data-context-current]')
      const cells = [...row.querySelectorAll('[data-context-stat]')]
      const range = document.createRange()
      const widths = cells.map(cell => Math.max(...[...cell.children].map(line => {
        range.selectNodeContents(line)
        return range.getBoundingClientRect().width
      })))
      return widths.reduce((sum,w)=>sum+w,0)
    })()`)
  }
  for (const locale of ['en', 'zh-CN', 'zh-TW']) {
    await evaluate(`window.setLocale(${JSON.stringify(locale)})`)
    for (const dark of [false, true]) {
      await evaluate(`document.documentElement.classList.toggle('dark',${dark})`)
      const currentWidth = await measureCurrent()
      for (const width of [260, 300, 319, 320, 321, 340, 360, 400, 480, 576, 577, 767, 768, 769, 1151, 1152, 1200, 1360]) {
        await evaluate(`window.resizeRail(${width})`)
        await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
        const geometry = await evaluate(`(()=>{const pane=document.querySelector('[data-context-pane]'),grid=document.querySelector('[data-context-current]'),categories=document.querySelector('[data-context-categories]'),request=document.querySelector('[data-context-request]');
          const rects=selector=>[...document.querySelectorAll(selector)].map(node=>node.getBoundingClientRect());
          const columns=boxes=>new Set(boxes.map(box=>Math.round(box.left))).size;
          const requestBoxes=rects('[data-context-request] > [data-context-stat]'),categoryBoxes=rects('[data-context-category]');return {
          width:pane.clientWidth,available:grid.getBoundingClientRect().width-3*parseFloat(getComputedStyle(grid).columnGap),
          legendFits:[...pane.querySelectorAll('[data-context-legend] li')].every(item=>{
            const label=item.children[1],value=item.lastElementChild
            return label.offsetHeight===value.offsetHeight && item.scrollWidth<=item.clientWidth+1
          }),
          current:rects('[data-context-current] [data-context-stat]').map(box=>[box.left,box.top]),
          separated:[...grid.querySelectorAll('[data-context-stat]')].every((cell,i,cells)=>{
            const next=cells[i+1]?.getBoundingClientRect(),box=cell.getBoundingClientRect()
            return !next || next.top>box.top || next.left>box.right
          }),
          config:rects('[data-context-config] [data-context-stat]').map(box=>[box.left,box.top]),
          railFits:pane.getBoundingClientRect().right<=document.querySelector('#rail-wrap [data-panel=right]').getBoundingClientRect().right+1,
          overflow:pane.scrollWidth>pane.clientWidth+1||[...pane.querySelectorAll('[data-fade-scroll]')].some(node=>node.scrollWidth>node.clientWidth+1),
          same:grid===window.contextResizeNode,
          sameDetails:categories===window.contextCategoryNode&&request===window.contextRequestNode,
          sourceColumns:columns(rects('[data-context-source] > [data-context-stat]')),
          requestColumns:columns(requestBoxes),requestRows:new Set(requestBoxes.map(box=>Math.round(box.top))).size,
          sessionColumns:columns(rects('[data-context-billing], [data-context-activity]')),
          categoryColumns:columns(categoryBoxes),categoryCount:categoryBoxes.length,
          categoryFits:categoryBoxes.every(box=>box.left>=categories.getBoundingClientRect().left-1&&box.right<=categories.getBoundingClientRect().right+1),
          expanded:document.querySelector('[data-context-category="toolSchemas"] button')===window.contextExpandedNode&&window.contextExpandedNode.getAttribute('aria-expanded')==='true',
          fullWidth:[window.promptResizeNode,${memoryBody}.querySelector('li')].every(node=>{
            const box=node.getBoundingClientRect(),bounds=grid.getBoundingClientRect()
            return Math.abs(box.left-bounds.left)<1 && Math.abs(box.right-bounds.right)<1 && pane.clientWidth-box.width<=33
          }),
          promptFits:document.querySelector('[data-system-prompt-text]')===window.promptResizeNode&&window.promptResizeNode.scrollWidth<=window.promptResizeNode.clientWidth+1,
          cells:pane.querySelectorAll('[data-context-stat]').length}})()`)
        assert.ok(geometry.legendFits, `${locale} legend labels stay with their percentages at ${width}px`)
        assert.ok(geometry.separated, `live measurements do not overlap at ${width}px`)
        const expectedColumns = geometry.available >= currentWidth ? 4 : 2
        const starts = cells => cells.map(([left]) => left)
        assert.deepEqual(starts(geometry.current), starts(geometry.config), `${locale} rows share columns at ${width}px`)
        for (const cells of [geometry.current, geometry.config]) {
          assert.equal(new Set(starts(cells)).size, expectedColumns, `${locale} column count at ${width}px (need ${currentWidth}, have ${geometry.available})`)
          assert.equal(new Set(cells.map(([,top])=>top)).size, 4 / expectedColumns, 'each group folds in pairs')
        }
        assert(!geometry.overflow && geometry.railFits && geometry.same, `context fits its rail and keeps its DOM at ${width}px`)
        assert(geometry.sameDetails && geometry.categoryFits, `request/category DOM and bounds survive ${width}px`)
        assert.equal(geometry.sourceColumns, geometry.width < 320 ? 1 : 2, `source fields use the available width at ${width}px`)
        const requestColumns = geometry.width < 320 ? 1 : geometry.width < 768 ? 2 : 3
        assert.equal(geometry.requestColumns, requestColumns, `request fields stay readable at ${width}px`)
        assert.equal(geometry.requestRows, 12 / requestColumns, `wide requests occupy four rows at ${width}px`)
        assert.equal(geometry.sessionColumns, geometry.width < 768 ? 1 : 2, `billing and activity share the wide pane at ${width}px`)
        assert.equal(geometry.categoryColumns, geometry.width < 768 ? 1 : 2, `category details share the wide pane at ${width}px`)
        assert.equal(geometry.categoryCount, 11, 'all category summaries remain visible')
        assert(geometry.expanded, 'expanded details survive resize, locale and theme changes')
        assert(geometry.fullWidth, `both expanded texts use the whole content width at ${width}px`)
        assert(geometry.promptFits, `open prompt wraps and stays mounted at ${width}px`)
        assert.equal(geometry.cells, scopes.order.reduce((sum, scope) => sum + scopes[scope].length, 0), 'every current, composition, request and session statistic survives all widths')
      }
    }
  }
  await evaluate(`window.resizeRail(260);window.setLocale('en');window.setFontSizes({ui:20})`)
  await pause(100)
  assert.deepEqual(await textSizes(), ['17px', '20px'], 'expanded text scales with the interface independently of code')
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-context-pane] [data-fade-scroll]')].every(node=>node.scrollWidth<=node.clientWidth+1)`), true, 'enlarged interface text fits the narrowest rail')
  await evaluate(`window.setFontSizes({ui:14,code:12})`)
  assert.equal(await evaluate('window.calls.length'), 0, 'resize/theme/locale changes do not fetch context')
  assert.equal(await evaluate('window.promptCalls.length'), 0, 'resize/theme/locale changes do not fetch the prompt again')
  assert.equal(await evaluate('window.memoryCalls.length'), 0, 'resize/theme/locale changes do not fetch memory again')
  if (screenshots) {
    for (const [locale, width, dark] of [['en', 1200, false], ['en', 400, false], ['zh-CN', 260, false], ['zh-CN', 320, false], ['zh-CN', 400, false], ['zh-CN', 1200, true], ['zh-TW', 1200, false]]) {
      await evaluate(`window.setLocale(${JSON.stringify(locale)});document.documentElement.classList.toggle('dark',${dark});window.resizeRail(${width});document.querySelector('#rail-wrap').style.height='900px';window.contextExpandedNode.click();window.contextExpandedNode.blur()`)
      await pause(250)
      const height = await evaluate(`Math.min(2400,document.querySelector('[data-context-pane] [data-fade-scroll]').scrollHeight+80)`)
      await send('Emulation.setDeviceMetricsOverride', { width: 1400, height, deviceScaleFactor: 1, mobile: false })
      await evaluate(`document.querySelector('#rail-wrap').style.height='${height}px';document.querySelector('[data-context-pane] [data-fade-scroll]').scrollTop=0`)
      await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
      const clip = await evaluate(`(()=>{const box=document.querySelector('[data-context-pane]').getBoundingClientRect();return {x:box.x,y:box.y,width:box.width,height:box.height,scale:1}})()`)
      const capture = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true })
      await writeFile(join(screenshots, `context-${width}-${locale}.png`), Buffer.from(capture.data, 'base64'))
      const current = await evaluate(`document.querySelector('[data-context-section="current"]').getBoundingClientRect().toJSON()`)
      const detail = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, y:current.y-8, height:current.height+16 }, captureBeyondViewport: true })
      await writeFile(join(screenshots, `current-${width}-${locale}.png`), Buffer.from(detail.data, 'base64'))
      await evaluate(`window.contextExpandedNode.click()`)
    }
    await send('Emulation.clearDeviceMetricsOverride')
    await evaluate(`document.querySelector('#rail-wrap').style.height='900px'`)
  }
  await evaluate(`window.setLocale('en');document.documentElement.classList.remove('dark');window.resizeRail(420)`)
  await evaluate(`window.press(${promptToggle})`)
  assert.equal(await evaluate(`(${memoryToggle}).getAttribute('aria-expanded')`), 'true', 'closing the prompt leaves memory open')
  await evaluate(`window.press(${memoryToggle})`)

  await evaluate(`window.press(document.querySelector('[data-context-estimate-toggle]'))`)
  await pause(250)
  assert.equal(await evaluate(`document.querySelector('[data-context-estimate-notes]').getAttribute('aria-hidden')`), 'false', 'estimate explanations are accessible on demand')

  // 3. Notes distinguish cumulative billing, request source and estimates.
  const notes = await evaluate(`[...document.querySelectorAll('#rail-wrap [data-context-note], #rail-wrap section p')].map(n=>n.textContent.trim())`)
  assert.ok(
    notes.some((note) => /whole session/.test(note)),
    'the cumulative note explains the counting basis: ' + JSON.stringify(notes)
  )
  assert.ok(
    notes.some((note) => /Estimated from message text/.test(note)),
    'the breakdown note explains the estimate: ' + JSON.stringify(notes)
  )

  // 4. Collapsing releases the prompt and memory bodies. Statistics never render message text.
  assert.equal(await evaluate(`Boolean(${promptBody})`), false, 'the collapsed prompt does not retain the text in the DOM')
  assert.equal(await evaluate(`Boolean(${memoryBody})`), false, 'collapsed memory does not retain any excerpts in the DOM')
  assert.equal(await evaluate(`!!document.querySelector('#rail-wrap [data-context-section] pre')`), false, 'no raw message JSON in the statistics')

  // 5. The breakdown bar is proportional to its own estimate total: the
  //    four buckets are drawn, ordered, and fill the whole track.
  const segments = await evaluate('window.segments()')
  assert.deepEqual(segments.map((segment) => segment.key), ['user', 'assistant', 'toolResults', 'other'])
  const sum = segments.reduce((total, segment) => total + segment.ratio, 0)
  assert.ok(Math.abs(sum - 1) < 0.02, `the four segments fill the track: ${JSON.stringify(segments)}`)
  assert.ok(segments[0].ratio < segments[1].ratio && segments[1].ratio < segments[2].ratio, 'widths follow the bucket sizes')
  assert.ok(segments[3].ratio > segments[2].ratio, 'the system bucket is the largest here')

  // 6. It follows the ring: main's 2s readout moving re-reads the pane, so the
  //    numbers here are never a snapshot of a session that has moved on.
  // The English legend needs more room for System & other than for User.
  // Reproduce a pane where the full legend fits, but four equal tracks do not.
  await evaluate(`window.resizeRail(594);window.DETAIL.breakdown={user:1,assistant:6128,toolResults:41014,other:6611,total:53754}`)
  const callsBefore = await evaluate('window.calls.length')
  await evaluate(`window.moveRing({...window.DETAIL.usage,tokens:100000,contextWindow:200000,percent:50,sessionCost:2.5,totalFromProvider:true,cacheHitRate:0.5})`)
  await pause(150)
  assert.equal(await evaluate('window.calls.length'), callsBefore + 1, 'a new ring readout triggers exactly one re-read')
  await evaluate('window.answer()')
  await pause(250)
  const legend = await evaluate(`(() => {
    const list = document.querySelector('[data-context-legend]')
    const values = [...list.children].map(item=>item.lastElementChild.textContent)
    const rows = new Set([...list.querySelectorAll('span:not([aria-hidden])')].map(span=>span.getBoundingClientRect().top))
    return {values, rows:rows.size, height:list.offsetHeight, line:list.lastElementChild.lastElementChild.offsetHeight}
  })()`)
  assert.deepEqual(legend.values, ['0.0%', '11.4%', '76.3%', '12.3%'])
  assert.ok(legend.rows === 1 && legend.height === legend.line, 'the four legend entries share one line when their combined widths fit')
  if (screenshots) {
    const clip = await evaluate(`(() => {
      const list=document.querySelector('[data-context-legend]')
      list.scrollIntoView({block:'center'})
      const box=list.getBoundingClientRect()
      return {x:box.x-8,y:box.y-8,width:box.width+16,height:box.height+16,scale:1}
    })()`)
    const shot = await send('Page.captureScreenshot', {format:'png',clip})
    await writeFile(join(screenshots, 'context-legend-en.png'), Buffer.from(shot.data,'base64'))
  }
  await evaluate('window.resizeRail(420)')
  assert.equal(await evaluate(`window.stat('Context tokens')`), '~100,000', 'the context size follows the ring')
  assert.equal(await evaluate(`window.stat('Usage')`), '50.0%')
  assert.equal(await evaluate(`window.stat('Cache hit')`), '50.00%')
  assert.equal(await evaluate(`window.stat('Total cost')`), '$2.50 · Provider reported')
  assert.equal(await evaluate(`window.stat('Composition estimate')`), '~53,754', 'current usage never changes the last-request estimate')
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'metadata-only'})`)
  await pause(150)
  assert.equal(await evaluate('window.calls.length'), 1, 'a request revision refetches even when usage numbers stay equal')
  assert.equal(await evaluate('window.memoryCalls.length'), 1, 'a changed request revision refreshes collapsed memory')
  assert.equal(await evaluate(`(${memoryToggle})?.getAttribute('aria-expanded')`), 'false', 'the collapsed disclosure stays visible while refreshing')
  await evaluate('window.answer();window.memoryCalls.shift().res(window.fixtureMemories)')
  await pause(150)
  assert.equal(await evaluate(`window.contextExpandedNode.getAttribute('aria-expanded')`), 'true', 'polling keeps the open category')

  // Long model identifiers wrap within their shared column.
  await evaluate(`window.initialModel=window.DETAIL.model`)
  for (const isStreaming of [true, false]) {
    await evaluate(`window.DETAIL.model=${isStreaming}?'long-model'.repeat(10):window.initialModel;window.pushShell({isStreaming:${isStreaming}})`)
    await pause(100)
    assert.equal(await evaluate('window.calls.length'), 1, 'a turn boundary refreshes statistics even with unchanged usage')
    await evaluate('window.answer()')
    await pause(100)
    const layout = await evaluate(`(() => {
      const row = document.querySelector('[data-context-config]')
      const model = row.querySelector('[data-context-stat="Model"] [data-context-stat-value]')
      return { fits:row.scrollWidth<=row.clientWidth+1, rows:new Set([...row.children].map(n=>n.getBoundingClientRect().top)).size,
        wrapped:model.offsetHeight > parseFloat(getComputedStyle(model).lineHeight) + 1 }
    })()`)
    assert.ok(layout.fits && layout.rows === 1 && layout.wrapped === isStreaming, 'configuration reflows with the model name: '+JSON.stringify(layout))
  }

  // A policy stop has no receipt or ring change. Recheck around the scheduled
  // decision and clear the old forecast without rebuilding the transcript.
  await evaluate(`window.DETAIL.warming.live.nextWarmAt=Date.now()+50;window.moveRing({...window.DETAIL.usage})`)
  await pause(150)
  await evaluate('window.answer()')
  await pause(1400)
  assert.equal(await evaluate('window.calls.length'), 1, 'one scheduled status refresh')
  await evaluate(`window.DETAIL.warming.live={mode:'idle',state:'inactive',reason:'extension'}
    window.DETAIL.compaction.enabled=false
    window.answer()`)
  await pause(200)
  assert.equal(await evaluate(`window.stat('Warming status')`), 'Inactive')
  assert.equal(await evaluate(`window.stat('Expected net savings')`), null)
  assert(await evaluate(`document.querySelector('[data-context-section="warming"]').innerText.includes('An extension stopped warming.')`))
  assert.equal(await evaluate(`window.stat('Compact at')`), 'Off')
  assert.equal(await evaluate(`!!document.querySelector('[data-context-compaction]')`), false)

  // 7. A failed refresh keeps what the user is reading and says so above it.
  await evaluate(`window.failMode=true;window.moveRing({...window.DETAIL.usage,revision:'failed-read'})`)
  await pause(100)
  await evaluate('window.answer()')
  await pause(250)
  assert.equal(await evaluate(`!!document.querySelector('#rail-wrap [data-context-error]')`), true, 'a failed refresh is reported')
  assert.equal(await evaluate(`window.stat('Provider')`), 'anthropic', 'and the last good readout stays on screen')
  await evaluate(`window.memoryCalls.shift().rej(new Error('fixture memory failure'));window.failMode=false`)
  await evaluate(`window.press(document.querySelector('#rail-wrap [data-context-error] button'))`)
  await evaluate('window.answer()')
  await pause(100)
  for (let i = 0; i < 60 && !await evaluate('window.memoryCalls.length'); i++) await pause(50)
  assert.equal(await evaluate('window.memoryCalls.length'), 1, 'a transient memory failure retries even while the session is idle')
  await evaluate('window.memoryCalls.shift().res(window.fixtureMemories)')
  await pause(150)
  assert.equal(await evaluate(`!!document.querySelector('#rail-wrap [data-context-error]')`), false, 'retrying clears the notice')

  // 8. The locale reaches every label, notes included.
  await evaluate(`window.setLocale('zh-CN')`)
  await pause(150)
  const zh = await evaluate(`document.querySelector('#rail-wrap').textContent`)
  assert.match(zh, /上下文细分/, 'the breakdown heading is translated')
  assert.match(zh, /系统与其他/, 'and so is the residue bucket')
  assert.match(zh, /包含重发、重试和分支/, 'and the cumulative note')
  assert.equal(await evaluate(`window.stat('消息数')`), '32', 'the grid is translated too')
  assert.match(zh, /请求报告输入量/)
  assert.equal(await evaluate(`(${memoryToggle}).textContent.trim()`), '来自记忆')
  await evaluate(`window.press(${memoryToggle})`)
  await pause(100)
  assert.equal(await evaluate(`${memoryStats}?.textContent`), `2 条记忆 · ${memoryChars.toLocaleString('zh-CN')} 字符`)
  await evaluate(`window.setLocale('zh-TW')`)
  await pause(150)
  assert.match(await evaluate(`document.querySelector('#rail-wrap').textContent`), /請求回報輸入量/)
  assert.equal(await evaluate(`(${memoryToggle}).textContent.trim()`), '來自記憶')
  assert.equal(await evaluate(`${memoryStats}?.textContent`), `2 條記憶 · ${memoryChars.toLocaleString('zh-TW')} 字元`)
  await evaluate(`window.press(${memoryToggle});window.setLocale('en')`)
  await pause(150)

  // 9. The picker still lists the pane under its own label and open callback.
  await evaluate('window.openPicker()')
  await pause(100)
  assert.ok(
    (await evaluate('window.opened')).includes('open:context'),
    'the rail picker opens the context pane: ' + JSON.stringify(await evaluate('window.opened'))
  )

  // Refresh and switching sessions must invalidate older loads.
  await evaluate(`window.press(${promptToggle});window.press(${memoryToggle})`)
  await pause(100)
  await evaluate(`window.promptCalls.shift().res(window.fixturePrompt)`)
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'next-leaf:3'})`)
  await pause(100)
  assert.equal(await evaluate('window.memoryCalls[0]?.path'), '/ui/session', 'a new request reloads open memory')
  await evaluate(`window.answer();window.promptCalls.shift().res(window.fixturePrompt);window.earlierMemory=window.memoryCalls.shift();window.memoryViewport=${memoryBody};
    window.memoryViewport.focus({preventScroll:true});window.memoryViewport.scrollTop=80;
    window.memoryScrollTop=window.memoryViewport.scrollTop;window.pushShell({isStreaming:true});
    window.moveRing({...window.DETAIL.usage,revision:'next-leaf:4'})`)
  await pause(100)
  assert.equal(await evaluate('window.promptCalls[0]?.path'), '/ui/session', 'a changed context revision refreshes the open prompt')
  assert.equal(await evaluate('window.memoryCalls[0]?.path'), '/ui/session', 'a changed context revision refreshes open memory')
  assert.equal(await evaluate(`(${memoryToggle})?.getAttribute('aria-expanded')`), 'true', 'open memory stays expanded during a live refresh')
  assert.ok(await evaluate(`(${memoryBody})===window.memoryViewport && document.activeElement===window.memoryViewport &&
    window.memoryScrollTop>0 && window.memoryViewport.scrollTop===window.memoryScrollTop`), 'a live refresh preserves memory focus and scroll')
  await evaluate(`window.answer();window.promptCalls.shift().res(window.fixturePrompt);window.memoryCalls.shift().rej(new Error('fixture live memory failure'))`)
  await pause(100)
  assert.equal(await evaluate(`(${memoryBody})===window.memoryViewport`), true, 'a failed live refresh keeps the last successful memory')
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'next-leaf:5'})`)
  await pause(100)
  await evaluate(`window.answer();window.promptCalls.shift().res(window.fixturePrompt);window.memoryCalls.shift().res([{id:'latest',title:'Latest memory',excerpt:'Latest excerpt'}]);window.earlierMemory.res(window.fixtureMemories)`)
  await pause(100)
  assert.equal(await evaluate(`${memoryBody}?.querySelector('li p:last-child')?.textContent`), 'Latest excerpt', 'a superseded refresh cannot overwrite the latest memory')
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'earlier-leaf:5',branchRevision:2})`)
  await pause(100)
  assert.equal(await evaluate(`Boolean(${memorySection})`), false, 'a changed branch hides the old disclosure while loading')
  await evaluate(`window.answer();window.promptCalls.shift().res(window.fixturePrompt);window.memoryCalls.shift().res([])`)
  await pause(100)
  assert.equal(await evaluate(`Boolean(${memorySection})`), false, 'rewinding to a branch without memories removes the entire section')
  await evaluate(`window.moveRing({...window.DETAIL.usage,revision:'before-switch'})`)
  await pause(100)
  await evaluate(`window.staleCall=window.calls.shift();window.stalePrompt=window.promptCalls.shift();window.staleMemory=window.memoryCalls.shift();window.pushShell({sessionPath:'/ui/another'});void 0`)
  await pause(100)
  assert.equal(await evaluate(`window.contextExpandedNode.isConnected`), false, 'switching sessions releases old expansions')
  assert.equal(await evaluate(`window.stats().length`), 0, 'no previous-session statistics while the next read is pending')
  assert.equal(await evaluate(`(${promptToggle}).getAttribute('aria-expanded')`), 'false', 'the next session starts with the prompt collapsed')
  assert.equal(await evaluate(`Boolean(${promptBody})`), false, 'the previous prompt is removed as soon as the session changes')
  assert.equal(await evaluate('window.promptCalls.length'), 0, 'the newly selected session keeps its prompt lazy')
  assert.equal(await evaluate(`Boolean(${memorySection})`), false, 'the next session starts without the previous session’s contents')
  assert.equal(await evaluate('window.memoryCalls[0]?.path'), '/ui/another', 'new sessions check their own memory')
  await evaluate(`window.press(${promptToggle})`)
  await pause(100)
  assert.equal(await evaluate('window.promptCalls[0]?.path'), '/ui/another')
  await evaluate(`window.promptCalls.shift().res('Current session prompt');window.stalePrompt.res('Stale session prompt');window.memoryCalls.shift().res([{id:'current',title:'Current session memory',excerpt:'Current excerpt'}]);window.staleMemory.res(window.fixtureMemories)`)
  await evaluate(`window.DETAIL.request=null;window.DETAIL.compaction=undefined;window.DETAIL.sessionPath='/ui/another';window.DETAIL.provider='new-provider';window.answer()`)
  await pause(150)
  await evaluate(`window.staleCall.res({...window.DETAIL,provider:'stale-provider'});void 0`)
  await pause(150)
  assert.equal(await evaluate(`window.stat('Provider')`), 'new-provider', 'an older session response cannot overwrite the current readout')
  assert.equal(await evaluate(`window.stat('Compact at')`), '—', 'unavailable policy keeps its cell without guessing a threshold')
  assert.equal(await evaluate(`window.stat('Composition source')`), 'Session projection')
  assert.equal(await evaluate(`!!document.querySelector('[data-context-request]')`), false, 'older logs show no fabricated request metadata')
  assert.equal(await evaluate(`document.querySelector('[data-context-category="toolSchemas"] button').getAttribute('aria-expanded')`), 'false', 'a different session starts with its own collapsed categories')
  assert.equal(await evaluate(`${promptBody}?.textContent`), 'Current session prompt', 'an older prompt response cannot reach the new session')
  assert.equal(await evaluate(`(${memoryToggle}).getAttribute('aria-expanded')`), 'false', 'the next session’s memory starts collapsed')
  await evaluate(`window.press(${memoryToggle})`)
  await pause(100)
  assert.equal(await evaluate(`${memoryBody}?.querySelector('li p:last-child')?.textContent`), 'Current excerpt', 'an older memory response cannot reach the new session')
  assert.equal(await evaluate(`${memoryStats}?.textContent`), '1 memory · 37 chars')

  assert.deepEqual(exceptions, [], 'no renderer exceptions: ' + JSON.stringify(exceptions.map((entry) => entry.exceptionDetails?.exception?.description)))
  assert.deepEqual(consoleErrors, [], 'no renderer errors or invalid React keys: ' + JSON.stringify(consoleErrors))
  console.log('PASS: context detail pane — lazy prompt and conditional memory with counts and matching font size, isolated sessions, exact totals, stable expansions and all three locales.')
} finally {
  ws?.close()
  child?.kill()
  await server?.close()
}
