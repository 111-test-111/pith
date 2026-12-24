/** Real PDF viewer, preload and Office IPC, with a deterministic converter
 * fixture so that the missing/install/refresh transitions run on every host. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import electron from 'electron'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { zipFixture } from './lib/file-preview-fixtures.mjs'

const repo = fileURLToPath(new URL('../', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'pith-office-check-'))
const cwd = join(temp, 'project').replaceAll('\\', '/')
const installed = join(temp, 'converter-installed')
const allowSharedExport = join(temp, 'allow-shared-export')
const allowParallelExport = join(temp, 'allow-parallel-export')
const allowAttachmentExport = join(temp, 'allow-attachment-export')
const profile = join(temp, 'profile')
const startupResult = join(temp, 'startup.json')
const preload = join(repo, 'out/preload/index.mjs')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
let server, child, browser, page

function testPdf(label) {
  const fill = label === 'PowerPoint legacy'
    ? '0.73 0.13 0.13 rg 0 0 432 576 re f\n0.13 0.71 0.24 rg 162 234 108 108 re f\n'
    : ''
  const first = `${fill}0.16 0.47 0.65 rg 0 500 432 15 re f\n0 0 0 rg BT /F1 20 Tf 48 540 Td (${label}) Tj ET`
  const second = 'BT /F1 20 Tf 48 540 Td (Second page) Tj ET'
  const stream = text => `<< /Length ${text.length} >>\nstream\n${text}\nendstream`
  const page = contents => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 432 576] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contents} 0 R >>`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    page(5), stream(first), page(7), stream(second)
  ]
  let pdf = '%PDF-1.7\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  const count = objects.length + 1
  return pdf + `xref\n0 ${count}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Root 1 0 R /Size ${count} >>\nstartxref\n${pdf.length}\n%%EOF\n`
}

async function assertCenteredSlide(cover, aspect, name) {
  await page.mouse.move(0, 0)
  const screenshot = await cover.locator('..').screenshot({ animations: 'disabled', scale: 'css' })
  const box = await page.evaluate(async png => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = document.createElement('canvas')
    const { width, height } = image
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, width, height)
    const colorAt = (x, y) => {
      const offset = (y * width + x) * 4
      return data.subarray(offset, offset + 3)
    }
    const corners = [[3, 3], [width - 4, 3], [3, height - 4], [width - 4, height - 4]]
      .map(([x, y]) => Array.from(colorAt(x, y)))
    const scan = (length, sample) => {
      const hits = Array.from({ length }, (_, index) => index).filter(index => {
        const [red, green, blue] = sample(index)
        return green > Math.max(red, blue) + 10
      })
      return { start: hits[0], end: hits.at(-1) }
    }
    return {
      width, height, corners,
      x: scan(width, x => colorAt(x, Math.floor(height / 2))),
      y: scan(height, y => colorAt(Math.floor(width / 2), y))
    }
  }, screenshot.toString('base64'))
  const { width, height, x, y } = box
  // The square marker on each test slide is one quarter of the slide width.
  const markerSize = Math.max(width, height * aspect) / 4
  assert.ok(box.corners.every(([red, green, blue]) => red > Math.max(green, blue) + 75),
    `${name} fills the preview area: ${JSON.stringify(box)}`)
  assert.ok(Math.abs(x.end - x.start + 1 - markerSize) <= 2 && Math.abs(y.end - y.start + 1 - markerSize) <= 2,
    `${name} scales the slide proportionally: ${JSON.stringify(box)}`)
  assert.ok(Math.abs(x.start + x.end + 1 - width) <= 2 && Math.abs(y.start + y.end + 1 - height) <= 2,
    `${name} keeps the center of the slide centered: ${JSON.stringify(box)}`)
}

try {
  await mkdir(cwd)
  await mkdir(profile)
  await writeFile(join(profile, 'app-settings.json'), '{"checkpointsEnabled":true}')
  const blueCover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAO0lEQVR4nGP8//8/Ay0BE01NZ2BgYFQq3z20fcA0asHwt4BxyGc0plELCIFRCwiCUQsIglELCAKaWwAABEkHfAnMJoMAAAAASUVORK5CYII=', 'base64')
  const redCover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAASCAIAAAC1qksFAAAAJ0lEQVR4nGPYraREU8QwasHQsEBpiw1WNGrBqAUjyQJK0KgFA28BAGx8Qp8ZtWg2AAAAAElFTkSuQmCC', 'base64')
  const withCover = (data, name = 'docProps/thumbnail.png') => zipFixture([{ name, data }])
  const fixtures = {
    'letter.docx': 'Word initial', 'legacy.doc': 'Word legacy', 'deck.PPTX': 'PowerPoint modern', 'deck.ppt': 'PowerPoint legacy',
    'warm.docx': withCover(blueCover), 'saved.PPTX': withCover(blueCover), 'saved.odt': withCover(redCover, 'Thumbnails/thumbnail.png'),
    'fallback.docx': 'Fallback Word',
    'shared.docx': 'Shared Word', 'parallel.docx': 'Parallel Word', 'parallel.pptx': withCover(redCover), 'slow.rtf': 'Slow', 'broken.odt': 'Broken'
  }
  await Promise.all(Object.entries(fixtures).map(([name, contents]) => writeFile(join(cwd, name), contents)))
  const fixturePath = '/__office_preview.html'
  const fixture = `<!doctype html><html lang="en"><body><div id="root" style="height:100vh;width:640px"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {FilePreviewPane} from '/src/components/app/FilesPane.tsx';
import {FileAttachmentCard} from '/src/components/app/FileAttachmentCard.tsx';
import {GeneralSection} from '/src/components/app/settings/GeneralSection.tsx';
import {FilePreviewActivity} from '/src/lib/file-preview-activity.ts';
import {FileNavigationProvider} from '/src/lib/file-navigation.tsx';
import {FileBrowserStore} from '/src/state/file-browser-store.ts';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
const cwd=${JSON.stringify(cwd)},files=new FileBrowserStore();
const openFile=target=>files.open(cwd,target);
window.openFile=name=>openFile({path:cwd+'/'+name});
window.closeFile=name=>files.close(cwd+'/'+name);
function App() {
  const {setLocale}=useI18n();window.setLocale=setLocale;
  const {active,tabs}=React.useSyncExternalStore(files.subscribe,files.getSnapshot);
  const [settings,setSettings]=React.useState(false);window.showSettings=setSettings;
  const [attachment,setAttachment]=React.useState('letter.docx');window.setAttachment=setAttachment;
  const [streaming,setStreaming]=React.useState(false);window.setStreaming=setStreaming;
  return React.createElement('div',{className:'relative flex size-full flex-col','data-fixture-streaming':streaming},
    React.createElement('div',{className:'shrink-0 p-2'},React.createElement(FileNavigationProvider,{cwd,openFile},
      React.createElement(FileAttachmentCard,{key:attachment,path:attachment,label:attachment,onRemove:()=>{}}))),
    React.createElement('div',{className:'relative min-h-0 flex-1'},tabs.map(tab=>React.createElement('div',{
      key:tab.path,inert:active!==tab.path,className:active===tab.path?'absolute inset-0':'absolute inset-0 invisible pointer-events-none',
      'data-active-office-fixture':active===tab.path
    },React.createElement(FilePreviewActivity.Provider,{value:active===tab.path},
      React.createElement(FilePreviewPane,{files,filePath:tab.path,cwd,streaming})) ))),
    settings?React.createElement('div',{className:'absolute inset-0 z-10 overflow-auto bg-background p-4'},React.createElement(GeneralSection)):null);
}
createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(I18nProvider,null,React.createElement(App))));
</script></body></html>`
  server = await createServer({
    configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error', cacheDir: join(temp, 'vite'),
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }), tailwindcss(), {
      name: 'office-fixture',
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== fixturePath) return next()
          try {
            res.setHeader('Content-Type', 'text/html')
            res.end(await vite.transformIndexHtml(fixturePath, fixture))
          } catch (error) { next(error) }
        })
      }
    }],
    server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  const main = join(temp, 'main.mjs')
  await build({
    stdin: { contents: `
import {app,BrowserWindow,ipcMain} from 'electron';
import {existsSync} from 'node:fs';import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {OfficePreviewService,officeConversionParallelism} from ${JSON.stringify(join(repo, 'src/main/office-preview.ts'))};
import {installOfficePreviewWiring,registerOfficePreviewPreferences} from ${JSON.stringify(join(repo, 'src/main/office-preview-wiring.ts'))};
import {officeConverterCandidates} from ${JSON.stringify(join(repo, 'src/main/office-converter.ts'))};
import {registerQuitHandler} from ${JSON.stringify(join(repo, 'src/main/shutdown.ts'))};
${testPdf.toString()}
const io={attempts:[],exports:[],external:[],documents:[],saved:[],attachments:[],discovery:0,warmups:0,defaultAppReads:0};
const candidates={
  mac:officeConverterCandidates('darwin',{},'/Users/office'),
  windows:officeConverterCandidates('win32',{Path:'relative;D:/Tools',ProgramW6432:'C:/Program Files'},'C:/Users/office'),
  linux:officeConverterCandidates('linux',{},'/home/office',['libreoffice24.8','libreoffice26.8','libreoffice-old'])
};
const previews=new OfficePreviewService({
  warmup: async()=>{io.warmups++},
  reset: async()=>{},
  find: async()=>{
    io.discovery++;
    if(!existsSync(${JSON.stringify(installed)})) return;
    return async(input,output,signal)=>{
      const bytes=await readFile(input);
      const label=bytes.subarray(0,2).toString()==='PK'
        ? (input.endsWith('.pptx') ? 'Parallel slides' : 'Attachment Word') : bytes.toString();
      io.exports.push({label,output});
      signal.throwIfAborted();
      if(label==='Slow') await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
      if(label==='Shared Word') {
        while(!existsSync(${JSON.stringify(allowSharedExport)})) await delay(20,undefined,{signal});
      }
      if(label.startsWith('Parallel')) {
        while(!existsSync(${JSON.stringify(allowParallelExport)})) await delay(20,undefined,{signal});
      }
      if(label==='Attachment Word') {
        while(!existsSync(${JSON.stringify(allowAttachmentExport)})) await delay(20,undefined,{signal});
      }
      const pdf=testPdf(label);
      await writeFile(join(output,'document.pdf'),label==='Broken' ? pdf.slice(0,96) : pdf);
    }
  },
},2);
registerQuitHandler(app,[()=>previews.dispose()]);
const prepare=previews.prepare.bind(previews);
previews.prepare=async(owner,request)=>{
  const attempt={path:request.path,purpose:request.purpose};
  io.attempts.push(attempt);
  const result=await prepare(owner,request);
  Object.assign(attempt,result);
  return result;
};
app.setPath('userData',${JSON.stringify(profile)});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(async()=>{
  if (process.argv.includes('--check-office-startup')) {
    registerOfficePreviewPreferences(()=>{},previews);
    await writeFile(${JSON.stringify(startupResult)},JSON.stringify({warmups:io.warmups,requests:io.attempts.length}));
    app.quit();
    return;
  }
  const win=new BrowserWindow({show:false,width:900,height:760,webPreferences:{
    preload:${JSON.stringify(preload)},contextIsolation:true,sandbox:false,backgroundThrottling:false}});
  installOfficePreviewWiring(win,previews);
  registerOfficePreviewPreferences((channel,enabled)=>win.webContents.send(channel,enabled),previews);
  ipcMain.handle('app:info',async()=>{
    const pdf=io.attempts.findLast(item=>item.pdf)?.pdf;
    const otherWindowCanRead=pdf && await previews.range(win.webContents.id+1,pdf.id,0,5).then(()=>true,()=>false);
    const slots=[officeConversionParallelism(10,24*2**30),officeConversionParallelism(8,8*2**30),officeConversionParallelism(1,2*2**30)];
    return {candidates,slots,io:{...io,otherWindowCanRead,exportDirectories:io.exports.map(item=>item.output),exports:io.exports.map(item=>({
      label:item.label,exists:existsSync(item.output),workExists:existsSync(join(item.output,'work'))}))}};
  });
  ipcMain.handle('files:defaultApp',()=>{io.defaultAppReads++;return null});
  ipcMain.handle('files:attachmentPreview',(_,request)=>{io.attachments.push(request.path);return null});
  ipcMain.handle('files:document',(_,request)=>{io.documents.push(request.path);return null});
  ipcMain.handle('files:saveCopy',(_,path)=>{io.saved.push(path);return {status:'cancelled'}});
  ipcMain.handle('shell:openExternal',(_,url)=>{io.external.push(url)});
  win.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});
});
app.on('window-all-closed',()=>app.quit());
`, resolveDir: repo, loader: 'ts' },
    outfile: main, bundle: true, platform: 'node', format: 'esm', external: ['electron'], logLevel: 'silent',
    banner: { js: "import {createRequire} from 'node:module'; const require = createRequire(import.meta.url);" }
  })
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => {
    let stderr = ''
    const timer = setTimeout(() => reject(new Error('Electron CDP endpoint timed out\n' + stderr)), 15_000)
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited ' + code + '\n' + stderr)) })
    child.stderr.on('data', chunk => {
      stderr += chunk
      const match = /DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/.exec(stderr)
      if (match) { clearTimeout(timer); resolve('http://' + match[1]) }
    })
  })
  browser = await chromium.connectOverCDP(endpoint)
  const context = browser.contexts()[0]
  page = context.pages()[0] ?? await context.waitForEvent('page')
  page.setDefaultTimeout(15_000)
  await page.waitForFunction(() => window.setLocale)
  const candidates = await page.evaluate(async () => (await window.pi.appInfo()).candidates)
  assert.ok(candidates.mac.includes('/Applications/LibreOffice.app/Contents/MacOS/soffice'))
  assert.ok(candidates.mac.includes('/Users/office/Applications/LibreOffice.app/Contents/MacOS/soffice'))
  assert.equal(candidates.windows[0], 'D:\\Tools\\soffice.com')
  const winInstall = candidates.windows.indexOf('C:\\Program Files\\LibreOffice\\program\\soffice.com')
  assert.ok(winInstall > 0 && candidates.windows[winInstall + 1].endsWith('soffice.exe'))
  assert.ok(candidates.linux.includes('/usr/bin/libreoffice'))
  assert.deepEqual(candidates.linux.filter(name => name.startsWith('/opt/') && name.endsWith('/soffice')),
    ['/opt/libreoffice26.8/program/soffice', '/opt/libreoffice24.8/program/soffice'])
  assert.deepEqual(await page.evaluate(async () => (await window.pi.appInfo()).slots), [10, 4, 1])
  const io = () => page.evaluate(async () => (await window.pi.appInfo()).io)
  const button = name => page.getByRole('button', { name, exact: true })
  const open = name => page.evaluate(name => window.openFile(name), name)
  const close = name => page.evaluate(name => window.closeFile(name), name)
  const active = page.locator('[data-active-office-fixture="true"]')
  const ready = label => active.locator('[data-pdf-scroller] .textLayer').getByText(label, { exact: true }).waitFor()
  const refresh = () => active.getByRole('button', { name: 'Refresh files', exact: true }).click()
  const canRead = id => window.pi.officePdfRange(id, 0, 5).then(() => true, () => false)
  const disabled = active.locator('[data-office-preview="disabled"]')
  const filesAndStorage = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Files and storage', exact: true }) })
  const checkbox = filesAndStorage.getByRole('checkbox', { name: 'Office file previews', exact: true })
  const showSettings = show => page.evaluate(value => window.showSettings(value), show)
  const savedSetting = async () => JSON.parse(await readFile(join(profile, 'app-settings.json'), 'utf8')).officePreviewEnabled
  const waitForFileRefresh = count => page.waitForFunction(async previous => (await window.pi.appInfo()).io.defaultAppReads > previous, count)
  const previewRequestCount = ({ attempts }) => attempts.filter(attempt => !attempt.purpose).length

  await button('Open letter.docx').click()
  await disabled.waitFor()
  const refused = await page.evaluate(cwd => window.pi.prepareOfficePreview({ cwd, path: 'letter.docx', id: 'disabled-check' }), cwd)
  assert.deepEqual(refused, { error: 'disabled' })
  assert.equal((await io()).discovery, 0, 'a disabled preview never searches for LibreOffice')
  assert.equal((await io()).warmups, 0, 'a disabled preference leaves the engine stopped at startup')
  assert.ok((await io()).attempts.every(attempt => !attempt.purpose), 'a disabled Office attachment does not request a cover')
  await showSettings(true)
  await checkbox.waitFor()
  await filesAndStorage.getByRole('checkbox', { name: 'Automatic checkpoints', exact: true }).waitFor()
  assert.equal(await checkbox.isChecked(), false, 'settings without the preference default to off')
  await page.getByText('Full Word and PowerPoint previews require LibreOffice.', { exact: true }).waitFor()
  await checkbox.click()
  await page.waitForFunction(() => window.pi.officePreviewEnabled())
  assert.equal((await io()).warmups, 1, 'enabling the preference preheats the engine immediately')
  assert.equal(await savedSetting(), true)
  await showSettings(false)
  const missing = active.locator('[data-office-preview="converterMissing"]')
  await missing.waitFor()
  const geometry = await missing.evaluate(element => {
    const pane = element.closest('[data-file-preview]').getBoundingClientRect()
    const status = element.querySelector('[role=status]').getBoundingClientRect()
    const button = element.querySelector('button').getBoundingClientRect()
    const midX = rect => rect.left + rect.width / 2
    return [midX(status) - midX(pane), midX(button) - midX(pane), (status.top + button.bottom - pane.top - pane.bottom) / 2]
  })
  assert.ok(geometry.every(delta => Math.abs(delta) < 2), `centered installation UI: ${geometry}`)
  for (const [locale, title, hint] of [['zh-CN', '安装 LibreOffice', '刷新文件'], ['zh-TW', '安裝 LibreOffice', '重新整理檔案']]) {
    await page.evaluate(locale => window.setLocale(locale), locale)
    await button(title).waitFor()
    assert.ok((await missing.innerText()).includes(hint))
  }
  await page.evaluate(() => window.setLocale('en'))
  await button('Install LibreOffice').press('Enter')
  assert.deepEqual((await io()).external, ['https://www.libreoffice.org/download/'])
  if (process.env.PI_OFFICE_PREVIEW_SCREENSHOT_DIR) {
    await mkdir(process.env.PI_OFFICE_PREVIEW_SCREENSHOT_DIR, { recursive: true })
    await page.screenshot({ path: join(process.env.PI_OFFICE_PREVIEW_SCREENSHOT_DIR, 'office-install.png') })
  }
  console.log('PASS: default-off Office setting, immediate enablement, localized prompt and official download')

  const thumbnail = path => page.evaluate(({ cwd, path }) => window.pi.prepareOfficePreview({ cwd, path, id: crypto.randomUUID(), purpose: 'cover' }), { cwd, path })
  const slideCover = await thumbnail('saved.PPTX')
  assert.match(slideCover.thumbnail, /^data:image\/png;base64,/)
  const updatedCover = await thumbnail('saved.odt')
  assert.match(updatedCover.thumbnail, /^data:image\/png;base64,/)
  assert.notEqual(slideCover.thumbnail, updatedCover.thumbnail)
  await writeFile(join(cwd, 'saved.PPTX'), withCover(redCover))
  assert.equal((await thumbnail('saved.PPTX')).thumbnail, updatedCover.thumbnail, 'an edited deck gets the current saved cover without LibreOffice')
  await page.evaluate(() => window.setAttachment('saved.PPTX'))
  const cover = page.locator('img[data-attachment-preview="office"]')
  await cover.evaluate(img => img.decode())
  await assertCenteredSlide(cover, 16 / 9, 'embedded PPTX cover')
  await page.evaluate(() => window.setAttachment('letter.docx'))

  await writeFile(installed, '')
  await refresh()
  await ready('Word initial')
  const first = (await io()).attempts.findLast(item => item.pdf && !item.purpose).pdf
  const prefix = await page.evaluate(id => window.pi.officePdfRange(id, 0, 5).then(bytes => new TextDecoder().decode(bytes)), first.id)
  assert.equal(prefix, '%PDF-')
  assert.equal((await io()).otherWindowCanRead, false)
  assert.deepEqual((await io()).exports, [{ label: 'Word initial', exists: true, workExists: false }])
  await active.locator('[data-pane-more]').click()
  await page.getByRole('menuitem', { name: 'Save as…', exact: true }).click()
  assert.deepEqual((await io()).saved, [cwd + '/letter.docx'])
  await button('Zoom in').click()
  const scale = await page.locator('[data-pdf-scale]').innerText()
  await refresh()
  await page.waitForFunction(async id => (await window.pi.appInfo()).io.attempts.filter(item => item.pdf?.id === id).length >= 2, first.id)
  assert.equal(await page.locator('[data-pdf-scale]').innerText(), scale)
  assert.equal((await io()).exports.length, 1)
  await button('Next page').click()
  await page.waitForFunction(() => document.querySelector('[data-pdf-page]').textContent === '2')
  await page.evaluate(() => { document.getElementById('root').style.width = '390px' })
  assert.equal(await page.locator('[data-pdf-page]').innerText(), '2')
  assert.equal((await io()).exports.length, 1, 'resizing does not export again')
  console.log('PASS: same PDF viewer, range lease, zoom, page navigation, refresh reuse, and original Save As target')

  await close('letter.docx')
  await page.waitForFunction(async id => window.pi.officePdfRange(id, 0, 5).then(() => false, () => true), first.id)
  assert.ok((await io()).exports[0].exists, 'closing releases the renderer handle while retaining the cached PDF')
  await rm(installed)
  await open('letter.docx')
  await ready('Word initial')
  const reopened = (await io()).attempts.findLast(item => item.pdf && !item.purpose).pdf
  assert.notEqual(reopened.id, first.id, 'reopening uses a new handle for the same export')
  await page.reload()
  await page.waitForFunction(() => window.openFile)
  assert.equal(await page.evaluate(() => window.pi.officePreviewEnabled()), true, 'the preference survives renderer reload')
  assert.equal(await page.evaluate(canRead, reopened.id), false, 'reload revokes outstanding handles')
  await open('letter.docx')
  await ready('Word initial')
  assert.equal((await io()).exports.length, 1, 'cache survives close and reload without rediscovering the converter')
  await writeFile(installed, '')

  const held = await page.evaluate(cwd => window.pi.prepareOfficePreview({ cwd, path: 'letter.docx', id: 'keep-old' }), cwd)
  assert.ok(held.pdf)
  const edited = 'Word updated after editing'
  const editedWhileClosed = 'Word updated while closed!'
  await writeFile(join(cwd, 'letter.docx'), edited)
  const beforeFocus = await io()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await waitForFileRefresh(beforeFocus.defaultAppReads)
  await page.evaluate(() => window.setStreaming(true))
  await page.locator('[data-fixture-streaming="true"]').waitFor()
  const beforeSettlement = await io()
  await page.evaluate(() => window.setStreaming(false))
  await waitForFileRefresh(beforeSettlement.defaultAppReads)
  assert.equal(previewRequestCount(await io()), previewRequestCount(beforeFocus), 'automatic file refreshes leave the Office preview alone')
  await ready('Word initial')
  await refresh()
  await ready(edited)
  const heldText = await page.evaluate(({ id, size }) => window.pi.officePdfRange(id, 0, size).then(bytes => new TextDecoder().decode(bytes)), held.pdf)
  assert.match(heldText, /Word initial/, 'an existing reader can finish reading a replaced PDF')
  await page.evaluate(id => window.pi.releaseOfficePreview(id), held.pdf.id)
  await page.waitForFunction(async () => !(await window.pi.appInfo()).io.exports[0].exists)
  await close('letter.docx')
  await active.locator('[data-file-pdf]').waitFor({ state: 'detached' })
  assert.ok((await io()).exports.find(item => item.label === edited)?.exists, 'the replacement is cached through the session')
  assert.equal(editedWhileClosed.length, edited.length)
  await writeFile(join(cwd, 'letter.docx'), editedWhileClosed)
  await open('letter.docx')
  await ready(editedWhileClosed)
  assert.equal((await io()).exports.filter(item => item.label === editedWhileClosed).length, 1)
  await close('letter.docx')
  console.log('PASS: focus and settled turns leave the PDF alone; refresh and reopening re-export changed files and reuse unchanged files')

  await page.evaluate(() => window.setAttachment('warm.docx'))
  await cover.waitFor()
  const pixel = await cover.evaluate(async img => {
    await img.decode()
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(5, 5, 1, 1).data)
  })
  assert.deepEqual(pixel, [34, 119, 187, 255], 'the card paints the stored page image while the PDF is held')
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports.some(item => item.label === 'Attachment Word'))
  const attachmentExports = async () => (await io()).exports.filter(item => item.label === 'Attachment Word')
  const cardReads = (await io()).attempts.filter(item => item.path.endsWith('warm.docx') && item.purpose === 'cover').length
  await button('Open warm.docx').click()
  const preparing = active.locator('[data-office-preview="loading"]')
  await preparing.waitFor()
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.attempts.some(item => item.path.endsWith('warm.docx') && !item.purpose))
  assert.equal(await preparing.locator('img, canvas').count(), 0, 'the sidebar waits for the exported PDF')
  assert.equal((await io()).attempts.filter(item => item.path.endsWith('warm.docx') && item.purpose === 'cover').length, cardReads)
  await writeFile(allowAttachmentExport, '')
  await ready('Attachment Word')
  await button('Next page').click()
  await page.waitForFunction(() => document.querySelector('[data-active-office-fixture="true"] [data-pdf-page]').textContent === '2')
  await close('warm.docx')
  await open('warm.docx')
  await active.locator('[data-pdf-scroller]').waitFor()
  await close('warm.docx')
  assert.equal((await attachmentExports()).length, 1, 'opening and reopening reuse the single full background export')
  await page.evaluate(() => window.setAttachment('fallback.docx'))
  const pdfCover = page.locator('canvas[data-attachment-preview="office"]:not([hidden])')
  await pdfCover.waitFor()
  const stripe = await pdfCover.evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(5, 38, 1, 1).data))
  assert.ok(stripe[2] > stripe[0] && stripe[3] === 255, 'a missing thumbnail falls back to the first PDF page')
  await button('Open fallback.docx').click()
  await ready('Fallback Word')
  await close('fallback.docx')
  assert.equal((await io()).exports.filter(item => item.label === 'Fallback Word').length, 1)
  assert.deepEqual((await io()).attachments, [], 'Office cards use the window-scoped, setting-gated reader')
  console.log('PASS: saved and fallback covers share one full PDF with the sidebar')

  await page.evaluate(() => window.setAttachment('deck.ppt'))
  const portraitCover = button('Open deck.ppt').locator(pdfCover)
  await portraitCover.waitFor()
  await assertCenteredSlide(portraitCover, 3 / 4, 'portrait PPT cover from PDF')
  console.log('PASS: PowerPoint covers fill the area above the filename with a centered crop')

  await page.evaluate(cwd => {
    window.sharedExport = Promise.all(['shared-one', 'shared-two'].map(id => window.pi.prepareOfficePreview({ cwd, path: 'shared.docx', id })))
  }, cwd)
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports.some(item => item.label === 'Shared Word'))
  await writeFile(allowSharedExport, '')
  const [sharedOne, sharedTwo] = await page.evaluate(() => window.sharedExport)
  assert.equal(sharedOne.pdf?.id, 'shared-one')
  assert.equal(sharedTwo.pdf?.id, 'shared-two')
  assert.equal((await io()).exports.filter(item => item.label === 'Shared Word').length, 1, 'overlapping requests share one export')

  await open('parallel.docx')
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports.some(item => item.label === 'Parallel Word'))
  await open('parallel.pptx')
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports.filter(item => item.label.startsWith('Parallel') && item.exists).length === 2)
  await preparing.waitFor()
  assert.equal(await preparing.locator('img, canvas').count(), 0)
  assert.ok(!(await io()).attempts.some(item => item.path.endsWith('parallel.pptx') && item.purpose === 'cover'), 'direct sidebar opens only request the full document')
  await open('parallel.docx')
  for (const [locale, label] of [['en', 'Preparing file'], ['zh-CN', '正在准备文件'], ['zh-TW', '正在準備檔案']]) {
    await page.evaluate(value => window.setLocale(value), locale)
    await preparing.getByText(label, { exact: true }).waitFor()
  }
  await page.evaluate(() => window.setLocale('en'))
  await open('parallel.pptx')
  await writeFile(allowParallelExport, '')
  await ready('Parallel slides')
  await open('parallel.docx')
  await ready(fixtures['parallel.docx'])
  assert.equal((await io()).exports.filter(item => item.label.startsWith('Parallel')).length, 2)
  const beforeSwitch = await io()
  await open('parallel.pptx')
  await ready('Parallel slides')
  await waitForFileRefresh(beforeSwitch.defaultAppReads)
  assert.equal(previewRequestCount(await io()), previewRequestCount(beforeSwitch), 'returning to a retained tab keeps its PDF')
  await close('parallel.docx')
  await close('parallel.pptx')
  console.log('PASS: separate retained Word and PowerPoint tabs convert in parallel')

  for (const name of ['legacy.doc', 'deck.PPTX', 'deck.ppt']) {
    await open(name)
    await ready(fixtures[name])
    await close(name)
  }
  await open('broken.odt')
  await page.locator('[data-office-preview="conversionFailed"]').waitFor()
  await close('broken.odt')
  await open('slow.rtf')
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports.some(item => item.label === 'Slow' && item.exists))
  await showSettings(true)
  await checkbox.click()
  await page.waitForFunction(async () => !(await window.pi.officePreviewEnabled()))
  assert.equal(await savedSetting(), false)
  assert.equal(await page.evaluate(canRead, sharedOne.pdf.id), false, 'disabling revokes existing leases')
  await showSettings(false)
  await disabled.waitFor()
  await close('slow.rtf')
  await page.waitForFunction(async () => (await window.pi.appInfo()).io.exports
    .filter(item => item.label === 'Slow' || item.label === 'Broken').every(item => !item.exists))
  assert.deepEqual((await io()).documents, [], 'Office files bypass the text reader')
  await showSettings(true)
  await checkbox.click()
  await page.waitForFunction(() => window.pi.officePreviewEnabled())
  await showSettings(false)
  await open('letter.docx')
  await ready(editedWhileClosed)
  assert.equal((await io()).exports.filter(item => item.label === editedWhileClosed).length, 1)
  const directories = (await io()).exportDirectories
  const exited = new Promise(resolve => child.once('exit', resolve))
  await page.close()
  assert.equal(await Promise.race([exited, pause(8000)]), 0, 'closing the last window exits cleanly')
  await Promise.all(directories.map(path => assert.rejects(stat(path), { code: 'ENOENT' })))
  console.log('PASS: concurrent deduplication, legacy and modern slides, and cleanup on cancellation, failure and quit')
  child = spawn(electron, [main, '--check-office-startup'], { stdio: 'ignore' })
  assert.equal(await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  }), 0)
  assert.deepEqual(JSON.parse(await readFile(startupResult, 'utf8')), { warmups: 1, requests: 0 })
  console.log('PASS: restarting with a saved enabled preference preheats before a window requests a file')
} catch (error) {
  if (page) console.error('Office preview state:', await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser?.close().catch(() => {})
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGTERM')
    await Promise.race([exited, pause(3000)])
    if (child.exitCode === null) child.kill('SIGKILL')
  }
  await server?.close()
  await rm(temp, { recursive: true, force: true })
}
