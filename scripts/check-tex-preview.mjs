/** Production preload, TeX preview service and PDF viewer with a deterministic
 * compiler fixture. No TeX installation is required for this check. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const repo = fileURLToPath(new URL('../', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'pith-tex-check-'))
const cwd = join(temp, 'project').replaceAll('\\', '/')
const file = 'main 文档.tex'
const path = join(cwd, file)
const firstGate = join(temp, 'finish-first')
const lateGate = join(temp, 'finish-late')
const engineInstalled = join(temp, 'engine-installed')
const source = revision => '% !TeX root = unrelated.tex\n% Revision ' + revision + '\n\\documentclass{article}\n\\begin{document}\nFile preview\n\\end{document}\n'
const appPath = '/__tex_preview.html'
let server, child, browser, page

function fixturePdf(label) {
  const stream = `BT /F1 18 Tf 40 500 Td (${label}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 432 576] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const index = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
  return pdf + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${index}\n%%EOF\n`
}

try {
  await mkdir(cwd)
  await Promise.all([
    writeFile(path, source('A')),
    writeFile(join(cwd, 'unrelated.tex'), source('Unrelated')),
    writeFile(join(cwd, 'no-engine.tex'), '% !TeX program = lualatex\n' + source('Engine')),
    writeFile(join(cwd, 'needs-package.tex'), source('Package'))
  ])
  const fixture = `<!doctype html><html lang="en"><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {SidebarPanel,fileTabId,filePathForTab} from '/src/components/app/SidebarPanel.tsx';
import {FileBrowserStore} from '/src/state/file-browser-store.ts';
import {WorkspacePanes} from '/src/state/workspace-panes.ts';
import {PiStore} from '/src/state/pi-store.ts';
import {DebugStore} from '/src/state/debug-store.ts';
import {BrowserStore} from '/src/lib/browser/store.ts';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';import '/src/styles.css';
localStorage.setItem('pi-app:locale','en');
const cwd=${JSON.stringify(cwd)}, files=new FileBrowserStore(), store=new PiStore(), debug=new DebugStore(), browserStore=new BrowserStore();
store.applySnapshot({cwd,sessionId:crypto.randomUUID(),messages:[],model:null,thinkingLevel:'off',availableThinkingLevels:['off'],isStreaming:false});
window.openFile=name=>files.open(cwd,{path:cwd+'/'+name},undefined,{expandTree:false});
window.closeFile=name=>files.close(cwd+'/'+name);
window.restoredView=()=>{
  const state=files.getSnapshot(),key='restored-tex';
  localStorage.setItem('pi-app:workspace-panes:v1',JSON.stringify([[key,{
    mode:'docked',tabs:state.tabs.map(tab=>fileTabId(tab.path)),active:fileTabId(state.active),files:state
  }]]));
  return new WorkspacePanes().forSession(key).files.getSnapshot().tabs.find(tab=>tab.path===state.active)?.view;
};
window.texStates=[];window.pi.onTexPreviewState(update=>window.texStates.push(update));
function Fixture(){
  window.changeLocale=useI18n().setLocale;
  const {active,tabs}=React.useSyncExternalStore(files.subscribe,files.getSnapshot);
  return React.createElement('div',{className:'relative flex h-full min-h-0 overflow-hidden'},
    React.createElement('div',{className:'min-w-0 flex-1'}),
    React.createElement(SidebarPanel,{open:true,width:580,fullscreen:false,tabs:tabs.map(tab=>fileTabId(tab.path)),activeTab:active?fileTabId(active):null,
      onSelectTab:id=>files.select(filePathForTab(id)),onOpenTab:()=>{},onCloseTab:id=>files.close(filePathForTab(id)),onCloseOtherTabs:()=>{},onCloseAllTabs:()=>{},
      pane:{files,store,debug,browserStore,agentRuns:new Map(),reviewTurnId:null,sideChat:null}}));
}
createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(I18nProvider,null,React.createElement(Fixture))));
</script></body></html>`
  server = await createServer({
    configFile: false, root: join(repo, 'src/renderer'), cacheDir: join(temp, 'vite'), logLevel: 'error',
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [tailwindcss(), {
      name: 'tex-fixture',
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== appPath) return next()
          try {
            res.setHeader('Content-Type', 'text/html')
            res.end(await vite.transformIndexHtml(appPath, fixture))
          } catch (error) { next(error) }
        })
      }
    }],
    server: { host: '127.0.0.1', port: 0, watch: null, fs: { allow: [repo] } }
  })
  await server.listen()

  const main = join(temp, 'main.mjs')
  await build({
    stdin: { contents: `
import assert from 'node:assert/strict';
import {app,BrowserWindow,ipcMain} from 'electron';
import {existsSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {readFileDocument} from ${JSON.stringify(join(repo, 'src/main/file-browser.ts'))};
import {TexPreviewService} from ${JSON.stringify(join(repo, 'src/main/tex-preview.ts'))};
import {texEngineCandidates,TexPreviewError,texFailureFromLog} from ${JSON.stringify(join(repo, 'src/main/tex-compiler.ts'))};
import {installTexPreviewWiring} from ${JSON.stringify(join(repo, 'src/main/tex-preview-wiring.ts'))};
import {registerQuitHandler} from ${JSON.stringify(join(repo, 'src/main/shutdown.ts'))};
${fixturePdf.toString()}
const io={calls:[],aborted:[],scratch:[]};
assert.equal(texEngineCandidates('% !TeX root = other.tex\\n% \\\\usepackage{xeCJK}\\n\\\\documentclass{article}')[0],'pdflatex');
assert.deepEqual(texEngineCandidates('% !TeX program = LuaLaTeX\\n\\\\usepackage{fontspec}'),['lualatex']);
assert.deepEqual(texEngineCandidates('\\\\usepackage[option]{geometry,xeCJK}'),['xelatex']);
assert.deepEqual(texEngineCandidates('\\\\documentclass[UTF8]{ctexart}'),['xelatex','lualatex']);
assert.deepEqual(texEngineCandidates('\\\\directlua{}'),['lualatex']);
assert.deepEqual(texFailureFromLog('./main.tex:18: Undefined control sequence.'),{error:'compilationFailed',line:18,detail:'Undefined control sequence.'});
const previews=new TexPreviewService(async request=>{
  const revision=/% Revision (\\w+)/.exec(request.source)[1];
  const call={file:basename(request.path),revision,engine:texEngineCandidates(request.source)[0]};
  const number=io.calls.push(call);
  io.scratch.push(dirname(request.directory));
  request.signal.addEventListener('abort',()=>io.aborted.push(revision),{once:true});
  if(revision==='A'&&number===1) while(!existsSync(${JSON.stringify(firstGate)})) await delay(15,undefined,{signal:request.signal});
  // Finish even after cancellation to exercise the late-output fence.
  if(revision==='Late') while(!existsSync(${JSON.stringify(lateGate)})) await delay(15);
  if(revision==='Engine'&&!existsSync(${JSON.stringify(engineInstalled)})) {
    throw new TexPreviewError({error:'engineMissing',engine:call.engine});
  }
  if(revision==='Package'&&!existsSync(join(dirname(request.path),'preview-fixture.sty'))) {
    throw new TexPreviewError(texFailureFromLog("./needs-package.tex:2: LaTeX Error: File 'preview-fixture.sty' not found."));
  }
  const output=join(request.directory,'compiled.pdf');
  await writeFile(output,fixturePdf('PDF '+revision+' '+number));
  return output;
});
registerQuitHandler(app,[()=>previews.dispose()]);
app.setPath('userData',${JSON.stringify(join(temp, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{
  ipcMain.handle('app:info',()=>io);
  ipcMain.handle('files:document',(_,request)=>readFileDocument(request));
  ipcMain.handle('files:defaultApp',()=>null);
  const win=new BrowserWindow({show:false,width:1100,height:760,webPreferences:{
    preload:${JSON.stringify(join(repo, 'out/preload/index.mjs'))},contextIsolation:true,sandbox:false,backgroundThrottling:false}});
  installTexPreviewWiring(win,previews);
  win.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${appPath}`)});
});
app.on('window-all-closed',()=>app.quit());
`, resolveDir: repo, loader: 'ts' },
    outfile: main, bundle: true, platform: 'node', format: 'esm', external: ['electron'], logLevel: 'silent'
  })
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Electron CDP endpoint timed out\n' + stderr)), 15_000)
    child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited ' + code + '\n' + stderr)) })
    child.stderr.on('data', chunk => {
      stderr = (stderr + chunk).slice(-32_768)
      const match = /DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/.exec(stderr)
      if (match) { clearTimeout(timer); resolve('http://' + match[1]) }
    })
  })
  browser = await chromium.connectOverCDP(endpoint)
  const context = browser.contexts()[0]
  page = context.pages()[0] ?? await context.waitForEvent('page')
  page.setDefaultTimeout(12_000)
  await page.waitForFunction(() => window.changeLocale)
  const pane = page.locator('[data-sidebar-file-preview="active"]')
  const railTabs = page.locator('[data-sidebar-tabs] [data-sidebar-tab]')
  const choose = async name => {
    await pane.locator('[data-pane-view]').click()
    await page.getByRole('menuitemradio', { name, exact: true }).click()
  }
  const open = name => page.evaluate(name => window.openFile(name), name)
  const close = name => page.evaluate(name => window.closeFile(name), name)
  const io = () => page.evaluate(() => window.pi.appInfo())
  const ready = label => pane.locator('[data-tex-preview="ready"] .textLayer').getByText(label, { exact: true }).waitFor()
  const recompile = name => pane.getByRole('button', { name, exact: true }).click()
  const railIds = () => railTabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-sidebar-tab')))
  const waitForIo = async (condition, description) => {
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      if (condition(await io())) return
      await delay(25)
    }
    assert.fail(description + ' · ' + JSON.stringify(await io()))
  }
  const waitForCall = count => waitForIo(state => state.calls.length >= count, 'Expected ' + count + ' compilation attempts')
  const save = async text => {
    await writeFile(path + '.saving', text)
    await rename(path + '.saving', path)
  }
  const centeredError = async text => {
    const notice = pane.locator('[data-tex-preview="error"]').getByRole('status')
    await notice.getByText(text, { exact: true }).waitFor()
    const center = await notice.evaluate(node => {
      const region = node.parentElement.getBoundingClientRect()
      const items = [...node.children].map(child => child.getBoundingClientRect())
      return {
        x: items[1].left + items[1].width / 2 - (region.left + region.width / 2),
        y: (items[0].top + items[1].bottom) / 2 - (region.top + region.height / 2)
      }
    })
    assert.ok(Math.abs(center.x) < 2 && Math.abs(center.y) < 2, 'notice centered within the TeX preview')
    assert.equal(await pane.locator('[data-file-pdf]').count(), 0, 'no partial PDF displayed')
  }

  await open(file)
  await pane.locator('[data-file-source]').waitFor()
  assert.equal((await io()).calls.length, 0, 'opening .tex only reads the source')
  const initialTabs = await railIds()
  assert.equal(initialTabs.length, 1)
  await choose('Preview')
  await waitForCall(1)
  await pane.getByText('Compiling TeX', { exact: true }).waitFor()
  await page.evaluate(({ cwd, path }) => {
    window.pi.openTexPreview({ cwd, path, id: 'second-viewer' })
    window.pi.setTexPreviewActive('second-viewer', true)
  }, { cwd, path })
  await page.waitForFunction(() => window.texStates.some(update => update.id === 'second-viewer' && update.preview.state === 'loading'))
  await writeFile(firstGate, '')
  await ready('PDF A 1')
  const second = await page.waitForFunction(() => window.texStates.find(update => update.id === 'second-viewer' && update.preview.state === 'ready'))
  const secondPdf = (await second.jsonValue()).preview.pdf.id
  const signature = await page.evaluate(async id => Array.from(await window.pi.texPdfRange(id, 0, 5)), secondPdf)
  assert.equal(Buffer.from(signature).toString(), '%PDF-')
  await page.evaluate(id => window.pi.releaseTexPreview(id), 'second-viewer')
  assert.equal(await page.evaluate(id => window.pi.texPdfRange(id, 0, 5).then(() => true, () => false), secondPdf), false)
  assert.deepEqual((await io()).calls, [{ file, revision: 'A', engine: 'pdflatex' }])
  assert.deepEqual(await railIds(), initialTabs, 'PDF uses the existing TeX rail tab')
  assert.equal(await page.evaluate(() => window.restoredView()), 'source')

  await choose('Source')
  await pane.locator('[data-file-source]').waitFor()
  await choose('Preview')
  await ready('PDF A 1')
  await close(file)
  await open(file)
  await pane.locator('[data-file-source]').waitFor()
  await choose('Preview')
  await ready('PDF A 1')
  assert.equal((await io()).calls.length, 1)
  console.log('PASS: source-first opening and restoration, current-file compilation, same-tab PDF, concurrent and reopened cache hits')

  await save(source('B'))
  await ready('PDF B 2')
  await recompile('Recompile')
  await ready('PDF B 3')
  await choose('Source')
  await save(source('C'))
  assert.equal((await io()).calls.length, 3)
  await choose('Preview')
  await ready('PDF C 4')
  await save(source('Late'))
  await waitForCall(5)
  await page.evaluate(() => { window.texStates.length = 0 })
  await save(source('Current'))
  await waitForIo(state => state.aborted.includes('Late'), 'Edited source should abort the superseded compiler')
  await writeFile(lateGate, '')
  await ready('PDF Current 6')
  assert.equal(await page.evaluate(() => window.texStates.filter(update => update.preview.state === 'ready').length), 1)
  console.log('PASS: atomic source edits and manual recompiles replace the cache, source view defers work, superseded output stays private')

  await open('no-engine.tex')
  await choose('Preview')
  await centeredError('LuaLaTeX was not found.')
  await writeFile(engineInstalled, '')
  await recompile('Recompile')
  await ready('PDF Engine 8')
  await open('needs-package.tex')
  await choose('Preview')
  await centeredError('Missing TeX dependency · preview-fixture.sty')
  await page.evaluate(() => window.changeLocale('zh-CN'))
  await centeredError('缺少 TeX 依赖 · preview-fixture.sty')
  await writeFile(join(cwd, 'preview-fixture.sty'), '% installed fixture\n')
  await recompile('重新编译')
  await ready('PDF Package 10')
  console.log('PASS: missing engine and package errors are centered, localized and recover through Recompile')

  const dirs = [...new Set((await io()).scratch)]
  const exited = new Promise(resolve => child.once('exit', resolve))
  await page.close()
  assert.equal(await Promise.race([exited, delay(7000)]), 0)
  await Promise.all(dirs.map(directory => assert.rejects(stat(directory), { code: 'ENOENT' })))
  console.log('PASS: app quit clears its PDF and compiler caches')
} catch (error) {
  if (page) console.error('TeX preview state:', await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser?.close().catch(() => {})
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGTERM')
    await Promise.race([exited, delay(3000)])
    if (child.exitCode === null) child.kill('SIGKILL')
  }
  await server?.close()
  await rm(temp, { recursive: true, force: true })
}
