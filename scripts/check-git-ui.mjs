/** Real pane + production preload + Git IPC against disposable repositories. */
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile, rm, rename, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'
import { chromium } from 'playwright-core'

const repo = resolve('.'), temporary = await mkdtemp(join(tmpdir(), 'pith-git-ui-'))
const project = join(temporary, 'project'), second = join(temporary, 'second')
const wideLine = 'longToken'.repeat(24)
const workingReadme = `working change ${wideLine}\n`
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(temporary, 'global-config') }, stdio: ['pipe', 'pipe', 'pipe'] }).trimEnd()
let server, child, browser, page
const errors = []
try {
  await writeFile(join(temporary, 'global-config'), '')
  for (const directory of [project, second]) {
    await mkdir(directory); git(directory, 'init', '-b', 'main'); git(directory, 'config', 'user.name', 'UI Fixture'); git(directory, 'config', 'user.email', 'ui@example.invalid'); git(directory, 'config', 'commit.gpgsign', 'false')
    await writeFile(join(directory, 'README.md'), 'original\n'); git(directory, 'add', 'README.md'); git(directory, 'commit', '-m', 'Initial UI commit')
  }
  await writeFile(join(project, 'README.md'), workingReadme); await writeFile(join(project, 'new file.txt'), `new content ${wideLine}\n`)
  const fixturePath = '/__git_workbench.html'
  const fixture = `<!doctype html><html><head><style>body{margin:0}#root{height:100vh}</style></head><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';import {SidebarPanel} from '/src/components/app/SidebarPanel.tsx';import {WorkspacePanes} from '/src/state/workspace-panes.ts';import '/src/styles.css';
import {ToastProvider} from '/src/components/app/ToastProvider.tsx';
localStorage.setItem('pi-app:locale','en');
const panes=new WorkspacePanes(),sessionKey='/fixtures/git-ui';
const {git,files}=panes.forSession(sessionKey);window.git=git;const listeners=new Set();let shell={cwd:${JSON.stringify(project)},projectless:false,subagentChild:false,scheduledTaskSession:false};
window.restoredGitWrap=()=>{panes.flush();return new WorkspacePanes().forSession(sessionKey).git.getState().wrapLines};
const store={subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},getShell:()=>shell};
window.bind=async(cwd,readonly=false)=>{await window.gitFixture.workspace(cwd,readonly);shell={...shell,cwd,subagentChild:readonly};for(const fn of listeners)fn()};
const pane={git,store,files,terminals:{},onNewTerminal:()=>{},onTerminalsEmpty:()=>{},debug:{},reviewTurnId:null,sideChat:null,sideChatDraft:'',onSideChatDraftChange:()=>{},sideChatOnCurrentSession:true,onSideChatRebind:()=>{},agentRuns:new Map(),onOpenSessionInChat:()=>{}};
function Fixture(){const {setLocale}=useI18n();window.locale=setLocale;const [active,setActive]=React.useState('git'),[hidden,setHidden]=React.useState(false);window.tab=setActive;window.hide=setHidden;return hidden?null:React.createElement('div',{id:'rail',style:{width:420,height:'100vh',display:'flex','--panel-right':'420px'}},React.createElement(SidebarPanel,{pane,open:true,width:420,resizing:true,tabs:['git'],activeTab:active,onSelectTab:setActive,onOpenTab:setActive,onCloseTab:()=>{},onCloseOtherTabs:()=>{},onCloseAllTabs:()=>{}}))}
window.root=createRoot(document.getElementById('root'));flushSync(()=>window.root.render(React.createElement(I18nProvider,null,React.createElement(ToastProvider,null,React.createElement(Fixture)))));
window.resize=width=>{const node=document.querySelector('#rail');node.style.width=width+'px';node.style.setProperty('--panel-right',width+'px')};
</script></body></html>`
  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), logLevel: 'error', cacheDir: join(temporary, 'vite'), resolve: { alias: { '@': join(repo, 'src/renderer/src') } }, plugins: [react(), tailwindcss(), { name: 'fixture', configureServer(server) { server.middlewares.use(fixturePath, async (_req, res, next) => { try { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(fixturePath, fixture)) } catch (error) { next(error) } }) } }], server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } } })
  await server.listen()
  const modules = join(temporary, 'git-ipc.mjs')
  await build({ stdin: { contents: `export {registerGitIpc} from './src/main/git/ipc';export {CheckoutCoordinator} from './src/main/rewind/coordinator';`, resolveDir: repo }, bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: modules })
  const preload = join(temporary, 'preload.mjs')
  await writeFile(preload, (await readFile(join(repo, 'out/preload/index.mjs'), 'utf8')) + `\nimport {contextBridge as fixtureBridge,ipcRenderer as fixtureIpc} from 'electron';fixtureBridge.exposeInMainWorld('gitFixture',{workspace:(cwd,readonly)=>fixtureIpc.invoke('fixture:workspace',cwd,readonly),block:(kind)=>fixtureIpc.invoke('fixture:block',kind),diffReads:()=>fixtureIpc.invoke('fixture:diff-reads'),graphReads:()=>fixtureIpc.invoke('fixture:graph-reads'),readCounts:()=>fixtureIpc.invoke('fixture:read-counts'),holdBranches:hold=>fixtureIpc.invoke('fixture:hold-branches',hold)});`)
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow,ipcMain}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.commandLine.appendSwitch('remote-debugging-port','0');process.env.GIT_CONFIG_NOSYSTEM='1';process.env.GIT_CONFIG_GLOBAL=${JSON.stringify(join(temporary, 'global-config'))};let service;app.whenReady().then(async()=>{const {registerGitIpc,CheckoutCoordinator}=await import(${JSON.stringify(modules)});const coordinator=new CheckoutCoordinator();let cwd=${JSON.stringify(project)},writable=true,release;service=registerGitIpc({checkoutCoordinator:coordinator,gitWorkspace:()=>({cwd,writable})});let diffReads=0;const readDiff=service.diff.bind(service);service.diff=request=>{diffReads++;return readDiff(request)};ipcMain.handle('fixture:diff-reads',()=>diffReads);let graphReads=0,branchGate=null,releaseBranches;const readGraph=service.graph.bind(service),readBranches=service.branches.bind(service);service.graph=request=>{graphReads++;return readGraph(request)};service.branches=async request=>{const result=await readBranches(request);if(branchGate)await branchGate;return result};ipcMain.handle('fixture:graph-reads',()=>graphReads);const readCounts={history:0,commits:0};for(const name of ['history','commitFiles','commitDetails']){const read=service[name].bind(service);service[name]=request=>{readCounts[name==='history'?'history':'commits']++;return read(request)}}ipcMain.handle('fixture:read-counts',()=>({...readCounts,diffs:diffReads}));ipcMain.handle('fixture:hold-branches',(_,hold)=>{releaseBranches?.();branchGate=hold?new Promise(resolve=>{releaseBranches=resolve}):null});ipcMain.handle('fixture:workspace',(_,next,readonly)=>{if(!${JSON.stringify([project, second])}.includes(next))throw new Error('fixture path');cwd=next;writable=!readonly});ipcMain.handle('fixture:block',(_,kind)=>{release?.();release=kind?coordinator.acquire(cwd,kind):null});const w=new BrowserWindow({width:1400,height:900,show:false,webPreferences:{preload:${JSON.stringify(preload)},sandbox:false,contextIsolation:true,backgroundThrottling:false}});await w.loadURL(${JSON.stringify(`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`)});});app.on('window-all-closed',async()=>{await service?.dispose();app.quit()});`)
  child = spawn(electron, [main], { stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(new Error(output)), 20000); child.once('exit', code => { clearTimeout(timer); reject(new Error('Electron exited '+code+' '+output)) }); child.stderr.on('data', chunk => { output += chunk; const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output); if (match) { clearTimeout(timer); resolve('http://127.0.0.1:'+match[1]) } }) })
  browser = await chromium.connectOverCDP(endpoint)
  for (let i=0;i<100&&!page;i++){page=browser.contexts()[0]?.pages().find(page=>page.url().includes(fixturePath));if(!page)await new Promise(resolve=>setTimeout(resolve,50))} assert(page)
  page.on('pageerror',error=>errors.push(error.stack ?? String(error)))
  const capture=async name=>{if(!process.env.PI_GIT_SCREENSHOT_DIR)return;await page.mouse.move(1380,20);await page.waitForTimeout(300);await mkdir(process.env.PI_GIT_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.PI_GIT_SCREENSHOT_DIR,name+'.png')})}
  const assertSplit=async(detailSelector,wide)=>{
    const master=await page.locator('.git-content > .git-master').boundingBox(),detail=await page.locator(detailSelector).boundingBox()
    assert(master&&detail)
    if(wide){assert(master.x+master.width<=detail.x+1,'details sit to the right of the original list');assert(Math.abs(master.y-detail.y)<=1,'wide columns share their top edge')}
    else{assert(master.y+master.height<=detail.y+1,'narrow panes stack details below the original list');assert(Math.abs(master.x-detail.x)<=1)}
  }
  const resizeSplit=async view=>{
    await page.evaluate(()=>{window.git.setVisible(false);window.resize(1000)});await page.waitForTimeout(80)
    const container=view==='graph'?'.git-graph-body':'.git-content',master=page.locator(`${container} > [data-git-master]`),handle=page.getByRole('separator',{name:'Resize Git list and details',exact:true})
    const masterNode=await master.elementHandle(),diffNode=await page.locator('[data-git-diff]').elementHandle()
    const selected=await page.evaluate(()=>window.git.getState().selection),draftBefore=await page.evaluate(()=>window.git.getState().draft),reads=await page.evaluate(()=>window.gitFixture.readCounts()),graphReads=await page.evaluate(()=>window.gitFixture.graphReads())
    const width=async()=> (await master.boundingBox()).width
    const dragBy=async delta=>{const box=await handle.boundingBox();assert(box);await page.mouse.move(box.x+box.width/2,box.y+Math.min(box.height/2,80));await page.mouse.down();await page.mouse.move(box.x+box.width/2+delta,box.y+Math.min(box.height/2,80),{steps:3})}
    assert.equal(await handle.getAttribute('aria-orientation'),'vertical');const before=await width(),oldPreference=await page.evaluate(view=>window.git.getState().splitWidths[view],view)
    await dragBy(88);assert(Math.abs(await width()-before-88)<2,'pointer dragging moves the divider')
    assert.equal(await page.evaluate(view=>window.git.getState().splitWidths[view],view),oldPreference,'drag frames do not publish GitStore updates')
    await page.mouse.up();await page.waitForFunction(view=>window.git.getState().splitWidths[view]!==undefined,view)
    assert(Math.abs((await page.evaluate(view=>window.git.getState().splitWidths[view],view))-await width())<2)
    await handle.focus();const beforeKey=await width();await handle.press('ArrowLeft');assert(Math.abs(await width()-beforeKey+10)<2)
    await handle.press('Shift+ArrowRight');assert(Math.abs(await width()-beforeKey-30)<2,'Shift uses the larger keyboard step')
    await dragBy(-1500);await page.mouse.up();assert(Math.abs(await width()-Number(await handle.getAttribute('aria-valuemin')))<2,'the source list retains its minimum width')
    await dragBy(1500);await page.mouse.up();assert(Math.abs(await width()-Number(await handle.getAttribute('aria-valuemax')))<2,'the inspector retains its minimum width')
    await dragBy(-40);await page.mouse.up();const preferred=await page.evaluate(view=>window.git.getState().splitWidths[view],view)
    await page.evaluate(()=>window.resize(780));await page.waitForTimeout(80);assert(await width()<preferred,'a smaller wide pane fits the preference')
    assert.equal(await page.evaluate(view=>window.git.getState().splitWidths[view],view),preferred,'fitting does not overwrite the preferred width')
    await page.evaluate(()=>window.resize(420));await page.waitForTimeout(80);assert.equal(await handle.isVisible(),false,'narrow panes have no vertical drag handle')
    await page.evaluate(()=>window.resize(1000));await page.waitForTimeout(80);assert(Math.abs(await width()-preferred)<2,'widening restores the preferred split')
    assert.equal(await masterNode.evaluate((node,selector)=>node===document.querySelector(selector),`${container} > [data-git-master]`),true)
    assert.equal(await diffNode.evaluate(node=>node===document.querySelector('[data-git-diff]')),true)
    assert.deepEqual(await page.evaluate(()=>window.git.getState().selection),selected);assert.equal(await page.evaluate(()=>window.git.getState().draft),draftBefore)
    assert.deepEqual(await page.evaluate(()=>window.gitFixture.readCounts()),reads);assert.equal(await page.evaluate(()=>window.gitFixture.graphReads()),graphReads,'resizing never reads Git data')
    await capture(`git-${view}-resized`);await page.evaluate(()=>window.resize(420));return preferred
  }
  await page.waitForSelector('[data-git-path="README.md"]')
  assert.equal(await page.locator('[data-git-pane]').getAttribute('data-git-root'), await import('node:fs/promises').then(fs=>fs.realpath(project)))
  const headerText=await page.locator('[data-git-toolbar]').innerText()
  assert.equal(headerText.includes(project),false,'the single header row no longer repeats the repository path')
  const counts=async selector=>{const node=page.locator(selector);return [Number(await node.getAttribute('data-git-added')),Number(await node.getAttribute('data-git-removed'))]}
  assert.deepEqual(await counts('[data-git-summary] [data-git-file-stats]'),[2,1])
  assert.deepEqual(await counts('[data-git-path="README.md"] [data-git-file-stats]'),[1,1])
  assert.deepEqual(await counts('[data-git-path="new file.txt"] [data-git-file-stats]'),[1,0])
  const countGap = await page.locator('[data-git-path="README.md"] [data-git-file-stats]').evaluate(stats => {
    const label = document.createRange()
    label.selectNodeContents(stats.previousElementSibling)
    return stats.getBoundingClientRect().left - label.getBoundingClientRect().right
  })
  assert.ok(countGap>=0 && countGap<=10,'file line counts sit directly after the path')
  if(process.env.PI_GIT_SCREENSHOT_DIR){await page.evaluate(()=>window.locale('zh-CN'));await capture('git-changes-zh-CN');await page.evaluate(()=>window.locale('en'))}
  const statusColor = async code => page.locator(`[data-git-status="${code}"]`).first().evaluate(node=>getComputedStyle(node).color)
  const modifiedColor = await statusColor('M'), addedColor = await statusColor('?'); assert.notEqual(modifiedColor, addedColor)
  const switchBranch=page.locator('[data-git-toolbar]').getByRole('button',{name:'Switch branch',exact:true})
  const viewButton=page.locator('[data-git-toolbar] [data-pane-view]')
  const chooseView=async name=>{
    await viewButton.click()
    await page.getByRole('menuitemradio',{name,exact:true}).click()
    assert.equal(await viewButton.textContent(),name)
  }
  const headerOrder=()=>page.locator('[data-git-toolbar] button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')??node.textContent.trim()))
  const headerRows=()=>page.locator('[data-git-toolbar]').evaluate(node=>new Set(Array.from(node.querySelectorAll('button'),button=>{const box=button.getBoundingClientRect();return Math.round(box.top+box.height/2)})).size)
  assert.deepEqual(await headerOrder(),['Switch branch','Changes','Fetch remotes','Pull (fast-forward only)','Push','Refresh Git'],'one header row reads branch context, the current view, remote sync and reload in order')
  await page.evaluate(()=>window.resize(1000));await page.waitForTimeout(80)
  assert.equal(await headerRows(),1,'a docked pane keeps branch context, views and repo actions on a single header row')
  assert.equal(await page.locator('[data-git-upstream]').innerText(),'No upstream','an unconfigured upstream must not imply synchronized zero counts')
  await page.evaluate(()=>window.resize(420));await page.waitForTimeout(80)
  assert.equal(await headerRows(),1,'a narrow pane truncates the branch label instead of wrapping a header group')
  assert.equal(await page.locator('[data-git-upstream]').isVisible(),false,'the widest optional hint steps aside before anything wraps')
  assert.equal(await page.locator('[data-git-toolbar] [data-git-summary] [aria-label="2 changed files"]').count(),1)
  const fill = () => viewButton.evaluate(async button => {
    const color = () => getComputedStyle(button).backgroundColor
    color()
    await Promise.all(button.getAnimations().map(animation=>animation.finished))
    return color()
  })
  for (const dark of [true, false]) {
    await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark)
    await page.mouse.move(0,0)
    const resting=await fill()
    await viewButton.hover()
    const hover=await fill()
    assert.notEqual(hover,resting)
    await page.mouse.down()
    assert.equal(await fill(),hover,'holding the view picker keeps the hover fill')
    await page.mouse.up()
    const modes=page.getByRole('menuitemradio')
    await modes.first().waitFor()
    assert.deepEqual(await modes.allTextContents(),['Changes','History','Graph'])
    assert.deepEqual(await modes.evaluateAll(nodes=>nodes.map(n=>n.ariaChecked)),['true','false','false'])
    await page.mouse.move(0,0)
    assert.equal(await fill(),hover,'the open picker retains the same fill')
    await capture('git-views-'+(dark?'dark':'light'))
    await modes.first().press('Escape')
    assert.equal(await viewButton.evaluate(node=>node===document.activeElement),true)
    assert.equal(await fill(),resting)
  }
  for (const width of [260,300,420,1000]) {
    await page.evaluate(width=>window.resize(width),width)
    await page.waitForTimeout(80)
    assert.equal(await headerRows(),1)
    assert(await page.locator('[data-git-toolbar]').evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.querySelector('[data-git-summary]').scrollWidth<=node.querySelector('[data-git-summary]').clientWidth+1))
    assert(await switchBranch.evaluate(button=>{
      const arrow=button.querySelector('svg:last-child')
      return button.querySelector('span').clientWidth>0 && button.getBoundingClientRect().right-arrow.getBoundingClientRect().right<=parseFloat(getComputedStyle(button).paddingRight)+1
    }),'the hover fill ends at the disclosure arrow plus the button padding')
    if(width===260){
      await page.locator('[data-git-toolbar] [data-pane-more]').click()
      await page.getByRole('menuitem',{name:'Refresh Git'}).click()
    }
    await capture('git-toolbar-'+width)
  }
  await page.evaluate(()=>window.resize(420))
  const branchPicker=page.getByRole('combobox',{name:'Search branches…'})
  const branchFrame=()=>switchBranch.evaluate(button=>{
    const style=getComputedStyle(button)
    return [style.backgroundColor,style.borderTopColor]
  })
  await page.mouse.move(0,0)
  const transparent='rgba(0, 0, 0, 0)'
  await expectBranchFrame(false)
  await switchBranch.hover()
  await expectBranchFrame(true)
  async function expectBranchFrame(hovered){
    await switchBranch.evaluate(button=>Promise.all(button.getAnimations().filter(animation=>animation instanceof CSSTransition).map(animation=>animation.finished)))
    const [background,border]=await branchFrame()
    assert.equal(border,transparent,'branch trigger has no visible border')
    assert.equal(background!==transparent,hovered,'branch trigger shows its background only on hover')
  }
  const selectMainWithKeyboard=async()=>{
    await branchPicker.fill('mai')
    await page.waitForFunction(()=>{const input=document.querySelector('[data-git-branches] [role="combobox"]'),id=input?.getAttribute('aria-activedescendant'),option=id&&document.getElementById(id);return option&&!option.disabled&&option.textContent.trim()==='main'})
    await branchPicker.press('Enter')
    await page.waitForFunction(()=>window.git.getState().repository.branch==='main'&&!window.git.getState().busy)
  }
  await switchBranch.click();await page.waitForSelector('[data-git-branches]')
  await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='combobox')
  assert.equal(await page.getByRole('option',{name:'main Current',exact:true}).isDisabled(),true)
  assert.equal(await page.locator('[data-git-confirm]').count(),0,'branch selection opens directly without a confirmation modal')
  await branchPicker.evaluate(input=>{
    const picker=input.closest('[data-git-branches]')
    const option=picker.querySelector('[data-combobox-item]'),create=picker.querySelector('[role="group"] button')
    const edges=node=>{const rect=node.getBoundingClientRect();return [rect.left,rect.right]}
    return {search:edges(input.parentElement),option:edges(option),create:edges(create),heights:[option.offsetHeight,create.offsetHeight]}
  }).then(({search,option,create,heights})=>{
    assert.deepEqual(search,option,'branch search aligns with the option edges')
    assert.deepEqual(create,option,'create branch aligns with the option edges')
    assert.equal(heights[0],heights[1],'create branch matches the option height')
  })
  const branchPanel=page.locator('[role="dialog"]:has([data-git-branches])')
  const anchor=await switchBranch.boundingBox(),popup=await branchPanel.boundingBox()
  for (const width of [420,780,420]) {
    await page.evaluate(width=>window.resize(width),width)
    await page.waitForFunction(()=>{
      const panel=document.querySelector('[data-git-branches]').closest('[role="dialog"]')
      const trigger=document.getElementById(panel.getAttribute('aria-labelledby')).getBoundingClientRect(),box=panel.getBoundingClientRect()
      return Math.abs(trigger.left-box.left)<1 && box.width>=trigger.width-1 && box.right<=innerWidth
    })
  }
  assert(popup.y>=anchor.y+anchor.height && popup.y-anchor.y<80,'branch dropdown is anchored to the toolbar')
  await capture('git-switch-current');await branchPicker.press('Escape');await page.waitForSelector('[data-git-branches]',{state:'hidden'})
  assert.equal(await switchBranch.evaluate(button=>button===document.activeElement),true,'branch dropdown restores focus')
  // Deleting from the index and recreating a path creates two layers of one file.
  git(project,'rm','--cached','README.md');await page.evaluate(()=>window.git.refresh())
  assert.equal(await page.locator('[data-git-path="README.md"]').count(),2)
  assert.equal(await page.locator('[data-git-summary] [aria-label="2 changed files"]').count(),1)
  assert.deepEqual(await counts('[data-git-path="README.md"][data-git-area="staged"] [data-git-file-stats]'),[0,1])
  assert.deepEqual(await counts('[data-git-path="README.md"][data-git-area="untracked"] [data-git-file-stats]'),[1,0])
  const deletedColor = await statusColor('D'); assert.notEqual(deletedColor, modifiedColor); assert.notEqual(deletedColor, addedColor)
  git(project,'restore','--staged','--','README.md');await page.evaluate(()=>window.git.refresh())
  await page.locator('[data-git-path="README.md"]').click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('working change'))
  const gitDiff = page.locator('[data-git-diff]')
  const wrapButton = gitDiff.getByRole('button', { name: 'Wrap lines', exact: true })
  const hunkBodies = gitDiff.locator('[data-slot="file-diff-viewport"]')
  const assertWrap = async (wrap, bodies = hunkBodies) => {
    assert.equal(await wrapButton.getAttribute('aria-pressed'), String(wrap))
    const overflow = await bodies.evaluateAll(nodes => nodes.map(node => node.scrollWidth > node.clientWidth + 1))
    assert.ok(overflow.length > 0 && overflow.every(value => value === !wrap), 'the Git diff fits the pane when wrapped and scrolls sideways otherwise')
  }
  await assertWrap(true)
  await wrapButton.press('Space')
  await assertWrap(false)
  await gitDiff.locator('[data-diff-hunk]').getByText('@@ -1 +1 @@', { exact: true }).waitFor()
  const wrapBody = await hunkBodies.elementHandle()
  const unwrappedHeight = await wrapBody.evaluate(node => node.scrollHeight)
  const wrapReads = await page.evaluate(() => window.gitFixture.diffReads())
  await wrapButton.press('Space')
  await assertWrap(true)
  assert.ok(await wrapBody.evaluate((node, height) => node.isConnected && node.scrollHeight > height, unwrappedHeight), 'wrapping expands the existing hunk rows')
  assert.equal(await page.evaluate(() => window.gitFixture.diffReads()), wrapReads, 'wrapping does not reread the diff')
  const layoutButton = gitDiff.getByRole('button', { name: 'Side-by-side diff', exact: true })
  await layoutButton.press('Space')
  await gitDiff.locator('[data-diff-side="before"] [data-diff-change="removed"]').getByText('original').waitFor()
  await gitDiff.locator('[data-diff-side="after"] [data-diff-change="added"]').getByText(/working change/).waitFor()
  assert.equal(await layoutButton.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => window.gitFixture.diffReads()), wrapReads, 'the Git layout toggle does not reread the selected diff')
  await layoutButton.press('Space')
  await assertWrap(true)
  assert.equal(await page.evaluate(() => window.restoredGitWrap()), true, 'Git wrap is restored from the saved conversation layout')
  const draft=page.getByRole('textbox',{name:'Commit message'}), commitMessage='UI commit draft\n\nDetailed commit body';await draft.fill(commitMessage)
  const commitButton=page.locator('[data-git-composer] .app-input-field button')
  assert.equal(await commitButton.innerText(),'Commit 0 files')
  assert(await commitButton.isDisabled(),'a message alone cannot commit without staged files')
  assert(await commitButton.evaluate(button=>{
    const field=button.closest('.app-input-field'), area=field.querySelector('textarea').getBoundingClientRect(), rect=button.getBoundingClientRect()
    return rect.top>=area.bottom && field.getBoundingClientRect().right-rect.right<=10
  }),'commit sits inside the field at the right, below the editable rows')
  // The commit box reads at the panel's shared size, like the change rows above it.
  const fontSizes=await page.evaluate(()=>({input:getComputedStyle(document.querySelector('[data-git-composer] textarea')).fontSize,row:getComputedStyle(document.querySelector('[data-git-path="README.md"]')).fontSize}))
  assert.equal(fontSizes.input, fontSizes.row, 'the commit message uses the panel text size: ' + JSON.stringify(fontSizes))
  // The commit box grows with its content and stops at six lines, where it
  // scrolls instead of pushing the change list up.
  const boxMetrics=async()=>page.evaluate(()=>{const area=document.querySelector('[data-git-composer] textarea'),style=getComputedStyle(area);return{height:Math.round(area.getBoundingClientRect().height),line:Number.parseFloat(style.lineHeight),overflow:style.overflowY,scrolls:area.scrollHeight>area.clientHeight+1}})
  await draft.fill('one\ntwo')
  const twoLineBox=await boxMetrics()
  assert.equal(twoLineBox.scrolls,false,'two lines fit without scrolling')
  await draft.fill('one\ntwo\nthree\nfour\nfive')
  const fiveLineBox=await boxMetrics()
  assert.ok(fiveLineBox.height>twoLineBox.height+fiveLineBox.line*2,'the commit box grows with its lines: '+JSON.stringify({twoLineBox,fiveLineBox}))
  assert.equal(fiveLineBox.scrolls,false,'five lines still fit')
  await draft.fill(Array.from({length:9},(_,index)=>`line ${index+1}`).join('\n'))
  const nineLineBox=await boxMetrics()
  assert.ok(Math.abs(nineLineBox.height-nineLineBox.line*6)<=1,'the commit box stops at six lines: '+JSON.stringify(nineLineBox))
  assert.equal(nineLineBox.overflow,'auto','and scrolls past that ceiling')
  assert.equal(nineLineBox.scrolls,true,'the overflow is scrollable, not clipped')
  await capture('git-commit-box')
  await draft.fill(commitMessage)
  const changesSplit=await resizeSplit('changes')
  // Container width does not change selected path/draft or trigger a new diff read.
  const selection=await page.evaluate(()=>window.git.getState().selection),initialDiffReads=await page.evaluate(()=>window.gitFixture.diffReads()),changesCanvas=await page.locator('[data-git-diff]').elementHandle(),composerNode=await draft.elementHandle()
  for(const width of [300,780,1000,420]){
    await page.evaluate(width=>window.resize(width),width);await page.waitForTimeout(80)
    assert.deepEqual(await page.evaluate(()=>window.git.getState().selection),selection);assert.equal(await draft.inputValue(),commitMessage)
    assert.equal(await changesCanvas.evaluate(node=>node===document.querySelector('[data-git-diff]')),true);assert.equal(await composerNode.evaluate(node=>node===document.querySelector('[data-git-composer] textarea')),true)
    await assertSplit('.git-content > [data-git-diff]',width>=768)
    const composer=await page.locator('[data-git-composer]').boundingBox(),diff=await page.locator('[data-git-diff]').boundingBox()
    if(width>=768){assert(composer.x+composer.width<=diff.x+1);assert(diff.y+diff.height>=composer.y+composer.height-1,'wide diff uses the height beside the composer')}
    else assert(diff.y+diff.height<=composer.y+1,'the compact composer stays at the bottom in narrow panes')
    await capture('git-diff-'+width)
  }
  assert.equal(await page.evaluate(()=>window.gitFixture.diffReads()),initialDiffReads,'width changes do not re-read the diff')
  await page.locator('[data-git-path="new file.txt"]').click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('new content'))
  await assertWrap(true)
  const coldDiffReads=await page.evaluate(()=>window.gitFixture.diffReads())
  await page.locator('[data-git-path="README.md"]').click();assert.equal(await page.evaluate(()=>window.git.getState().diffLoading),false)
  assert.equal(await page.evaluate(()=>window.gitFixture.diffReads()),coldDiffReads,'revisiting a file at the same revision uses cached bytes')
  await page.getByRole('button',{name:'Stage README.md',exact:true}).click()
  await page.waitForFunction(()=>window.git.getState().repository.files.find(file=>file.path==='README.md')?.index==='M'&&!window.git.getState().busy)
  assert.equal(git(project,'show',':README.md'),workingReadme.trimEnd());assert.deepEqual(await counts('[data-git-path="README.md"][data-git-area="staged"] [data-git-file-stats]'),[1,1]);assert.deepEqual(await counts('[data-git-summary] [data-git-file-stats]'),[2,1])
  await page.waitForFunction(() => window.git.getState().selection?.area === 'staged' && !!document.querySelector('[data-git-diff] [data-slot="file-diff-viewport"]'))
  await assertWrap(true)
  assert.equal(await commitButton.innerText(),'Commit 1 file')
  await draft.fill('   ');assert(await commitButton.isDisabled(),'whitespace does not enable commit')
  await draft.fill(commitMessage);assert(await commitButton.isEnabled())
  await page.getByRole('button',{name:'Unstage README.md',exact:true}).click()
  await page.waitForFunction(()=>window.git.getState().repository.files.find(file=>file.path==='README.md')?.index==='.'&&!window.git.getState().busy)
  assert.equal(await commitButton.innerText(),'Commit 0 files')
  assert.equal(git(project,'diff','--cached'),'')
  await page.getByRole('button',{name:'Discard working changes in README.md',exact:true}).click()
  await page.waitForSelector('[role="dialog"]')
  await page.waitForFunction(()=>document.activeElement?.textContent.trim()==='Cancel')
  assert.equal(await page.evaluate(()=>document.activeElement?.textContent.trim()),'Cancel','discard defaults to Cancel')
  await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.waitForSelector('[role="dialog"]',{state:'hidden'});assert.equal(await readFile(join(project,'README.md'),'utf8'),workingReadme)
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Discard working changes in README.md','Cancel restores the originating control')
  await page.getByRole('button',{name:'Discard working changes in README.md',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click()
  await page.waitForFunction(()=>!window.git.getState().repository.files.some(file=>file.path==='README.md')&&!window.git.getState().busy)
  assert.equal(await readFile(join(project,'README.md'),'utf8'),'original\n')
  await page.getByRole('button',{name:'Stage new file.txt',exact:true}).click();await page.waitForFunction(()=>window.git.getState().repository.files.find(file=>file.path==='new file.txt')?.index==='A'&&!window.git.getState().busy)
  assert.equal(await statusColor('A'), addedColor, 'added and untracked entries share green')
  await page.getByRole('button',{name:'Commit 1 file',exact:true}).click();await page.waitForFunction(()=>window.git.getState().repository.files.length===0&&!window.git.getState().busy)
  assert.equal(git(project,'log','-1','--format=%s'),'UI commit draft');assert.equal(git(project,'log','-1','--format=%b'),'Detailed commit body');assert.equal(await page.evaluate(()=>window.git.getState().draft),'')
  const clean = page.getByText('Working tree is clean.', { exact: true })
  await clean.waitFor()
  assert.equal(await page.locator('[data-git-composer]').count(), 0, 'a clean tree has no commit box or divider')
  assert.equal(await draft.count(), 0)
  for (const width of [300, 1000, 420]) {
    await page.evaluate(width => window.resize(width), width)
    const area = await page.locator('.git-content').boundingBox(), text = await clean.boundingBox()
    assert(Math.abs(text.x + text.width / 2 - area.x - area.width / 2) < 1 &&
      Math.abs(text.y + text.height / 2 - area.y - area.height / 2) < 1, `clean message centered at ${width}px`)
  }
  await chooseView('History');await page.waitForFunction(()=>!window.git.getState().historyLoading)
  const listSelector='[data-git-history][data-mode="list"]',historyList=await page.locator(listSelector).elementHandle(),historyHead=git(project,'rev-parse','HEAD'),historyRoot=git(project,'rev-parse','HEAD^')
  const historyRows=await page.locator(`${listSelector} [data-git-commit]`).count()
  await page.evaluate(()=>window.resize(1000));await page.locator(`[data-git-commit="${historyHead}"]`).click();await page.waitForFunction(()=>!window.git.getState().commitFilesLoading)
  assert.equal(await page.locator(`${listSelector} [data-git-commit]`).count(),historyRows,'opening a commit preserves the history list')
  assert.equal(await historyList.evaluate(node=>node===document.querySelector('[data-git-history][data-mode="list"]')),true)
  assert.equal(await page.locator(`[data-git-commit="${historyHead}"]`).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[data-git-diff]').count(),0)
  assert.deepEqual(await counts('[data-git-commit-file="new file.txt"] [data-git-file-stats]'),[1,0])
  await assertSplit('.git-content > [data-git-commit-details]',true)
  await page.getByRole('button',{name:'View changes in new file.txt',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('new content'))
  await assertWrap(true)
  await capture('git-history-wide')
  // A different commit changes only the inspector, without returning through another screen.
  await page.locator(`[data-git-commit="${historyRoot}"]`).click();await page.getByRole('button',{name:'View changes in README.md',exact:true}).waitFor()
  assert.equal(await page.locator('[data-git-diff]').count(),0);assert.equal(await page.locator(`[data-git-commit="${historyRoot}"]`).getAttribute('aria-pressed'),'true')
  await page.getByRole('button',{name:'View changes in README.md',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('original'))
  await page.getByRole('button',{name:'Close diff',exact:true}).click();assert.equal(await page.locator('[data-git-commit-details]').count(),1)
  const beforeClose=await page.evaluate(()=>window.gitFixture.readCounts());await page.getByRole('button',{name:'Close commit details',exact:true}).click()
  assert.equal(await page.locator('[data-git-commit-details]').count(),0);assert.equal(await page.locator(`${listSelector} [data-git-commit]`).count(),historyRows)
  assert.equal(await historyList.evaluate(node=>node===document.querySelector('[data-git-history][data-mode="list"]')),true);assert.deepEqual(await page.evaluate(()=>window.gitFixture.readCounts()),beforeClose,'closing details does not reread history')
  await page.locator(`[data-git-commit="${historyHead}"]`).click();await page.getByRole('button',{name:'View changes in new file.txt',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('new content'))
  const historySplit=await resizeSplit('history');assert.equal(await page.evaluate(()=>window.git.getState().splitWidths.changes),changesSplit,'each view keeps its own split preference')
  const inspector=await page.locator('[data-git-commit-details]').elementHandle(),historyDiff=await page.locator('[data-git-diff]').elementHandle(),historyReadCounts=await page.evaluate(()=>window.gitFixture.readCounts()),historySelection=await page.evaluate(()=>window.git.getState().selection)
  for(const width of [300,780,1000,420]){await page.evaluate(width=>window.resize(width),width);await page.waitForTimeout(80);await assertSplit('.git-content > [data-git-commit-details]',width>=768);assert.equal(await historyList.evaluate(node=>node===document.querySelector('[data-git-history][data-mode="list"]')),true);assert.equal(await inspector.evaluate(node=>node===document.querySelector('[data-git-commit-details]')),true);assert.equal(await historyDiff.evaluate(node=>node===document.querySelector('[data-git-diff]')),true);assert.deepEqual(await page.evaluate(()=>window.git.getState().selection),historySelection);await capture('git-history-'+width)}
  assert.deepEqual(await page.evaluate(()=>window.gitFixture.readCounts()),historyReadCounts,'history width changes preserve requests and selected diffs')
  await page.evaluate(()=>window.hide(true));await page.waitForSelector('[data-git-pane]',{state:'hidden'});await page.evaluate(()=>window.hide(false));await page.waitForSelector('[data-git-history]');assert.equal(await viewButton.textContent(),'History');await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('new content'))
  await assertWrap(true)
  await capture('git-history')
  assert.equal(await page.evaluate(()=>window.git.getState().splitWidths.history),historySplit,'pane remounts preserve the history split')
  // Multi-file rename patches and mode-only metadata never become bogus hunk rows.
  await chooseView('Changes');await rename(join(project,'new file.txt'),join(project,'renamed file.txt'));git(project,'add','-A');await page.evaluate(()=>window.git.refresh())
  await page.locator('[data-git-path="renamed file.txt"]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-git-diff] [data-review-diff]').length===2)
  assert.equal(await page.locator('[data-git-diff] [data-review-diff]').allTextContents().then(text=>text.every(text=>text.includes('new content')&&!text.includes('diff --git'))),true)
  await assertWrap(true)
  await wrapButton.click();await assertWrap(false)
  await wrapButton.click();await assertWrap(true)
  await capture('git-rename');git(project,'mv','renamed file.txt','new file.txt')
  if(process.platform!=='win32'){
    await chmod(join(project,'new file.txt'),0o755);await page.evaluate(()=>window.git.refresh());await page.locator('[data-git-path="new file.txt"]').click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('new mode 100755'))
    assert.equal(await page.locator('[data-git-diff] [data-review-diff]').count(),0)
    await page.evaluate(() => window.resize(260))
    const metadata = gitDiff.locator('pre')
    await assertWrap(true, metadata)
    await wrapButton.click();await assertWrap(false, metadata)
    await wrapButton.click();await assertWrap(true, metadata)
    await page.evaluate(() => window.resize(420))
    await chmod(join(project,'new file.txt'),0o644)
  }
  await page.evaluate(()=>window.git.refresh());await page.waitForFunction(()=>window.git.getState().repository.files.length===0)
  // Upstream counts describe the last fetched tracking ref, not an unknown zero.
  git(project,'remote','add','origin',second);git(project,'update-ref','refs/remotes/origin/main',git(project,'rev-parse','HEAD'));git(project,'config','branch.main.remote','origin');git(project,'config','branch.main.merge','refs/heads/main');await page.evaluate(()=>window.git.refresh())
  assert.match(await page.locator('[data-git-upstream]').getAttribute('aria-label'),/origin\/main: 0 commits ahead, 0 commits behind/)
  // A main-owned lease disables real write controls and clears after release.
  await page.evaluate(async()=>{await window.gitFixture.block('process');await window.git.refresh()})
  assert.equal(await switchBranch.isDisabled(),true)
  assert.equal(await page.getByRole('button',{name:'Fetch remotes',exact:true}).isDisabled(),true,'a write lease disables the remote actions')
  assert.equal(await page.getByText('Git writes are paused while this repository has active work or a checkout operation.',{exact:true}).count(),0,'a blocked repository explains itself through disabled controls, not an info strip')
  assert.equal(await page.locator('[data-git-pane] [role="status"]').filter({hasText:'Git writes are paused'}).count(),0)
  await page.evaluate(async()=>{await window.gitFixture.block(null);await window.git.refresh()})
  await switchBranch.click();await page.getByRole('button',{name:'Create branch',exact:true}).click();await page.waitForSelector('[data-git-create-branch]');assert.equal(await page.locator('[role="dialog"][aria-modal="true"]').count(),0)
  const branchName = page.getByRole('textbox',{name:'Branch name'});assert.equal(await branchName.evaluate(input=>input===document.activeElement),true)
  await branchName.fill('cancel-me');await branchName.press('Escape');await page.waitForSelector('[data-git-create-branch]',{state:'hidden'});assert.equal(await branchPicker.evaluate(input=>input===document.activeElement),true)
  await page.getByRole('button',{name:'Create branch',exact:true}).click();await branchName.fill('bad name');await branchName.press('Enter');await page.waitForFunction(()=>!!window.git.getState().actionError&&!window.git.getState().busy)
  assert.equal(await branchName.inputValue(),'bad name','a rejected creation keeps its input');assert.equal(git(project,'branch','--show-current'),'main')
  await branchName.fill('ui-feature');await capture('git-create-branch');await branchName.press('Enter');await page.waitForFunction(()=>window.git.getState().repository.branch==='ui-feature'&&!window.git.getState().busy)
  assert.equal(git(project,'branch','--show-current'),'ui-feature')
  // Search, Escape and outside dismissal do not switch; choosing a row switches immediately.
  await page.evaluate(async()=>{await window.git.loadBranches();await window.gitFixture.holdBranches(true)})
  await switchBranch.click();await page.waitForFunction(()=>window.git.getState().branchesLoading)
  assert.equal(await page.getByRole('option',{name:'main',exact:true}).count(),1,'cached branches appear without awaiting Git')
  assert.equal(await page.getByRole('option',{name:'ui-feature Current',exact:true}).isDisabled(),true)
  assert(!await page.locator('[data-git-branches]').innerText().then(text=>text.includes('Loading')))
  await page.evaluate(()=>window.gitFixture.holdBranches(false));await page.waitForFunction(()=>!window.git.getState().branchesLoading)
  await branchPicker.fill('no-such-branch')
  await page.getByText('No matching branches.',{exact:true}).waitFor();assert.equal(git(project,'branch','--show-current'),'ui-feature')
  await branchPicker.fill('mai')
  await page.evaluate(async()=>{await window.git.refresh();await window.git.loadBranches();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})
  assert.equal(await branchPicker.inputValue(),'mai');assert.equal(await branchPicker.getAttribute('aria-expanded'),'true')
  assert.equal(await branchPicker.evaluate(input=>input===document.activeElement),true,'repository refresh preserves dropdown search focus')
  await capture('git-switch-branch');await branchPicker.press('Escape');await page.waitForSelector('[data-git-branches]',{state:'hidden'})
  assert.equal(git(project,'branch','--show-current'),'ui-feature')
  await switchBranch.click();await branchPicker.fill('mai');await clean.click();await page.waitForSelector('[data-git-branches]',{state:'hidden'})
  assert.equal(git(project,'branch','--show-current'),'ui-feature')
  const gitPane = page.locator('[data-git-pane]')
  const toastRegion = page.locator('.app-toast-region')
  const dirtyFile = join(project, 'dirty-switch.txt')
  const dirtyMessage = 'Commit or stash working changes in a terminal before switching branches or pulling.'
  await writeFile(dirtyFile, 'Unsaved branch work\n')
  await page.evaluate(() => window.git.refresh())
  await switchBranch.click()
  await page.locator('[data-git-summary]').evaluate(summary => {
    const pane = summary.closest('[data-git-pane]')
    const trigger = pane.querySelector('[aria-label="Switch branch"]')
    const top = summary.getBoundingClientRect().top
    const text = summary.textContent
    let stable = true
    const observer = new MutationObserver(() => {
      stable &&= summary.isConnected && summary.getBoundingClientRect().top === top && summary.textContent === text && !trigger.disabled
    })
    observer.observe(pane, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled'] })
    window.sawStableGitSummary = () => { observer.disconnect(); return stable }
  })
  await page.getByRole('option', { name: 'main', exact: true }).click()
  const dirtyToast = toastRegion.getByText(dirtyMessage, { exact: true })
  await dirtyToast.waitFor()
  assert.equal(await page.evaluate(() => window.sawStableGitSummary()), true, 'a rejected switch keeps the changes summary in place and leaves the branch control enabled throughout')
  assert.equal(await gitPane.getByText(dirtyMessage, { exact: true }).count(), 0)
  assert.equal(git(project, 'branch', '--show-current'), 'ui-feature')
  assert.equal(await readFile(dirtyFile, 'utf8'), 'Unsaved branch work\n')
  await capture('git-switch-dirty')
  await toastRegion.getByRole('button', { name: 'Dismiss toast' }).click()
  await dirtyToast.waitFor({ state: 'hidden' })
  await rm(dirtyFile)
  await page.evaluate(() => window.git.refresh())
  await switchBranch.click();await selectMainWithKeyboard()
  assert.equal(git(project,'branch','--show-current'),'main')
  const completedMessage = 'Git operation completed.'
  await toastRegion.getByText(completedMessage, { exact: true }).waitFor()
  assert.equal(await gitPane.getByText(completedMessage, { exact: true }).count(), 0)
  // The branch chip follows its label: the full name survives while the row has
  // room and only ellipsizes once the pinned-narrow pane cannot hold it.
  const longBranch='feature/responsive-header-labels-that-outgrow-a-pinned-narrow-pane'
  git(project,'branch',longBranch)
  await switchBranch.click();await branchPicker.fill('responsive')
  await page.waitForFunction(branch=>{const input=document.querySelector('[data-git-branches] [role="combobox"]'),id=input?.getAttribute('aria-activedescendant'),option=id&&document.getElementById(id);return option&&!option.disabled&&option.textContent.trim()===branch},longBranch)
  await branchPicker.press('Enter')
  await page.waitForFunction(branch=>window.git.getState().repository.branch===branch&&!window.git.getState().busy,longBranch)
  const branchLabel=switchBranch.locator('span').first()
  await page.evaluate(()=>window.resize(1000));await page.waitForTimeout(80)
  const wideLabel=await branchLabel.evaluate(node=>({truncated:node.scrollWidth>node.clientWidth+1,width:node.getBoundingClientRect().width}))
  assert.equal(wideLabel.truncated,false,'a docked pane shows the whole branch label')
  assert(wideLabel.width>160,'the branch label is not clamped to a fixed narrow cap')
  await page.evaluate(()=>window.resize(300));await page.waitForTimeout(80)
  assert.equal(await branchLabel.evaluate(node=>node.scrollWidth>node.clientWidth+1),true,'a label wider than the pinned pane ellipsizes instead of overflowing')
  assert(await page.locator('[data-git-toolbar]').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'the header fits inside a 300px pane')
  await page.evaluate(()=>window.resize(420));await page.waitForTimeout(80)
  await switchBranch.click();await selectMainWithKeyboard();git(project,'branch','-D',longBranch)
  await switchBranch.click();await page.getByRole('option',{name:'ui-feature',exact:true}).click();await page.waitForFunction(()=>window.git.getState().repository.branch==='ui-feature'&&!window.git.getState().busy)
  assert.equal(git(project,'branch','--show-current'),'ui-feature','pointer selection switches directly too')
  await switchBranch.click();await selectMainWithKeyboard()
  // A read-only child view cannot write, even if it shares the same cwd.
  await page.evaluate(cwd=>window.bind(cwd,true),project);await page.evaluate(()=>window.git.refresh());assert.equal(await switchBranch.isDisabled(),true)
  await page.evaluate(cwd=>window.bind(cwd,false),project);await page.evaluate(()=>window.git.refresh())
  await writeFile(dirtyFile, 'Local work\n')
  await page.evaluate(() => window.git.refresh())
  await draft.fill('Persist me');await page.evaluate(cwd=>window.bind(cwd),second);await page.waitForFunction(cwd=>window.git.getState().repository?.root===cwd,await import('node:fs/promises').then(fs=>fs.realpath(second)))
  await clean.waitFor()
  assert.equal(await draft.count(), 0)
  assert.equal(await page.evaluate(()=>window.git.getState().draft),'');await page.evaluate(cwd=>window.bind(cwd),project);await page.waitForFunction(()=>window.git.getState().draft==='Persist me');assert.equal(await draft.inputValue(),'Persist me')
  // A graph replaces the checkout controls and reads every public tip, including merges.
  git(project,'checkout','-b','graph-feature');await writeFile(join(project,'graph.txt'),`graph payload ${wideLine}\n`);git(project,'add','graph.txt');git(project,'commit','-m','Graph feature','-m','Graph feature body')
  const graphFeature = git(project,'rev-parse','HEAD');git(project,'checkout','main')
  let graphParent=git(project,'rev-parse','HEAD');const graphTree=git(project,'rev-parse','HEAD^{tree}')
  for(let i=0;i<60;i++)graphParent=git(project,'commit-tree',graphTree,'-p',graphParent,'-m',`Graph UI ${i}`)
  git(project,'update-ref','HEAD',graphParent);git(project,'merge','--no-ff','-m','Graph merge','graph-feature')
  const graphHead=git(project,'rev-parse','HEAD'),graphOrphan=git(project,'commit-tree',graphTree,'-m','Graph disconnected'),privateGraph=git(project,'commit-tree',graphTree,'-m','Private graph checkpoint')
  git(project,'tag','v-graph',graphFeature);git(project,'update-ref','refs/remotes/origin/feature',graphFeature);git(project,'update-ref','refs/remotes/origin/orphan',graphOrphan);git(project,'update-ref','refs/pith/checkpoints/private',privateGraph)
  for(const name of ['aaa-head','aab-head','aac-head'])git(project,'update-ref',`refs/heads/${name}`,graphHead)
  await page.evaluate(()=>window.git.refresh());await page.waitForFunction(()=>!window.git.getState().busy)
  assert.equal(await page.evaluate(()=>['[data-git-toolbar] [data-pane-view]','[data-git-toolbar] button[aria-label="Switch branch"]'].map(selector=>{const box=document.querySelector(selector).getBoundingClientRect();return Math.round(box.top+box.height/2)}).every((center,index,all)=>center===all[0])),true,'the graph view shares one header row with the branch chip')
  await chooseView('Graph');await page.waitForFunction(()=>!!window.git.getState().graph&&!window.git.getState().graphLoading)
  assert.equal(await viewButton.textContent(),'Graph');assert.equal(await page.locator('[data-git-summary]').count(),0);assert.equal(await draft.count(),0)
  assert.equal(await page.locator('[data-git-graph] > :first-child').evaluate(node=>node.classList.contains('git-graph-body')),true,'the graph starts directly under the pane header without a second title row')
  assert.equal(await gitPane.getByText(completedMessage,{exact:true}).count(),0,'old mutation notices do not intrude into graph mode')
  assert.equal(await page.locator('[data-git-graph-ref="HEAD"]').count(),1,'HEAD remains visible when many refs share its commit')
  assert.equal(await page.getByText('All branches and tags',{exact:true}).count(),0,'the removed scope strip does not return')
  assert.equal(await page.getByText('Dashed lines continue to parents outside this view.',{exact:true}).count(),0,'the graph boundary note stays removed')
  const moreButton=page.getByRole('button',{name:'Load more commits',exact:true})
  const graphReadsBeforeRefresh=await page.evaluate(()=>window.gitFixture.graphReads())
  await page.evaluate(()=>window.git.refresh())
  await page.waitForFunction(async reads=>await window.gitFixture.graphReads()>reads,graphReadsBeforeRefresh)
  assert.equal(await moreButton.isEnabled(),true,'a background refresh does not disable the load-more button')
  await page.waitForFunction(()=>!window.git.getState().graphLoading)
  assert.equal(await moreButton.isEnabled(),true,'the load-more button stays enabled after the refresh')
  await moreButton.click();await page.waitForFunction(()=>window.git.getState().graph?.next===null&&!window.git.getState().graphLoading)
  const graphFacts=await page.evaluate(()=>window.git.getState().graph)
  assert.equal(new Set(graphFacts.commits.map(row=>row.id)).size,graphFacts.commits.length);assert(graphFacts.commits.some(row=>row.id===graphOrphan));assert(!graphFacts.commits.some(row=>row.id===privateGraph))
  assert.deepEqual(graphFacts.commits.find(row=>row.id===graphFeature).refs.map(ref=>ref.name).sort(),['graph-feature','origin/feature','v-graph'])
  assert.equal(graphFacts.commits.find(row=>row.id===graphHead).parents.length,2)
  assert(await page.locator('[data-git-graph-commit]').count()<graphFacts.commits.length,'graph rows and nodes are windowed')
  await page.evaluate(()=>window.git.setVisible(false));const graphReadCount=await page.evaluate(()=>window.gitFixture.graphReads())
  const canvas=await page.locator('[data-git-graph-canvas]').elementHandle()
  for(const width of [300,1000,420]){await page.evaluate(width=>window.resize(width),width);await page.waitForTimeout(80);assert.equal(await viewButton.textContent(),'Graph');assert.equal(await canvas.evaluate(node=>node===document.querySelector('[data-git-graph-canvas]')),true);await capture('git-graph-'+width)}
  assert.equal(await headerRows(),1,'ahead/behind counts do not push the header into a second row at a docked width')
  assert.equal(await page.locator('[data-git-upstream]').isVisible(),false,'the upstream block steps aside once the row has no spare width')
  assert.equal(await page.evaluate(()=>window.gitFixture.graphReads()),graphReadCount,'resizing graph does not issue reads')
  await page.evaluate(id=>{const rows=window.git.getState().graph.commits;document.querySelector('[data-git-graph-scroll]').scrollTop=rows.findIndex(row=>row.id===id)*60},graphFeature)
  await page.locator(`[data-git-graph-commit="${graphFeature}"]`).click();await page.waitForSelector('[data-git-graph-details]');await page.getByText('Graph feature body',{exact:true}).waitFor()
  assert.deepEqual(await counts('[data-git-graph-details] [data-git-commit-file="graph.txt"] [data-git-file-stats]'),[1,0])
  await page.getByRole('button',{name:'View changes in graph.txt',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-git-diff]')?.textContent.includes('graph payload'))
  await assertWrap(true)
  const graphSplit=await resizeSplit('graph');assert.equal(await page.evaluate(()=>window.git.getState().splitWidths.history),historySplit)
  await page.evaluate(()=>window.git.setVisible(false));const detailReads=await page.evaluate(()=>window.gitFixture.diffReads()),detailCanvas=await page.locator('[data-git-diff]').elementHandle()
  for(const width of [1000,300,420]){await page.evaluate(width=>window.resize(width),width);await page.waitForTimeout(80);assert.equal(await detailCanvas.evaluate(node=>node===document.querySelector('[data-git-diff]')),true);assert.equal(await page.locator(`[data-git-graph-commit="${graphFeature}"]`).getAttribute('aria-pressed'),'true');await capture('git-graph-detail-'+width)}
  assert.equal(await page.evaluate(()=>window.gitFixture.diffReads()),detailReads,'graph detail resize preserves the diff and its IPC cache')
  await assertWrap(true)
  assert.equal(git(project,'rev-parse','HEAD'),graphHead);assert.equal(git(project,'branch','--show-current'),'main','graph navigation never checks out a branch')
  await capture('git-graph-detail');await page.getByRole('button',{name:'Back to graph',exact:true}).click();assert.equal(await page.locator('[data-git-graph-details]').count(),0)
  await page.evaluate(()=>window.hide(true));await page.waitForSelector('[data-git-pane]',{state:'hidden'});await page.evaluate(()=>window.hide(false));await page.waitForSelector('[data-git-graph]');assert.equal(await viewButton.textContent(),'Graph','the restored pane keeps the selected graph view')
  assert.equal(await page.evaluate(()=>window.git.getState().splitWidths.graph),graphSplit)
  for(const locale of ['zh-CN','zh-TW']){await page.evaluate(locale=>window.locale(locale),locale);await capture('git-graph-'+locale)}await page.evaluate(()=>window.locale('en'))
  await chooseView('Changes');assert.equal(await viewButton.textContent(),'Changes');assert.equal(await draft.inputValue(),'Persist me')
  await chooseView('History');await chooseView('Graph');await chooseView('History');assert.equal(await page.evaluate(()=>window.git.getState().view),'history','view choices switch among all three views')
  // Pagination and selection remain independent; the mounted list retains its scroll.
  await page.evaluate(()=>window.git.setVisible(false));await page.evaluate(()=>window.resize(1000));await page.waitForFunction(()=>!window.git.getState().historyLoading)
  const longList=await page.locator(listSelector).elementHandle(),longScroll=page.locator(`${listSelector} [data-git-history-scroll]`)
  const olderCommit=await page.evaluate(()=>window.git.getState().history.commits[12].id)
  await longScroll.evaluate(node=>{node.scrollTop=12*64});const beforeSelectionScroll=await longScroll.evaluate(node=>node.scrollTop)
  await page.locator(`[data-git-commit="${olderCommit}"]`).click();await page.waitForFunction(()=>!window.git.getState().commitFilesLoading)
  assert.equal(await longScroll.evaluate(node=>node.scrollTop),beforeSelectionScroll,'opening an inspector does not reset history scroll')
  await assertSplit('.git-content > [data-git-commit-details]',true)
  for(const [locale,label,splitLabel] of [['zh-CN','关闭提交详情','调整 Git 列表与详情宽度'],['zh-TW','關閉提交詳細資料','調整 Git 清單與詳細資料寬度'],['en','Close commit details','Resize Git list and details']]){await page.evaluate(locale=>window.locale(locale),locale);assert.equal(await page.getByRole('button',{name:label,exact:true}).count(),1);assert.equal(await page.getByRole('separator',{name:splitLabel,exact:true}).count(),1)}
  const commitBeforeMore=await page.evaluate(()=>window.git.getState().commit.id),readsBeforeMore=await page.evaluate(()=>window.gitFixture.readCounts())
  await page.locator(listSelector).getByRole('button',{name:'Load more commits',exact:true}).click();await page.waitForFunction(()=>window.git.getState().history.next===null&&!window.git.getState().historyLoading)
  assert.equal(await page.evaluate(()=>window.git.getState().commit.id),commitBeforeMore);assert.equal((await page.evaluate(()=>window.gitFixture.readCounts())).commits,readsBeforeMore.commits)
  const beforeCloseScroll=await longScroll.evaluate(node=>node.scrollTop);await page.getByRole('button',{name:'Close commit details',exact:true}).click()
  assert.equal(await longScroll.evaluate(node=>node.scrollTop),beforeCloseScroll);assert.equal(await longList.evaluate(node=>node===document.querySelector('[data-git-history][data-mode="list"]')),true)
  await capture('git-history-paginated');await page.evaluate(()=>window.resize(420));await chooseView('Changes')
  for(const locale of ['zh-CN','zh-TW','en']){
    await page.evaluate(locale=>window.locale(locale),locale);await page.waitForTimeout(80);assert.equal(await page.evaluate(()=>document.querySelector('[data-git-pane]').textContent.includes('git.error.')),false)
    if(process.env.PI_GIT_SCREENSHOT_DIR && locale!=='en'){
      await capture('git-'+locale);await page.locator('[data-git-toolbar] button').first().click()
      const picker=page.getByRole('combobox');await picker.click();await capture('git-switch-'+locale);await picker.press('Escape')
      await page.waitForSelector('[data-git-branches]',{state:'hidden'})
    }
  }
  if(process.env.PI_GIT_SCREENSHOT_DIR){await mkdir(process.env.PI_GIT_SCREENSHOT_DIR,{recursive:true});for(const width of [300,1000]){await page.evaluate(width=>window.resize(width),width);await page.screenshot({path:join(process.env.PI_GIT_SCREENSHOT_DIR,`git-${width}.png`)})}}
  assert.deepEqual(errors,[])
  console.log('Git UI: production preload/IPC, line counts, diff cache and wrapping, staging/discard/commit/history with persistent list and side inspector/multi-branch graph/instant branch dropdown/inline creation, draggable splits and keyboard/minimum widths, focus, locale, width and workspace persistence passed')
} catch (error) {
  if (page) {
    if (errors.length) console.error(errors)
    console.error(await page.evaluate(()=>({state:window.git?.getState(),html:document.querySelector('[data-git-history]')?.innerHTML})).catch(()=>null))
    if(process.env.PI_GIT_SCREENSHOT_DIR){await mkdir(process.env.PI_GIT_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.PI_GIT_SCREENSHOT_DIR,'failure.png')}).catch(()=>{})}
  }
  throw error
} finally {
  await browser?.close().catch(()=>{})
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGTERM')
    await exited
  }
  await server?.close()
  await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100})
}
