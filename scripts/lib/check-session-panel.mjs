import assert from 'node:assert/strict'

/** Exercise the actual window, including the hidden task strip and composer. */
export async function checkSessionPanel({ evaluate, send, waitFor, click, hover, pause, screenshot, reload, sidebarTrigger, railToggle }) {
  const toggle = '[data-session-panel-toggle]'
  const surface = '[data-session-panel]'
  const activitySummary = () => evaluate(`(()=>{
    const button=document.querySelector('${toggle}')
    return {
      label:button.getAttribute('aria-label'),text:button.innerText,
      icons:[...button.querySelectorAll('svg[data-app-icon]')].map(icon=>icon.dataset.appIcon),
      width:button.getBoundingClientRect().width
    }
  })()`)
  const pressAndCheck = async (selector, check) => {
    const point = await evaluate(`(()=>{
      const rect=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()
      return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}
    })()`)
    await send('Input.dispatchMouseEvent', {type:'mouseMoved', ...point})
    await send('Input.dispatchMouseEvent', {type:'mousePressed', ...point, button:'left', clickCount:1})
    try {
      await pause(250)
      await check()
    } finally {
      await send('Input.dispatchMouseEvent', {type:'mouseReleased', ...point, button:'left', clickCount:1})
    }
  }
  const moveAway = async () => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 480, y: 480 })
    await pause(200)
  }
  const order = () => evaluate(`[...document.querySelectorAll('[data-session-panel-section]')].map(el=>el.dataset.sessionPanelSection)`)
  // The native window is opaque even if the panel has no fill. Change the
  // transcript underneath it and compare the same stable area of the panel.
  async function checkOverlayCoverage() {
    const clip = await evaluate(`(()=>{
      const panel=document.querySelector('[data-session-panel=overlay]').getBoundingClientRect()
      return {x:Math.round(panel.left)+24,y:Math.round(panel.top)+12,width:240,height:96,scale:1}
    })()`)
    const scroller = "document.querySelector('.session-stage [data-slot=message-scroller]')"
    const capture = async color => {
      await evaluate(`new Promise(resolve=>{
        ${scroller}.style.backgroundColor='${color}'
        requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))
      })`)
      return (await send('Page.captureScreenshot',{clip})).data
    }
    const before = await evaluate(`${scroller}.style.backgroundColor`)
    try {
      const dark = await capture('black')
      const light = await capture('white')
      assert.ok(dark === light, 'the session panel must completely cover the transcript')
    } finally {
      await evaluate(`${scroller}.style.backgroundColor=${JSON.stringify(before)}`)
    }
  }
  const bounds = () => evaluate(`(()=>{
    const rect = sel => document.querySelector(sel)?.getBoundingClientRect().toJSON()
    return {chat:rect('[data-main-chat]'),column:rect('[data-main-chat] [role=log]'),panel:rect('[data-session-panel]'),
      bubble:rect('[data-main-chat] [data-rail-id] [data-slot=message-bubble-content]'),
      strip:rect('[data-session-tasks]'), composer:rect('[data-main-chat] [data-prompt-editor]').top,
      input:document.querySelector('[data-main-chat] [data-prompt-editor]').closest('.chat-column').getBoundingClientRect().toJSON()}
  })()`)
  const savedLayout = await evaluate("localStorage.getItem('pi-app:panel-layout')")
  await evaluate(`localStorage.setItem('pi-app:panel-layout', JSON.stringify({left:290,right:400}))`)
  await evaluate(`localStorage.setItem('pi-app:session-panel-order','["ask","bash","todo","agents"]');fixture.scenario('panel');fixture.resize(1000,800)`)
  await reload()
  await waitFor(`document.querySelector('${toggle}')?.getAttribute('aria-label')?.includes('后台任务')`)
  const actions = await evaluate(`[...document.querySelectorAll('[data-main-chat] [data-window-titlebar] button')].slice(-2).map(el=>el.dataset.titlebarAction)`)
  assert.deepEqual(actions, ['session-panel', 'always-on-top'])
  assert.equal(await evaluate(`document.querySelector('${toggle}').getAttribute('aria-expanded')`), 'false')
  await moveAway()
  const pending = await activitySummary()
  assert.match(pending.label,/子代理 1.*后台任务 1/)
  await screenshot('session-panel-closed')
  await click(toggle)
  await moveAway()
  await waitFor(`document.querySelector('[data-session-branch]')`)
  assert.deepEqual(await activitySummary(),pending,'opening the overlay keeps both activity counts and icons')
  await screenshot('session-panel-overlay')
  await checkOverlayCoverage()
  const fixedOrder = ['environment','agents','todo','bash','ask']
  assert.deepEqual(await order(), fixedOrder)
  assert.equal(await evaluate(`document.querySelector('[data-session-panel] [draggable=true]') === null`), true)
  assert.equal(await evaluate(`document.querySelector('[data-session-branch]').innerText.trim()`), 'main')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-session-changes] [data-git-file-stats] span')].map(el=>el.textContent)`), ['+128','−36'])
  const marks = await evaluate(`['one','lint','job'].map(id=>getComputedStyle(document.querySelector('[data-session-panel-row="'+id+'"] [data-status-ring]')).color)`)
  assert.equal(new Set(marks).size,3,'completed, failed and running states are distinguishable')
  assert.equal(await evaluate(`document.querySelector('[data-session-panel-section=agents] [data-app-icon="ArrowUpRight"]')`),null)
  const edge = await evaluate(`document.querySelector('.sessions-tree [data-session-row]').closest('[role=treeitem]').getBoundingClientRect().left`)
  const panelGap = () => evaluate(`(document.querySelector('[data-panel=right]')?.getBoundingClientRect().left ?? innerWidth) - document.querySelector('[data-session-panel]').getBoundingClientRect().right`)
  const narrow = await bounds()
  assert.equal(narrow.bubble.top, narrow.panel.top, 'first bubble aligns with the overlay')
  assert.equal(await panelGap(),edge, 'overlay edge mirrors the session list inset')
  assert.ok(narrow.panel.top >= narrow.strip.bottom && narrow.panel.bottom < narrow.composer, JSON.stringify(narrow))
  assert.equal(narrow.strip.height,0)
  assert.equal(narrow.panel.width,320)
  assert.ok(narrow.panel.left < narrow.column.right)
  const checklist = () => evaluate(`document.querySelector('[data-session-panel-section="todo"] > button').textContent`)
  assert.equal(await checklist(),'任务清单1/3')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-session-panel-row="one"] > span:last-child')).textDecorationLine`),'line-through')
  const todoHeading = '[data-session-panel-section="todo"] > button'
  await pressAndCheck(todoHeading, async () => {
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('${todoHeading}')).backgroundColor`), 'rgba(0, 0, 0, 0)', 'pressing a section title keeps its background clear')
  })
  assert.equal(await evaluate(`!!document.querySelector('[data-session-panel-row="one"]')`), false)
  assert.equal(await checklist(),'任务清单1/3')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await waitFor(`!document.querySelector('${surface}')`)
  assert.equal(await evaluate(`document.activeElement === document.querySelector('${toggle}')`), true)
  // The fixture holds back fresh Git results. Both rows must be there on the first frame.
  const firstFrame = await evaluate(`new Promise(resolve=>{
    document.querySelector('${toggle}').click()
    requestAnimationFrame(()=>resolve({
      branch:document.querySelector('[data-session-branch]')?.innerText.trim(),
      height:document.querySelector('${surface}')?.offsetHeight
    }))
  })`)
  assert.equal(firstFrame.branch,'main')
  await pause(400)
  assert.equal(firstFrame.height, (await bounds()).panel.height)
  await click('[data-main-chat] [data-prompt-editor]')
  assert.equal(await evaluate(`!!document.querySelector('${surface}')`), false)
  await evaluate(`fixture.event({type:'goal_update',sessionPath:'/fixture/chat-0',goalSeq:1,goal:{
    id:'goal',objective:'Check layout',criteriaRevision:1,criteria:[{id:'c',revision:1,text:'Confirm widths',state:'pending'}],
    limits:{tokenBudget:null,maxAutoRuns:10},status:'paused',reason:'user',tokens:0,autoRuns:0,accountingAvailable:true,executing:false
  }})`)
  await click(toggle)
  await click('[data-session-panel-section="goal"] [data-session-panel-row] button')
  await waitFor(`document.querySelector('[data-task-panel="goal"][aria-hidden=false] [data-goal-action]')`)
  await click('[data-task-panel-header] button')
  assert.equal(await evaluate(`document.activeElement === document.querySelector('${toggle}')`), true)
  await evaluate(`fixture.event({type:'goal_update',sessionPath:'/fixture/chat-0',goalSeq:2,goal:null})`)

  await evaluate('fixture.resize(1320,880)')
  await pause(250)
  // A 1710px desktop with the sessions divider at 290px leaves exactly two
  // equal margins. Toggling the panel must keep both reading and input edges.
  await send('Emulation.setDeviceMetricsOverride', { width:1710, height:1006, deviceScaleFactor:2, mobile:false })
  await waitFor(`document.querySelector('[data-session-panel="docked"]')`)
  await moveAway()
  const desktop = await bounds()
  assert.deepEqual(await activitySummary(),pending,'the docked panel keeps the same activity summary')
  assert.equal(desktop.bubble.top, desktop.panel.top, 'first bubble aligns with the docked panel')
  assert.equal(desktop.chat.left,290)
  assert.equal(desktop.column.width,688)
  assert.equal(desktop.column.left - desktop.chat.left, desktop.chat.right - desktop.column.right)
  assert.equal(desktop.panel.left - desktop.column.right,40)
  await screenshot('session-panel-full')
  await click(toggle)
  const closed = await bounds()
  assert.deepEqual(await activitySummary(),pending,'closing the dock leaves the title button in place')
  assert.equal(closed.panel,undefined)
  assert.equal(closed.bubble.top, desktop.bubble.top, 'closing the panel preserves the transcript top')
  for (const part of ['column','input']) {
    assert.equal(closed[part].left,desktop[part].left)
    assert.equal(closed[part].width,desktop[part].width)
  }
  await moveAway()
  await screenshot('session-panel-full-closed')
  await click(toggle)
  // Drive the actual rail in both directions. Its width crosses the docking
  // threshold, where a second gutter animation used to reverse the text edge.
  let slope
  for (const width of [1710, 1420, 1560]) {
    if (width !== 1710) {
      await send('Emulation.setDeviceMetricsOverride', { width, height:1006, deviceScaleFactor:2, mobile:false })
      await pause(250)
    }
    for (const opening of [true, false]) {
      const frames = await evaluate(`new Promise(resolve=>{
        const chat=document.querySelector('[data-main-chat]')
        const column=chat.querySelector('[role=log]')
        const input=chat.querySelector('[data-prompt-editor]').closest('.chat-column')
        const start=performance.now(), frames=[]
        function sample(){
          const text=column.getBoundingClientRect(), box=input.getBoundingClientRect()
          const panel=chat.querySelector('[data-session-panel=docked]')
          const opacity=panel?.checkVisibility({visibilityProperty:true})?Number(getComputedStyle(panel).opacity):0
          frames.push({width:chat.getBoundingClientRect().width,left:text.left,size:text.width,input:box.left,opacity})
          if(performance.now()-start<480) requestAnimationFrame(sample)
          else resolve(frames)
        }
        sample()
        document.querySelector('${railToggle}').click()
      })`)
      const first = frames[0], last = frames.at(-1)
      const path = frames.map(f=>Math.round(f.left)).join(' → ')
      assert.equal(await evaluate(`!!document.querySelector('[data-session-panel=docked]')`),!opening)
      assert.ok(frames.some(f=>Math.abs(f.width-first.width)>1 && Math.abs(f.width-last.width)>1),'sampled moving rail')
      assert.ok(frames.every(f=>Math.abs(f.left-f.input)<1 && Math.abs(f.size-first.size)<1),'stable and aligned reading column')
      assert.ok(frames.every((f,i)=>!i||(f.left-frames[i-1].left)*(opening?-1:1)>=-1),'text moved backwards: '+path)
      if (opening) {
        assert.ok(frames.every(f=>f.width===first.width || f.opacity===0),'panel clears before the rail moves')
      } else {
        assert.ok(frames.some(f=>f.width<last.width && f.opacity>0),'panel returns before the rail stops')
        assert.ok(frames.every(f=>f.opacity===0 || last.width-f.width<=40),'panel fades in only inside its clearance')
        assert.equal(last.opacity,1)
      }
      slope=(last.left-first.left)/(last.width-first.width)
      assert.ok(frames.every(f=>Math.abs(f.left-first.left-(f.width-first.width)*slope)<1),'text must follow rail width: '+path)
    }
  }
  // Reverse before the rail settles. The text must retrace the same line.
  const reversal = await evaluate(`new Promise(resolve=>{
    const chat=document.querySelector('[data-main-chat]')
    const column=chat.querySelector('[role=log]')
    const button=document.querySelector('${railToggle}')
    const start=performance.now(), frames=[]
    let reversed=false
    function sample(){
      const width=chat.getBoundingClientRect().width
      frames.push([width,column.getBoundingClientRect().left])
      if (!reversed && width<frames[0][0]-30) {reversed=true;button.click()}
      if(performance.now()-start<680) requestAnimationFrame(sample)
      else resolve(frames)
    }
    sample()
    button.click()
  })`)
  assert.ok(reversal.some(([width])=>width<reversal[0][0]-30))
  assert.deepEqual(reversal.at(-1),reversal[0])
  assert.ok(reversal.every(([width,left])=>Math.abs(left-reversal[0][1]-(width-reversal[0][0])*slope)<1),JSON.stringify(reversal))
  assert.equal(await evaluate(`document.querySelector('[data-session-panel=docked]')?.checkVisibility({ opacityProperty:true, visibilityProperty:true })`),true)
  // With animations off, the first layout at the new rail width must already
  // have the final dock and gutters. The next animation frame can be too late.
  await evaluate("localStorage.setItem('pi-app:reduce-motion','on')")
  await reload()
  await waitFor(`document.documentElement.dataset.reduceMotion==='true' && document.querySelector('[data-session-panel=docked]')`)
  for (const opening of [true, false]) {
    const frames = await evaluate(`new Promise(resolve=>{
      const chat=document.querySelector('[data-main-chat]')
      const column=chat.querySelector('[role=log]')
      const input=chat.querySelector('[data-prompt-editor]').closest('.chat-column')
      const frames=[]
      function sample(){
        const panel=chat.querySelector('[data-session-panel=docked]')
        frames.push({
          width:chat.clientWidth, left:column.getBoundingClientRect().left, input:input.getBoundingClientRect().left,
          panel:!!panel?.checkVisibility({visibilityProperty:true,opacityProperty:true})
        })
      }
      const observer=new ResizeObserver(sample)
      observer.observe(chat)
      sample()
      document.querySelector('${railToggle}').click()
      setTimeout(()=>{observer.disconnect();sample();resolve(frames)},250)
    })`)
    const first = frames[0], last = frames.at(-1)
    assert.equal(first.panel, opening)
    assert.equal(last.panel, !opening)
    assert.equal(Math.abs(last.width-first.width),400)
    assert.equal(last.left,last.input)
    for (const frame of frames) {
      assert.deepEqual(frame,frame.width===first.width ? first : last, 'instant rail must not flash the dock or bounce the text: '+JSON.stringify(frames))
    }
  }
  // Running work stays visible even when the rail and panel move instantly.
  await evaluate(`fixture.event({type:'agent_start',sessionPath:'/fixture/chat-0',todos:{
    toolCallId:'list',items:[{id:'two',content:'检查窄窗口',status:'in_progress'}]}})`)
  await waitFor(`document.querySelector('[data-session-panel-section=todo] [data-status-ring=running]')`)
  const activityPose = () => evaluate(`(()=>{
    const ring = section => document.querySelector('[data-session-panel-section='+section+'] [data-status-ring=running]')
    return {
      border:getComputedStyle(document.querySelector('${toggle}'),'::before').backgroundImage,
      agents:getComputedStyle(ring('agents')).transform,
      todo:getComputedStyle(ring('todo')).transform,
      bash:getComputedStyle(ring('bash')).transform,
      settled:getComputedStyle(document.querySelector('${surface} [data-status-ring=success]')).transform
    }
  })()`)
  const before = await activityPose()
  await pause(180)
  const after = await activityPose()
  for (const key of ['border','agents','todo','bash']) {
    assert.notEqual(after[key],before[key],key+' still indicates running work with interface animations off')
  }
  assert.equal(after.settled,before.settled,'completed work stays still')
  await evaluate(`fixture.event({type:'agent_settled',sessionPath:'/fixture/chat-0'})`)
  await evaluate("localStorage.removeItem('pi-app:reduce-motion')")
  await reload()
  await send('Emulation.clearDeviceMetricsOverride')
  await evaluate(savedLayout === null ? "localStorage.removeItem('pi-app:panel-layout')" : `localStorage.setItem('pi-app:panel-layout',${JSON.stringify(savedLayout)})`)
  await pause(400)
  await click(sidebarTrigger)
  const fullWidth = `document.querySelector('[data-main-chat]').offsetWidth === innerWidth`
  await waitFor(fullWidth)
  await waitFor(`document.querySelector('[data-session-panel="docked"]')`)
  await moveAway()
  await screenshot('session-panel-docked')
  const wide = await bounds()
  assert.ok(wide.panel.left > wide.column.right && wide.panel.right <= wide.chat.right, JSON.stringify(wide))
  assert.equal(wide.input.left, wide.column.left)
  assert.equal(wide.input.width, wide.column.width)
  assert.equal(wide.panel.width,320)
  assert.equal(await panelGap(),edge, 'docked edge mirrors the session list inset')
  assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('${surface}')).boxShadow`),'none')
  assert.deepEqual(await order(), fixedOrder)
  const centers = await evaluate(`[...document.querySelectorAll('[data-session-panel-section="todo"] > button,[data-session-panel-section="todo"] li')].map(el=>{const r=el.getBoundingClientRect();return r.y+r.height/2})`)
  assert.deepEqual(centers.map(y=>y-centers[0]), [0,28,56,84])
  await click(toggle)
  const centered = await bounds()
  assert.equal(centered.panel, undefined)
  assert.equal(centered.column.width, wide.column.width)
  assert.ok(centered.column.left > wide.column.left)
  await evaluate("localStorage.setItem('theme','light')")
  await reload()
  await click(sidebarTrigger)
  await waitFor(fullWidth)
  assert.equal(await evaluate(`!!document.querySelector('${surface}')`), false, 'the dock preference survives reload')
  await click(toggle)
  assert.deepEqual(await order(), fixedOrder)
  await moveAway()
  await screenshot('session-panel-light')
  const directory = '[data-session-panel-section="environment"] button[aria-label*="/workspace/pi-app"]'
  for (const selector of [directory+' span:first-of-type',directory+' span:last-of-type','[data-session-branch] span']) {
    await hover(selector)
    await pause(600)
    assert.equal(await evaluate(`!!document.querySelector('[role=tooltip]')`),false,'no hover popup on '+selector)
  }
  await moveAway()
  await hover('[data-session-panel-section="agents"] [data-subagent-open]')
  await pause(250)
  assert.ok(await evaluate(`document.querySelector('[role=tooltip]')?.textContent.includes('检查侧边栏的键盘导航')`),
    'the subagent description appears promptly on first hover')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-session-panel-section=agents] [data-session-panel-row] button')].map(button=>button.dataset.subagentOpen)`),
    ['child'], 'the whole running subagent row has a single action to open its session')
  await screenshot('session-panel-agent-tooltip')
  await moveAway()
  const job = '[data-session-panel-row="job"]'
  const timeState = () => evaluate(`(()=>{
    const row=document.querySelector('${job}')
    const time=row.querySelector('[data-activity-time]')
    const arrow=row.querySelector('[data-app-icon="ChevronDown"]')
    return {
      time:time.checkVisibility({visibilityProperty:true,opacityProperty:true}),
      arrow:arrow.checkVisibility({visibilityProperty:true,opacityProperty:true}),
      gap:row.getBoundingClientRect().right-time.getBoundingClientRect().right
    }
  })()`)
  assert.deepEqual(await timeState(),{time:true,arrow:false,gap:6})
  const jobPaint = () => evaluate(`(()=>{
    const row=document.querySelector('${job} > div'), trigger=row.querySelector('button')
    return [row,trigger].map(el=>getComputedStyle(el).backgroundColor)
  })()`)
  const resting = await jobPaint()
  await hover(job+' button')
  await pause(650)
  assert.deepEqual(await timeState(),{time:false,arrow:true,gap:6})
  assert.equal(await evaluate(`!!document.querySelector('[role=tooltip]')`),false)
  await screenshot('session-panel-hover')
  const highlighted = await jobPaint()
  assert.notEqual(highlighted[0],resting[0],'the whole row highlights')
  assert.equal(highlighted[1],resting[1],'the command has no independent hover fill')
  await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:480, y:480 })
  const fading = await evaluate(`new Promise(resolve=>{
    const row=document.querySelector('${job} > div'), trigger=row.querySelector('button')
    const start=performance.now(), frames=[]
    function sample(){
      frames.push([row,trigger].map(el=>getComputedStyle(el).backgroundColor))
      if(performance.now()-start<300)requestAnimationFrame(sample)
      else resolve(frames)
    }
    sample()
  })`)
  assert.ok(fading.every(([,command])=>command===resting[1]),'no partial background remains after leaving the row')
  assert.deepEqual(fading.at(-1),resting)
  await hover(job+' button')
  await pressAndCheck(job+' [data-app-icon="ChevronDown"]', async () => {
    const pressed = await jobPaint()
    assert.notEqual(pressed[0],highlighted[0],'pressing the arrow changes the entire row fill')
    assert.equal(pressed[1],resting[1],'the command has no independent pressed fill')
  })
  await moveAway()
  assert.deepEqual(await timeState(),{time:true,arrow:false,gap:6})
  await waitFor(`document.querySelector('${job}').textContent.includes('Checking application types')`)
  assert.equal(await evaluate(`document.querySelector('${job} [data-bash-command]').textContent.trim()`),'npm run typecheck')
  const jobDetails = id => evaluate(`document.querySelector('[data-session-panel-row="' + ${JSON.stringify(id)} + '"] [data-bash-open-log]').parentElement.textContent`)
  assert.equal(await jobDetails('job'),'打开日志')
  await click('[data-session-panel-row="job"] button')
  await click('[data-session-panel-row="last"] button')
  assert.equal(await jobDetails('last'),'退出码 0打开日志')
  await waitFor(`document.querySelector('[data-session-panel-row="last"]').textContent.includes('Build completed successfully')`)
  assert.equal(await evaluate(`document.querySelector('[data-session-panel-row="last"] [data-bash-command]').textContent.trim()`),'npm run build')
  const logButton = '[data-session-panel-row="last"] [data-bash-open-log]'
  const logPaint = () => evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${logButton}'));return {fill:s.backgroundColor,color:s.color}})()`)
  await moveAway()
  const idleLog = await logPaint()
  await hover(logButton)
  await pause(250)
  const hoverLog = await logPaint()
  assert.equal(hoverLog.fill,idleLog.fill,'Open log has no hover fill')
  assert.notEqual(hoverLog.color,idleLog.color,'Open log text highlights on hover')
  await pressAndCheck(logButton, async () => {
    assert.deepEqual(await logPaint(),hoverLog,'pressing Open log keeps only the text highlight')
  })
  await waitFor(`fixture.log().then(path => path === '/fixture/last.log')`)
  assert.equal(await evaluate('fixture.log()'),'/fixture/last.log')
  await moveAway()
  await screenshot('session-panel-details')
  await click('[data-session-panel-row="last"] button')
  await click('[data-session-panel-row="scope"] button')
  await waitFor(`document.querySelector('${surface}').textContent.includes('macOS')`)
  await click('[data-session-panel-row="scope"] button')
  const stop = '[data-session-panel-row="job"] [data-activity-stop]'
  await hover(job+' button')
  await click(stop)
  assert.equal(await evaluate(`document.querySelector('${stop}')?.dataset.activityStop`), 'confirm')
  await click(stop)
  await waitFor(`document.querySelector('[data-session-panel-row="job"] [data-status-ring="cancelled"]')`)
  await waitFor(`document.querySelector('${toggle}').innerText.includes('子代理')`)
  await click(toggle)
  assert.doesNotMatch(await evaluate(`document.querySelector('${toggle}').getAttribute('aria-label')`), /后台任务/)
  await click(toggle)
  await click('[data-session-changes]')
  await waitFor(`document.querySelector('[data-git-pane] [data-git-files]')`)
  if (await evaluate(`document.querySelector('${toggle}').getAttribute('aria-expanded')==='false'`)) await click(toggle)
  await moveAway()
  assert.equal(await panelGap(),edge,'an open rail replaces the window as the end edge')
  assert.equal(await evaluate(`document.querySelector('[data-git-summary] [data-git-file-stats]').innerText === document.querySelector('[data-session-changes] [data-git-file-stats]').innerText`),true)
  await screenshot('session-panel-rail')
  await checkOverlayCoverage()
  await click('[data-sidebar-tab="git"] button[aria-label="关闭 Git"]')
  await waitFor(`document.querySelector('[data-session-panel="docked"]')`)
  // Exercise both directions on a list long enough to fold.
  await evaluate(`fixture.event({type:'subagents_update',sessionPath:'/fixture/chat-0',
    subagents:Array.from({length:9},(_,i)=>({sessionId:'done-'+i,runId:'run-done-'+i,sessionPath:'/fixture/done-'+i,
      description:'Review '+i,status:'completed',createdAt:new Date(Date.now()-120000).toISOString(),seq:1}))})`)
  const more = '[data-session-panel-section=agents] > button[aria-expanded]:last-child'
  await waitFor(`document.querySelector('${more}')`)
  const moreStyle = () => evaluate(`(()=>{
    const button=document.querySelector('${more}'), style=getComputedStyle(button)
    return {color:style.color,icon:getComputedStyle(button.querySelector('svg')).color,
      fill:style.backgroundColor,foreground:getComputedStyle(document.body).color}
  })()`)
  for (const expanded of [false,true]) {
    await moveAway()
    assert.equal(await evaluate(`document.querySelector('${more}').getAttribute('aria-expanded')`),String(expanded))
    const idle = await moreStyle()
    await hover(more)
    await pause(250)
    const over = await moreStyle()
    assert.notEqual(over.color,idle.color)
    assert.equal(over.color,over.foreground)
    assert.equal(over.icon,over.color)
    assert.equal(over.fill,'rgba(0, 0, 0, 0)','expansion controls keep a transparent background on hover')
    await screenshot(expanded ? 'session-panel-show-less' : 'session-panel-show-more')
    await click(more)
  }
  await moveAway()
  await evaluate(`fixture.event({type:'agent_start',sessionPath:'/fixture/chat-0',todos:{toolCallId:'long',items:
    Array.from({length:32}, (_,i)=>({id:'task-'+i,content:i===1?'Check '+('nested/path/'.repeat(12)):'Check '+i,status:i===2?'in_progress':'pending'}))}})`)
  const todo = '[data-session-panel-section="todo"]'
  await waitFor(`document.querySelector('${todo} [data-session-panel-row="task-2"]')`)
  assert.ok(await evaluate(`(()=>{const row=document.querySelector('[data-session-panel-row="task-1"]');return row.offsetHeight > 48 && row.scrollWidth <= row.clientWidth})()`),'long items wrap')
  assert.equal(await evaluate(`document.querySelectorAll('${todo} [data-session-panel-row]').length`), 32)
  const tall = await bounds()
  assert.ok(tall.panel.bottom < tall.composer, 'the expanded panel stays above the composer')
  assert.ok(await evaluate(`(()=>{const el=document.querySelector('${surface} [data-fade-scroll]'); el.scrollTop=100;return el.scrollTop>0})()`), 'the panel scrolls independently')
  await evaluate(`fixture.event({type:'agent_settled',sessionPath:'/fixture/chat-0'})`)
  await click(sidebarTrigger)
  await evaluate(`localStorage.setItem('theme','dark');fixture.scenario('project')`)
  await reload()
  await click(toggle)
  assert.deepEqual(await order(), ['environment'], 'no Git or activity rows for a plain directory')
  assert.equal(await evaluate(`document.querySelector('[data-session-branch], [data-session-changes]')`),null)
  await click(toggle)
  console.log('PASS: session panel layout, fixed groups, Git summary, goals, job logs, focus return and scroll')
}
