/** Attachment intake in the edit-message dialog and the composer, in isolated
 * Electron against a synthetic session. Run after build.
 * PI_EDIT_ATTACHMENTS_SCREENSHOT_DIR retains the screenshots. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import electron from 'electron'
import { formatDimensionNote } from '@earendil-works/pi-coding-agent'
import { zipFixture } from './lib/file-preview-fixtures.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-attach-'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
/** A real 1×1 PNG, so the thumbnail behind each chip actually decodes. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
// One VP9 still, so the playback decoder is exercised without requiring ffmpeg.
const WEBM = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHLTbuMU6uEElTDZ1OsggEY7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmpSrXsYMPQkBNgIxMYXZmNjMuMS4xMDJXQYxMYXZmNjMuMS4xMDIWVK5ryK4BAAAAAAAAP9eBAXPFiFJDyHqgtu5DnIEAIrWcg3VuZIiBAIaFVl9WUDmDgQEj44OEC+vCAOCQsIFAuoEkmoECVbCEVbmBARJUw2fac3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2My4xLjEwMnNztWPAi2PFiFJDyHqgtu5DZ8ikRaOHRU5DT0RFUkSHl0xhdmM2My4xLjEwMiBsaWJ2cHgtdnA5H0O2dbLngQCjrYEAAICCSYNCAAPwAjYAOCQcGEoAADBgAAATv//oToABH///+mIP////7xXAAA=='
const IMAGE_NOTE = formatDimensionNote({ originalWidth: 2068, originalHeight: 124, width: 2000, height: 120, wasResized: true })

function coverPdf() {
  const art = '0.14 0.5 0.47 rg 0 410 240 70 re f BT /F 20 Tf 0 0 0 rg 18 368 Td (Project brief) Tj ET\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 480] /Resources << /Font << /F 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${art.length} >>\nstream\n${art}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  let pdf = '%PDF-1.7\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  return `${pdf}xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
}

function coverWave() {
  const wav = Buffer.alloc(44 + 16000)
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40)
  return wav
}

let child, ws
try {
  const samples = {
    'docs/layout.md': '# Layout draft\n\nPreview from a relative path.\n',
    'docs/notes.md': '# Notes\n\nBefore sending, check the layout.\n' + 'More notes follow.\n'.repeat(500),
    'brief.pdf': coverPdf(),
    'sales.csv': 'Item,Qty,Area\nPens,12,East\nTape,9,West\nInk,25,North\n',
    'prices.xlsx': zipFixture([
      { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="Prices" sheetId="1" r:id="rId1"/></sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
      { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Price</t></is></c></row><row r="2"><c r="A2"><v>22</v></c></row></sheetData></worksheet>' }
    ]),
    'photo.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="70"><rect width="160" height="70" fill="#287878"/><circle cx="46" cy="35" r="23" fill="#81d5cc"/></svg>',
    'clip.webm': Buffer.from(WEBM, 'base64'),
    'audio.wav': coverWave(),
    'sources.zip': zipFixture([{ name: 'main.ts', data: 'export const id = 1\n' }, { name: 'config.json', data: '{}' }]),
    'raw.html': '<script>window.attachmentSourceExecuted = true</script>\n<p>Read as source</p>',
    'broken.pdf': 'not a PDF',
    'binary.bin': Buffer.from([0x00, 0x81, 0x07, 0x92, 0xff]),
    'letter.rtf': '{\\rtf1\\ansi\\b Project notes\\b0\\par A short rich text page.}'
  }
  const project = join(temporary, 'project')
  await mkdir(join(project, 'docs'), { recursive: true })
  await symlink(join(repo, 'node_modules'), join(temporary, 'node_modules'), 'junction')
  await Promise.all(Object.entries(samples).map(([name, bytes]) => writeFile(join(project, name), bytes)))
  const fileHits = Object.fromEntries(Object.entries(samples).map(([relPath, bytes]) => {
    const name = relPath.split('/').at(-1)
    return [name, { name, path: `/workspace/pi-app/${relPath}`, relPath, size: Buffer.byteLength(bytes) }]
  }))
  const preload = join(temporary, 'preload.mjs')
  await writeFile(preload, `import ${JSON.stringify(join(repo, 'out/preload/index.mjs'))};
import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('fixture',{resends:()=>ipcRenderer.invoke('fixture:resends'),prompts:()=>ipcRenderer.invoke('fixture:prompts'),
  holdNotesPreview:()=>ipcRenderer.invoke('fixture:holdNotesPreview'),releaseNotesPreview:()=>ipcRenderer.invoke('fixture:releaseNotesPreview')});`)
  const main = join(temporary, 'main.mjs')
  await build({ stdin: { contents: `
import {app,BrowserWindow,ipcMain,nativeImage} from 'electron';
import {pathToFileURL} from 'node:url';
import {windowChromeOptions} from ${JSON.stringify(join(repo, 'src/main/window-chrome.ts'))};
import {readAttachmentPreview} from ${JSON.stringify(join(repo, 'src/main/attachment-preview.ts'))};
import {readPdfRange,readPdfStat} from ${JSON.stringify(join(repo, 'src/main/pdf.ts'))};
import {readTableRange,readTableSlice,readTableStat} from ${JSON.stringify(join(repo, 'src/main/table.ts'))};
import {FilePreviewService} from ${JSON.stringify(join(repo, 'src/main/file-preview/service.ts'))};
import {registerMediaScheme,installMediaProtocol} from ${JSON.stringify(join(repo, 'src/main/media-protocol.ts'))};
import {resolveFilePath} from ${JSON.stringify(join(repo, 'src/main/file-path.ts'))};
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
registerMediaScheme();
app.whenReady().then(()=>{
 installMediaProtocol();
 const previews=new FilePreviewService(pathToFileURL(${JSON.stringify(join(repo, 'out/main/file-preview-worker.mjs'))}));
 const requestFor=({path,...request})=>({...request,cwd:${JSON.stringify(project)},path:path.replace('/workspace/pi-app/','')});
 const previewRoutes={'files:attachmentPreview':readAttachmentPreview,'files:pdfStat':readPdfStat,'files:pdfRange':readPdfRange,
   'files:tableStat':readTableStat,'files:tableSlice':readTableSlice,'files:tableRange':readTableRange,'files:resolvePath':resolveFilePath};
 let notesPreview;
 ipcMain.handle('fixture:holdNotesPreview',()=>{notesPreview=Promise.withResolvers()});
 ipcMain.handle('fixture:releaseNotesPreview',()=>{notesPreview.resolve();notesPreview=undefined});
 for (const [channel,read] of Object.entries(previewRoutes)) ipcMain.handle(channel,async(_event,request,...args)=>{
   const resolved=requestFor(request);
   if (notesPreview && channel==='files:attachmentPreview' && resolved.path==='docs/notes.md') await notesPreview.promise;
   return read(resolved,...args);
 });
 ipcMain.handle('files:binaryPreview',(event,request)=>previews.read(event.sender.id,requestFor(request)));
 ipcMain.on('files:cancelBinaryPreview',(event,id)=>previews.cancel(event.sender.id,id));
 const hits=${JSON.stringify(fileHits)};
 const model={providerId:'deepseek',providerName:'DeepSeek',id:'fixture',name:'DeepSeek V4.1 Flash',reasoning:true,input:['text'],contextWindow:128000,maxTokens:8192,available:true,costInputPerM:0,costOutputPerM:0};
 const images=[64,28].map(height=>{
  const width=184;
  const data=nativeImage.createFromBitmap(Buffer.alloc(width*height*4,255),{width,height}).toPNG().toString('base64');
  return {type:'image',data,mimeType:'image/png'};
 });
 const message={role:'user',content:[{type:'text',text:'Please review the layout.\\n\\n<file path="docs/layout.md"># layout</file>\\n\\n'+${JSON.stringify(IMAGE_NOTE)}},...images],timestamp:1};
 const snapshot=()=>({sessionId:'fixture',sessionPath:'/fixture/chat-0',cwd:'/workspace/pi-app',projectless:false,messages:[message],model,thinkingLevel:'high',availableThinkingLevels:['off','high'],isStreaming:false});
 const resends=[];
 // The prompt route stays UNSETTLED while the renderer paints the user's row,
 // and the edit resend answers late and then confirms with the persisted
 // message — the window in which the transcript must show one row either way.
 const prompts=[];let promptSettled=false;
 ipcMain.handle('app:info',()=>({cwd:'/workspace/pi-app',folders:['/workspace/pi-app'],version:'fixture',contextFiles:true,bashMaxWaitMs:10000,startup:'resume'}));
 ipcMain.handle('app:officePreviewEnabled',()=>false);
 ipcMain.handle('pi:init',()=>snapshot());
 ipcMain.handle('pi:listSessions',()=>[{id:'chat-0',path:'/fixture/chat-0',cwd:'/workspace/pi-app',projectless:false,label:'Layout review',created:new Date().toISOString(),modified:new Date().toISOString(),messageCount:2}]);
 ipcMain.handle('pi:models',()=>[model]);ipcMain.handle('pi:providers',()=>[]);ipcMain.handle('bash:list',()=>[]);
 ipcMain.handle('pi:searchSessions',()=>({sessions:[],groups:[],total:0,hasMore:false}));
 ipcMain.handle('files:search',(_,query)=>Object.hasOwn(hits,query)?[{...hits[query],dir:'',kind:'text',mtime:1}]:[]);
 ipcMain.handle('files:read',(_,path)=>({path,relPath:'docs/notes.md',kind:'text',truncated:false,size:120}));
 ipcMain.handle('pi:resendMessage',async(event,payload)=>{resends.push(payload);
  const blocks=(payload.files||[]).map(file=>{const p=String(file);const rel=p.charAt(0)==='/'?p.slice(1):p;return '<file path="'+rel+'"># notes</file>'}).join('\\n\\n');
  const content=blocks?payload.text+'\\n\\n'+blocks:payload.text;
  await new Promise(resolve=>setTimeout(resolve,400));
  // The rewrite arrives after main answers: the edit's own row must be on
  // screen meanwhile, then confirm in place.
  setTimeout(()=>{
    event.sender.send('pi:event',{type:'message_end',sessionPath:'/fixture/chat-0',eventSequence:2,
      message:{role:'user',content,timestamp:Date.now()}});
    event.sender.send('pi:event',{type:'agent_settled',sessionPath:'/fixture/chat-0',eventSequence:3});
  },250);
  return {...snapshot(),messages:[],eventSequence:1}});
 ipcMain.handle('pi:prompt',async(event,payload)=>{prompts.push(payload);await new Promise(resolve=>setTimeout(resolve,600));promptSettled=true;
  // The run the echo opened: agent_start takes the waiting row over, and the
  // later settle must release it again.
  event.sender.send('pi:event',{type:'agent_start',sessionPath:'/fixture/chat-0',eventSequence:5});
  setTimeout(()=>event.sender.send('pi:event',{type:'agent_settled',sessionPath:'/fixture/chat-0',eventSequence:6}),400);
  return {accepted:true}});
 ipcMain.handle('fixture:prompts',()=>({prompts,settled:promptSettled}));
 ipcMain.handle('fixture:resends',()=>resends);
 const w=new BrowserWindow({...windowChromeOptions(),width:1200,height:840,minWidth:760,minHeight:560,title:'Pith · Attachments check',backgroundColor:'#0b0b0d',webPreferences:{preload:${JSON.stringify(preload)},contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false}});
 w.loadFile(${JSON.stringify(join(repo, 'out/renderer/index.html'))});
});app.on('window-all-closed',()=>app.quit());`, resolveDir: repo, loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: main })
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
  const shot = async name => {
    if (!process.env.PI_EDIT_ATTACHMENTS_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_EDIT_ATTACHMENTS_SCREENSHOT_DIR, { recursive: true })
    await writeFile(join(process.env.PI_EDIT_ATTACHMENTS_SCREENSHOT_DIR, name + '.png'), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'))
  }
  /** Dispatch a DOM paste and report whether the handler consumed it. */
  const paste = (selector, entries) => evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw new Error('no target for paste');const dt=new DataTransfer();${entries}const ev=new ClipboardEvent('paste',{bubbles:true,cancelable:true});Object.defineProperty(ev,'clipboardData',{value:dt});return !el.dispatchEvent(ev)})()`)
  const PNG_FILE = `dt.items.add(new File([Uint8Array.from(atob('${PNG}'),c=>c.charCodeAt(0))],'shot.png',{type:'image/png'}));`
  const TEXT_FILE = `dt.items.add(new File(['# notes'],'notes.md',{type:'text/markdown'}));`
  const count = selector => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
  const element = selector => `document.querySelector(${JSON.stringify(selector)})`
  // Ignore Chromium's trailing caret host, not an intentional draft newline.
  const draft = selector => `${element(selector)}.innerText.replace(/\\n$/, '')`
  const pressKey = async (key, windowsVirtualKeyCode, text) => {
    const params = { key, code: key, windowsVirtualKeyCode }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params, ...(text ? { text } : {}) })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params })
  }
  const pressUndo = async (selector, redo = false) => {
    await evaluate(`${element(selector)}.focus()`)
    const mac = process.platform === 'darwin'
    const modifiers = (mac ? 4 : 2) | (redo ? 8 : 0)
    const key = { key: redo ? 'Z' : 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers }
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key, commands: mac ? [redo ? 'redo' : 'undo'] : [] })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  }
  // Attachments occupy the same form as the editor and precede its viewport;
  // the submit controls follow it. Check layout without matching CSS classes.
  const checkPromptLayout = async (editorSelector, attachments, controls = []) => {
    const layout = await evaluate(`(()=>{
      const editor=${element(editorSelector)};
      const form=editor.closest('form');
      const viewport=editor.closest('[data-prompt-viewport]');
      const inForm=(selector,position)=>{
        const node=form?.querySelector(selector);
        return Boolean(node && node.closest('form')===form && viewport && !viewport.contains(node) &&
          (viewport.compareDocumentPosition(node) & position));
      };
      return {
        viewportInForm:Boolean(form && viewport?.closest('form')===form),
        attachmentsBeforeEditor:${JSON.stringify(attachments)}.every(selector=>inForm(selector,Node.DOCUMENT_POSITION_PRECEDING)),
        controlsAfterEditor:${JSON.stringify(controls)}.every(selector=>inForm(selector,Node.DOCUMENT_POSITION_FOLLOWING))
      };
    })()`)
    assert.deepEqual(layout, { viewportInForm: true, attachmentsBeforeEditor: true, controlsAfterEditor: true }, editorSelector)
  }
  const checkImageGroup = async (selector, { escape = false } = {}) => {
    const form = `${element(selector)}.closest('form')`
    const image = `${form}.querySelector('img[alt="second.png"]')`
    await paste(selector, PNG_FILE.replaceAll('shot.png', 'second.png'))
    await waitFor(image)
    await evaluate(`(()=>{const button=${image}.closest('button');button.focus();button.click()})()`)
    const navigation = `document.querySelector('[data-image-preview-navigation]')`
    const preview = `${navigation}?.closest('[role="dialog"]')`
    await waitFor(`${navigation}?.querySelector('span[aria-live]')?.textContent==='2/2' && ${preview}?.contains(document.activeElement)`)
    await pressKey('ArrowLeft', 37)
    await waitFor(`${navigation}?.querySelector('span[aria-live]')?.textContent==='1/2'`)
    assert.equal(await evaluate(`${preview}.getAttribute('aria-label')`), 'shot.png')
    if (escape) await pressKey('Escape', 27)
    else await evaluate(`document.querySelector('button[aria-label="Close preview"]').click()`)
    await waitFor(`!${navigation}`)
    assert.equal(await count(selector), 1, 'closing the image preview keeps its editor open')
    const face = `${image}.closest('button')`
    const remove = `${form}.querySelector('button[aria-label="Remove second.png"]')`
    const { center, corner, outside } = await evaluate(`(()=>{
      const card=${face}.getBoundingClientRect(), badge=${remove}.getBoundingClientRect();
      const x=badge.left+badge.width*0.75, y=badge.top+badge.height*0.25;
      return {center:{x:card.left+card.width/2,y:card.top+card.height/2},corner:{x,y},outside:x>card.right && y<card.top};
    })()`)
    assert.ok(outside, 'the remove button straddles the top-right corner')
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...center })
    await waitFor(`${face}.matches(':hover') && getComputedStyle(${remove}).opacity==='1'`)
    const restingColor = await evaluate(`getComputedStyle(${remove}).color`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...corner })
    await waitFor(`${remove}.matches(':hover') && getComputedStyle(${remove}).color!==${JSON.stringify(restingColor)}`)
    await shot(escape ? 'edit-dialog-attachment-remove' : 'composer-attachment-remove')
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...corner })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...corner })
    await waitFor(`!${image}`)
  }
  await send('Runtime.enable')
  await waitFor(`document.querySelector('[data-prompt-editor]') && document.querySelector('[data-window-titlebar]')`)
  // The check drives labels, so pin the locale (the app otherwise follows the
  // machine's language).
  await evaluate(`localStorage.setItem('pi-app:locale','en');localStorage.setItem('theme','dark')`)
  await send('Page.reload')
  await pause(300)
  await waitFor(`document.querySelector('[data-prompt-editor]') && document.querySelector('[data-window-titlebar]')`)
  // A pasted File is named after itself on the chip: the thumbnail's `alt` and
  // the chip's remove label are how each surface proves it took the file.
  const dialog = '[role="dialog"][aria-label="Edit message"]'
  const editEditor = `${dialog} [data-prompt-editor]`
  const composer = 'main [data-prompt-editor]'
  const shotThumb = 'img[alt="shot.png"]'
  const removeShot = 'button[aria-label="Remove shot.png"]'
  const removeNotes = 'button[aria-label="Remove docs/notes.md"]'
  const removeSeedImage = 'button[aria-label="Remove Attachment 1"]'
  const removeShortSeedImage = 'button[aria-label="Remove Attachment 2"]'
  const removeSeedFile = 'button[aria-label="Remove docs/layout.md"]'
  const actionsTrigger = '[data-composer-actions-trigger]'
  const modelTrigger = 'button[aria-controls="edit-message-model-picker-panel"]'
  const cancel = 'button[aria-label="Cancel"]'
  const resend = 'button[aria-label="Resend"]'

  assert.equal(await evaluate(`document.querySelector('[data-user-bubble-body] p').textContent`), 'Please review the layout.', 'SDK resize hints stay out of the persisted user bubble')
  const bubbleImages = '[data-from="user"] img[alt^="Attachment "]'
  assert.equal(await count(bubbleImages), 2, 'hiding the resize hint preserves both attached images')
  await waitFor(`[...document.querySelectorAll(${JSON.stringify(bubbleImages)})].every(image=>image.naturalWidth>0)`)
  for (const preset of ['rounded', 'squircle', 'square']) {
    const thumbnails = await evaluate(`(()=>{
      document.documentElement.dataset.corners=${JSON.stringify(preset)};
      return [...document.querySelectorAll(${JSON.stringify(bubbleImages)})].map(image=>{
        const {left,right,top,bottom,height}=image.getBoundingClientRect();
        const middleY=(top+bottom)/2;
        const hit=(x,y)=>document.elementFromPoint(x,y)===image;
        return {height,middleY,center:hit((left+right)/2,middleY),corners:[
          hit(left+.5,top+.5),hit(right-.5,top+.5),hit(left+.5,bottom-.5),hit(right-.5,bottom-.5)
        ]};
      });
    })()`)
    const [tall, short] = thumbnails
    assert.ok(tall.height > short.height && Math.abs(tall.middleY - short.middleY) < 1,
      'different-height thumbnails are side by side: ' + JSON.stringify(thumbnails))
    const square = preset === 'square'
    for (const thumb of thumbnails) {
      assert.ok(thumb.center, `${preset}: thumbnail remains clickable`)
      assert.deepEqual(thumb.corners, [square, square, square, square], `${preset}: all four corners of the ${thumb.height}px thumbnail`)
    }
  }

  // ---- the edit-message dialog --------------------------------------------
  const openEdit = async () => {
    await evaluate(`document.querySelector('button[aria-label="Edit and resend"]').click()`)
    await waitFor(`${element(editEditor)} && document.activeElement===${element(editEditor)}`)
  }
  await openEdit()
  await waitFor(`${element(`${dialog} [data-attachment-preview="text"]`)}?.textContent.includes('Layout draft')`)
  assert.equal(await count(`${editEditor}[role="textbox"][contenteditable="plaintext-only"][aria-label="Message text"]:not([data-main-composer])`), 1,
    'edit uses the native prompt textbox without taking the main composer shortcut scope')
  const seedThumb = 'img[alt="Attachment 1"]'
  const seedImage = `${dialog} ${seedThumb}`
  await waitFor(`${element(seedImage)} && ${element(`${dialog} ${removeSeedFile}`)}`)
  assert.equal(await evaluate(draft(editEditor)), 'Please review the layout.', 'edit starts from prose without SDK image metadata or file blocks')
  await checkPromptLayout(editEditor, [seedThumb, removeSeedImage, removeSeedFile], [actionsTrigger, modelTrigger, cancel, resend])
  const resendButton = element(`${dialog} ${resend}`)
  assert.equal(await evaluate(`${resendButton}.type==='submit' && Boolean(${resendButton}.querySelector('svg'))`), true, 'Resend is the form’s icon submit')
  assert(await evaluate(`${resendButton}.form.offsetWidth > innerWidth / 2`), 'the edit input uses the wider dialog at desktop size')
  assert.equal(await count(`${dialog} :is(h1, h2, h3, h4, h5, h6, [role="heading"])`), 0, 'the dialog has no visible title')
  assert(await evaluate(`(()=>{
    for(let node=${resendButton}.form.parentElement;node;node=node.parentElement){
      const css=getComputedStyle(node);
      if(css.backgroundColor!=='rgba(0, 0, 0, 0)' || css.borderWidth!=='0px' || css.boxShadow!=='none') return false;
      if(css.position==='fixed') return true;
    }
    return false;
  })()`), 'only the input paints a surface, not the outer modal wrappers')
  const cancelButton = element(`${dialog} ${cancel}`)
  assert.equal(await count(`${dialog} ${cancel}`), 1, 'there is just one Cancel button')
  assert(await evaluate(`(()=>{
    const submit=${resendButton}, cancel=${cancelButton};
    return cancel.type==='button' && cancel.form===submit.form && submit.previousElementSibling===cancel &&
      !cancel.textContent.trim() && Boolean(cancel.querySelector('svg'));
  })()`), 'the labeled, icon-only Cancel button sits directly before Resend without submitting the form')
  await send('Input.insertText', { text: ' Thanks!' })
  assert.equal(await evaluate(draft(editEditor)), 'Please review the layout. Thanks!', 'typing on open appends at the end of the existing text')
  await evaluate(`${cancelButton}.click()`)
  await waitFor(`!${element(dialog)}`)
  assert.deepEqual(await evaluate('fixture.resends()'), [], 'Cancel closes without resending')
  await openEdit()

  const editActions = element(`${dialog} ${actionsTrigger}`)
  const attachImage = '[data-composer-action="attach-image"]'
  const attachFile = '[data-composer-action="attach-file"]'
  await evaluate(`${editActions}.focus(); ${editActions}.click()`)
  await waitFor(`${element(attachImage)} && ${element(attachFile)} && document.activeElement.matches(${JSON.stringify(`${attachImage}, ${attachFile}`)})`)
  assert.equal(await evaluate(`[${element(attachImage)},${element(attachFile)}].every(action=>!action.disabled && !${element(dialog)}.contains(action))`), true,
    'both attachment actions are enabled in the portalled menu')
  await pressKey('Escape', 27)
  await waitFor(`${editActions}?.getAttribute('aria-expanded')==='false'`)
  assert.equal(await count(editEditor), 1, 'Escape closes the actions menu without dismissing the edit')

  const editModel = element(`${dialog} ${modelTrigger}`)
  const modelPanel = `document.getElementById('edit-message-model-picker-panel')`
  await evaluate(`${editModel}.focus(); ${editModel}.click()`)
  await waitFor(`${modelPanel}?.getAttribute('aria-hidden')==='false'`)
  assert.equal(await evaluate(`getComputedStyle(${modelPanel}).position`), 'fixed', 'the model picker opens outside the edit dialog’s clip')
  assert.equal(await evaluate(`${modelPanel}.querySelector('[data-model-provider][aria-pressed=true]').getAttribute('aria-label')`), 'DeepSeek')
  await pressKey('Escape', 27)
  await waitFor(`${modelPanel}?.getAttribute('aria-hidden')==='true'`)
  assert.equal(await count(editEditor), 1, 'Escape closes the picker and keeps the edit draft open')
  assert.equal(await evaluate(`document.activeElement===${editModel}`), true)
  await evaluate(`${element(`${dialog} ${removeSeedImage}`)}.click(); ${element(`${dialog} ${removeShortSeedImage}`)}.click()`)
  await waitFor(`!${element(seedImage)} && !${element(`${dialog} ${removeShortSeedImage}`)}`)
  assert.equal(await paste(editEditor, PNG_FILE + TEXT_FILE), true, 'edit suppresses the native paste for file clipboards')
  assert.equal(await evaluate(draft(editEditor)), 'Please review the layout.', 'a file clipboard does not change the draft text')
  await waitFor(`${element(`${dialog} ${shotThumb}`)} && ${element(`${dialog} ${removeNotes}`)}`)
  await checkPromptLayout(editEditor, [shotThumb, removeShot, removeNotes, removeSeedFile])
  await shot('edit-dialog-paste')
  await pressUndo(editEditor)
  await waitFor(`!${element(`${dialog} ${shotThumb}`)} && !${element(`${dialog} ${removeNotes}`)}`)
  assert.equal(await count(`${dialog} ${removeSeedFile}`), 1, 'undo leaves the attachments seeded by the original message')
  assert.equal(await evaluate(draft(editEditor)), 'Please review the layout.')
  await pressUndo(editEditor, true)
  await waitFor(`${element(`${dialog} ${shotThumb}`)} && ${element(`${dialog} ${removeNotes}`)}`)
  await checkImageGroup(editEditor, { escape: true })

  // Replace the draft through Chromium's editing path. Plain Enter must add a
  // newline without resending or leaking through to the main composer.
  const editedFirstLine = 'Edited: review the new layout.'
  const editedSecondLine = 'Keep the spacing consistent.'
  const editedText = `${editedFirstLine}\n${editedSecondLine}`
  await evaluate(`(()=>{
    const el=${element(editEditor)};
    el.focus();
    window.getSelection().selectAllChildren(el);
  })()`)
  await send('Input.insertText', { text: editedFirstLine })
  await pressKey('Enter', 13, '\r')
  assert.equal(await evaluate(draft(editEditor)), `${editedFirstLine}\n`, 'plain Enter inserts a newline in the edit editor')
  assert.deepEqual(await evaluate('fixture.resends()'), [], 'plain Enter does not resend')
  assert.deepEqual(await evaluate('fixture.prompts().then(state=>state.prompts)'), [], 'plain Enter does not send through the main composer')
  await send('Input.insertText', { text: editedSecondLine })
  assert.equal(await evaluate(draft(editEditor)), editedText, 'the editor holds both edited lines')
  // Sample every frame across the swap: each frame carries exactly ONE user
  // row, holding either the old text or the edited one. A row that vanishes
  // until the SDK persists its replacement (or a duplicate echo) fails here.
  await evaluate(`window.swapFrames=[];window.recordSwap=true;window.sampleSwap=()=>{if(!window.recordSwap)return;
    window.swapFrames.push([...document.querySelectorAll('[data-slot="message"][data-from="user"]')].map(row=>row.textContent));
    requestAnimationFrame(window.sampleSwap)};requestAnimationFrame(window.sampleSwap)`)
  await waitFor('window.swapFrames.length > 0')
  await evaluate(`${resendButton}.click()`)
  await waitFor(`!${element(dialog)}`)
  await waitFor(`document.querySelector('[data-slot="message"][data-from="user"]')?.textContent.includes(${JSON.stringify(editedFirstLine)})`)
  await pause(800)
  const swapFrames = await evaluate(`window.recordSwap=false;window.swapFrames`)
  assert.ok(swapFrames.length > 4, `the swap was sampled frame by frame (${swapFrames.length})`)
  const oldRows = swapFrames.filter(rows => rows.length === 1 && rows[0].includes('Please review the layout.'))
  const newRows = swapFrames.filter(rows => rows.length === 1 && rows[0].includes(editedFirstLine))
  assert.equal(oldRows.length + newRows.length, swapFrames.length,
    `every frame kept exactly one user row (${JSON.stringify(swapFrames.slice(0, 12))})`)
  assert.ok(oldRows.length > 0 && newRows.length > 0, 'the sampling spans both sides of the swap')
  // The persisted message_end confirms the echo: still one row, carrying the
  // edited text and the file chip its inlined blocks restored.
  const settledRows = await evaluate(`[...document.querySelectorAll('[data-slot="message"][data-from="user"]')].map(row=>row.textContent)`)
  assert.equal(settledRows.length, 1, `one user row after the persisted message (${JSON.stringify(settledRows)})`)
  assert.ok(settledRows[0].includes(editedFirstLine) && settledRows[0].includes(editedSecondLine),
    `the settled row carries both edited lines (${JSON.stringify(settledRows)})`)
  const resends = await evaluate('fixture.resends()')
  assert.equal(resends.length, 1, 'resend reached main')
  assert.equal(resends[0].text, editedText, 'the edit, not the original, rides the resend')
  assert.equal(resends[0].images.length, 1, 'the pasted image rides the resend')
  assert.equal(resends[0].images[0].mimeType, 'image/png')
  assert.deepEqual(resends[0].files, ['docs/layout.md', '/workspace/pi-app/docs/notes.md'], 'resend keeps the seeded relative path and the new pasted file path')

  // ---- the composer uses the same attachment tray --------------------------
  await waitFor(`!document.querySelector('[data-spinner-loader]')`)
  assert.equal(await count(`${composer}[data-main-composer]`), 1, 'the main composer keeps its shortcut scope')
  await evaluate('fixture.holdNotesPreview()')
  assert.equal(await paste(composer, PNG_FILE + TEXT_FILE), true, 'the composer suppresses the native file paste too')
  assert.equal(await evaluate(draft(composer)), '', 'the main draft stays empty')
  const composerForm = `${element(composer)}.closest('form')`
  const card = name => `${composerForm}.querySelector(${JSON.stringify(`button[aria-label="Open ${name}"]`)})`
  const cover = (name, kind) => `${card(name)}?.querySelector('[data-attachment-preview="${kind}"]')`
  await waitFor(`${composerForm}.querySelector(${JSON.stringify(shotThumb)}) && ${composerForm}.querySelector(${JSON.stringify(removeNotes)})`)
  await waitFor(`${cover('notes.md', 'loading')}?.getClientRects().length > 0`)
  assert.equal(await evaluate(`Boolean(${cover('notes.md', 'text')})`), false, 'the file card shows a loader while its preview is pending')
  await shot('composer-attachment-loading')
  await evaluate('fixture.releaseNotesPreview()')
  await waitFor(`${cover('notes.md', 'text')}?.textContent.includes('Before sending') && !${cover('notes.md', 'loading')}`)
  assert.ok(await evaluate(`${cover('notes.md', 'text')}.textContent.length <= 4096`), 'the card only reads the first part of a long text file')
  const faces = await evaluate(`Array.from(${composerForm}.querySelectorAll('[data-attachment-frame], [data-attachment-image]'), button=>{
    const {width,height}=button.getBoundingClientRect(), css=getComputedStyle(button);
    return {width,height,borders:[css.borderTopWidth,css.borderRightWidth,css.borderBottomWidth,css.borderLeftWidth]};
  })`)
  assert.equal(faces.length, 2)
  assert.ok(faces.every(face => face.height >= 96 && face.height === face.width && face.height === faces[0].height),
    'images and files use larger, equally sized square cards')
  assert.ok(faces.every(face => face.borders.every(width => width === '0px')), 'attachment faces remain borderless')
  const assertWholePreviewLines = async (message) => {
    const layout = await evaluate(`(() => {
      const preview = ${cover('notes.md', 'text')};
      const { height, bottom } = preview.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(preview).lineHeight);
      const range = document.createRange();
      range.selectNodeContents(preview);
      const lines = Array.from(range.getClientRects()).filter(line => line.width > 0);
      return {
        wholeLines: height >= lineHeight && Math.abs(height - Math.round(height / lineHeight) * lineHeight) < 0.25,
        clippedLine: lines.some(line => line.top < bottom && line.bottom > bottom),
        hiddenLines: lines.some(line => line.top >= bottom)
      };
    })()`)
    assert.deepEqual(layout, { wholeLines: true, clippedLine: false, hiddenLines: true }, message)
  }
  await assertWholePreviewLines('the text cover shows complete lines in a regular window')
  const imageFace = `${composerForm}.querySelector(${JSON.stringify(shotThumb)}).closest('button')`
  const imagePaint = () => evaluate(`(()=>{
    const face=${imageFace};
    return [face,face.querySelector('img')].map(node=>{
      const css=getComputedStyle(node);
      return [css.backgroundColor,css.backgroundImage,css.filter,css.opacity,css.boxShadow];
    });
  })()`)
  const restingPaint = await imagePaint()
  const imageCenter = await evaluate(`(()=>{
    const {left,top,width,height}=${imageFace}.getBoundingClientRect();
    return {x:left+width/2,y:top+height/2};
  })()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...imageCenter })
  await waitFor(`${imageFace}.matches(':hover') && getComputedStyle(${composerForm}.querySelector(${JSON.stringify(removeShot)})).opacity==='1'`)
  assert.deepEqual(await imagePaint(), restingPaint, 'hover reveals the remove action while preserving the image and its backing fill')
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 40, y: 90 })
  await checkPromptLayout(composer, [shotThumb, removeShot, removeNotes], [actionsTrigger, 'button[type="submit"]'])
  await shot('composer-paste')
  await checkImageGroup(composer)
  // A synthetic clipboard event cannot insert text by default; verify the
  // attachment handler leaves text-only pastes to Chromium's native editor.
  assert.equal(await paste(composer, `dt.setData('text/plain','hello');`), false, 'a text paste is not consumed by the attachment handler')

  // ---- the outgoing prompt does not wait for main's round trip -------------
  // The user's own row must be on screen while the prompt IPC is still
  // unsettled, and the composer must empty in the same stroke.
  const sentText = 'Send this immediately'
  await evaluate(`${element(composer)}.focus()`)
  await send('Input.insertText', { text: sentText })
  await pause(120)
  // Sample every frame across the send: the waiting row (spinner + sentence)
  // belongs to the echo's own commit, so no frame may show the sent row
  // without it — a spinner that trails the bubble by an IPC round trip is the
  // regression this covers.
  await evaluate(`window.sendFrames=[];window.recordSend=true;window.sampleSend=()=>{if(!window.recordSend)return;
    const user=[...document.querySelectorAll('[data-slot="message"][data-from="user"]')].pop();
    const bubble=!!user&&user.textContent.includes(${JSON.stringify(sentText)});
    const spin=document.querySelector('[data-spinner-loader]');
    const userBounds=bubble?user.getBoundingClientRect():null;
    const spinBounds=spin?.getBoundingClientRect();
    window.sendFrames.push({bubble,status:!!spin,actions:bubble&&!!user.querySelector('[data-message-actions]'),
      filePath:bubble&&user.querySelector('[data-file-icon]')?.dataset.fileIcon,
      userH:userBounds?Math.round(userBounds.height):null,spinH:spinBounds?Math.round(spinBounds.height):null,
      spinGap:spinBounds&&userBounds?spinBounds.top-userBounds.bottom:null});
    requestAnimationFrame(window.sampleSend)};requestAnimationFrame(window.sampleSend)`)
  await pressKey('Enter', 13)
  await waitFor(`[...document.querySelectorAll('[data-slot="message"][data-from="user"]')].some(row=>row.textContent.includes(${JSON.stringify(sentText)}))`)
  assert.equal(await evaluate(`fixture.prompts().then(state=>state.settled)`), false, 'the row lands before main accepts the prompt')
  assert.equal(await evaluate(draft(composer)), '', 'the composer empties immediately')
  // Keep recording through agent_start: it must not remove a temporary user
  // action row and pull the already-visible spinner upward.
  await waitFor(`fixture.prompts().then(state=>state.settled && state.prompts.some(p=>p.text===${JSON.stringify(sentText)}))`)
  await pause(100)
  const sendFrames = await evaluate(`window.recordSend=false;window.sendFrames`)
  const withBubble = sendFrames.filter((frame) => frame.bubble)
  assert.ok(withBubble.length > 0, 'the send was sampled frame by frame: ' + JSON.stringify(sendFrames.slice(0, 8)))
  assert.ok(withBubble.every(frame => frame.filePath === '/workspace/pi-app/docs/notes.md'),
    'the outgoing attachment retains its absolute path from its first frame')
  assert.ok(
    withBubble.every((frame) => frame.status),
    'the waiting row appears with the sent row, never a frame later: ' + JSON.stringify(sendFrames.slice(0, 8))
  )
  assert.ok(
    sendFrames.filter((frame) => frame.status).every((frame) => frame.bubble),
    'and the spinner never leads the sent row: ' + JSON.stringify(sendFrames.slice(0, 8))
  )
  // Both boxes are their real size in the very frame they appear: a tail row
  // laid out as the `content-visibility` placeholder was painted 400px tall,
  // far below the fold, and snapped back one frame later.
  const settledUser = sendFrames.filter((frame) => frame.userH).at(-1)?.userH ?? 0
  const settledSpin = sendFrames.filter((frame) => frame.spinH).at(-1)?.spinH ?? 0
  assert.ok(
    sendFrames.every((frame) => !frame.userH || frame.userH <= settledUser + 1),
    'the sent row keeps its real height from its first frame: ' + JSON.stringify(sendFrames.slice(0, 8))
  )
  assert.ok(
    sendFrames.every((frame) => !frame.spinH || frame.spinH <= settledSpin + 1),
    'and so does the waiting row: ' + JSON.stringify(sendFrames.slice(0, 8))
  )
  const waitingFrames = withBubble.filter((frame) => frame.status)
  // Following the live edge may scroll both rows as the tray collapses.
  const restingGap = waitingFrames.at(-1).spinGap
  assert.ok(
    waitingFrames.every((frame) => Math.abs(frame.spinGap - restingGap) <= 1),
    'the spinner keeps its spacing below the echoed prompt through agent_start: ' + JSON.stringify(waitingFrames)
  )
  assert.ok(waitingFrames.every((frame) => !frame.actions), 'a pending prompt has no temporary action row')
  // The announced run keeps the same row (no gap, no remount), and settling
  // releases it — the echo's flag must not spin forever.
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-spinner-loader]'))`), true, 'the announced run keeps the waiting row')
  await waitFor(`!document.querySelector('[data-spinner-loader]')`)
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-slot="message"][data-from="user"]')].at(-1).querySelector('[data-message-actions]') !== null`), true, 'settlement restores the sent message actions')

  const formats = ['brief.pdf', 'sales.csv', 'prices.xlsx', 'photo.svg', 'clip.webm', 'audio.wav', 'sources.zip', 'raw.html', 'broken.pdf', 'binary.bin', 'letter.rtf']
  await paste(composer, formats.map(name => `dt.items.add(new File(['fixture'],${JSON.stringify(name)}));`).join(''))
  const tray = `${composerForm}.querySelector('[data-composer-attachments]')`
  await waitFor(`${card('letter.rtf')}`)
  const trayLayout = await evaluate(`(()=>{
    const tray=${tray}, bounds=tray.getBoundingClientRect();
    const tops=new Set(Array.from(tray.querySelectorAll('[data-attachment-card]'), node=>node.getBoundingClientRect().top));
    return {rows:tops.size,overflow:tray.scrollWidth>tray.clientWidth,x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2};
  })()`)
  assert.equal(trayLayout.rows, 1, 'many attachments occupy one row')
  assert.equal(trayLayout.overflow, true, 'the remaining cards can be scrolled into view')
  const showCard = name => evaluate(`${card(name)}.scrollIntoView({block:'nearest',inline:'center'})`)
  const expectCover = async (name, kind, expression) => {
    await showCard(name)
    await waitFor(`${cover(name, kind)}${expression}`)
  }
  await expectCover('brief.pdf', 'pdf', `?.hidden===false`)
  assert.ok(await evaluate(`(()=>{
    const canvas=${cover('brief.pdf', 'pdf')}, [r,g,b]=canvas.getContext('2d').getImageData(20,25,1,1).data;
    return g>r+30 && b>r+30 && canvas.width===canvas.height;
  })()`), 'the PDF cover paints the top of a tall first page within a bounded canvas')
  await expectCover('sales.csv', 'table', `?.textContent.includes('Pens')`)
  await expectCover('prices.xlsx', 'table', `?.textContent.includes('22')`)
  await expectCover('photo.svg', 'image', `?.naturalWidth===160 && !${cover('photo.svg', 'image')}.hidden && !${cover('photo.svg', 'loading')}`)
  await expectCover('clip.webm', 'video', `?.hidden===false`)
  assert.equal(await evaluate(`${cover('clip.webm', 'video')}.width`), 64, 'the video cover decodes a frame without mounting a player in the tray')
  await evaluate(`${tray}.scrollLeft=0`)
  await shot('composer-file-previews')
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: trayLayout.x, y: trayLayout.y, deltaX: 180, deltaY: 0 })
  await waitFor(`${tray}.scrollLeft>0`)
  await expectCover('audio.wav', 'audio', `?.textContent.includes('0:01')`)
  await expectCover('sources.zip', 'archive', `?.textContent.includes('main.ts')`)
  await expectCover('raw.html', 'text', `?.textContent.includes('<p>Read as source</p>')`)
  assert.equal(await evaluate('Boolean(window.attachmentSourceExecuted)'), false, 'a cover renders HTML as plain text')
  await expectCover('broken.pdf', 'pdf', `?.hidden===true`)
  await expectCover('broken.pdf', 'icon', ' !== null')
  assert.equal(await evaluate(`Boolean(${cover('broken.pdf', 'loading')})`), false, 'a failed preview swaps the loader for the file fallback')
  await expectCover('binary.bin', 'icon', ' !== null')
  await expectCover('letter.rtf', 'icon', ' !== null')
  await evaluate(`${card('broken.pdf')}.focus()`)
  await pressKey('Tab', 9)
  await waitFor(`document.activeElement.getAttribute('aria-label')==='Remove broken.pdf'`)
  await pressKey('Enter', 13, '\r')
  await waitFor(`!${card('broken.pdf')}`)
  assert.equal(await evaluate(`${tray}!=null && ${card('binary.bin')}!=null`), true, 'keyboard removal leaves neighbouring attachments intact')

  // Changing device metrics can dispatch a native mouse move after CDP input.
  await paste(composer, TEXT_FILE)
  await waitFor(card('notes.md'))
  await expectCover('notes.md', 'text', `?.textContent.includes('Before sending')`)
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 600, deviceScaleFactor: 1, mobile: false })
  await waitFor('window.innerHeight === 600')
  await assertWholePreviewLines('the text cover shows complete lines in a short window')

  assert.deepEqual(exceptions, [])
  console.log('PASS: edit-dialog and composer attachment intake, typed borderless covers, horizontal scrolling, immediate sent rows and stable run admission')
} finally {
  ws?.close()
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 3000) }) }
  await rm(temporary, { recursive: true, force: true })
}
