/** Composer-height scroll following: isolated Electron + real ChatView/Composer.
 *
 * When the composer grows or shrinks with attachments or the queue, the
 * transcript viewport above it must keep a reader who is at the live edge
 * pinned to the bottom — instantly — and leave a reader who scrolled away
 * exactly where they were. Covers both directions for the image tray and the
 * file card. Also checks first-frame transcript layout when sending a draft
 * and preserves the live edge when toggling Mermaid previews or code wrapping.
 */
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { _electron } from 'playwright-core'
import electron from 'electron'

const repo = fileURLToPath(new URL('..', import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), 'pith-scroll-'))

// A 1x1 PNG: the image intake only needs bytes a FileReader can decode.
const pngPath = join(temporary, 'attach-a.png')
await writeFile(pngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const pngPathB = join(temporary, 'attach-b.png')
await writeFile(pngPathB, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const txtPath = join(temporary, 'notes.txt')
await writeFile(txtPath, 'attachment scroll check\n')

const fixture = String.raw`<!doctype html><html><body style="margin:0"><div id="root"></div><script type="module">
import React from 'react'; import {createRoot} from 'react-dom/client';
import {Composer} from '/src/components/app/Composer.tsx';
import {ChatView} from '/src/components/app/ChatView.tsx';
import {AskUserPanel} from '/src/components/app/AskUserPanel.tsx';
import {ImagePreviewProvider} from '/src/components/app/ImagePreview.tsx';
import {PiStore} from '/src/state/pi-store.ts';
import {I18nProvider} from '/src/i18n/index.tsx'; import '/src/styles.css';
const h=React.createElement;
localStorage.setItem('pi-app:locale','en');
window.sent=[];
window.plan={seq:1,mode:'normal',planId:null,latest:null,revisionPending:false,approval:null,configuredSandboxMode:'workspace-write',effectiveSandboxMode:'workspace-write',shellEnforcement:'full',blockers:{switch:[],submit:[],approve:[]}};
window.pi={
 setSessionMode:async()=>({ok:true,value:window.plan}),
 prompt:async payload=>{window.sent.push(payload);return {accepted:true}},
 searchFiles:async()=>[],queueAction:async()=>{},onBashTask:()=>()=>{},listBashTasks:async()=>[],
 pathForFile:file=>'/tmp/'+file.name,
 readFile:async path=>({path,relPath:'src/'+path.split('/').pop(),kind:'text',size:321}),
 readPlanDocument:async()=>({ok:false,code:'not-found'}),
 approvePlan:async()=>({ok:false,code:'busy',blockers:['busy']}),
 exportPlan:async()=>({ok:true,value:{cancelled:true}})};
window.store=new PiStore();
const turns=[];
const params=new URLSearchParams(location.search);
const withFiles=params.has('files');
const fence=(language,source)=>'\x60\x60\x60'+language+'\n'+source+'\n\x60\x60\x60';
const lastReply=params.has('mermaid')
 ? fence('mermaid','flowchart TD\n'+Array.from({length:4},(_,i)=>'  N'+i+' --> N'+(i+1)).join('\n'))
 : params.has('code') ? fence('javascript','const message = "'+'long line of code '.repeat(120)+'";\nconsole.log(message);\nconsole.log(message.length);') : null;
for(let i=params.has('short')?27:0;i<28;i++){
 const timestamp=1000+i*100;
 const changeScopeId='scope-'+i;
 turns.push({role:'user',content:'Question '+i+' — how does the composer attachment tray behave when it grows?',timestamp});
 if(withFiles&&i===27){
  const writes=[0,1,2].map(n=>({type:'toolCall',id:'write-'+n,name:'write',arguments:{path:'/tmp/src/file-'+n+'.ts',content:'export const value = '+n+';\n'}}));
  turns.push({role:'assistant',timestamp:timestamp+10,stopReason:'toolUse',changeScopeId,content:writes});
  for(const [n,write] of writes.entries()){
   turns.push({role:'toolResult',toolCallId:write.id,toolName:'write',timestamp:timestamp+20+n,content:[],isError:false});
  }
 }
 turns.push({role:'assistant',timestamp:timestamp+50,stopReason:'stop',changeScopeId,content:[{type:'text',text:(i===27 && lastReply) || 'Answer '+i+'. The transcript needs enough rows to overflow the viewport so the scroll-following behavior is observable. Padding sentence for turn '+i+'.'}]});
}
// A settled snapshot retains the previous change scope, just like a store
// that has observed agent_start and agent_settled for the preceding turn.
window.store.applySnapshot({sessionPath:'/fixture.jsonl',sessionId:'fixture',cwd:'/tmp',projectless:false,model:null,thinkingLevel:'off',isStreaming:false,activeChangeScopeId:'scope-27',eventSequence:1,plan:window.plan,messages:turns});
function App(){
 const [plan]=React.useState(window.plan);
 const [showQuestion,setShowQuestion]=React.useState(false);
 const [scrollResetKey,setScrollResetKey]=React.useState(0);
 const shell=React.useSyncExternalStore(window.store.subscribe,window.store.getShell);
 const onSend=payload=>{setScrollResetKey(value=>value+1);return window.store.sendPrompt(payload)};
 const [queued,setQueued]=React.useState({steering:[],followUp:[]});
 window.setShowQuestion=setShowQuestion;
 window.setQueued=setQueued;
 return h(I18nProvider,null,h(ImagePreviewProvider,null,
  h('div',{id:'conversation',className:'chat-layout',style:{display:'flex',flexDirection:'column',height:'760px',width:'720px',margin:'0 auto'}},
   h('div',{style:{flex:'1 1 0%',minHeight:0,display:'flex',flexDirection:'column'}},
    h(ChatView,{store:window.store,scrollResetKey})),
   showQuestion?h(AskUserPanel,{request:{requestId:'alignment',sessionPath:'/fixture.jsonl',createdAt:0,questions:[{question:'Which layout should we use?',options:[{label:'Compact'},{label:'Regular'}]}]},onEngage:()=>{},onRespond:()=>{}}):null,
   h(Composer,{models:[],model:null,thinkingLevel:'off',availableThinkingLevels:['off'],busy:shell.isStreaming,plan,sessionPath:'/fixture.jsonl',queued,onSend,onQueue:p=>window.sent.push(p),onRecallQueue:async()=>[],onModelChange:()=>{},onThinkingLevelChange:()=>{}}))));
}
createRoot(document.getElementById('root')).render(h(App));
</script></body></html>`

let server, app
const errors = []
try {
  server = await createServer({ configFile: false, root: join(repo, 'src/renderer'), cacheDir: join(temporary, 'vite'), logLevel: 'error',
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react(), tailwindcss(), { name: 'scroll-fixture', configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/__scroll.html') return next()
        res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__scroll.html', fixture))
      })
    } }], server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  const url = server.resolvedUrls.local[0] + '__scroll.html'
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});app.whenReady().then(()=>{const win=new BrowserWindow({width:900,height:900,show:false,webPreferences:{contextIsolation:false}});win.loadURL(${JSON.stringify(url)});});`)
  app = await _electron.launch({ executablePath: electron, args: [main], env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } })
  const page = await app.firstWindow()
  page.on('pageerror', error => errors.push(String(error)))

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(url)
  const viewport = page.locator('[data-slot="message-scroller"] section')
  await viewport.waitFor()
  await page.evaluate(() => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    window.scrollTrace = []
    const record = kind => {
      window.scrollTrace.push({ kind, at: Math.round(performance.now()), top: v.scrollTop, height: v.scrollHeight, client: v.clientHeight, distance: v.scrollHeight - v.scrollTop - v.clientHeight })
      if (window.scrollTrace.length > 24) window.scrollTrace.shift()
    }
    v.addEventListener('scroll', () => record('scroll'))
    new ResizeObserver(() => record('resize')).observe(v)
  })
  const state = () => page.evaluate(() => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    return { top: v.scrollTop, height: v.scrollHeight, client: v.clientHeight, distance: v.scrollHeight - v.scrollTop - v.clientHeight, thumbs: document.querySelectorAll('form img').length, cards: document.querySelectorAll('[data-attachment-card]').length }
  })
  // A DOM predicate can resolve before ResizeObserver's pre-paint delivery.
  // Sample the first painted frame, after that delivery (no smooth-scroll wait).
  const afterPaint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))))

  // Focus changes only the outer frame's color in both themes.
  const surface = () => page.evaluate(() => {
    const editor=document.querySelector('[data-prompt-editor]')
    const form=editor.closest('form'), style=getComputedStyle(form)
    const bounds=form.getBoundingClientRect()
    const editorEdges = []
    for (let node = editor; node !== form; node = node.parentElement) {
      const style = getComputedStyle(node)
      const painted = []
      for (const edge of ['border-top', 'border-right', 'border-bottom', 'border-left', 'outline']) {
        const [width, kind, color] = ['width', 'style', 'color'].map(part => style.getPropertyValue(`${edge}-${part}`))
        if (parseFloat(width) > 0 && !['none', 'hidden'].includes(kind) && !['transparent', 'rgba(0, 0, 0, 0)'].includes(color)) {
          painted.push(`${edge}: ${width} ${kind} ${color}`)
        }
      }
      if (style.boxShadow !== 'none') painted.push(`box-shadow: ${style.boxShadow}`)
      if (painted.length) editorEdges.push({ node: node.tagName, className: node.className, painted })
    }
    return {fill:style.backgroundColor,pageFill:getComputedStyle(form.closest('.chat-gutter')).backgroundColor,
      borders:[style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth],
      color:style.borderColor,shadow:style.boxShadow,transition:style.transitionDuration,transform:style.transform,
      editorEdges,
      bounds:[bounds.x,bounds.y,bounds.width,bounds.height]}
  })
  const frameWidth = await page.evaluate(() => matchMedia('(min-resolution: 2dppx)').matches ? 0.5 : 1)
  for (const dark of [false,true]) {
    await page.mouse.move(0, 0)
    await page.evaluate(dark => {
      document.documentElement.classList.toggle('dark',dark)
      document.querySelector('[data-prompt-editor]').blur()
    },dark)
    await afterPaint()
    const before=await surface()
    assert.equal(before.pageFill,dark ? 'rgb(21, 21, 23)' : 'rgb(255, 255, 255)', 'the chat gutter stays on the canvas')
    assert.equal(before.fill,dark ? 'rgb(44, 44, 46)' : 'rgb(255, 255, 255)', 'the composer uses layer two; its edge and soft shadow separate it in light mode')
    assert.deepEqual(before.borders,Array(4).fill(`${frameWidth}px`))
    assert.equal(before.color, dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.1)', 'one level-two stroke encloses the composer')
    assert.match(before.shadow, /0px 4px 16px 0px/, 'the outer frame casts a short soft shadow')
    assert.match(before.shadow, /0px 0px 24px 0px/, 'the composer also has a broad ambient shadow')
    assert.equal(before.transition,'0s')
    assert.deepEqual(before.editorEdges, [], 'the editor and its wrappers carry no painted lines at rest')
    await page.locator('[data-prompt-viewport]').hover()
    await afterPaint()
    assert.deepEqual(await surface(), before, 'hover keeps the composer frame unchanged')
    await page.mouse.move(0, 0)
    await page.evaluate(() => {
      const editor=document.querySelector('[data-prompt-editor]')
      window.surfaceEditor=editor
      editor.focus({preventScroll:true})
      const range=document.createRange();range.selectNodeContents(editor);range.collapse(false)
      getSelection().removeAllRanges();getSelection().addRange(range)
    })
    await afterPaint()
    assert.deepEqual(await surface(),before,'focus keeps the composer frame unchanged')
    assert.ok(await page.evaluate(() => document.activeElement===window.surfaceEditor && getSelection().anchorNode===window.surfaceEditor),'native focus and selection survive')
    await page.evaluate(() => window.surfaceEditor.blur())
    await afterPaint()
    assert.deepEqual(await surface(),before,'blur restores the resting composer frame')
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'))

  // The browser stays wide while the conversation shrinks, as when a rail
  // opens. Requests, transcript and editor must retain the same two edges.
  await page.evaluate(() => { window.originalEditor=document.querySelector('[data-prompt-editor]'); window.setShowQuestion(true) })
  await page.locator('[data-ask-user="alignment"]').waitFor()
  for (const width of [820, 620, 480, 720]) {
    await page.evaluate(width => { document.getElementById('conversation').style.width=width+'px' }, width)
    await afterPaint()
    const columns = await page.evaluate(() => {
      const rect=el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right,width:r.width}}
      return {
        transcript:rect(document.querySelector('[data-slot="message-scroller"] .chat-column')),
        editor:rect(document.querySelector('[data-prompt-editor]').closest('form')),
        request:rect(document.querySelector('[data-ask-user="alignment"] .chat-column')),
        stable:window.originalEditor===document.querySelector('[data-prompt-editor]')
      }
    })
    for (const part of ['editor','request']) {
      assert.ok(Math.abs(columns.transcript.left-columns[part].left)<=1 && Math.abs(columns.transcript.right-columns[part].right)<=1, `${width}px conversation aligns ${part}: ${JSON.stringify(columns)}`)
    }
    assert.ok(columns.stable, 'resizing preserves the native editor')
    assert.ok(columns.transcript.width<=688, 'reading column stays bounded')
    if (width === 820) assert.equal(columns.transcript.width, 688, 'the wide conversation uses the full reading width')
  }
  await page.locator('[data-ask-user-action="collapse"]').click()
  await afterPaint()
  assert.ok(await page.evaluate(() => Math.abs(document.querySelector('[data-ask-user="alignment"] .chat-column').getBoundingClientRect().left-document.querySelector('[data-prompt-editor]').closest('form').getBoundingClientRect().left)<=1), 'collapsed questions keep the shared alignment')
  await page.evaluate(() => window.setShowQuestion(false))
  await afterPaint()
  const scrollTo = (top) => page.evaluate((next) => new Promise(resolve => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    const previous = v.scrollTop
    const painted = () => requestAnimationFrame(() => setTimeout(resolve, 0))
    // Setting scrollTop queues a native scroll event. Delivering a synthetic
    // event first leaves that native event pending until the next resize, when
    // it can mistake the new composer height for the reader scrolling away.
    const onScroll = () => painted()
    v.addEventListener('scroll', onScroll, { once: true })
    v.scrollTop = next
    if (v.scrollTop === previous) {
      v.removeEventListener('scroll', onScroll)
      painted()
    }
  }), top)
  const scrollAway = async () => {
    // A reader's wheel gesture cancels the scroller's programmatic follow
    // before the native scroll arrives. Setting scrollTop alone skips that.
    await viewport.hover()
    await page.mouse.wheel(0, -100_000)
    await page.waitForFunction(() => document.querySelector('[data-slot="message-scroller"] section').scrollTop === 0)
    await page.mouse.wheel(0, 50)
    await page.waitForFunction(() => document.querySelector('[data-slot="message-scroller"] section').scrollTop > 0)
    await afterPaint()
    return (await state()).top
  }

  // The transcript overflows and opens pinned to the live edge.
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    return v && v.scrollHeight > v.clientHeight && v.scrollHeight - v.scrollTop - v.clientHeight <= 1
  })

  // 1. Following + grow (image paste): the live edge is kept INSTANTLY — the
  // assertion runs after the first paint with the thumbnail, so a delayed or
  // smooth follow-up scroll would still measure the gap.
  await page.setInputFiles('input[accept="image/*"]', pngPath)
  await page.waitForFunction(() => document.querySelectorAll('form img').length === 1)
  await afterPaint()
  const grown = await state()
  assert.ok(grown.distance <= 1, 'at the bottom, an attached image keeps the transcript pinned immediately: ' + JSON.stringify(grown))

  // 2. Away + grow: a reader who scrolled up keeps their exact position.
  const awayTop = await scrollAway()
  await page.setInputFiles('input[accept="image/*"]', pngPathB)
  await page.waitForFunction(() => document.querySelectorAll('form img').length === 2)
  await afterPaint()
  const awayGrown = await state()
  assert.equal(awayGrown.top, awayTop, 'scrolled away, another attachment never moves the scrollbar: ' + JSON.stringify(awayGrown))

  // 3. Following + shrink (removing the last image collapses the tray): still pinned.
  await scrollTo(Number.MAX_SAFE_INTEGER)
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    return v.scrollHeight - v.scrollTop - v.clientHeight <= 1
  })
  for (const name of ['attach-a.png', 'attach-b.png']) {
    await page.getByRole('button', { name: `Preview image ${name}` }).hover()
    await page.getByRole('button', { name: `Remove ${name}` }).click()
  }
  await page.waitForFunction(() => document.querySelectorAll('form img').length === 0)
  await afterPaint()
  const shrunk = await state()
  assert.ok(shrunk.distance <= 1, 'at the bottom, removing the attachments keeps the transcript pinned: ' + JSON.stringify(shrunk))

  // 4. Away + shrink (file card this time): the position is untouched.
  const fileTop = await scrollAway()
  await page.setInputFiles('input[type=file]:not([accept])', txtPath)
  await page.waitForFunction(() => document.querySelectorAll('[data-attachment-card]').length === 1)
  await afterPaint()
  const fileGrown = await state()
  assert.equal(fileGrown.top, fileTop, 'scrolled away, an attached file card never moves the scrollbar: ' + JSON.stringify(fileGrown))
  await page.getByRole('button', { name: 'Open notes.txt', exact: true }).hover()
  await page.getByRole('button', { name: 'Remove src/notes.txt' }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-attachment-card]').length === 0)
  await afterPaint()
  const fileShrunk = await state()
  assert.equal(fileShrunk.top, fileTop, 'scrolled away, removing the file card never moves the scrollbar: ' + JSON.stringify(fileShrunk))

  // 5. Back at the live edge, a fresh paste pins again (state machine recovered).
  await scrollTo(Number.MAX_SAFE_INTEGER)
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-slot="message-scroller"] section')
    return v.scrollHeight - v.scrollTop - v.clientHeight <= 1
  })
  await page.setInputFiles('input[accept="image/*"]', pngPath)
  await page.waitForFunction(() => document.querySelectorAll('form img').length === 1)
  await afterPaint()
  const regrown = await state()
  assert.ok(regrown.distance <= 1, 'returning to the bottom re-arms the instant follow: ' + JSON.stringify({ ...regrown, trace: await page.evaluate(() => window.scrollTrace) }))

  // 6. A real wheel gesture leaves follow mode. Shrinking the attachment tray
  // afterward must preserve the reader's position rather than pinning again.
  await viewport.hover()
  await page.mouse.wheel(0, -100_000)
  await page.waitForFunction(() => document.querySelector('[data-slot="message-scroller"] section').scrollTop === 0)
  await afterPaint()
  const wheelAway = await state()
  assert.ok(wheelAway.distance > 56, 'the wheel gesture moved the reader away from the live edge')
  await page.getByRole('button', { name: 'Preview image attach-a.png' }).hover()
  await page.getByRole('button', { name: 'Remove attach-a.png' }).click()
  await page.waitForFunction(() => document.querySelectorAll('form img').length === 0)
  await afterPaint()
  const wheelShrunk = await state()
  assert.equal(wheelShrunk.top, wheelAway.top, 'a real wheel gesture prevents attachment resizing from re-enabling follow: ' + JSON.stringify(wheelShrunk))

  const queueTop = await scrollAway()
  await page.evaluate(() => window.setQueued({ steering: Array.from({ length: 6 }, (_, index) => ({
    text: `Queued instruction ${index}`, originalText: `Queued instruction ${index}`, imageCount: 0, filePaths: []
  })), followUp: [] }))
  const queueToggle = page.locator('[data-queue-toggle]')
  await queueToggle.waitFor()
  await afterPaint()
  assert.equal((await state()).top, queueTop, 'arrival of the queue strip preserves the reading position')
  assert.equal(await page.locator('[data-queue-panel]').evaluate(queue =>
    parseFloat(getComputedStyle(queue).borderBottomWidth) + parseFloat(getComputedStyle(queue.nextElementSibling).borderTopWidth)
  ), frameWidth, 'the queue and the composer share a single divider')
  await queueToggle.click()
  await afterPaint()
  assert.equal((await state()).top, queueTop, 'opening the queue preserves the reading position')
  await scrollTo(Number.MAX_SAFE_INTEGER)
  await queueToggle.click()
  await afterPaint()
  assert.ok((await state()).distance <= 1, 'closing the queue keeps a reader at the live edge')
  await queueToggle.click()
  await afterPaint()
  assert.ok((await state()).distance <= 1, 'opening the queue again keeps a reader at the live edge')

  // Send multiline drafts in short and overflowing transcripts. Check the
  // first painted frame, including the already-visible contents above the echo.
  const checkSend = async ({ withFiles, overflowing }) => {
    const promptArea = page.locator('[data-prompt-viewport]')
    const compactHeight = await promptArea.evaluate(el => el.clientHeight)
    const prompt = 'Keep going with the next step.'
    const editor = page.locator('[data-prompt-editor]')
    await editor.fill([prompt, 'Check the details.', 'Keep the layout.', 'Verify the result.', 'Report back.'].join('\n'))
    await page.waitForFunction(height => {
      const area = document.querySelector('[data-prompt-viewport]')
      const v = document.querySelector('[data-slot="message-scroller"] section')
      return area.clientHeight > height + 40 && area.getAnimations().length === 0 && v.scrollHeight - v.scrollTop - v.clientHeight <= 1
    }, compactHeight)
    const before = await page.evaluate(prompt => {
      const viewport = document.querySelector('[data-slot="message-scroller"] section')
      const area = document.querySelector('[data-prompt-viewport]')
      const bounds = element => {
        const { top, bottom } = element.getBoundingClientRect()
        return [top, bottom]
      }
      const [viewTop, viewBottom] = bounds(viewport)
      const replies = [...viewport.querySelectorAll('[data-assistant-group]')].filter(reply => {
        const [top, bottom] = bounds(reply)
        return bottom > viewTop && top < viewBottom
      })
      const preceding = replies.at(-1)
      const initialCard = preceding?.querySelector('[data-written-files]')
      const sample = bubble => {
        const card = preceding?.querySelector('[data-written-files]')
        const spinner = bubble?.closest('[data-rail-id]').nextElementSibling
        return {
          ...(bubble && { bubble: bounds(bubble), rowOffset: bubble.closest('[data-rail-id]').offsetTop }),
          spinner: spinner?.matches('[data-spinner-loader]') ? bounds(spinner) : null,
          replies: replies.map(reply => {
            const prose = reply.querySelector('[data-markdown]')
            return { row: bounds(reply), prose: prose?.checkVisibility({ contentVisibilityAuto: true }) ? bounds(prose) : null }
          }),
          files: card?.querySelectorAll('[data-written-file]').length ?? 0,
          sameCard: card === initialCard,
          card: card?.checkVisibility({ contentVisibilityAuto: true }) ? bounds(card) : null,
          editorHeight: area.clientHeight,
          visible: getComputedStyle(viewport).visibility === 'visible',
          top: viewport.scrollTop,
          overflowing: viewport.scrollHeight > viewport.clientHeight,
          gap: viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight,
          acknowledged: window.store.getState().messages.at(-1).sessionEntryId === 'sent-prompt'
        }
      }
      const frames = window.bubbleFrames = []
      const capture = () => requestAnimationFrame(() => setTimeout(() => {
        const userRows = [...viewport.querySelectorAll('[data-slot="message-group"] > [data-rail-id]')]
        const bubble = userRows.at(-1)?.querySelector('[data-slot="message-bubble-content"]')
        if (bubble?.textContent.startsWith(prompt)) {
          frames.push(sample(bubble))
          if (frames.length === 2) {
            // As in a real send, the run owns a fresh scope and the persisted
            // prompt has its own timestamp.
            const sessionPath = '/fixture.jsonl'
            const { content, timestamp } = window.store.getState().messages.at(-1)
            window.store.dispatch({ type: 'agent_start', sessionPath, eventSequence: 2, changeScopeId: 'scope-28' })
            window.store.dispatch({ type: 'message_end', sessionPath, eventSequence: 3,
              message: { role: 'user', content, timestamp: timestamp + 20, sessionEntryId: 'sent-prompt' } })
          }
        }
        if (frames.length < 6) capture()
      }, 0))
      capture()
      return sample()
    }, prompt)
    await editor.press('Enter')
    await page.waitForFunction(() => window.bubbleFrames.length === 6)
    const frames = await page.evaluate(() => window.bubbleFrames)
    const final = frames.at(-1)
    const trace = JSON.stringify({ withFiles, overflowing, before, frames })
    const stable = (values, expected) => values && expected
      ? values.every((value, index) => Math.abs(value - expected[index]) <= 1)
      : values === expected
    assert.equal(before.overflowing, overflowing, 'the fixture has the expected scroll geometry: ' + trace)
    assert.ok(before.replies.at(-1)?.prose && before.gap <= 1, 'the last reply was visible before sending: ' + trace)
    assert.equal(before.files, withFiles ? 3 : 0, 'the fixture has the expected changed files: ' + trace)
    assert.ok(!withFiles || before.card, 'the changed-files card was rendered before sending: ' + trace)
    assert.ok(!frames[0].acknowledged && final.acknowledged, 'the send trace spans the optimistic echo and persisted prompt: ' + trace)
    assert.equal(frames[0].editorHeight, compactHeight, 'the editor has already cleared on the first painted prompt frame: ' + trace)
    assert.ok(final.spinner && frames.every(frame => frame.visible && frame.gap <= 1 &&
      stable(frame.bubble, final.bubble) && stable(frame.spinner, final.spinner)),
      'the new bubble and spinner stay in their final positions from first paint through acknowledgement: ' + trace)
    assert.ok((!withFiles || final.card) && frames.every(frame => frame.sameCard && frame.files === before.files && stable(frame.card, final.card)),
      'the preceding changed-files card keeps its node and final bounds from first paint through acknowledgement: ' + trace)
    // Layout of skipped rows may change both scrollTop and DOM offsets without
    // moving pixels in the viewport. Compare painted bounds, not those offsets.
    assert.ok(frames.every(frame => frame.replies.every((reply, index) => {
      const expected = final.replies[index]
      return stable(reply.row, expected.row) && stable(reply.prose, expected.prose)
    })), 'preceding replies are already in their final positions on the first painted frame: ' + trace)
  }
  await page.evaluate(() => window.setQueued({ steering: [], followUp: [] }))
  await queueToggle.waitFor({ state: 'detached' })
  await checkSend({ withFiles: false, overflowing: true })
  for (const overflowing of [true, false]) {
    await page.goto(url + '?files' + (overflowing ? '' : '&short'))
    await viewport.waitFor()
    await page.locator('[data-written-files]').waitFor()
    await checkSend({ withFiles: true, overflowing })
  }

  const clickVisible = async control => {
    // locator.click() can scroll the transcript before clicking a control. Use
    // real pointer coordinates to exercise the existing scroll position.
    const bounds = await control.boundingBox()
    const viewBounds = await viewport.boundingBox()
    assert.ok(bounds && viewBounds && bounds.y >= viewBounds.y && bounds.y + bounds.height <= viewBounds.y + viewBounds.height,
      'the control is already visible: ' + JSON.stringify({ bounds, viewBounds }))
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2
    assert.ok(await control.evaluate((node, point) => node.contains(document.elementFromPoint(point.x, point.y)), { x, y }),
      'the visible control must receive the click')
    await page.mouse.click(x, y)
  }
  const wheelAwayFromBottom = async () => {
    // A newly visible turn can replace a 400px placeholder with a much shorter
    // row. Only establish the reading anchor after that layout, never at a
    // transient wheel offset or after the scroll range has clamped to the end.
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = await state()
      await page.mouse.wheel(0, -120)
      await page.waitForFunction(previousHeight => {
        const v = document.querySelector('[data-slot="message-scroller"] section')
        return v.scrollHeight !== previousHeight || v.scrollHeight - v.scrollTop - v.clientHeight > 100
      }, before.height)
      await afterPaint()
      await afterPaint()
      const away = await state()
      if (away.distance > 100) return away
      assert.ok(away.height < before.height && away.distance <= 1, 'only a shorter scroll range may require another wheel gesture')
    }
    assert.fail('the reader must be above the live edge before toggling')
  }

  await page.goto(url + '?mermaid')
  const diagram = viewport.locator('[data-mermaid-block]')
  const artwork = diagram.locator('img')
  await artwork.waitFor()
  await artwork.evaluate(image => image.decode())
  await afterPaint()
  const preview = await state()
  assert.ok(preview.distance <= 1, 'the Mermaid fixture starts at the bottom')
  const sourceTab = diagram.getByRole('tab', { name: 'Source', exact: true })
  const previewTab = diagram.getByRole('tab', { name: 'Preview', exact: true })
  const code = diagram.locator('[data-code-block-pre]')
  await clickVisible(sourceTab)
  await code.waitFor()
  await afterPaint()
  const source = await state()
  assert.ok(preview.height - source.height > 56, 'the two views have a meaningful height difference')
  assert.ok(source.distance <= 1, 'at the bottom, switching to Mermaid source stays pinned: ' + JSON.stringify({ preview, source }))
  await clickVisible(previewTab)
  await artwork.waitFor()
  await artwork.evaluate(image => image.decode())
  await afterPaint()
  const restored = await state()
  assert.ok(restored.distance <= 1, 'at the bottom, switching back to Mermaid preview stays pinned: ' + JSON.stringify(restored))
  await clickVisible(sourceTab)
  await code.waitFor()
  await afterPaint()
  const away = await wheelAwayFromBottom()
  await clickVisible(previewTab)
  await artwork.waitFor()
  await artwork.evaluate(image => image.decode())
  await afterPaint()
  assert.equal((await state()).top, away.top, 'switching to Mermaid preview while reading above the bottom does not snap to the end')
  console.log('PASS: Mermaid source/preview switches pin readers at the bottom without moving readers above it')

  // Ordinary code fences have no Source/Preview tabs. Their Wrap lines
  // toggle can still grow or shrink the transcript as much as a preview.
  await page.goto(url + '?code')
  const wrap = viewport.getByRole('button', { name: 'Wrap lines', exact: true })
  await wrap.waitFor()
  await afterPaint()
  const codeState = async () => ({ ...await state(), bodyHeight: await viewport.locator('[data-code-block-pre]').evaluate(pre => pre.parentElement.clientHeight) })
  const unwrapped = await codeState()
  assert.ok(unwrapped.distance <= 1, 'the ordinary code fixture starts at the bottom')
  const toggleWrap = async pressed => {
    await clickVisible(wrap)
    await afterPaint()
    assert.equal(await wrap.getAttribute('aria-pressed'), String(pressed))
    return codeState()
  }
  const wrapped = await toggleWrap(true)
  assert.ok(wrapped.bodyHeight - unwrapped.bodyHeight > 56, 'wrapping a long code line meaningfully grows the code block: ' + JSON.stringify({ unwrapped, wrapped }))
  assert.ok(wrapped.distance <= 1, 'wrapping an ordinary code fence keeps readers at the bottom: ' + JSON.stringify(wrapped))
  const unwrappedAgain = await toggleWrap(false)
  assert.ok(wrapped.bodyHeight - unwrappedAgain.bodyHeight > 56 && unwrappedAgain.distance <= 1,
    'unwrapping shrinks the code block and keeps readers at the bottom: ' + JSON.stringify(unwrappedAgain))
  const codeAway = await wheelAwayFromBottom()
  assert.equal((await toggleWrap(true)).top, codeAway.top, 'wrapping code does not move readers above the bottom')
  console.log('PASS: ordinary Markdown code wrapping and unwrapping preserve bottom follow and reading position')

  assert.deepEqual(errors, [])
  console.log('PASS: composer resizing preserves scroll; sent bubbles and preceding replies/cards stay in place from first paint through acknowledgement (28 turns plain, 28 turns with files, 1 turn with files)')
} finally {
  await app?.close().catch(() => {})
  await server?.close().catch(() => {})
  await rm(temporary, { recursive: true, force: true })
}
