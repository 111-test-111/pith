/** Real Electron/beUI composer and task overlay, with isolated typed IPC. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { _electron } from 'playwright-core'
import electron from 'electron'

const repo = fileURLToPath(new URL('..', import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), 'pith-goals-ui-'))
const fixture = String.raw`<!doctype html><html><body style="margin:0"><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import {SessionTasks} from '/src/components/app/SessionTasks.tsx';import {Composer} from '/src/components/app/Composer.tsx';
import {BashTasksProvider} from '/src/lib/bash-tasks.tsx';import {setReduceMotion} from '/src/lib/reduce-motion.ts';
import {goalCanBeReplaced} from '/@fs${repo}/src/shared/goal.ts';
import {I18nProvider} from '/src/i18n/index.tsx';import {PiStore} from '/src/state/pi-store.ts';import '/src/styles.css';
const h=React.createElement;const locale=new URLSearchParams(location.search).get('locale')||'en';localStorage.setItem('pi-app:locale',locale);setReduceMotion(true);
const saved=JSON.parse(sessionStorage.getItem('nativeGoal')||'null');
window.calls=[];window.stopCalls=0;window.seq=saved?.seq??1;window.goal=saved?.goal??null;window.reject=false;window.sent=[];window.PiStore=PiStore;
window.store=new PiStore();const snapshot=(path=saved?.path??'/fixture.jsonl')=>({sessionPath:path,sessionId:path,cwd:'/tmp',projectless:false,messages:[],model:null,thinkingLevel:'off',isStreaming:false,goal:window.goal,goalSeq:window.seq});
window.store.applySnapshot(snapshot());
window.pi={searchFiles:async()=>[],queueAction:async()=>{},listBashTasks:async()=>[],onBashTask:()=>()=>{},goalAction:async request=>{
window.calls.push(request);if(window.hold)await new Promise(resolve=>window.release=resolve);if(window.reject)return {ok:false,code:'stale'};
const now=Date.now();if(request.action==='create')window.goal={version:2,criteriaRevision:1,criteria:(request.criteria??[{text:request.acceptance}]).map((c,i)=>({id:'c'+(i+1),revision:1,text:c.text,proof:null,state:'pending'})),evidenceResults:[],evidenceOmitted:0,evidenceBlocked:false,id:'g'+now,objective:request.objective,acceptance:request.acceptance,limits:request.limits,status:'active',reason:null,evidence:null,createdAt:now,updatedAt:now,autoRuns:0,tokens:0,waiting:false,executing:false,accountingAvailable:true};
if(request.action==='pause')window.goal={...window.goal,status:'paused',reason:'user',executing:false};
if(request.action==='resume')window.goal={...window.goal,status:'active',reason:null};
if(request.action==='cancel')window.goal={...window.goal,status:'cancelled',reason:'user'};
if(request.action==='dismiss')window.goal={...window.goal,dismissed:true};
if(request.action==='criteria'||request.action==='definition')window.goal={...window.goal,objective:request.objective??window.goal.objective,executing:false,criteriaRevision:window.goal.criteriaRevision+1,status:'paused',reason:'criteria',evidence:null,criteria:request.criteria.map((row,index)=>{const old=window.goal.criteria.find(c=>c.id===row.id);return old&&old.text===row.text&&(!request.objective||request.objective===window.goal.objective)?old:{id:old?.id||'c'+(index+1),revision:(old?.revision||0)+1,text:row.text,proof:null,state:'pending'}})};
if(request.action==='limits')window.goal={...window.goal,limits:request.limits};
if(request.action==='create'&&!window.skipGoalCommit)window.store.dispatch({type:'message_end',sessionPath:request.sessionPath,message:{role:'user',timestamp:Date.now(),content:[{type:'text',text:request.objective}]}});
if(request.action==='create'&&window.handleGoalInput)window.goal={...window.goal,status:'paused',reason:'user',pendingInput:{cwd:'/tmp',files:[],imageCount:0,available:true}};
window.goal={...window.goal,seq:++window.seq};return {ok:true,goal:window.goal,seq:window.seq};}};
window.publish=patch=>{window.goal={...window.goal,...patch,seq:++window.seq};window.store.dispatch({type:'goal_update',sessionPath:'/fixture.jsonl',goal:window.goal,goalSeq:window.seq})};
window.switchSession=path=>window.store.applySnapshot({...snapshot(path),goal:null,goalSeq:1});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented)window.stopCalls++});
function App(){const state=React.useSyncExternalStore(window.store.subscribe,window.store.getState);const [restricted,setRestricted]=React.useState(false);window.setRestricted=setRestricted;
return h(I18nProvider,null,h(BashTasksProvider,{sessionPath:state.sessionPath},h('div',{style:{display:'flex',flexDirection:'column',height:'100vh',padding:'30px 0',margin:'0 auto',maxWidth:'760px'}},
h(SessionTasks,{key:state.sessionPath,sessionPath:state.sessionPath,todos:{items:[{id:'t1',content:'Existing task',status:'pending'}]},subagents:[],busy:state.goal?.executing===true,goal:state.goal,goalSeq:state.goalSeq,goalAvailable:true,goalRestricted:restricted,goalUI:state.goalUI,onGoalEnd:()=>window.store.endGoalMode(state.sessionPath),onGoalState:(sessionPath,goal,goalSeq)=>window.store.dispatch({type:'goal_update',sessionPath,goal,goalSeq})}),
h('div',{'data-transcript':true,style:{flex:1,minHeight:0,background:'var(--background)'}},'Transcript stays in place'),
h(Composer,{models:[],model:null,thinkingLevel:'off',availableThinkingLevels:['off'],busy:state.goal?.executing===true,sessionPath:state.sessionPath,sessionDraft:window.store.composerDraftFor(state.sessionPath),goalEnabled:state.goalUI.enabled,goalSetup:state.goalUI.setup,onGoalSetup:state.goalUI.submitted?undefined:setup=>window.store.configureGoal(state.sessionPath,setup),goalPending:state.goalUI.pending,goalError:state.goalUI.error,onGoalModeChange:enabled=>enabled?window.store.openGoalMode(state.sessionPath):window.store.endGoalMode(state.sessionPath),queued:{steering:[],followUp:[]},onSend:payload=>state.goalUI.enabled&&goalCanBeReplaced(state.goal)?window.store.startGoal(payload):window.sent.push(payload),onQueue:()=>{},onRecallQueue:async()=>[],onModelChange:()=>{},onThinkingLevelChange:()=>{}}))))}
createRoot(document.getElementById('root')).render(h(App));
</script></body></html>`
let server, app
const errors = []
try {
  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), cacheDir: join(temporary, 'vite'), logLevel: 'error',
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } }, plugins: [react(), tailwindcss(), { name: 'goals-fixture', configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/__goals.html') return next()
        res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__goals.html', fixture))
      })
    } }], server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  const url = server.resolvedUrls.local[0] + '__goals.html'
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.whenReady().then(()=>new BrowserWindow({width:1000,height:850,show:false,webPreferences:{contextIsolation:false}}).loadURL(${JSON.stringify(url)}));`)
  app = await _electron.launch({ executablePath: electron, args: [main], env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } })
  const page = await app.firstWindow()
  page.on('pageerror', error => errors.push(String(error)))
  const capture=async name=>{
    if(!process.env.PI_GOAL_SCREENSHOT_DIR)return
    await mkdir(process.env.PI_GOAL_SCREENSHOT_DIR,{recursive:true})
    await page.waitForFunction(()=>{
      const panel=document.querySelector('[data-task-panel="goal"]')
      return panel?.getAttribute('aria-hidden')==='false'&&getComputedStyle(panel).opacity==='1'&&getComputedStyle(panel.parentElement).opacity==='1'
    })
    await page.screenshot({path:join(process.env.PI_GOAL_SCREENSHOT_DIR,name)})
  }
  for (const [locale, label, controlLabel, objectiveLabel, runLabel, runUnit, unavailable] of [
    ['en', 'Goal mode', 'Goal', 'Current goal', 'Auto runs', '', 'Token usage unavailable'],
    ['zh-CN', '目标模式', '目标', '当前目标', '自动续跑', ' 次', 'Token 用量不可用'],
    ['zh-TW', '目標模式', '目標', '目前目標', '自動續跑', ' 次', 'Token 用量無法取得']
  ]) {
    await page.goto(url + '?locale=' + locale)
    const editor = page.locator('[data-main-composer]')
    const trigger = page.locator('[data-task-trigger="goal"]')
    const indicator = page.locator('[data-goal-mode-control]')
    await editor.waitFor()
    assert.equal(await trigger.count(), 0, 'Goal is hidden by default')
    assert.equal(await indicator.count(), 0)
    const defaultHint = await editor.getAttribute('aria-placeholder')
    const selectMode = async () => {
      await page.locator('[data-composer-actions-trigger]').click()
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForFunction(() => window.store.getState().goalUI.enabled)
      assert.equal(await trigger.count(), 0, 'selection hides the Goal entry, including any ended previous goal')
    }
    const requestText = 'Implement a native goal\nVerify pause and resume.'
    await page.locator('[data-task-trigger="todo"]').click()
    await editor.fill(requestText)
    await selectMode()
    assert.equal(await indicator.count(), 1)
    assert.equal(await indicator.textContent(), controlLabel, 'the bottom control retains the localized Goal text')
    const goalHint = await editor.getAttribute('aria-placeholder')
    assert.notEqual(goalHint, defaultHint, 'Goal selection changes the editor hint')
    assert(goalHint.toLocaleLowerCase().includes(controlLabel.toLocaleLowerCase()), 'the selected hint describes a goal in the active locale')
    assert.equal(await page.evaluate(() => window.calls.length), 0, 'selection grants no execution')
    assert.equal(await page.evaluate(() => window.store.getState().goal), null)
    assert.equal(await editor.textContent(), requestText)
    await indicator.click()
    await page.waitForFunction(() => !window.store.getState().goalUI.enabled)
    assert.equal(await editor.getAttribute('aria-placeholder'), defaultHint, 'ending unstarted Goal mode restores the editor hint')
    assert.equal(await page.evaluate(() => window.calls.length), 0, 'ending unstarted mode needs no execution IPC')
    await selectMode()
    await page.locator('[data-task-trigger="todo"]').click()
    const before = await page.locator('[data-transcript]').boundingBox()
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => window.stopCalls), 0, 'Escape closes the overlay before Stop')
    await page.evaluate(() => window.hold = true)
    await editor.press('Enter')
    await page.waitForFunction(() => !!window.release)
    assert.equal(await trigger.count(), 0, 'pending creation cannot reveal an old or unsubmitted goal')
    assert.equal(await editor.textContent(), '', 'sending releases the draft before IPC returns')
    assert.equal(await page.evaluate(() => window.store.getState().messages.length),1,'the Goal message appears immediately before held IPC resolves')
    await page.evaluate(() => window.store.applySnapshot({sessionPath:'/fixture.jsonl',sessionId:'fixture',cwd:'/tmp',projectless:false,messages:[],eventSequence:1,model:null,thinkingLevel:'off',isStreaming:false,goal:null,goalSeq:1}))
    assert.equal(await page.evaluate(() => window.store.getState().messages.length),1,'a newer preflight snapshot cannot erase the optimistic Goal message')
    assert.equal(await editor.isEnabled(), true, 'goal activation never blocks editing')
    await editor.fill('Draft for the next turn')
    await editor.press('Enter')
    assert.equal(await page.evaluate(() => window.calls.length), 1, 'pending activation cannot double-submit')
    await page.evaluate(() => { window.hold = false; window.release() })
    await page.waitForFunction(() => window.store.getState().goal?.status === 'active' && !window.store.getState().goalUI.pending)
    assert.equal(await editor.textContent(), 'Draft for the next turn')
    assert.equal(await page.evaluate(() => window.store.getState().messages.length),1,'committed SDK user reconciliation leaves exactly one bubble')
    assert.deepEqual(await page.evaluate(() => window.calls[0]), { sessionPath: '/fixture.jsonl', expectedSeq: 1, goalId: null, action: 'create', objective: requestText, acceptance: requestText, limits: { maxAutoRuns: 20, tokenBudget: null }, images: [], files: [] })
    assert.equal(await trigger.count(), 1, 'a sent goal appears in the task strip')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false', 'sending does not auto-open the Goal panel')
    const measureDrawer = async name => {
      const drawer = page.locator(`[data-task-panel="${name}"]`)
      await drawer.locator('[data-task-panel-header]').waitFor()
      return drawer.evaluate(element => {
        const header = element.querySelector('[data-task-panel-header]')
        const summary = header.querySelector('[data-task-panel-summary]')
        const close = header.querySelector('button')
        const frame = element.getBoundingClientRect()
        const head = header.getBoundingClientRect()
        const divider = item => {
          const style = getComputedStyle(item)
          return { width: style.borderBottomWidth, style: style.borderBottomStyle, color: style.borderBottomColor }
        }
        return {
          height: head.height,
          left: head.left - frame.left,
          top: head.top - frame.top,
          summaryInset: summary.getBoundingClientRect().left - head.left,
          closeInset: head.right - close.getBoundingClientRect().right,
          headerDivider: divider(header),
          bottomBorder: divider(element)
        }
      })
    }
    await page.locator('[data-task-trigger="todo"]').click()
    const todoChrome = await measureDrawer('todo')
    await trigger.click()
    const goalChrome = await measureDrawer('goal')
    assert.deepEqual(goalChrome, todoChrome, 'Goal and Todo share header geometry and borders')
    assert.ok(parseFloat(goalChrome.headerDivider.width) > 0 && goalChrome.headerDivider.style === 'solid', 'a divider separates the header and body')
    assert.ok(parseFloat(goalChrome.bottomBorder.width) > 0 && goalChrome.bottomBorder.style === 'solid', 'the Goal drawer has a bottom border')
    const goalHeader = page.locator('[data-task-panel="goal"] [data-task-panel-header]')
    assert.equal(await goalHeader.getByText(controlLabel, { exact: true }).count(), 1, 'the shared header names the Goal panel')
    await goalHeader.getByRole('button').click()
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false', 'the shared header closes the panel')
    assert.equal(await trigger.evaluate(button => document.activeElement === button), true, 'closing the panel returns focus to the Goal tab')
    await trigger.click()
    const waitForUsage = (runs, tokens) => page.waitForFunction(expected =>
      document.querySelector('[data-task-panel="goal"] [data-task-panel-summary]')?.textContent === expected,
      `${runLabel} ${runs}/20${runUnit} · ${tokens}`)
    await waitForUsage(0, '0 tokens')
    await page.evaluate(() => window.publish({ autoRuns: 2, tokens: 1234 }))
    await waitForUsage(2, '1,234 tokens')
    await page.evaluate(() => window.publish({ limits: { maxAutoRuns: 20, tokenBudget: 10000 } }))
    await waitForUsage(2, '1,234/10,000 tokens')
    const objective = page.locator('[data-goal-objective-input]')
    const save = page.locator('[data-goal-action="saveObjective"]')
    const end = page.locator('[data-goal-action="end"]')
    const panel = page.locator('[data-goal-panel]')
    const hiddenDetails = '[data-goal-acceptance-label], [data-goal-proof-toggle], [data-goal-billing], [data-goal-action="showLimits"]'
    assert.equal(await objective.inputValue(), requestText, 'the submitted user message is directly editable')
    assert.equal(await panel.getByRole('textbox', { name: objectiveLabel }).count(), 1, 'the editor retains an accessible name')
    assert.equal(await panel.locator('label, [role="status"]').count(), 0, 'the editor title and status prose stay out of the Goal panel')
    assert.equal(await save.isVisible() && await save.isDisabled(), true, 'Save stays visible and disabled for an unchanged objective')
    assert.equal(await panel.locator(hiddenDetails).count(), 0, 'the Goal panel shows no acceptance or usage controls')
    assert.equal(await panel.getByRole('button').count(), 4, 'the compact view keeps Save, Pause, End and the criteria disclosure')
    assert.equal(await panel.locator('[data-goal-criteria]').count(), 0)
    if (locale === 'en') {
      const measureEditor = () => objective.evaluate(editor => {
        const frame = editor.parentElement
        const input = editor.getBoundingClientRect()
        const border = frame.getBoundingClientRect()
        const controls = Array.from(frame.querySelectorAll('button'), button => button.getBoundingClientRect())
        return {
          count: controls.length,
          inside: controls.every(rect => rect.left > border.left && rect.right < border.right && rect.bottom < border.bottom),
          belowText: controls.every(rect => rect.top >= input.bottom),
          rightInset: controls.length ? border.right - controls.at(-1).right : null,
          scrollable: editor.scrollHeight > editor.clientHeight
        }
      })
      const appearance = await end.evaluate(button => {
        const footer = button.parentElement
        const probe = document.createElement('span')
        probe.style.color = 'var(--destructive)'
        document.body.append(probe)
        const result = {
          color: getComputedStyle(button).color,
          destructive: getComputedStyle(probe).color,
          fill: getComputedStyle(button).backgroundColor,
          divider: getComputedStyle(footer).borderTopWidth
        }
        probe.remove()
        return result
      })
      assert.equal(appearance.color, appearance.destructive, 'End uses destructive text')
      assert.equal(appearance.fill, 'rgba(0, 0, 0, 0)', 'End is a plain text action at rest')
      assert.equal(appearance.divider, '0px')
      const initialLayout = await measureEditor()
      assert.equal(initialLayout.count, 3, 'the editor and all actions share one field frame')
      assert.equal(initialLayout.inside, true)
      assert.equal(initialLayout.belowText, true)
      assert.ok(initialLayout.rightInset > 0 && initialLayout.rightInset < 20, 'the actions stay inside the right edge of the editor')
      await end.hover()
      await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-goal-action="end"]')).backgroundColor !== 'rgba(0, 0, 0, 0)')
      const longObjective = Array.from({ length: 24 }, (_, index) => `Objective line ${index + 1}`).join('\n')
      await objective.fill(longObjective)
      await objective.press('End')
      await objective.press('X')
      assert.equal(await objective.inputValue(), longObjective + 'X', 'the last line remains editable after the textarea reaches its height cap')
      const longLayout = await measureEditor()
      assert.equal(longLayout.scrollable, true)
      assert.equal(longLayout.inside && longLayout.belowText, true, 'long text scrolls above the actions without overlap')
      await objective.fill(requestText)
      assert.equal(await save.isDisabled(), true)
    }
    await page.locator('[data-goal-action="pause"]').click()
    await page.locator('[data-goal-status="paused"]').waitFor()
    const resume = page.locator('[data-goal-action="resume"]')
    await page.evaluate(() => window.publish({ accountingAvailable: false, reason: 'accounting', billing: { parentTokens: 20, subagentTokens: 30, unresolved: 1 } }))
    await waitForUsage(2, unavailable)
    assert.equal(await resume.isDisabled(), true, 'unknown accounting blocks Resume while showing confirmed runs')
    await page.evaluate(() => window.publish({ billing: undefined, autoRuns: 0 }))
    await waitForUsage('—', unavailable)
    assert.equal(await panel.locator(hiddenDetails).count(), 0)
    await page.evaluate(() => window.publish({ accountingAvailable: true, reason: 'runs', autoRuns: 20 }))
    assert.equal(await resume.isDisabled(), true, 'reaching the saved allowance blocks Resume')
    await page.evaluate(() => window.publish({ reason: 'evidence', autoRuns: 0 }))
    assert.equal(await panel.locator('[role="status"]').count(), 0, 'stale evidence adds no explanatory text')
    await page.evaluate(() => window.publish({ reason: 'user', autoRuns: 0 }))
    await capture(`goal-${locale}.png`)
    await page.evaluate(() => window.setRestricted(true))
    await page.waitForFunction(() => document.querySelector('[data-goal-action="resume"]').disabled)
    await page.evaluate(() => window.setRestricted(false))
    await page.waitForFunction(() => !document.querySelector('[data-goal-action="resume"]').disabled)
    await page.evaluate(() => window.publish({ status: 'active', executing: true, waiting: true }))
    assert.equal(await objective.getAttribute('readonly'), null, 'the objective remains editable during execution')
    await objective.fill(' ')
    assert.equal(await save.isDisabled(), true, 'an empty objective cannot be saved')
    await objective.fill('Revised current goal')
    await page.locator('[data-task-trigger="todo"]').click()
    await trigger.click()
    assert.equal(await objective.inputValue(), 'Revised current goal', 'task switching keeps the current edit')
    assert.equal(await page.evaluate(() => window.calls.some(c => c.action === 'definition')), false, 'editing and closing the panel never saves the objective')
    await page.evaluate(() => window.reject = true)
    await save.click()
    await panel.getByRole('alert').waitFor()
    assert.equal(await objective.inputValue(), 'Revised current goal', 'a refused edit preserves the draft')
    await page.evaluate(() => window.reject = false)
    await save.click()
    await page.waitForFunction(() => window.store.getState().goal.criteriaRevision === 2)
    assert.equal(await objective.inputValue(), 'Revised current goal')
    assert.equal(await page.evaluate(() => window.store.getState().goal.reason), 'criteria')
    const definitionCall = await page.evaluate(() => window.calls.find(c => c.action === 'definition'))
    assert.equal(definitionCall.criteriaRevision, 1)
    assert.deepEqual(definitionCall.criteria, [{ id: 'c1', text: 'Revised current goal' }], 'the default criterion follows the edited objective with the same ID')
    await page.evaluate(() => window.publish({ criteria: [...window.goal.criteria, { id: 'custom', revision: 1, text: 'External acceptance criterion', proof: null, state: 'pending' }], criteriaRevision: 3 }))
    await objective.fill('Edit goal with custom acceptance')
    await objective.fill('Revised current goal')
    assert.equal(await save.isVisible() && await save.isDisabled(), true, 'returning to the saved objective disables Save again')
    await objective.fill('Edit goal with custom acceptance')
    await page.evaluate(() => window.setRestricted(true))
    assert.equal(await save.isEnabled(), true, 'objective edits do not change Plan permissions')
    await save.click()
    await page.waitForFunction(() => window.store.getState().goal.criteriaRevision === 4)
    assert.deepEqual(await page.evaluate(() => window.calls.filter(c => c.action === 'definition').at(-1).criteria), [
      { id: 'c1', text: 'Revised current goal' }, { id: 'custom', text: 'External acceptance criterion' }
    ], 'existing custom acceptance rows remain bound to their IDs')
    await page.evaluate(() => window.setRestricted(false))
    await page.evaluate(() => window.publish({ limits: { maxAutoRuns: 7, tokenBudget: 10000 } }))
    await page.waitForFunction(() => window.store.getState().goal?.limits.tokenBudget === 10000)
    await page.locator('[data-goal-action="resume"]').click()
    await page.locator('[data-goal-status="active"]').waitFor()
    await page.locator('[data-task-trigger="todo"]').click()
    assert.equal((await page.locator('[data-transcript]').boundingBox()).y, before.y, 'overlays never shift the transcript')
    await trigger.click()
    await page.evaluate(() => window.reject = true)
    await page.locator('[data-goal-action="end"]').click()
    await page.getByRole('alert').waitFor()
    assert.equal(await indicator.count(), 1, 'failed End retains goal mode')
    await page.evaluate(() => window.reject = false)
    await page.locator('[data-goal-action="end"]').click()
    await page.waitForFunction(() => !window.store.getState().goalUI.enabled)
    assert.equal(await trigger.count(), 0)
    assert.equal(await indicator.count(), 0)
    assert.equal(await page.evaluate(() => window.store.getState().goal.status), 'cancelled', 'End retains the cancelled goal record')

    await selectMode()
    await editor.fill('x'.repeat(8001))
    const beforeInvalid = await page.evaluate(() => window.calls.length)
    await editor.press('Enter')
    await page.waitForFunction(() => window.store.getState().goalUI.error === 'invalid')
    await page.locator('[data-goal-error]').waitFor()
    assert.equal(await trigger.count(), 0, 'a refused start reports in the composer without opening a Goal panel')
    assert.equal((await editor.textContent()).length, 8001, 'a local validation error retains the draft')
    assert.equal(await page.evaluate(() => window.calls.length), beforeInvalid, 'an oversized objective never creates a goal')
    await page.evaluate(() => window.reject = true)
    await editor.fill('Retry this goal')
    await editor.press('Enter')
    await page.waitForFunction(() => !window.store.getState().goalUI.pending && window.store.getState().goalUI.error === 'stale')
    await page.locator('[data-goal-error]').waitFor()
    assert.equal(await trigger.count(), 0)
    assert.equal(await editor.textContent(), 'Retry this goal', 'a refused start restores its draft')
    await page.evaluate(() => { window.hold = true; window.release = null })
    const persistedCount=await page.evaluate(()=>window.store.getState().messages.length)
    await editor.press('Enter')
    await page.waitForFunction(() => !!window.release)
    assert.equal(await page.evaluate(()=>window.store.getState().messages.length),persistedCount+1)
    await editor.fill('Newer draft')
    await page.evaluate(() => { window.hold = false; window.release() })
    await page.waitForFunction(() => !window.store.getState().goalUI.pending)
    assert.equal(await editor.textContent(), 'Newer draft', 'a late failure never overwrites newer input')
    assert.equal(await page.evaluate(()=>window.store.getState().messages.length),persistedCount,'refusal rolls back only its uncommitted echo')
    await page.evaluate(() => { window.hold = true; window.release = null })
    await editor.press('Enter')
    await page.waitForFunction(() => !!window.release)
    await editor.fill('Changed after submission')
    await editor.fill('')
    await page.evaluate(() => { window.hold = false; window.release() })
    await page.waitForFunction(() => !window.store.getState().goalUI.pending)
    assert.equal(await editor.textContent(), '', 'a refusal preserves a draft the user intentionally cleared')
    await editor.fill('Rejected draft belonging to the first chat')
    await page.evaluate(() => { window.hold = true; window.release = null })
    await editor.press('Enter')
    await page.waitForFunction(() => !!window.release)
    await page.evaluate(() => window.switchSession('/other.jsonl'))
    await editor.fill('Draft belonging to the other chat')
    await page.evaluate(() => { window.hold = false; window.release() })
    await page.waitForFunction(() => window.store.composerDraftFor('/fixture.jsonl').getSnapshot().value === 'Rejected draft belonging to the first chat')
    assert.equal(await editor.textContent(), 'Draft belonging to the other chat', 'a late refusal leaves the foreground draft alone')
    await page.evaluate(() => window.store.activateCachedSession('/fixture.jsonl'))
    await page.locator('[data-goal-error]').waitFor()
    assert.equal(await editor.textContent(), 'Rejected draft belonging to the first chat', 'a late refusal restores the originating session draft')
    await page.evaluate(() => window.store.activateCachedSession('/other.jsonl'))
    assert.equal(await editor.textContent(), 'Draft belonging to the other chat')
    await page.evaluate(() => window.store.activateCachedSession('/fixture.jsonl'))
    await page.evaluate(() => window.reject = false)
    await editor.fill('Second goal')
    await editor.press('Enter')
    await page.waitForFunction(() => window.store.getState().goal?.objective === 'Second goal' && !window.store.getState().goalUI.pending)
    assert.equal(await page.evaluate(() => window.store.getState().goal.acceptance), 'Second goal', 'unspecified criteria come from this request')
    assert.deepEqual(await page.evaluate(() => window.store.getState().goal.limits), { maxAutoRuns: 7, tokenBudget: 10000 }, 'new goals inherit only the previous committed allowance')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click()
    assert.equal(await page.locator('[data-goal-objective-input]').inputValue(), 'Second goal', 'the next goal replaces the old message in the panel')
    await page.evaluate(() => { window.hold = true; window.release = null })
    await page.locator('[data-goal-action="end"]').click()
    await page.waitForFunction(() => !!window.release)
    await page.evaluate(() => { window.switchSession('/other.jsonl'); window.hold = false; window.release() })
    await page.waitForFunction(() => window.goal.status === 'cancelled')
    assert.equal(await page.evaluate(() => window.store.getState().goal), null, 'late End stays with its originating chat')
    assert.equal(await indicator.count(), 0)
    await page.evaluate(() => window.store.activateCachedSession('/fixture.jsonl'))
    await page.waitForFunction(() => !window.store.getState().goalUI.pending)
    assert.equal(await trigger.count(), 0, 'late metadata never re-enables ended mode')
    await page.evaluate(() => {
      window.goal={...window.goal,status:'paused',reason:'interrupted'}
      window.store.applySnapshot({ sessionPath: '/restored.jsonl', sessionId: 'restored', cwd: '/tmp', messages: [], model: null, thinkingLevel: 'off', isStreaming: false,
        goal: window.goal, goalSeq: ++window.seq })
    })
    await trigger.waitFor()
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false', 'a restored goal stays discoverable without auto-opening')
    assert.equal(await indicator.textContent(), controlLabel)
    await trigger.click()
    assert.equal(await page.locator('[data-goal-objective-input]').inputValue(), 'Second goal')
    await page.evaluate(() => {
      const state = window.store.getState()
      window.goal={ ...state.goal, status: 'completed', reason: null, accountingAvailable: false, criteria:state.goal.criteria.map(c=>({...c,state:'verified',proof:{revision:c.revision,summary:'Verified with current committed evidence. '.repeat(20),receiptId:'finished-receipt',sources:[{id:'finished-result',stampId:'finished-stamp',hash:'a'.repeat(64)}]},files:{'/tmp/current-result.txt':'b'.repeat(64)}})),evidence:'Repeated summary should not clutter the completed panel.'.repeat(30)}
      window.store.dispatch({ type: 'goal_update', sessionPath: state.sessionPath, goal:window.goal, goalSeq: ++window.seq })
    })
    await page.locator('[data-goal-status="completed"]').waitFor()
    assert.equal(await trigger.count(), 1, 'a completed current goal remains inspectable until End')
    assert.equal(await panel.locator(hiddenDetails).count(), 0, 'completed goals keep a single objective editor')
    assert.equal(await page.locator('[data-goal-action="resume"]').count(), 0, 'completed goals do not offer Resume')
    assert.equal(await page.locator('[data-goal-action="end"]').isEnabled(), true, 'missing accounting never blocks ending a completed mode')
    await page.evaluate(()=>sessionStorage.setItem('nativeGoal',JSON.stringify({goal:window.goal,seq:window.seq,path:'/restored.jsonl'})))
    await page.reload()
    await trigger.waitFor()
    assert.equal(await indicator.count(),1,'a completed goal survives a fresh renderer restart')
    assert.equal(await trigger.getAttribute('aria-expanded'),'false','restart does not auto-open the retained panel')
    assert.equal(await page.evaluate(()=>window.calls.length),0,'restoring a completed Goal grants no execution')
    assert.equal(await page.evaluate(()=>{
      const delayed=new window.PiStore(),state=window.store.getState()
      delayed.applySnapshot({sessionPath:state.sessionPath,sessionId:'restored',cwd:'/tmp',messages:[],model:null,thinkingLevel:'off',isStreaming:false,goal:null,goalSeq:0})
      delayed.dispatch({type:'goal_update',sessionPath:state.sessionPath,goal:state.goal,goalSeq:state.goalSeq})
      return delayed.getState().goalUI.submitted
    }),true,'late restored metadata cannot leave an existing goal hidden')
    await trigger.click()
    assert.equal(await page.locator('[data-goal-objective-input]').inputValue(),'Second goal')
    assert.equal(await panel.locator(hiddenDetails).count(), 0, 'restoring a Goal does not reveal acceptance, proof or usage')
    await capture(`completed-${locale}.png`)
    const beforeCompletedEnd = await page.evaluate(() => window.calls.length)
    await page.locator('[data-goal-action="end"]').click()
    await page.waitForFunction(() => !window.store.getState().goalUI.enabled)
    assert.equal(await trigger.count(), 0)
    assert.equal(await page.evaluate(() => window.calls.length), beforeCompletedEnd+1, 'End persists presentation independently of completion')
    assert.equal(await page.evaluate(()=>window.calls.at(-1).action),'dismiss')
    assert.equal(await page.evaluate(()=>window.store.getState().goal.status),'completed','End preserves the completed outcome')
    await page.evaluate(()=>sessionStorage.setItem('nativeGoal',JSON.stringify({goal:window.goal,seq:window.seq,path:'/restored.jsonl'})))
    await page.reload()
    await editor.waitFor()
    assert.equal(await trigger.count(),0,'an explicitly ended goal stays hidden after restart')
    assert.equal(await indicator.count(),0)
    assert.equal(await page.evaluate(()=>window.store.getState().goal.dismissed),true,'the goal record survives End')
    await page.evaluate(()=>sessionStorage.removeItem('nativeGoal'))
  }
  await page.goto(url + '?locale=en')
  await page.locator('[data-main-composer]').waitFor()
  await page.evaluate(() => {
    const now=Date.now()
    window.goal={version:2,id:'old-completed',objective:'Old completed goal',acceptance:'Old criterion',criteriaRevision:1,
      criteria:[{id:'old-c',text:'Old criterion',revision:1,state:'stale',proof:{revision:1,summary:'Old proof',sources:[{id:'old-r',stampId:'old-s',hash:'a'.repeat(64)}],receiptId:'old-claim'}}],
      evidenceResults:[],evidenceOmitted:0,evidenceBlocked:false,status:'paused',reason:'evidence',evidence:null,limits:{maxAutoRuns:20,tokenBudget:null},
      createdAt:now,updatedAt:now,autoRuns:0,tokens:10,waiting:false,executing:false,accountingAvailable:true,seq:++window.seq}
    window.store.dispatch({type:'goal_update',sessionPath:'/fixture.jsonl',goal:window.goal,goalSeq:window.seq})
    window.store.openGoalMode('/fixture.jsonl')
  })
  await page.locator('[data-main-composer]').fill('A new submitted goal after stale completion')
  await page.locator('[data-main-composer]').press('Enter')
  await page.waitForFunction(() => window.store.getState().goal.objective === 'A new submitted goal after stale completion')
  assert.equal(await page.evaluate(() => window.calls.at(-1).action), 'create')
  const sendUncommitted = async (handled = false) => {
    await page.goto(url + '?locale=en')
    const editor = page.locator('[data-main-composer]')
    await editor.waitFor()
    await page.evaluate(handled => {
      window.skipGoalCommit = true
      window.handleGoalInput = handled
      window.store.openGoalMode('/fixture.jsonl')
    }, handled)
    await editor.fill('Goal input awaiting SDK acceptance')
    await editor.press('Enter')
    await page.waitForFunction(() => window.store.getState().goal && !window.store.getState().goalUI.pending)
    return editor
  }
  const handledEditor = await sendUncommitted(true)
  assert.deepEqual(await page.evaluate(() => {
    const state = window.store.getState()
    return { messages: state.messages.length, awaiting: state.awaitingRun, status: state.goal.status, submitted: state.goalUI.submitted }
  }), { messages: 0, awaiting: false, status: 'paused', submitted: true }, 'SDK-handled input releases the provisional bubble and spinner while preserving the pending Goal')
  await handledEditor.fill('The editor remains usable')
  assert.equal(await handledEditor.textContent(), 'The editor remains usable')

  await sendUncommitted()
  assert.equal(await page.evaluate(() => window.store.getState().messages.length), 1)
  await page.evaluate(() => {
    window.store.appendOptimisticUser('Another ordinary user message', [])
    window.switchSession('/other.jsonl')
    window.publish({ status: 'paused', reason: 'user', executing: false, pendingInput: { cwd: '/tmp', files: [], imageCount: 0, available: true } })
  })
  assert.deepEqual(await page.evaluate(() => {
    const state = window.store.getState()
    return { messages: state.messages.length, awaiting: state.awaitingRun, goal: state.goal }
  }), { messages: 0, awaiting: false, goal: null }, 'a late Goal pause cannot change the foreground chat')
  await page.evaluate(() => window.store.activateCachedSession('/fixture.jsonl'))
  assert.deepEqual(await page.evaluate(() => {
    const state = window.store.getState()
    return { messages: state.messages.map(m => m.content), awaiting: state.awaitingRun, status: state.goal.status }
  }), { messages: ['Another ordinary user message'], awaiting: true, status: 'paused' }, 'cleanup pins the Goal echo identity and leaves other provisional messages intact')

  await sendUncommitted()
  await page.evaluate(() => window.publish({ status: 'cancelled', reason: 'user', executing: false }))
  assert.deepEqual(await page.evaluate(() => {
    const state = window.store.getState()
    return { messages: state.messages.length, awaiting: state.awaitingRun }
  }), { messages: 0, awaiting: false }, 'End before the first user commit releases the provisional run even without pending-input metadata')

  await sendUncommitted()
  await page.evaluate(() => {
    window.goal = { ...window.goal, status: 'paused', reason: 'interrupted', executing: false,
      pendingInput: { cwd: '/tmp', files: [], imageCount: 0, available: true }, seq: ++window.seq }
    window.store.applySnapshot({ sessionPath: '/fixture.jsonl', sessionId: 'fixture', cwd: '/tmp', messages: [], eventSequence: 2,
      model: null, thinkingLevel: 'off', isStreaming: false, goal: window.goal, goalSeq: window.seq })
  })
  assert.deepEqual(await page.evaluate(() => {
    const state = window.store.getState()
    return { messages: state.messages.length, awaiting: state.awaitingRun, status: state.goal.status }
  }), { messages: 0, awaiting: false, status: 'paused' }, 'a recovery snapshot settles unaccepted Goal input without an extra event')
  for (const locale of ['en','zh-CN','zh-TW']) {
    await page.evaluate(() => sessionStorage.clear())
    await page.goto(url + '?locale=' + locale)
    await page.waitForFunction(() => window.store !== undefined)
    await page.evaluate(() => window.store.openGoalMode('/fixture.jsonl'))
    await page.locator('[data-goal-setup-trigger]').click()
    const setup = page.locator('[data-goal-setup]')
    await setup.getByRole('textbox').fill('Apply blue style\nBlock clicks')
    const editor = page.locator('[data-main-composer]')
    await editor.fill('Make the button safe')
    await editor.press('Enter')
    await page.locator('[data-task-trigger="goal"]').click()
    const created = await page.evaluate(() => window.calls.find(c => c.action === 'create'))
    assert.deepEqual(created.criteria, [{ text:'Apply blue style' },{ text:'Block clicks' }])
    await page.evaluate(() => window.publish({ status:'paused',reason:'evidence',criteria:window.goal.criteria.map((c,i)=>({...c,state:i?'stale':'verified',
      proof:{sources:[{id:'test-id'}]}})) }))
    await page.locator('[data-goal-action="details"]').click()
    await page.locator('[data-goal-outcome="stale"]').waitFor()
    assert.equal(await page.locator('[data-goal-outcome="verified"]').count(),1)
    assert.match(await page.locator('[data-goal-criteria]').textContent(),/test-id/)
    await capture('criteria-'+locale+'.png')
    assert.equal(await page.evaluate(() => window.calls.filter(c=>c.action==='resume').length),0)
    await page.locator('[data-goal-action="editCriteria"]').click()
    await page.locator('[data-goal-panel] textarea').last().fill('Check disabled state')
    await page.locator('[data-goal-action="saveCriteria"]').click()
    await page.waitForFunction(() => window.goal.criteria[1].text === 'Check disabled state')
    assert.equal(await page.evaluate(() => window.goal.status),'paused')
  }
  assert.deepEqual(errors, [])
  console.log('PASS goals-ui: bottom-only selection, immediate and reconciled input, rejected draft isolation, local criteria and evidence, recovery, completion and End, native Resume gates, Plan and Escape in all locales')
} finally {
  await app?.close(); await server?.close(); await rm(temporary, { recursive: true, force: true })
}
