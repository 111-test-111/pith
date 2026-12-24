/** PDF preview: the range IPC contract, real pdf.js rendering in the file pane,
 * find in selectable text, scanned pages over HTTP and file://, zoom and failures.
 * Isolated data, no network.
 * Run after building: node scripts/check-pdf-preview.mjs
 * `PI_PDF_SCREENSHOT_DIR` retains the rendered views. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFile, cp, mkdtemp, mkdir, realpath, writeFile, stat, symlink } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { build as viteBuild, createServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'
import { buildCcittScanPdf, ccittScanSignature, readCcittScanSignature } from './fixtures/pdf-preview/ccitt-scan.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-pdf-'))
const project = join(temporary, 'project')
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A deterministic multi-page PDF with text and vector ink (uncompressed, so
 * byte ranges actually matter). Written by hand: no tooling, no network. */
function buildPdf(pages, searchFixture = false) {
  const lines = 40
  const escape = (text) => text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')
  const content = (page) => {
    const parts = [`BT /F1 20 Tf 56 740 Td (Check page ${page + 1}) Tj ET`]
    for (let line = 0; line < lines; line++) parts.push(`BT /F1 10 Tf 56 ${712 - line * 15} Td (${escape(`Line ${line + 1} of page ${page + 1}: the quick brown fox jumps over the lazy dog 0123456789`)} ) Tj ET`)
    if (searchFixture && page === 0) {
      parts.push('/Span BMC', 'BT /F1 12 Tf 350 690 Td (PithNeedle first) Tj ET', 'EMC', 'BT /F1 12 Tf 350 640 Td (pithneedle second) Tj ET')
    }
    if (searchFixture && page === 2) parts.push('BT /F1 12 Tf 350 22 Td (PithNeedle third) Tj ET')
    for (let row = 0; row < 6; row++) for (let col = 0; col < 12; col++) parts.push(`0.2 0.3 0.8 rg ${56 + col * 42} ${56 + row * 14} 36 8 re f`)
    return parts.join('\n')
  }
  const objects = []
  const add = (body) => { objects.push(body); return objects.length }
  const catalog = add('')
  const pagesRef = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const kids = []
  for (let page = 0; page < pages; page++) {
    const stream = content(page)
    const streamRef = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`)
    kids.push(add(`<< /Type /Page /Parent ${pagesRef} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${streamRef} 0 R >>`))
  }
  // Page 1 carries the two links the preview has to handle: an in-document
  // destination (jump to page 5) and an external URI.
  const dest = add(`<< /Type /Annot /Subtype /Link /Rect [56 700 260 724] /Border [0 0 0] /Dest [${kids[Math.min(4, kids.length - 1)]} 0 R /Fit] >>`)
  const uri = add('<< /Type /Annot /Subtype /Link /Rect [56 660 260 684] /Border [0 0 0] /A << /S /URI /URI (https://example.invalid/doc) >> >>')
  objects[kids[0] - 1] = objects[kids[0] - 1].replace(' /Contents', ` /Annots [${dest} 0 R ${uri} 0 R] /Contents`)
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesRef} 0 R >>`
  objects[pagesRef - 1] = `<< /Type /Pages /Count ${pages} /Kids [${kids.map((ref) => `${ref} 0 R`).join(' ')}] >>`
  let pdf = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'
  const offsets = [0]
  objects.forEach((body, index) => { offsets.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${index + 1} 0 obj\n${body}\nendobj\n` })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index <= objects.length; index++) pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

const PAGES = 200
const docPath = join(project, 'doc.pdf')
const scanPath = join(project, 'ccitt-scan.pdf')
const homePdfPath = join(project, 'Assignment 1.pdf')
const homePdfHref = encodeURI('~/' + relative(homedir(), homePdfPath).replaceAll('\\', '/'))
let server, child, ws
/** `[range] calls bytes max` samples and every rejected range. */
const samples = []
const violations = []
const docPaths = []
try {
  await mkdir(project)
  await writeFile(docPath, buildPdf(PAGES))
  await writeFile(join(project, 'single-page.pdf'), buildPdf(1))
  await writeFile(join(project, 'search.pdf'), buildPdf(3, true))
  await copyFile(join(repo, 'scripts/fixtures/pdf-preview/embedded-gb1.pdf'), join(project, 'embedded-gb1.pdf'))
  await writeFile(scanPath, buildCcittScanPdf())
  await copyFile(docPath, homePdfPath)
  await writeFile(join(project, 'broken.pdf'), Buffer.from('this is not a pdf at all, not even close', 'latin1'))
  await writeFile(join(project, 'notes.txt'), 'plain text source\n')
  await writeFile(join(project, 'notes.md'), '# Markdown delivery\n\nThe preview stays inside the file pane.\n')
  const pdfSize = (await stat(docPath)).size

  const fixturePath = '/__pdf_check.html'
  const fixture = `<!doctype html><html lang="en"><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {FilesPane} from '/src/components/app/FilesPane.tsx';
import {SidebarPanel, fileTabId, filePathForTab} from '/src/components/app/SidebarPanel.tsx';
import {BROWSER_OPEN_LINK_EVENT, drainPendingBrowserOpenLinks, WebLinkViewContext} from '/src/lib/browser/open-link.ts';
import {BrowserStore} from '/src/lib/browser/store.ts';
import {localFileTarget} from '/src/lib/file-navigation.tsx';
import {I18nProvider} from '/src/i18n/index.tsx';
import {PiStore} from '/src/state/pi-store.ts';import {FileBrowserStore} from '/src/state/file-browser-store.ts';import {DebugStore} from '/src/state/debug-store.ts';
import en from '/src/i18n/locales/en.ts';import zh from '/src/i18n/locales/zh-CN.ts';import tw from '/src/i18n/locales/zh-TW.ts';
import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
window.embeddedLinks=[];
window.addEventListener(BROWSER_OPEN_LINK_EVENT,()=>window.embeddedLinks.push(...drainPendingBrowserOpenLinks()));
const cwd=${JSON.stringify(project)};
const files=new FileBrowserStore(),pi=new PiStore(),debug=new DebugStore(),browserStore=new BrowserStore();
pi.applySnapshot({cwd,sessionId:crypto.randomUUID(),messages:[],model:null,thinkingLevel:'off',availableThinkingLevels:['off'],isStreaming:false});
const App=()=>{
  const state=React.useSyncExternalStore(files.subscribe,files.getSnapshot);
  const [rail,setRail]=React.useState(null);window.showRail=setRail;
  if(!rail)return React.createElement(FilesPane,{files,store:pi,filePath:state.active,debug});
  // Clipped sibling content makes the workspace scrollable to scripts, as
  // retained/overflowing chat content can do in the real workspace. The PDF
  // must keep its own scroll boundary even when that ancestor can scroll.
  return React.createElement('div',{'data-pdf-workspace':true,className:'relative flex h-full min-h-0 overflow-hidden'},
    React.createElement('div',{className:'min-w-0 flex-1'},React.createElement('div',{style:{height:2000}})),
    React.createElement(WebLinkViewContext.Provider,{value:'conversation'},
    React.createElement(SidebarPanel,{open:true,width:rail.width,fullscreen:rail.fullscreen,tabs:state.tabs.map(tab=>fileTabId(tab.path)),activeTab:state.active?fileTabId(state.active):null,
      onSelectTab:id=>files.select(filePathForTab(id)),onOpenTab:()=>{},onCloseTab:id=>files.close(filePathForTab(id)),onCloseOtherTabs:()=>{},onCloseAllTabs:()=>{},
      pane:{files,store:pi,debug,browserStore,agentRuns:new Map(),reviewTurnId:null,sideChat:null}})));
};
createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(I18nProvider,null,React.createElement(App))));
window.en=en;window.zh=zh;window.tw=tw;window.cwd=cwd;
window.shown=selector=>Array.from(document.querySelectorAll(selector)).find(node=>!node.closest('[inert]'))??null;
window.openFile=name=>files.open(cwd,{path:cwd+'/'+name});
window.openPdfHref=href=>files.open(cwd,localFileTarget(href,cwd));window.files=files;
window.__frames=[];window.__collectScrollFrames=async(ms)=>{
  const scroller=document.querySelector('[data-pdf-scroller]');
  const frames=[];let last=performance.now();const start=performance.now();
  while(performance.now()-start<ms){
    await new Promise(requestAnimationFrame);
    const now=performance.now();frames.push(now-last);last=now;
    scroller.scrollTop+=140;
  }
  return frames;
};
window.__goto=async number=>{const scroller=document.querySelector('[data-pdf-scroller]');const page=scroller&&scroller.querySelector('.page[data-page-number="'+number+'"]');if(page)scroller.scrollTop=page.offsetTop-40;await new Promise(r=>setTimeout(r,300))};
window.__pagesHost=()=>document.querySelector('[data-pdf-scroller]');
window.__pagePainted=number=>{const page=document.querySelector('[data-pdf-scroller] .page[data-page-number="'+number+'"]');const canvas=page&&page.querySelector('canvas');return Boolean(canvas&&canvas.width>0)};
window.__ready=true;</script></body></html>`

  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error', cacheDir: join(temporary, 'vite'), resolve: { alias: { '@': join(repo, 'src/renderer/src') } }, plugins: [tailwindcss(), { name: 'pdf-fixture', configureServer(server) { server.middlewares.use(async (req, res, next) => { if (req.url !== fixturePath) return next(); res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(fixturePath, fixture)) }) } }], server: { host: '127.0.0.1', port: 0, watch: null, fs: { allow: [repo] } } })
  await server.listen()
  await symlink(join(repo, 'node_modules'), join(temporary, 'node_modules'))

  const main = join(temporary, 'main.cjs')
  await build({ stdin: { contents: `import {app,BrowserWindow,ipcMain} from 'electron';
import {listFileDirectory,readFileDocument} from ${JSON.stringify(join(repo, 'src/main/file-browser.ts'))};
import {readPdfStat,readPdfRange} from ${JSON.stringify(join(repo, 'src/main/pdf.ts'))};
import {resolveFilePath} from ${JSON.stringify(join(repo, 'src/main/file-path.ts'))};
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');
const io={ranges:[],violations:[],documents:[],external:[]};globalThis.pdfIo=io;
app.whenReady().then(()=>{
  ipcMain.handle('app:info',()=>({cwd:${JSON.stringify(project)},folders:[${JSON.stringify(project)}],contextFiles:true,version:'test',bashMaxWaitMs:10000,checkpointsEnabled:false}));
  ipcMain.handle('files:directory',(_,r,offset)=>listFileDirectory(r,offset));
  ipcMain.handle('files:document',(_,r)=>{io.documents.push(r.path);return readFileDocument(r)});
  ipcMain.handle('files:gitDiff',()=>({gitRoot:null,patch:'',binary:false}));
  ipcMain.handle('shell:openExternal',(_e,url)=>{io.external.push(url)});
  ipcMain.handle('files:pdfStat',(_,r)=>readPdfStat(r));
  ipcMain.handle('files:resolvePath',(_,r)=>resolveFilePath(r));
  ipcMain.handle('files:pdfRange',async(_,r,begin,end)=>{
    // Record the contract: end must be exclusive, in range, and chunk-aligned.
    io.ranges.push({begin,end,length:end-begin});
    if(end<=begin||begin<0) io.violations.push('bad range '+begin+'-'+end);
    try{ return await readPdfRange(r,begin,end) }catch(error){ io.violations.push(String(error.message||error)); throw error }
  });
  setInterval(()=>{const ranges=io.ranges;console.log('[range]',JSON.stringify({calls:ranges.length,bytes:ranges.reduce((s,r)=>s+r.length,0),max:ranges.reduce((m,r)=>Math.max(m,r.length),0),aligned:ranges.every(r=>r.begin%65536===0),violations:io.violations.slice(0,3),documents:io.documents.length,external:io.external}))},400);
  const w=new BrowserWindow({show:false,width:1200,height:900,webPreferences:{preload:${JSON.stringify(join(repo, 'out/preload/index.mjs'))},contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
  w.loadURL('http://127.0.0.1:${server.httpServer.address().port}${fixturePath}');});
app.on('window-all-closed',()=>app.quit());`, resolveDir: repo, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', packages: 'external', outfile: main })

  child = spawn(electron, [main], { stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += String(chunk); for (const match of String(chunk).matchAll(/\[range\] (\{.*\})/g)) samples.push(JSON.parse(match[1])) })
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(stderr.slice(0, 1500))), 20000)
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Electron exited ' + code + ' ' + stderr.slice(0, 1500))) })
    child.stderr.on('data', (chunk) => { stderr += chunk; const match = /DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/.exec(stderr); if (match) { clearTimeout(timer); resolve('http://' + match[1]) } })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) { page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page'); if (!page) await pause(50) }
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  let seq = 0
  const pending = new Map()
  const exceptions = []
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(event.data)
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); return }
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300))
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push(m.params.args.map((a) => a.description ?? a.value).join(' ').slice(0, 300))
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, (m) => m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result?.value }
  await send('Runtime.enable')
  const waitFor = async (expression, label) => { const end = Date.now() + 25000; while (Date.now() < end) { if (await evaluate(`Boolean(${expression})`).catch(() => false)) return true; await pause(100) } throw new Error('Timeout: ' + label + ' :: viewer=' + await evaluate(`document.querySelector('[data-file-pdf]')?.dataset.pdfError ?? 'none'`).catch(() => '?') + ' body=' + await evaluate('document.body.innerText').catch(() => '?') + ' ' + JSON.stringify(exceptions.slice(0, 4))) }
  const click = async (selector) => { await evaluate(`shown(${JSON.stringify(selector)}).click()`); await pause(120) }
  const shot = async (name) => { const dir = process.env.PI_PDF_SCREENSHOT_DIR; if (!dir) return; await mkdir(dir, { recursive: true }); const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(join(dir, name + '.png'), Buffer.from(image.data, 'base64')) }

  await waitFor('window.__ready', 'fixture ready')

  // 1. The document streams: pdf.js pulls chunks, never the whole file at once.
  await evaluate(`window.openPdfHref(${JSON.stringify(homePdfHref)})`)
  await waitFor(`files.getSnapshot().active===${JSON.stringify(homePdfPath)}`, 'home PDF tab resolves to its absolute path')
  await pause(1500)
  const containerState = await evaluate(`(()=>{const el=document.querySelector('[data-pdf-scroller]');return {position:getComputedStyle(el).position,error:document.querySelector('[data-file-pdf]').dataset.pdfError??''}})()`)
  assert.equal(containerState.position, 'absolute', `the pdf.js container must be absolutely positioned: ${JSON.stringify(containerState)}`)
  assert.equal(containerState.error, '', `the viewer must not report a failure: ${JSON.stringify(containerState)}`)
  assert.equal(containerState.position, 'absolute', `the pdf.js container must be absolutely positioned: ${JSON.stringify(containerState)}`)
  assert.equal(containerState.error, '', `the viewer must not report a failure: ${JSON.stringify(containerState)}`)
  await waitFor(`(()=>{const c=document.querySelector('[data-pdf-scroller] .page[data-page-number="1"] canvas');return Boolean(c&&c.width>0)})()`, 'first page painted')
  const geometry = await evaluate(`(()=>{const page=document.querySelector('[data-pdf-scroller] .page[data-page-number="1"]');const canvas=page.querySelector('canvas');const box=page.getBoundingClientRect();const labels=[...document.querySelectorAll('[data-file-toolbar] [data-pane-view]')].map(tab=>tab.textContent);return {pageWidth:Math.round(box.width),pageHeight:Math.round(box.height),canvasWidth:canvas.width,canvases:document.querySelectorAll('[data-pdf-scroller] canvas').length,pageViews:document.querySelectorAll('[data-pdf-scroller] .page').length,textSpans:document.querySelectorAll('[data-pdf-scroller] .textLayer span').length,toolbar:!!document.querySelector('[data-file-pdf-toolbar]'),textTabs:labels.filter(label=>label===window.en['files.source']||label===window.en['files.preview']||label===window.en['files.diff']).length}})()`)
  assert.ok(geometry.pageWidth > 100 && geometry.pageHeight > 100, `a page is laid out for real: ${JSON.stringify(geometry)}`)
  assert.ok(geometry.canvasWidth >= geometry.pageWidth, 'the canvas is rendered at the layout size (HiDPI aware)')
  assert.equal(geometry.pageViews, PAGES, 'every page of the document has a page view')
  assert.ok(geometry.toolbar, 'the PDF toolbar is mounted')
  assert.equal(geometry.textTabs, 0, 'a PDF takes the pane without the text view tabs')
  assert.ok(geometry.textSpans > 50, `the text layer is built for selection: ${geometry.textSpans} spans`)
  // The overlays must sit exactly on the canvas: Tailwind's global border-box
  // reset shrank the canvas by the page border while the layers kept the full
  // size, which drifted every highlight a few percent off its glyph.
  const layerAlignment = await evaluate(`(()=>{const page=document.querySelector('[data-pdf-scroller] .page[data-page-number="1"]');const rect=node=>{const b=node.getBoundingClientRect();return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]};return {boxSizing:getComputedStyle(page).boxSizing,canvas:rect(page.querySelector('canvas')),text:rect(page.querySelector('.textLayer')),annot:rect(page.querySelector('.annotationLayer'))}})()`)
  assert.equal(layerAlignment.boxSizing, 'content-box', `pdf.js pages must keep their content-box model: ${JSON.stringify(layerAlignment)}`)
  assert.deepEqual(layerAlignment.text, layerAlignment.canvas, `the text layer must sit exactly on the canvas: ${JSON.stringify(layerAlignment)}`)
  assert.deepEqual(layerAlignment.annot, layerAlignment.canvas, `the annotation layer must sit exactly on the canvas: ${JSON.stringify(layerAlignment)}`)
  const first = samples[samples.length - 1]
  assert.ok(first.calls > 0, 'the document was fetched over range reads')
  assert.ok(first.max <= 4 * 1024 * 1024, `reads arrive as chunks, not one giant message: max ${first.max} bytes`)
  assert.ok(first.aligned, 'every read starts on the pdf.js chunk grid')
  assert.deepEqual(first.violations, [], 'every range was inside the file')
  console.log(`PASS: page laid out (${geometry.pageWidth}x${geometry.pageHeight}), canvas ${geometry.canvasWidth}px, ${geometry.textSpans} text spans, ${first.calls} range reads / ${first.bytes} bytes of ${pdfSize}`)

  // 2. Scroll mode stays smooth and keeps the page count bounded.
  const frames = await evaluate('window.__collectScrollFrames(3000)')
  const sorted = [...frames].sort((a, b) => a - b)
  const scroll = {
    frames: frames.length,
    median: Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10,
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
    max: Math.round(Math.max(...frames) * 10) / 10,
    over32: frames.filter((f) => f > 32).length,
    canvases: await evaluate(`document.querySelectorAll('[data-pdf-scroller] canvas').length`),
    pageViews: await evaluate(`document.querySelectorAll('[data-pdf-scroller] .page').length`)
  }
  assert.ok(scroll.frames > 60, `frames actually ran during the scroll: ${scroll.frames}`)
  assert.ok(scroll.canvases <= 12, `offscreen pages release their canvas: ${scroll.canvases} canvases for ${scroll.pageViews} pages`)
  console.log(`PASS: scroll frames=${scroll.frames} median=${scroll.median}ms p95=${scroll.p95}ms max=${scroll.max}ms over-32ms=${scroll.over32}; canvases bounded at ${scroll.canvases}/${scroll.pageViews}`)
  await shot('pdf-scroll')

  // 3. Links: an in-document destination navigates, and nothing else ever
  //    navigates the app away (a linked PDF used to replace the whole window).
  await evaluate(`window.__goto(1)`).catch(() => {})
  await pause(1500)
  const linkCount = await evaluate(`document.querySelectorAll('[data-pdf-scroller] .page[data-page-number="1"] .annotationLayer a').length`)
  assert.ok(linkCount >= 2, `the fixture PDF exposes its link annotations: ${linkCount}`)
  const hrefBefore = await evaluate('location.href')
  await evaluate(`document.querySelectorAll('[data-pdf-scroller] .page[data-page-number="1"] .annotationLayer a')[0].click()`)
  await waitFor(`Number(document.querySelector('[data-pdf-page]').textContent) === 5`, 'the table-of-contents link jumps to page 5')
  assert.equal(await evaluate('location.href'), hrefBefore, 'an in-document link never navigates the app')
  console.log('PASS: an in-document link jumps to its destination page')
  await evaluate(`document.querySelectorAll('[data-pdf-scroller] .page[data-page-number="1"] .annotationLayer a')[1].click()`)
  await pause(600)
  assert.equal(await evaluate('location.href'), hrefBefore, 'an external link never navigates the app')
  let externalCalls = []
  for (let attempt = 0; attempt < 20 && !externalCalls.length; attempt++) { await pause(150); externalCalls = samples[samples.length - 1]?.external ?? [] }
  assert.deepEqual(externalCalls, ['https://example.invalid/doc'], 'an external link goes to the system browser')
  assert.deepEqual(await evaluate('window.embeddedLinks'), [], 'a preview outside the conversation requests no embedded page')
  console.log('PASS: an external link opens externally without touching the app window')
  await shot('pdf-links')
  const toolbarBox = await evaluate(`(()=>{const rect=document.querySelector('[data-file-pdf-toolbar]').getBoundingClientRect();return {x:Math.round(rect.x),y:Math.round(rect.y),w:Math.round(rect.width),h:Math.round(rect.height)}})()`)
  assert.ok(toolbarBox.w > 200 && toolbarBox.h >= 36, `the toolbar has a real box: ${JSON.stringify(toolbarBox)}`)
  if (process.env.PI_PDF_SCREENSHOT_DIR) { await mkdir(process.env.PI_PDF_SCREENSHOT_DIR, { recursive: true }); const image = await send('Page.captureScreenshot', { format: 'png', clip: { x: toolbarBox.x, y: toolbarBox.y, width: toolbarBox.w, height: toolbarBox.h, scale: 3 } }); await writeFile(join(process.env.PI_PDF_SCREENSHOT_DIR, 'pdf-toolbar.png'), Buffer.from(image.data, 'base64')) }

  // 4. Zoom controls drive the real scale.
  const currentPage = await evaluate(`Number(document.querySelector('[data-pdf-page]').textContent)`)
  const before = await evaluate(`document.querySelector('[data-pdf-scale]').textContent`)
  await click('[aria-label="Zoom in"]')
  await pause(400)
  const zoomed = await evaluate(`(()=>{const label=document.querySelector('[data-pdf-scale]');const canvas=document.querySelector('[data-pdf-scroller] .page[data-page-number="${currentPage}"] canvas');return {label:label.textContent,width:canvas?canvas.width:0}})()`)
  assert.ok(Number.parseInt(zoomed.label, 10) > Number.parseInt(before, 10), `zoom in raises the scale: ${before} → ${zoomed.label}`)
  await click('[aria-label="Fit page"]')
  await pause(400)
  // pdf.js scales the page's content box; the 9px transparent page border is
  // the gap between pages, so it is the content height that has to fit.
  const fitted = await evaluate(`(()=>{const page=document.querySelector('[data-pdf-scroller] .page[data-page-number="${currentPage}"]');const scroller=document.querySelector('[data-pdf-scroller]');return {content:page.clientHeight,outer:Math.round(page.getBoundingClientRect().height),viewHeight:Math.round(scroller.clientHeight)}})()`)
  assert.ok(fitted.content <= fitted.viewHeight + 2, `fit page makes the page fit the viewport: ${JSON.stringify(fitted)}`)
  console.log(`PASS: zoom (${before} → ${zoomed.label}) and fit page (${fitted.content}px content in ${fitted.viewHeight}px viewport, ${fitted.outer}px with its border)`)
  // The same FilesPane scroll policy applies to the pdf.js-owned pages.
  await evaluate(`(()=>{const v=document.querySelector('[data-pdf-scroller]');v.style.width='180px';v.scrollTop=100;v.scrollLeft=20})()`)
  await pause(250)
  const pdfPosition=()=>evaluate(`(()=>{const v=document.querySelector('[data-pdf-scroller]');return {left:v.scrollLeft,top:v.scrollTop}})()`)
  const pdfWheel=events=>evaluate(`(()=>{const v=document.querySelector('[data-pdf-scroller]');for(const event of ${JSON.stringify(events)})v.dispatchEvent(new WheelEvent('wheel',{...event,bubbles:true,cancelable:true}))})()`)
  const pdfBefore=await pdfPosition()
  await pdfWheel([{deltaX:8,deltaY:6},{deltaX:6,deltaY:9},{deltaX:5,deltaY:80}])
  const pdfHorizontal=await pdfPosition()
  assert.equal(pdfHorizontal.left,pdfBefore.left+19,'PDF retains horizontal diagonal motion')
  assert.equal(pdfHorizontal.top,pdfBefore.top+95,'PDF retains vertical diagonal motion')
  await pdfWheel([{deltaX:-6,deltaY:8},{deltaX:-9,deltaY:6},{deltaX:-10,deltaY:5}])
  const pdfVertical=await pdfPosition()
  assert.equal(pdfVertical.top,pdfHorizontal.top+19,'PDF continues vertical motion without an idle gap')
  assert.equal(pdfVertical.left,pdfHorizontal.left-25,'PDF immediately reverses horizontal direction')
  await evaluate(`document.querySelector('[data-pdf-scroller]').style.removeProperty('width')`)
  console.log('PASS: PDF free diagonal scrolling and immediate direction changes')

  // 5. A file that is not a PDF at all fails with the localized notice.
  await evaluate(`window.openFile('broken.pdf')`)
  await waitFor(`document.querySelector('[data-file-pdf]')?.innerText.includes(window.en['files.pdf.failed'])`, 'broken PDF notice')
  assert.equal(samples[samples.length - 1].documents, 0, 'a PDF is never read as a text document')
  const failedRanges = samples[samples.length - 1]
  assert.deepEqual(failedRanges.violations, [], 'no range escaped the file while failing')
  await shot('pdf-failed')
  console.log('PASS: an unreadable PDF shows the localized failure notice')

  await evaluate(`window.openFile('missing.pdf')`)
  await waitFor(`document.querySelector('[data-file-pdf]')?.dataset.pdfError==='missing'`, 'missing PDF is distinguished from a decoding failure')
  assert.ok(await evaluate(`document.querySelector('[data-file-pdf]').innerText.includes(window.en['files.error.missing'])`))
  assert.ok(!await evaluate(`document.querySelector('[data-file-pdf]').innerText.includes(window.en['files.pdf.failed'])`),'missing files do not suggest a PDF decoder failure')
  console.log('PASS: missing PDFs show the file-not-found notice')

  // 6. Text and media tabs still behave (regression guard for the PDF branch).
  await evaluate(`window.openFile('notes.txt')`)
  await waitFor(`document.querySelectorAll('[data-file-toolbar] [data-pane-view]').length > 0`, 'text tabs')
  assert.equal(await evaluate(`document.querySelectorAll('[data-file-pdf]').length`), 0, 'a text file does not mount the PDF viewer')
  // The document counter is sampled from the main process, so give it a beat.
  let documentsRead = 0
  for (let attempt = 0; attempt < 30 && documentsRead < 1; attempt++) { await pause(150); documentsRead = samples[samples.length - 1]?.documents ?? 0 }
  assert.ok(documentsRead >= 1, 'a text file is still read as a document')
  console.log('PASS: text files still open in the text pane')

  // A short PDF fits the docked pane. Its initial scale, zoom and links must
  // never scroll the containing workspace and move the rail chrome offscreen.
  const assertRailChrome = async label => {
    const geometry = await evaluate(`(()=>{
      const workspace=shown('[data-pdf-workspace]').getBoundingClientRect();
      const rail=shown('[data-panel=right]').getBoundingClientRect();
      const scroller=shown('[data-pdf-scroller]');
      const chrome=['[data-sidebar-tabs]','[data-file-toolbar]','[data-file-pdf-toolbar]'].map(selector=>{
        const rect=shown(selector).getBoundingClientRect();return {selector,top:rect.top,bottom:rect.bottom,height:rect.height};
      });
      const outsideScroll=[];for(let node=scroller.parentElement;node;node=node.parentElement){
        if(node.scrollTop||node.scrollLeft)outsideScroll.push({tag:node.tagName,classes:node.className,top:node.scrollTop,left:node.scrollLeft});
      }
      return {workspaceTop:workspace.top,workspaceBottom:workspace.bottom,railTop:rail.top,chrome,outsideScroll};
    })()`)
    assert.deepEqual(geometry.outsideScroll,[],label+': only the PDF viewport may scroll')
    assert.equal(geometry.railTop,geometry.workspaceTop,label+': the rail stays aligned with the workspace')
    assert.equal(geometry.chrome[0].top,geometry.railTop,label+': the tab strip stays at the top of the panel')
    for(const bar of geometry.chrome)assert.ok(bar.height>0&&bar.top>=geometry.workspaceTop&&bar.bottom<=geometry.workspaceBottom,label+': toolbar remains visible: '+JSON.stringify(bar))
  }
  await evaluate(`window.showRail({width:400,fullscreen:false});window.openFile('notes.md')`)
  await waitFor(`shown('[data-file-markdown]')?.textContent.includes('Markdown delivery')`, 'Markdown in the docked rail')
  await evaluate(`window.openFile('single-page.pdf')`)
  await waitFor(`shown('[data-pdf-scroller] canvas')?.width > 0`, 'single-page PDF in the docked rail')
  await pause(600)
  assert.ok(await evaluate(`shown('[data-pdf-scroller] .page').clientHeight < shown('[data-pdf-scroller]').clientHeight`),'the regression PDF fits entirely inside the docked viewport')
  await assertRailChrome('opening a single-page PDF from Markdown')
  await shot('pdf-docked-single-page')
  for(const label of ['Zoom in','Zoom out','Fit page','Fit width']){
    await click('[data-file-pdf-toolbar] button[aria-label='+JSON.stringify(label)+']')
    await pause(250)
    await assertRailChrome('docked '+label)
  }
  await click('[data-pdf-scroller] .annotationLayer a')
  await pause(350)
  await assertRailChrome('a short PDF internal destination')
  const sidebarWebLink = '[data-pdf-scroller] .annotationLayer a[href="https://example.invalid/doc"]'
  await waitFor(`shown(${JSON.stringify(sidebarWebLink)})`, 'website link in the sidebar PDF')
  await click(sidebarWebLink)
  assert.deepEqual(await evaluate('window.embeddedLinks'), ['https://example.invalid/doc'], 'the default sends a sidebar PDF link to the embedded browser')
  assert.equal(await evaluate('location.href'), hrefBefore, 'the PDF link keeps the app document open')
  await evaluate(`window.showRail({width:500,fullscreen:false})`)
  await pause(350)
  await click('[data-file-pdf-toolbar] button[aria-label="Fit width"]')
  await assertRailChrome('resizing the docked PDF pane')
  await evaluate(`window.showRail({width:500,fullscreen:true})`)
  await pause(350)
  await click('[data-file-pdf-toolbar] button[aria-label="Fit page"]')
  await assertRailChrome('fullscreen Fit page')
  await shot('pdf-fullscreen-single-page')
  await evaluate(`window.showRail({width:400,fullscreen:false})`)
  await pause(350)
  await click('[data-file-pdf-toolbar] button[aria-label="Fit width"]')
  await assertRailChrome('returning to the docked PDF pane')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'notes.md'))+'] [role=tab]')
  await waitFor(`shown('[data-file-markdown]')?.textContent.includes('Markdown delivery')`, 'switching back to Markdown through the rail tab strip')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'single-page.pdf'))+'] [role=tab]')
  await waitFor(`shown('[data-pdf-scroller] canvas')?.width > 0`, 'returning to the PDF through the rail tab strip')
  await pause(350)
  await assertRailChrome('returning to the PDF tab')
  console.log('PASS: short PDF opening, zoom, fit, links, resize, fullscreen and Markdown tab switches keep rail chrome visible and confine scrolling to the PDF viewport')

  await evaluate(`files.open(window.cwd, {path: ${JSON.stringify(docPath)}}, undefined, {expandTree: false})`)
  await waitFor(`shown('[data-pdf-scroller] canvas')?.width > 0`, 'multi-page PDF in the rail')
  const thumbnailToggle = '[data-pdf-thumbnail-toggle]'
  const thumbnailPanel = '[data-pdf-thumbnails]'
  const thumbnail = number => `[data-pdf-thumbnail="${number}"]`
  const pinThumbnails = `${thumbnailPanel} button[aria-label="Pin thumbnails"]`
  const unpinThumbnails = `${thumbnailPanel} button[aria-label="Unpin thumbnails"]`
  const centerOf = selector => evaluate(`(() => { const box = shown(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 } })()`)
  const hover = async selector => send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await centerOf(selector) })
  const press = async selector => {
    const point = await centerOf(selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const thumbnailMode = mode => `shown('[data-file-pdf]').querySelector('[data-pdf-thumbnails]').dataset.pdfThumbnails === '${mode}'`
  const selectedThumbnail = number => `shown(${JSON.stringify(thumbnail(number))})?.getAttribute('aria-current') === 'page'`
  const thumbnailShape = () => evaluate(`(() => {
    const panel = shown('${thumbnailPanel}')
    const {x, y, width, height} = panel.getBoundingClientRect()
    const {borderWidth, borderRadius, boxShadow} = getComputedStyle(panel)
    return {x, y, width, height, borderWidth, borderRadius, boxShadow}
  })()`)
  const assertCenteredPage = async (label) => {
    const gaps = await evaluate(`(() => {
      const panel = shown('${thumbnailPanel}').getBoundingClientRect()
      const preview = shown('[data-pdf-body]').getBoundingClientRect()
      const page = shown('[data-pdf-scroller] .page[data-page-number="' + shown('[data-pdf-page]').textContent + '"]').getBoundingClientRect()
      return {left: page.left - panel.right, right: preview.right - page.right}
    })()`)
    assert.ok(gaps.left > 0 && gaps.right > 0 && Math.abs(gaps.left - gaps.right) <= 1, `${label}: equal page gutters beside the floating panel, got ${JSON.stringify(gaps)}`)
  }

  await waitFor(`shown('[data-file-pdf]').querySelector('[data-pdf-thumbnail="3"] canvas')?.width > 0`, 'nearby thumbnails warm before opening the panel')
  assert.ok(await evaluate(`shown('[data-file-pdf-toolbar]').querySelector('button') === shown('${thumbnailToggle}')`), 'the thumbnail control is first in the PDF toolbar')
  await evaluate(`(() => { window.beforeThumbnails = { viewport: shown('[data-pdf-scroller]'), width: shown('[data-pdf-scroller]').clientWidth, scale: shown('[data-pdf-scale]').textContent } })()`)
  await hover(thumbnailToggle)
  await waitFor(thumbnailMode('floating'), 'hover opens thumbnails')
  await hover(`${thumbnail(2)} canvas`)
  await pause(250)
  assert.ok(await evaluate(thumbnailMode('floating')), 'the panel stays open when the pointer crosses the gutter')
  const thumbnailInk = await evaluate(`(() => {
    const canvas = shown('[data-pdf-thumbnail="1"] canvas'); const {width, height} = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
    return { sharp: width >= canvas.getBoundingClientRect().width * 2 - 1, ink: pixels.some((value, i) => i % 4 === 0 && value < 128 && pixels[i + 3] > 128) }
  })()`)
  assert.deepEqual(thumbnailInk, { sharp: true, ink: true }, 'the first visible thumbnail contains a high-density rendering of the PDF')
  assert.ok(await evaluate(`shown('[data-pdf-scroller]').clientWidth === beforeThumbnails.width`), 'floating thumbnails leave the document width alone')
  assert.ok(await evaluate(`shown('${thumbnailPanel}').querySelectorAll('button').length < 20 && ${selectedThumbnail(1)}`), 'only nearby thumbnails are mounted and the current page is marked')
  await evaluate(`(() => { window.warmedThumbnail = shown('[data-pdf-thumbnail="1"] canvas') })()`)
  await shot('pdf-thumbnails-floating')
  await hover('[data-file-pdf-toolbar] button[aria-label="Fit page"]')
  await waitFor(thumbnailMode('closed'), 'leaving the trigger and panel closes the hover preview')
  assert.ok(await evaluate(`shown('[data-file-pdf]').querySelector('${thumbnailPanel}').inert`), 'the closed surface releases focus and input')

  await hover(thumbnailToggle)
  await waitFor(thumbnailMode('floating'), 'hover shows the temporary preview before clicking')
  await press(thumbnailToggle)
  assert.ok(await evaluate(thumbnailMode('floating')), 'the pointer click shows the same floating preview')
  await hover('[data-file-pdf-toolbar] button[aria-label="Fit page"]')
  await waitFor(thumbnailMode('closed'), 'clicking the trigger still lets the floating preview close on pointer leave')

  await click(thumbnailToggle)
  await waitFor(`document.activeElement === shown(${JSON.stringify(pinThumbnails)})`, 'keyboard activation opens the same panel and moves focus inside')
  assert.ok(await evaluate(`shown('[data-pdf-thumbnail="1"] canvas') === warmedThumbnail`), 'reopening reuses the painted thumbnail')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })
  await waitFor(`${thumbnailMode('closed')} && document.activeElement === shown('${thumbnailToggle}')`, 'Escape dismisses thumbnails and restores focus')
  await hover(thumbnailToggle)
  await waitFor(thumbnailMode('floating'), 'hover reopens thumbnails')
  await hover(pinThumbnails)
  const floatingShape = await thumbnailShape()
  await press(pinThumbnails)
  await waitFor(`${thumbnailMode('pinned')} && shown('[data-pdf-scale]').textContent !== beforeThumbnails.scale`, 'pin keeps the floating panel open and refits the document')
  assert.deepEqual(await thumbnailShape(), floatingShape, 'pinning preserves the floating panel position, dimensions and frame')
  assert.ok(await evaluate(`shown('[data-pdf-scroller]') === beforeThumbnails.viewport && shown('[data-pdf-scroller]').clientWidth < beforeThumbnails.width`), 'pinning changes the available width of the same viewport')
  await assertCenteredPage('pinned PDF')
  await hover(thumbnailToggle)
  await press(thumbnailToggle)
  await waitFor(`${thumbnailMode('closed')} && shown('[data-pdf-scroller]').clientWidth === beforeThumbnails.width`, 'clicking the toolbar button hides pinned thumbnails and restores the viewport')
  await hover('[data-file-pdf-toolbar] button[aria-label="Fit page"]')
  await hover(thumbnailToggle)
  await waitFor(thumbnailMode('floating'), 'hover can reopen the panel after dismissing it from the toolbar')
  await hover(pinThumbnails)
  await press(pinThumbnails)
  await waitFor(thumbnailMode('pinned'), 'the thumbnails can be pinned again')
  await click(thumbnail(3))
  await waitFor(`${selectedThumbnail(3)} && shown('[data-pdf-page]').textContent === '3'`, 'clicking a thumbnail jumps to its page')
  await click('[data-file-pdf-toolbar] button[aria-label="Next page"]')
  await waitFor(selectedThumbnail(4), 'page controls update the selected thumbnail')
  await hover('[data-pdf-scroller]')
  await shot('pdf-thumbnails-pinned')
  await evaluate(`shown('[data-pdf-thumbnail-scroll]').focus({preventScroll:true})`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End' })
  await waitFor(`${selectedThumbnail(PAGES)} && shown('[data-pdf-thumbnail="${PAGES}"] canvas')?.width > 0`, 'keyboard navigation reveals and renders the last thumbnail')
  assert.ok(await evaluate(`!shown('[data-pdf-thumbnail="1"]')`), 'the beginning of the list is unmounted at the end')
  await assertRailChrome('pinned PDF navigation')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'notes.md'))+'] [role=tab]')
  assert.ok(await evaluate(`beforeThumbnails.viewport.closest('[inert]') !== null`), 'the pinned preview releases input while its tab is inactive')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+docPath)+'] [role=tab]')
  await waitFor(`${thumbnailMode('pinned')} && ${selectedThumbnail(PAGES)}`, 'returning to the PDF retains the pinned panel and current page')

  await evaluate(`window.showRail({width:260,fullscreen:false})`)
  await waitFor(`shown('[data-pdf-scroller]').clientWidth < 160 && shown('[data-pdf-scroller] .page').clientWidth < shown('[data-pdf-scroller]').clientWidth`, 'pinned thumbnails and fit stay inside a narrow rail')
  await assertRailChrome('narrow pinned PDF')
  await assertCenteredPage('narrow pinned PDF')
  await evaluate(`window.showRail({width:400,fullscreen:false})`)
  await click('[data-file-pdf-toolbar] button[aria-label="Zoom in"]')
  const manualScale = await evaluate(`shown('[data-pdf-scale]').textContent`)
  await click(unpinThumbnails)
  await waitFor(`${thumbnailMode('closed')} && shown('[data-pdf-scroller]').clientWidth === beforeThumbnails.width`, 'unpin hides thumbnails and restores the document width')
  assert.equal(await evaluate(`shown('[data-pdf-scale]').textContent`), manualScale, 'unpinning preserves an explicit zoom level')
  await click('[data-file-pdf-toolbar] button[aria-label="Fit width"]')
  await evaluate(`shown('[data-pdf-scroller]').focus({preventScroll:true})`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Home' })
  await waitFor(`shown('[data-pdf-page]').textContent === '1'`, 'return to the first page before testing retention')
  console.log('PASS: hover and click show temporary thumbnails, pinning preserves the surface and centers the PDF, and either control dismisses a pinned panel')

  await click('[data-file-pdf-toolbar] button[aria-label="Next page"]')
  await waitFor(`shown('[data-pdf-page]')?.textContent === '2'`, 'PDF navigates away from the first page')
  await click('[data-file-pdf-toolbar] button[aria-label="Zoom in"]')
  await evaluate(`window.keptPdf={scroller:shown('[data-pdf-scroller]'),page:shown('[data-pdf-page]').textContent,scale:shown('[data-pdf-scale]').textContent};keptPdf.top=keptPdf.scroller.scrollTop`)
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'notes.md'))+'] [role=tab]')
  assert.ok(await evaluate(`keptPdf.scroller.isConnected && keptPdf.scroller.closest('[inert]') && getComputedStyle(keptPdf.scroller).visibility==='hidden'`), 'inactive PDF stays mounted outside focus and paint')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+docPath)+'] [role=tab]')
  assert.ok(await evaluate(`shown('[data-pdf-scroller]')===keptPdf.scroller && keptPdf.scroller.scrollTop===keptPdf.top && shown('[data-pdf-page]').textContent===keptPdf.page && shown('[data-pdf-scale]').textContent===keptPdf.scale`), 'PDF returns to the same viewport, page and zoom')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'notes.md'))+'] [role=tab]')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+docPath)+'] button[aria-label^="Close "]')
  await waitFor('!keptPdf.scroller.isConnected', 'closing the inactive PDF detaches its viewer')
  console.log('PASS: PDF retains the same viewer, page and zoom on tab switches and unmounts on close')

  // Find uses the real text layer. The last match is on a previously unpainted
  // page, below the initial viewport even after navigation to that page.
  await evaluate(`files.open(window.cwd, {path: window.cwd + '/search.pdf'}, undefined, {expandTree: false})`)
  const findSelector = '[data-file-pdf-toolbar] button[aria-label="Find in file"]'
  const findInput = 'shown(\'[data-file-pdf] [data-file-find] input\')'
  const matchCount = 'shown(\'[data-file-pdf] [data-file-find-count]\')'
  const findCount = (current, total) => `${matchCount}?.textContent === window.en['files.matches'].replace('{current}',${current}).replace('{total}',${total})`
  const selectedMatch = "shown('[data-pdf-scroller] .textLayer .highlight.selected')"
  const isRevealed = `(()=>{
    const match=${selectedMatch}, viewport=shown('[data-pdf-scroller]'); if(!match)return false;
    const m=match.getBoundingClientRect(), v=viewport.getBoundingClientRect();
    return m.width>0 && m.height>0 && m.top>=v.top-1 && m.bottom<=v.bottom+1 && m.left<v.right && m.right>v.left;
  })()`
  const pressFindKey = (key, modifiers = 0) => send('Input.dispatchKeyEvent', { type: 'keyDown', key, modifiers })
  const setFindTerm = value => evaluate(`(()=>{
    const input=${findInput};Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:${JSON.stringify(value)}}));
  })()`)
  await waitFor(`shown(${JSON.stringify(findSelector)})?.disabled === false`, 'native PDF find attached')
  for (let step = 0; step < 4; step++) await click('[data-file-pdf-toolbar] [aria-label="Zoom in"]')
  await waitFor(`shown('[data-pdf-scroller] .page').clientHeight > shown('[data-pdf-scroller]').clientHeight && shown('[data-pdf-scroller] .page .textLayer span')`, 'zoomed fixture has an active text layer and is taller than its viewport')
  await evaluate(`shown('[data-pdf-scroller]').focus();window.searchCanvas=shown('[data-pdf-scroller] .page canvas')`)
  await pressFindKey('f', 2) // Ctrl+F (Cmd+F uses the same preview shortcut).
  await waitFor(`${findInput} && document.activeElement === ${findInput}`, 'PDF shortcut focuses Find')
  await send('Input.imeSetComposition', { text: 'PithNeedle', selectionStart: 10, selectionEnd: 10 })
  await pause(350)
  assert.ok(await evaluate(findCount(0, 0)), 'an IME draft does not start a PDF search')
  await send('Input.insertText', { text: 'PithNeedle' })
  await waitFor(`${findCount(1, 3)} && ${isRevealed}`, 'first of three PDF matches is highlighted and visible')
  await setFindTerm('Pith*eedle')
  await waitFor(`${findCount(1, 3)} && ${selectedMatch}?.textContent === 'PithNeedle' && ${isRevealed}`, 'PDF wildcards highlight text in the native layer')
  assert.ok(await evaluate(`shown('[data-pdf-scroller] .page canvas') === searchCanvas`), 'changing the find query does not recreate the PDF canvas')
  const colors = await evaluate(`(()=>{
    const selected=${selectedMatch}, all=selected.closest('.textLayer').querySelector('.highlight:not(.selected)');
    const swatch=document.createElement('span');selected.append(swatch);
    const expected=(name)=>{swatch.style.color='var(--find-'+name+')';return getComputedStyle(swatch).color};
    const result=[getComputedStyle(selected).backgroundColor===expected('current'),getComputedStyle(all).backgroundColor===expected('match'),getComputedStyle(all).color===expected('ink')];
    swatch.remove();return result;
  })()`)
  assert.deepEqual(colors, [true, true, true], 'selected and other matches use the shared PDF find palette')
  await pressFindKey('Enter')
  await waitFor(`${findCount(2, 3)} && ${selectedMatch}?.textContent==='pithneedle'`, 'Enter selects the next match on the same page')
  await pressFindKey('Enter')
  await waitFor(`${findCount(3, 3)} && ${selectedMatch}?.closest('.page')?.dataset.pageNumber==='3' && ${isRevealed}`, 'Enter reveals the last match on the offscreen PDF page')
  await assertRailChrome('paged PDF find reveal')
  await pressFindKey('Enter')
  await waitFor(`${findCount(1, 3)} && ${selectedMatch}?.closest('.page')?.dataset.pageNumber==='1' && ${isRevealed}`, 'Enter wraps across pages')
  await pressFindKey('Enter', 8)
  await waitFor(`${findCount(3, 3)} && ${selectedMatch}?.closest('.page')?.dataset.pageNumber==='3' && ${isRevealed}`, 'Shift+Enter wraps in reverse')
  await click('[data-file-pdf] button[aria-label="Next match"]')
  await waitFor(`${findCount(1, 3)} && ${isRevealed}`, 'the Next button wraps too')
  await setFindTerm('superseded text')
  await setFindTerm('no match anywhere')
  await waitFor(`${findCount(0, 0)} && !${selectedMatch}`, 'editing clears the stale PDF count and highlights')
  await pause(350)
  assert.ok(await evaluate(`${findCount(0, 0)} && !${selectedMatch}`), 'a no-results query stays clear after debounce and native search')
  await setFindTerm('PithNeedle')
  await waitFor(`${findCount(1, 3)} && ${isRevealed}`, 'the PDF can be searched again after no results')
  await evaluate(`(${findInput}).focus()`)
  await pressFindKey('Escape')
  await waitFor(`!${findInput} && !shown('[data-pdf-scroller] .highlight')`, 'Escape clears the PDF bar and all highlights')
  assert.ok(await evaluate(`document.activeElement===shown(${JSON.stringify(findSelector)})`), 'Escape returns focus to the PDF Find button')
  await click(findSelector)
  await setFindTerm('PithNeedle')
  await waitFor(findCount(1, 3), 'Find button reopens the bar')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'notes.md'))+'] [role=tab]')
  await click('[data-sidebar-tab='+JSON.stringify('file:'+join(project,'search.pdf'))+'] [role=tab]')
  assert.ok(await evaluate(`!${findInput} && !shown('[data-pdf-scroller] .highlight')`), 'an inactive PDF cannot retain a stale find session')
  console.log('PASS: PDF find uses its text layer, keeps the canvas, reveals offscreen matches, wraps in both directions and clears on Escape or tab switches')

  // These embedded Adobe-GB1 fonts have no ToUnicode stream. The CMap must
  // resolve the same characters for both the visible canvas and the text layer.
  await evaluate(`files.open(window.cwd, {path: window.cwd + '/embedded-gb1.pdf'}, undefined, {expandTree: false})`)
  const cjkPage = "shown('[data-pdf-scroller] .page')"
  await waitFor(`${cjkPage}?.querySelector('.textLayer .endOfContent') && ${cjkPage}.textContent.includes('Pith PDF')`, 'embedded CJK page rendered')
  const cjk = await evaluate(`(() => {
    const page = ${cjkPage}
    const canvas = page.querySelector('canvas')
    const ctx = canvas.getContext('2d')
    // The two Chinese rows occupy separate bands below the Latin heading.
    const inkInRow = (top, height) => {
      const { width, height: pageHeight } = canvas
      const pixels = ctx.getImageData(0, Math.floor(pageHeight * top), Math.ceil(width * 0.4), Math.ceil(pageHeight * height)).data
      return pixels.some((red, index) => index % 4 === 0 && red < 128 && pixels[index + 3] > 128)
    }
    return { text: page.querySelector('.textLayer').textContent, regular: inkInRow(0.225, 0.075), bold: inkInRow(0.315, 0.085) }
  })()`)
  assert.match(cjk.text, /中文预览/, 'the selectable layer retains simplified Chinese')
  assert.match(cjk.text, /繁體中文/, 'the selectable layer retains traditional Chinese')
  assert.ok(cjk.regular && cjk.bold, 'both embedded CJK fonts paint on the PDF canvas')
  await shot('pdf-cjk')
  await waitFor(`shown(${JSON.stringify(findSelector)})?.disabled === false`, 'CJK PDF find attached')
  await click(findSelector)
  await setFindTerm('繁體中文')
  await waitFor(`${findCount(1, 1)} && ${selectedMatch}?.textContent === '繁體中文'`, 'find highlights the decoded CJK text')
  console.log('PASS: embedded simplified and traditional Chinese paint on the canvas and stay selectable and searchable')

  const readScan = `(${readCcittScanSignature.toString()})`
  await evaluate(`files.open(window.cwd, {path: ${JSON.stringify(scanPath)}}, undefined, {expandTree: false})`)
  const httpScan = `${readScan}(shown('[data-pdf-scroller] .page[data-page-number="1"] canvas'))`
  await waitFor(`${httpScan} === ${JSON.stringify(ccittScanSignature)}`, 'the CCITT Group 4 bitmap paints in the HTTP PDF preview')
  console.log('PASS: the HTTP PDF preview paints the scanned bitmap')

  const locale = await evaluate(`(()=>{const keys=Object.keys(window.en).filter(k=>k.startsWith('files.pdf.'));return {keys,untranslated:keys.filter(k=>[window.zh,window.tw].some(dict=>typeof dict[k]!=='string'||dict[k]===window.en[k]))}})()`)
  assert.deepEqual(locale.untranslated, [], 'PDF strings are translated in zh-CN and zh-TW')
  console.log(`PASS: ${locale.keys.length} PDF strings in all three locales`)

  // Exercise the packaged origin without booting a second Electron app. Use
  // the same production engine/IPC and the actual built PDF resource folders.
  const localRoot = join(temporary, 'local-scan')
  const localOutput = join(temporary, 'local-scan-built')
  await mkdir(localRoot)
  await writeFile(join(localRoot, 'index.html'), `<!doctype html><canvas></canvas><script type="module">
import {loadPdfEngine, openPdfDocument} from '@/lib/pdf-document'
window.renderScan = async source => {
  const pdfjs = await loadPdfEngine()
  const {size, error} = await window.pi.pdfStat(source)
  if (error) throw new Error(error)
  const {task, interrupted} = await openPdfDocument(pdfjs, source, size, new AbortController().signal)
  try {
    const doc = await Promise.race([task.promise, interrupted])
    const page = await doc.getPage(1)
    const viewport = page.getViewport({scale: 1})
    const canvas = document.querySelector('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await Promise.race([page.render({canvas, viewport}).promise, interrupted])
  } finally {
    await task.destroy()
  }
}
</script>`)
  await viteBuild({ configFile: false, root: await realpath(localRoot), base: './', publicDir: false, logLevel: 'error',
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } }, build: { outDir: localOutput, target: 'esnext' } })
  for (const dir of ['pdfjs-wasm', 'pdfjs-cmaps', 'pdfjs-standard-fonts', 'pdfjs-iccs']) {
    await cp(join(repo, 'out/renderer', dir), join(localOutput, dir), { recursive: true })
  }
  const navigation = await send('Page.navigate', { url: pathToFileURL(join(localOutput, 'index.html')).href })
  assert.ok(!navigation.errorText, `file:// scan fixture navigation failed: ${navigation.errorText}`)
  await waitFor(`location.protocol === 'file:' && window.renderScan`, 'file:// scan fixture ready')
  const localScan = await evaluate(`(async () => {
    await window.renderScan(${JSON.stringify({ cwd: project, path: scanPath })});
    return ${readScan}(document.querySelector('canvas'));
  })()`)
  assert.equal(localScan, ccittScanSignature, 'built PDF resources paint the same Group 4 bitmap over file://')
  console.log('PASS: built pdf.js resources paint the scanned bitmap over file://')
  assert.deepEqual(exceptions, [], 'no renderer exceptions')
  console.log('\npdf preview check passed')
} finally {
  try { ws?.close() } catch {}
  try { child?.kill() } catch {}
  try { await server?.close() } catch {}
}
