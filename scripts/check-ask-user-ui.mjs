/**
 * ask_user_question panel regression check: the real `AskUserPanel` in isolated
 * Electron against a synthetic pending request — no SDK, no model calls, no
 * user data. Run after building:
 *   node scripts/check-ask-user-ui.mjs
 *
 * Pins the behaviours the panel's own history broke on:
 *   - the question waits for the card height before fading in place, including
 *     interrupted switches and reduced motion,
 *   - radio rows keep their geometry and their selection mark lands at once,
 *   - the free-text choice aligns with the other options and follows the
 *     question's selection rules while retaining unselected draft text,
 *   - numbered tabs replace the extra pager and remain usable on one line,
 *   - collapse/expand parks and reopens the set without settling it, while
 *     close (and Skip, and Esc) settles it as unanswered with local feedback,
 *   - radios auto-advance, multi-select waits for the explicit submit, and the
 *     submitted payload carries the picked labels / free text,
 *   - localization, a narrow column in dark mode, and no renderer exceptions.
 *
 * `PI_ASK_USER_SCREENSHOT_DIR` retains the screenshots.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-ask-user-ui-'))
const fixturePath = '/__ask_user_panel_check.html'
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** Wait beyond the 480ms auto-advance, then check the question's visibility. */
const ADVANCE_SETTLE_MS = 750

const fixture = `<!doctype html><html><head><style>
body { margin: 0; background: var(--background); }
#root { padding: 24px; max-width: 760px; }
</style></head><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AskUserPanel, AskUserResultCard} from '/src/components/app/AskUserPanel.tsx';
import {AskUserRecordList} from '/src/components/app/AskUserRecordList.tsx';
import {ToolCallView} from '/src/components/app/ToolCallView.tsx';
import {ChatView} from '/src/components/app/ChatView.tsx';
import {PiStore} from '/src/state/pi-store.ts';
import {I18nProvider} from '/src/i18n/index.tsx';
import {setReduceMotion} from '/src/lib/reduce-motion.ts';
import {setFontSizes} from '/src/lib/typography.ts';
import '/src/styles.css';

const params = new URLSearchParams(location.search);
window.setAskReduceMotion = setReduceMotion;
if (params.has('motion')) {
  Object.assign(document.getElementById('root').style, {
    display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '540px'
  });
}
if (params.get('locale')) localStorage.setItem('pi-app:locale', params.get('locale'));
if (!localStorage.getItem('pi-app:locale')) localStorage.setItem('pi-app:locale', 'en');
const narrow = params.has('narrow');
if (narrow) {
  setFontSizes({ ui: 20 });
  document.documentElement.classList.add('dark');
}

window.QUESTIONS = [
  {
    question: 'Which database should the migration target?',
    header: 'Database',
    options: [{label: 'Postgres', description: 'Already in staging'}, {label: 'SQLite'}]
  },
  {
    question: 'Which paths should be verified?',
    header: 'Verify',
    multiSelect: true,
    options: [{label: 'Subagent'}, {label: 'Stop'}, {label: 'Snapshot'}, {label: 'Locale'}]
  },
  {
    question: 'Does the panel itself look right?',
    header: 'Panel',
    options: [{label: 'Yes'}, {label: 'No — see the free text'}]
  }
];
window.request = {
  requestId: 'req-1',
  sessionPath: '/tmp/ask-user-check.jsonl',
  questions: narrow ? [
    {
      question: '遷移前，要在哪些環境驗證資料庫的寫入權限和復原流程？',
      header: '資料庫遷移',
      multiSelect: true,
      options: [
        { label: '測試環境', description: '先用測試資料驗證權限設定，並確認復原流程能完整還原。' },
        { label: '預備環境', description: '用接近正式環境的設定再驗證一次。' }
      ]
    },
    ...window.QUESTIONS.map((item, index) => ({ ...item, header: ['測試環境與預備環境設定', '部署前的完整驗證流程', '上線風險與後續觀察項目'][index] }))
  ] : params.has('single') ? window.QUESTIONS.slice(0, 1) : window.QUESTIONS,
  createdAt: Date.now(),
  ...(params.get('noTimeout') ? {} : { timeoutMs: Number(params.get('timeoutMs') ?? 120000) }),
  ...(params.get('engaged') ? { engaged: true } : {}),
  ...(narrow ? { source: { kind: 'subagent', sessionPath: '/tmp/child.jsonl', profile: '資料庫架構與應用程式部署風險驗證代理' } } : {})
};
window.responds = [];
window.engages = [];

window.probe = () => {
  const root = document.querySelector('[data-ask-user]');
  if (!root) return null;
  const centerY = (element) => {
    const { top, height } = element.getBoundingClientRect();
    return Math.round(top + height / 2);
  };
  const rows = [...root.querySelectorAll('[data-ask-user-option]')].map((row) => {
    const control = row.querySelector('[role="radio"],[role="checkbox"]');
    const rect = row.getBoundingClientRect();
    const label = row.querySelector('span.select-none');
    const description = row.querySelector('label + label');
    return {
      label: label ? label.textContent.trim() : row.textContent.trim(),
      labelLeft: label ? Math.round(label.getBoundingClientRect().left) : null,
      controlLeft: control ? Math.round(control.getBoundingClientRect().left) : null,
      descriptionTextLeft: description
        ? Math.round(description.getBoundingClientRect().left + parseFloat(getComputedStyle(description).paddingLeft))
        : null,
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      height: Math.round(rect.height),
      checked: control ? control.getAttribute('aria-checked') : null
    };
  });
  const tabs = [...root.querySelectorAll('[data-ask-user-tab]')].map((tab) => ({
    index: Number(tab.getAttribute('data-ask-user-tab')),
    text: tab.innerText.replace(/\\s+/g, ' ').trim(),
    label: tab.getAttribute('aria-label'),
    current: tab.getAttribute('aria-selected') === 'true',
    focused: tab === document.activeElement,
    centerY: centerY(tab)
  }));
  const input = root.querySelector('input');
  let inputBox = null;
  if (input) {
    const rect = input.getBoundingClientRect();
    const field = input.parentElement.getBoundingClientRect();
    const style = getComputedStyle(input);
    const choice = input.closest('[data-ask-user-custom]').querySelector('[role="checkbox"],[role="radio"]');
    inputBox = {
      placeholder: input.placeholder,
      value: input.value,
      fontSize: style.fontSize,
      textOrigin: Math.round(rect.left + parseFloat(style.paddingLeft)),
      choiceLeft: Math.round(choice.getBoundingClientRect().left),
      choiceRole: choice.getAttribute('role'),
      checked: choice.getAttribute('aria-checked') === 'true',
      hasFieldIcon: Boolean(input.parentElement.querySelector('svg')),
      // The row, not the field, is the option's frame: a framed input inside the
      // highlighted row drew a second rounded rectangle on its edges.
      framed: Boolean(input.closest('.app-input-field')),
      focused: input === document.activeElement,
      fullyVisible: rect.top >= field.top && rect.bottom <= field.bottom
    };
  }
  const customRow = root.querySelector('[data-ask-user-custom]');
  const customRect = customRow ? customRow.getBoundingClientRect() : null;
  const rootRect = root.getBoundingClientRect();
  const countdownNode = root.querySelector('[data-ask-user-countdown]');
  const headingNode = root.querySelector('[data-ask-user-heading]');
  const card = root.querySelector('.chat-column > div');
  const counter = [...root.querySelectorAll('span')]
    .map((node) => node.textContent.trim())
    .find((text) => /^[0-9]+ \\/ [0-9]+$/.test(text)) || null;
  return {
    state: root.getAttribute('data-ask-user-state'),
    countdown: countdownNode
      ? {
          seconds: Number(countdownNode.getAttribute('data-ask-user-countdown')),
          text: countdownNode.textContent.trim(),
          centerY: centerY(countdownNode),
          right: Math.round(countdownNode.getBoundingClientRect().right)
        }
      : null,
    heading: headingNode
      ? { text: headingNode.textContent.trim(), fontSize: getComputedStyle(headingNode).fontSize }
      : null,
    question: root.querySelector('p') ? root.querySelector('p').textContent.trim() : null,
    counter,
    text: root.textContent.replace(/\\s+/g, ' ').trim(),
    rows,
    tabs,
    input: inputBox,
    custom: customRect
      ? { top: Math.round(customRect.top), bottom: Math.round(customRect.bottom), height: Math.round(customRect.height) }
      : null,
    buttons: [...root.querySelectorAll('button')].map((button) => ({
      action: button.getAttribute('data-ask-user-action'),
      label: button.getAttribute('aria-label') || button.textContent.trim(),
      disabled: button.disabled,
      centerY: centerY(button),
      left: Math.round(button.getBoundingClientRect().left),
      width: Math.round(button.getBoundingClientRect().width),
      height: Math.round(button.getBoundingClientRect().height)
    })),
    focusedAction: document.activeElement?.getAttribute('data-ask-user-action'),
    overflowX: card ? card.scrollWidth - card.clientWidth : 0,
    settled: root.querySelector('[data-ask-user-action="settled"]')?.textContent.trim() ?? null,
    height: Math.round(rootRect.height),
    width: Math.round(rootRect.width)
  };
};

window.readQuestionFrame = () => {
  const content = document.querySelector('[data-ask-user-question]');
  if (!content) return null;
  const viewport = content.parentElement;
  const card = content.closest('.chat-column').firstElementChild;
  const heading = content.querySelector('p');
  const title = heading.getBoundingClientRect();
  const style = getComputedStyle(content);
  return {
    question: heading.textContent.trim(),
    height: card.getBoundingClientRect().height,
    viewportHeight: viewport.getBoundingClientRect().height,
    contentHeight: content.getBoundingClientRect().height,
    opacity: Number(style.opacity),
    transforms: [getComputedStyle(viewport).transform, style.transform],
    inert: content.inert,
    title: { top: title.top, left: title.left, height: title.height }
  };
};

window.traceQuestionMotion = (index, interruptWith = null) => new Promise((resolve) => {
  const initial = window.readQuestionFrame();
  const frames = [];
  let interruptedAt = null;
  const until = performance.now() + 650;
  const sample = () => {
    const state = window.readQuestionFrame();
    frames.push(state);
    if (interruptWith !== null && interruptedAt === null && state.question !== initial.question
      && state.inert && Math.abs(state.viewportHeight - state.contentHeight) > 1) {
      interruptedAt = frames.length - 1;
      window.clickTab(interruptWith);
    }
    if (performance.now() < until) requestAnimationFrame(sample);
    else resolve({ frames, interruptedAt });
  };
  window.clickTab(index);
  requestAnimationFrame(sample);
});

window.traceRadioPick = (index) => new Promise((resolve) => {
  const row = document.querySelector('[data-ask-user-option="' + index + '"]');
  const button = row.querySelector('[role="radio"]');
  const read = () => {
    const mark = button.firstElementChild;
    const frame = button.getBoundingClientRect();
    const point = mark?.getBoundingClientRect();
    return {
      checked: button.getAttribute('aria-checked') === 'true',
      markOpacity: mark ? Number(getComputedStyle(mark).opacity) : 0,
      offset: point ? Math.hypot(
        (point.left + point.right - frame.left - frame.right) / 2,
        (point.top + point.bottom - frame.top - frame.bottom) / 2
      ) : null,
      frameColor: getComputedStyle(button).borderColor,
      rowColor: getComputedStyle(row).backgroundColor,
      animated: row.getAnimations({ subtree: true }).some((animation) => animation.playState === 'running')
    };
  };
  const before = read();
  const frames = [];
  const until = performance.now() + 260;
  const sample = () => {
    frames.push(read());
    if (performance.now() < until) requestAnimationFrame(sample);
    else resolve({ before, frames });
  };
  button.click();
  requestAnimationFrame(sample);
});

window.clickOption = (index) => {
  const row = document.querySelector('[data-ask-user-option="' + index + '"]');
  if (!row) return false;
  row.querySelector('button').click();
  return true;
};
window.clickTab = (index) => {
  const tab = document.querySelector('[data-ask-user-tab="' + index + '"]');
  if (!tab) return false;
  tab.click();
  return true;
};
window.clickCustom = () => {
  const choice = document.querySelector('[data-ask-user-custom] button');
  if (!choice) return false;
  choice.click();
  return true;
};
window.clickAction = (action) => {
  const button = document.querySelector('[data-ask-user-action="' + action + '"]');
  if (!button) return false;
  button.click();
  return true;
};
window.setCustom = (value) => {
  const input = document.querySelector('[data-ask-user] input');
  if (!input) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};
// The panel's handlers listen on window in the capture phase.
window.pressKey = (key) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  return true;
};

// The settled card on its own: the transcript's Q&A body, whose badge differs
// per outcome (async receipt, timeout, dismissal, answers).
window.probeCard = () => {
  const card = document.querySelector('[data-ask-user-result]');
  if (!card) return null;
  const badge = card.querySelector('[data-ask-user-status]');
  return {
    status: card.getAttribute('data-ask-user-result'),
    reason: card.getAttribute('data-ask-user-reason'),
    badge: badge ? badge.getAttribute('data-ask-user-status') : null,
    text: card.textContent
  };
};

// The Q&A record panel's data: one record per outcome the panel must label.
window.RECORDS = [
  { toolCallId: 'r1', questions: [{ question: 'Oldest answered question', header: 'Old', options: [{ label: 'A' }, { label: 'B' }] }], status: 'answered', answers: [{ question: 'Oldest answered question', selected: ['A'] }], at: 1700000000000 },
  { toolCallId: 'r2', questions: [{ question: 'Async answered question', header: 'Async', options: [{ label: 'A' }, { label: 'B' }] }], status: 'answered', answers: [{ question: 'Async answered question', selected: ['B'] }], mode: 'async', at: 1700000001000 },
  { toolCallId: 'r3', questions: [{ question: 'Dismissed question', header: 'No', options: [{ label: 'A' }, { label: 'B' }] }], status: 'cancelled', reason: 'dismissed', answers: null, at: 1700000002000 },
  { toolCallId: 'r4', questions: [{ question: 'Timed out question', header: 'Time', options: [{ label: 'A' }, { label: 'B' }] }], status: 'cancelled', reason: 'timeout', answers: null, at: 1700000003000 },
  { toolCallId: 'r5', questions: [{ question: 'Interrupted question', header: 'Stop', options: [{ label: 'A' }, { label: 'B' }] }], status: 'cancelled', reason: 'aborted', answers: null, at: 1700000004000 },
  { toolCallId: 'r6', questions: [{ question: 'Awaiting question', header: 'Wait', options: [{ label: 'A' }, { label: 'B' }] }], status: 'pending', answers: null, mode: 'async', at: 1700000005000 }
];

window.probeRecords = () => {
  const root = document.querySelector('[data-ask-user-records]');
  if (!root) return null;
  return {
    rows: [...root.querySelectorAll('[data-ask-user-record]')].map((row) => ({
      id: row.getAttribute('data-ask-user-record'),
      kind: row.getAttribute('data-ask-user-record-kind'),
      text: row.textContent,
      expanded: row.querySelector('button[aria-expanded]').getAttribute('aria-expanded') === 'true',
      hasCard: !!row.querySelector('[data-ask-user-result]'),
      /** What actually paints the row: a frame here means the panel regressed
       * to per-row cards instead of the sibling panels' quiet rows. */
      frame: (() => {
        const outer = getComputedStyle(row);
        const inner = row.firstElementChild ? getComputedStyle(row.firstElementChild) : null;
        const trigger = row.querySelector('button') ? getComputedStyle(row.querySelector('button')) : null;
        return {
          outer: [outer.borderTopWidth, outer.borderBottomWidth, outer.backgroundColor, outer.boxShadow === 'none' ? 'none' : 'shadow'].join('/'),
          inner: inner ? [inner.borderTopWidth, inner.backgroundColor].join('/') : 'none',
          trigger: trigger ? [trigger.borderTopWidth, trigger.backgroundColor].join('/') : 'none',
          indent: Math.round(row.getBoundingClientRect().left - root.getBoundingClientRect().left),
          height: Math.round(row.getBoundingClientRect().height),
          gap: row.nextElementSibling ? Math.round(row.nextElementSibling.getBoundingClientRect().top - row.getBoundingClientRect().bottom) : null
        };
      })()
    }))
  };
};
window.clickRecord = (id) => {
  const trigger = document.querySelector('[data-ask-user-record="' + id + '"] button[aria-expanded]');
  if (!trigger) return false;
  trigger.click();
  return true;
};
// The transcript's own ask row: a name, an outcome chip and the Q&A it opens
// into — never the record panel's card.
window.probeRow = () => {
  const row = document.querySelector('[data-ask-user-row]');
  if (!row) return null;
  const trigger = row.querySelector('button[aria-expanded]');
  const answers = row.querySelector('[data-ask-user-answers]');
  return {
    text: row.textContent,
    expanded: trigger?.getAttribute('aria-expanded') === 'true',
    hasAnswers: !!answers,
    answers: answers?.textContent ?? null,
    hasCard: !!row.querySelector('[data-ask-user-result]')
  };
};

const h = React.createElement;
// Real transcript/store wiring: async outcomes arrive independently of the
// asking call's immutable pending receipt, including after a session reopen.
window.pi = { onBashTask: () => () => {}, listBashTasks: async () => [] };
window.asyncStore = new PiStore();
window.asyncSequence = 0;
window.asyncInitialRecords = ['async-first', 'async-second'].map((toolCallId, index) => ({
  toolCallId, status: 'pending', mode: 'async', answers: null,
  questions: [{ ...window.QUESTIONS[0], question: index ? 'Another pending question' : window.QUESTIONS[0].question }],
  at: 1700000001000 + index
}));
window.asyncMessages = [
  { role: 'user', timestamp: 1700000000000, content: 'Ask two independent questions' },
  { role: 'assistant', timestamp: 1700000000500, stopReason: 'toolUse', content: window.asyncInitialRecords.map(record => ({
    type: 'toolCall', id: record.toolCallId, name: 'ask_user_question', arguments: { mode: 'async', questions: record.questions }
  })) },
  ...window.asyncInitialRecords.map(record => ({
    role: 'toolResult', toolCallId: record.toolCallId, toolName: 'ask_user_question', timestamp: record.at,
    content: [{ type: 'text', text: 'The question is with the user (async mode).' }],
    details: { kind: 'pi-app-ask-user', status: 'pending', mode: 'async', questions: record.questions, answers: null }
  }))
];
window.restoreAsyncRows = (records, sessionPath = '/tmp/async-chat.jsonl') => window.asyncStore.applySnapshot({
  sessionId: sessionPath, sessionPath, cwd: '/tmp', projectless: false, model: null, thinkingLevel: 'off',
  messages: window.asyncMessages, isStreaming: true, askUserRecords: records, eventSequence: ++window.asyncSequence
});
window.settleAsyncRow = (toolCallId, status, reason) => {
  const records = window.asyncStore.getState().askUserRecords.map(record => record.toolCallId !== toolCallId ? record : {
    ...record, status, ...(reason ? { reason } : {}), at: 1700000002000 + window.asyncSequence,
    answers: status === 'answered' ? [{ question: record.questions[0].question, selected: ['Postgres'] }] : null
  });
  const { toolCallId: id, at, ...details } = records.find(record => record.toolCallId === toolCallId);
  window.asyncStore.dispatch({ type: 'message_end', sessionPath: window.asyncStore.getState().sessionPath,
    eventSequence: ++window.asyncSequence, askUserRecords: records,
    message: { role: 'custom', customType: 'ask_user_answer', display: true, timestamp: at,
      content: 'Async question outcome', details: { toolCallId: id, askUser: { kind: 'pi-app-ask-user', ...details } } }
  });
};
window.probeAsyncRows = () => [...document.querySelectorAll('[data-ask-user-row]')].map(row => ({
  text: row.textContent, kind: row.querySelector('[data-ask-user-kind]')?.getAttribute('data-ask-user-kind')
}));
window.restoreAsyncRows(window.asyncInitialRecords.map((record, index) => params.get('restored') && !index
  ? { ...record, status: 'answered', answers: [{ question: record.questions[0].question, selected: ['Postgres'] }] }
  : record));
const cardMode = params.get('card');
const details = cardMode === 'pending'
  ? { kind: 'pi-app-ask-user', status: 'pending', questions: window.QUESTIONS, answers: null, mode: 'async' }
  : cardMode === 'timeout'
    ? { kind: 'pi-app-ask-user', status: 'cancelled', questions: window.QUESTIONS, answers: null, mode: 'blocking', reason: 'timeout' }
    : cardMode === 'dismissed'
      ? { kind: 'pi-app-ask-user', status: 'cancelled', questions: window.QUESTIONS, answers: null, mode: 'blocking', reason: 'dismissed' }
      : { kind: 'pi-app-ask-user', status: 'answered', questions: window.QUESTIONS, mode: 'async',
          answers: [{ question: 'q', selected: ['Postgres'] }, { question: 'q', selected: ['Subagent'] }, { question: 'q', selected: [], custom: 'later' }] };
createRoot(document.getElementById('root')).render(
  h(I18nProvider, null, cardMode
    ? h(AskUserResultCard, { details })
    : params.get('panel') === 'async-row'
      ? h('div', { style: { display: 'flex', flexDirection: 'column', height: 700 } }, h(ChatView, { store: window.asyncStore }))
    : params.get('panel') === 'records'
      ? h(AskUserRecordList, { records: window.RECORDS })
      : params.get('panel') === 'row'
        ? h(ToolCallView, {
            call: { type: 'toolCall', id: 'call-row', name: 'ask_user_question', arguments: { questions: window.QUESTIONS } },
            result: {
              role: 'toolResult', toolCallId: 'call-row', toolName: 'ask_user_question',
              content: [{ type: 'text', text: 'The user answered 1 question(s)' }],
              details: { kind: 'pi-app-ask-user', status: 'answered', questions: window.QUESTIONS, answers: [{ question: 'q', selected: ['Yes'] }] },
              timestamp: 1700000001000
            }
          })
        : h(AskUserPanel, {
            request: window.request,
            onEngage: (id) => window.engages.push(id),
            onRespond: (id, payload) => window.responds.push([id, payload])
          }))
);
window.fixtureReady = true;
</script></body></html>`

let child, ws, server
try {
  server = await createServer({
    configFile: false,
    root: join(repo, 'src/renderer'),
    logLevel: 'error',
    cacheDir: join(temporary, 'vite'),
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [
      react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }),
      tailwindcss(),
      {
        name: 'ask-user-panel-fixture',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            if (req.url?.split('?')[0] !== fixturePath) return next()
            try {
              res.setHeader('Content-Type', 'text/html')
              res.end(await server.transformIndexHtml(fixturePath, fixture))
            } catch (error) {
              next(error)
            }
          })
        }
      }
    ],
    server: { host: '127.0.0.1', port: 0, fs: { allow: [repo] } }
  })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`
  const main = join(temporary, 'main.cjs')
  await writeFile(
    main,
    `const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{const w=new BrowserWindow({width:900,height:1000,show:false,webPreferences:{backgroundThrottling:false}});w.loadURL(${JSON.stringify(origin)});});
app.on('window-all-closed',()=>app.quit());`
  )
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  child = spawn(electron, [main], { env, stdio: ['ignore', 'ignore', 'pipe'] })
  const endpoint = await new Promise((resolve_, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error('Electron debugger did not start: ' + output)), 15000)
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('Electron exited: ' + code))
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      if (match) {
        clearTimeout(timer)
        resolve_('http://127.0.0.1:' + match[1])
      }
    })
  })
  let page
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(endpoint + '/json/list')).json()).find((p) => p.type === 'page')
    if (!page) await pause(50)
  }
  assert.ok(page, 'Electron page created')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  const pending = new Map()
  const exceptions = []
  const ELECTRON_NOISE = /sandboxed_renderer\.bundle\.js|binding\.startupData/
  let sequence = 0
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params)
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map((a) => a.value ?? a.description).join(' ')
      if (!ELECTRON_NOISE.test(text)) exceptions.push({ console: text })
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve_, reject) => {
      const id = ++sequence
      pending.set(id, (m) => (m.error ? reject(m.error) : resolve_(m.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const frame = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
  const load = async (query) => {
    await send('Page.navigate', { url: origin + (query ?? '') })
    for (let i = 0; i < 200; i++) {
      const ready = await evaluate('!!window.fixtureReady && !!(window.probe() || window.probeCard() || window.probeRecords() || window.probeRow())')
      if (ready) return
      await pause(50)
    }
    throw new Error('Fixture did not mount')
  }
  const probe = () => evaluate('window.probe()')
  const readQuestion = () => evaluate('window.readQuestionFrame()')
  const clickOption = (index) => evaluate(`window.clickOption(${index})`)
  const clickCustom = () => evaluate('window.clickCustom()')
  const clickTab = (index) => evaluate(`window.clickTab(${index})`)
  const clickAction = (action) => evaluate(`window.clickAction(${JSON.stringify(action)})`)
  const waitForQuestion = async () => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const content = await readQuestion()
      if (!content || (!content.inert && content.opacity === 1)) return
      await pause(25)
    }
    throw new Error('Question did not become visible')
  }
  const nav = async (index) => {
    const ok = await clickTab(index)
    await frame()
    await waitForQuestion()
    return ok
  }
  const setCustom = (value) => evaluate(`window.setCustom(${JSON.stringify(value)})`)
  const responds = () => evaluate('window.responds')
  /** A click that settles the UI: two frames, then the auto-advance beat. */
  const settled = async (action) => {
    await action()
    await frame()
    await pause(ADVANCE_SETTLE_MS)
    await waitForQuestion()
    return probe()
  }
  const screenshot = async (name) => {
    if (!process.env.PI_ASK_USER_SCREENSHOT_DIR) return
    await mkdir(process.env.PI_ASK_USER_SCREENSHOT_DIR, { recursive: true })
    const capture = await send('Page.captureScreenshot')
    await writeFile(join(process.env.PI_ASK_USER_SCREENSHOT_DIR, name + '.png'), Buffer.from(capture.data, 'base64'))
  }
  const actions = (state) => state.buttons.map((button) => button.action).filter(Boolean)
  const button = (state, action) => state.buttons.find((item) => item.action === action)

  function assertQuestionReveal(trace, question) {
    const incoming = trace.frames.filter((sample) => sample.question === question)
    const resizing = incoming.filter((sample) => Math.abs(sample.viewportHeight - sample.contentHeight) > 1)
    const visible = incoming.filter((sample) => sample.opacity > 0)
    const final = trace.frames.at(-1)
    assert.ok(resizing.length, 'the card passes through intermediate heights')
    assert.ok(resizing.every((sample) => sample.opacity === 0 && sample.inert), 'the new question stays invisible and inert until the height settles')
    assert.ok(visible.some((sample) => sample.opacity < 1), 'the new question fades in over more than one frame')
    assert.equal(final.question, question, 'the requested question stays mounted')
    assert.equal(final.opacity, 1, 'the question reaches full opacity')
    assert.equal(final.inert, false, 'the revealed question accepts input')
    for (const sample of visible) {
      assert.ok(Math.abs(sample.height - final.height) <= 0.5, 'the card height is stable while text is visible')
      assert.deepEqual(sample.transforms, ['none', 'none'], 'the body renders without a transform')
      assert.deepEqual(sample.title, final.title, 'the title keeps its position and size throughout the fade')
    }
    return final.height
  }

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await load('?motion=1')
  await frame()
  const initialQuestion = await readQuestion()
  const grown = assertQuestionReveal(
    await evaluate('window.traceQuestionMotion(1)'),
    'Which paths should be verified?'
  )
  assert.ok(grown > initialQuestion.height, 'the fixture grows for the four-option question')
  const shrunk = assertQuestionReveal(
    await evaluate('window.traceQuestionMotion(2)'),
    'Does the panel itself look right?'
  )
  assert.ok(shrunk < grown, 'the fixture shrinks again for the two-option question')
  const interrupted = await evaluate('window.traceQuestionMotion(1, 0)')
  assert.ok(interrupted.interruptedAt !== null, 'a second tab switch interrupts the resize')
  assert.ok(interrupted.frames.slice(interrupted.interruptedAt).every((sample) =>
    sample.question !== 'Which paths should be verified?' || sample.opacity === 0
  ), 'the interrupted question never flashes into view')
  assertQuestionReveal(interrupted, initialQuestion.question)

  await clickTab(1)
  await frame()
  assert.equal((await readQuestion()).inert, true, 'the question is still resizing before switching the app setting')
  await evaluate('window.setAskReduceMotion(true)')
  await frame()
  const appStill = await readQuestion()
  assert.equal(appStill.opacity, 1, 'the application setting immediately reveals an in-flight question')
  assert.equal(appStill.viewportHeight, appStill.contentHeight, 'the application setting immediately settles its height')
  await evaluate('window.setAskReduceMotion(false)')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await clickTab(2)
  await frame()
  const systemStill = await readQuestion()
  assert.equal(systemStill.question, 'Does the panel itself look right?', 'the system setting still permits immediate navigation')
  assert.equal(systemStill.opacity, 1, 'the system setting also removes the fade')
  assert.equal(systemStill.viewportHeight, systemStill.contentHeight, 'the system setting removes the resize animation')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })

  await load()
  await pause(300)
  await screenshot('panel-open')

  // --- first paint: question text and options share a consistent grid
  let state = await probe()
  assert.equal(state.state, 'open', 'the panel opens')
  assert.equal(state.question, 'Which database should the migration target?', 'it shows the first question')
  assert.equal(state.counter, null, 'the question numbers in the tabs replace the standalone footer counter')
  assert.deepEqual(state.tabs.map((tab) => tab.text), ['1 Database', '2', '3'], 'only the current numbered tab shows its short title')
  assert.deepEqual(state.tabs.map((tab) => tab.label), ['Question 1 · Database', 'Question 2 · Verify', 'Question 3 · Panel'], 'all questions retain their names')
  assert.deepEqual(state.tabs.filter((tab) => tab.current).map((tab) => tab.index), [0], 'the active tab is marked')
  assert.deepEqual(actions(state).sort(), ['close', 'collapse', 'skip', 'submit'], 'the numbered tabs are the only footer navigation')
  assert.equal(state.rows.length, 2, 'the first question offers two options')
  assert.equal(state.rows[0].checked, 'false', 'and nothing is picked yet')
  assert.ok(Math.abs(state.countdown.centerY - button(state, 'close').centerY) <= 1, 'the countdown sits on the same line as the header actions')
  const headerActions = ['collapse', 'close'].map((action) => button(state, action))
  assert.deepEqual(headerActions.map((item) => [item.width, item.height]), [[32, 32], [32, 32]], 'the header actions use the titlebar icon frames')
  assert.equal(headerActions[1].left - (headerActions[0].left + headerActions[0].width), 4, 'and the titlebar gap between them')
  assert.equal(headerActions[0].left - state.countdown.right, 12, 'the countdown keeps a button inset clear of the first frame')
  assert.equal(state.heading.fontSize, '12px', 'the open kicker stays caption-sized')
  assert.ok(state.tabs.every((tab) => Math.abs(tab.centerY - button(state, 'submit').centerY) <= 1), 'tabs and actions share the footer line')

  // --- the free-text choice shares the selection and text columns
  assert.ok(state.input, 'the free-text field is present')
  assert.ok(state.input.fullyVisible, 'the free-text entry is not clipped by its field')
  assert.equal(state.input.choiceRole, 'radio', 'the custom choice is a real single-select option')
  assert.equal(state.input.checked, false, 'the custom choice starts unselected')
  assert.equal(state.input.hasFieldIcon, false, 'the input field carries no redundant icon')
  assert.equal(state.rows[0].descriptionTextLeft, state.rows[0].labelLeft, 'the description starts under its option label')
  assert.equal(state.input.textOrigin, state.rows[0].labelLeft, 'free text starts on the option text column')
  assert.equal(state.input.choiceLeft, state.rows[0].controlLeft, 'the custom selector sits on the same column as the other controls')
  assert.equal(state.input.framed, false, 'the option row is the free-text field\'s only frame')
  assert.equal(state.custom.height, state.rows[1].height + 4, 'the free-text row is a touch taller than a one-line option')
  assert.equal(
    state.custom.top - state.rows[1].bottom,
    state.rows[1].top - state.rows[0].bottom,
    'the free-text row keeps the option list\'s rhythm'
  )

  await evaluate(`document.querySelector('[data-ask-user-tab="0"]').focus()`)
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight' })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' })
  await frame()
  await waitForQuestion()
  const keyboardNext = await probe()
  assert.equal(keyboardNext.question, 'Which paths should be verified?', 'Right Arrow navigates the focused question tabs')
  assert.equal(keyboardNext.tabs.find((tab) => tab.focused)?.index, 1, 'focus follows the active numbered tab')

  // --- option geometry is independent of which option is picked
  assert.equal(await nav(2), true, 'the third tab jumps to its question')
  const beforePick = await settled(() => clickOption(0))
  assert.equal(beforePick.question, 'Does the panel itself look right?', 'the numbered tabs navigate')
  assert.equal(beforePick.rows.length, 2, 'the third question offers two options')
  assert.equal(beforePick.rows[0].checked, 'true', 'the first option is picked')
  const radioTrace = await evaluate('window.traceRadioPick(1)')
  const checkedFrames = radioTrace.frames.filter((sample) => sample.checked)
  const landedRadio = checkedFrames.at(-1)
  assert.ok(landedRadio, 'the second option is selected')
  assert.notEqual(landedRadio.frameColor, radioTrace.before.frameColor, 'the selected frame uses its selected color')
  assert.notEqual(landedRadio.rowColor, radioTrace.before.rowColor, 'the selected row uses its selected color')
  assert.ok(checkedFrames.every((sample) => sample.offset !== null && sample.offset < 0.5
    && sample.markOpacity === 1 && !sample.animated
    && sample.frameColor === landedRadio.frameColor && sample.rowColor === landedRadio.rowColor
  ), 'the frame, mark and row color land together on the first checked frame')
  const secondPick = await probe()
  const openHeight = beforePick.height
  assert.equal(secondPick.rows[1].checked, 'true', 'the second option is picked')
  assert.equal(secondPick.rows[0].checked, 'false', 'and the first is released')
  assert.deepEqual(
    secondPick.rows.map((row) => row.height),
    beforePick.rows.map((row) => row.height),
    'a picked row is exactly as tall as an unpicked one'
  )
  assert.deepEqual(
    secondPick.rows.map((row) => row.top),
    beforePick.rows.map((row) => row.top),
    'so picking a different option never shifts the rows'
  )
  assert.equal(
    secondPick.rows[1].top - secondPick.rows[0].top,
    beforePick.rows[1].top - beforePick.rows[0].top,
    'the gap between options is a constant'
  )
  await screenshot('panel-picked')

  // --- a radio pick advances to the next question, once
  assert.equal(await nav(0), true, 'back to the first question')
  const advanced = await settled(() => clickOption(0))
  assert.equal(advanced.question, 'Which paths should be verified?', 'a single pick advances to the next question')
  assert.equal(advanced.tabs.find((tab) => tab.current)?.text, '2 Verify', 'the numbered tabs follow automatic advancement')
  assert.equal(advanced.rows.length, 4, 'the multi-select question lists four options')
  const multi = await settled(() => clickOption(0))
  assert.equal(multi.question, 'Which paths should be verified?', 'a multi-select pick does not auto-advance')
  assert.equal(multi.rows[0].checked, 'true', 'the first box is checked')
  assert.equal(button(multi, 'submit').disabled, false, 'a pick enables the submit action')
  const multiTwo = await settled(() => clickOption(2))
  assert.deepEqual(multiTwo.rows.map((row) => row.checked), ['true', 'false', 'true', 'false'], 'a multi-select keeps several picks')
  await clickCustom()
  await frame()
  const multiCustom = await probe()
  assert.equal(multiCustom.input.choiceRole, 'checkbox', 'multi-select uses a checkbox for custom text')
  assert.equal(multiCustom.input.checked, true, 'custom text can be selected beside other answers')
  assert.equal(multiCustom.input.focused, true, 'selecting custom text focuses its field')
  assert.deepEqual(multiCustom.rows.map((row) => row.checked), multiTwo.rows.map((row) => row.checked), 'the other multi-select answers remain picked')
  await setCustom('Also verify previews')
  await frame()
  await clickCustom()
  await frame()
  const unchecked = await probe()
  assert.equal(unchecked.input.checked, false, 'the custom checkbox can be deselected')
  assert.equal(unchecked.input.value, 'Also verify previews', 'deselecting retains the draft')

  // --- the bottom-right action is Continue until the last question, where it
  //     submits the whole set
  const continuing = await settled(() => clickAction('submit'))
  assert.equal(continuing.question, 'Does the panel itself look right?', 'the action advances until the last question')
  const third = await settled(() => clickOption(0))
  assert.equal(third.rows[0].checked, 'true', 'the last question takes its own answer')
  const submitted = await settled(() => clickAction('submit'))
  assert.equal(submitted.rows.length, 0, 'the panel settles after submitting')
  assert.equal(submitted.state, 'sent', 'and says the answers were sent')
  assert.match(submitted.settled ?? '', /sent/i, `the local confirmation is rendered: ${submitted.settled}`)
  const [requestId, payload] = (await responds()).at(-1)
  assert.equal(requestId, 'req-1', 'the answer names its request')
  assert.deepEqual(
    payload.answers.map((answer) => answer.selected),
    [['Postgres'], ['Subagent', 'Snapshot'], ['Yes']],
    'the payload carries the picked labels per question'
  )
  assert.equal(payload.answers[1].custom, undefined, 'an unchecked draft does not go in the answer')

  // --- free text is an answer of its own, and clears a single pick
  await load()
  await pause(200)
  await evaluate(`document.querySelector('[data-ask-user-custom] input').focus()`)
  await frame()
  const focusedField = await probe()
  assert.equal(focusedField.input.checked, true, 'focusing the free-text field checks that option')
  assert.equal(focusedField.input.focused, true, 'and keeps the caret there')
  assert.equal(focusedField.rows[0].checked, 'false', 'no regular option stays picked beside it')
  await evaluate(`document.querySelector('[data-ask-user-custom] input').blur()`)
  await frame()
  await clickOption(0)
  await frame()
  const customSelected = await settled(clickCustom)
  assert.equal(customSelected.question, 'Which database should the migration target?', 'choosing custom cancels an impending auto-advance')
  assert.equal(customSelected.input.checked, true, 'clicking selects the custom radio')
  assert.equal(customSelected.input.focused, true, 'selecting the custom radio focuses the input')
  assert.equal(customSelected.rows[0].checked, 'false', 'custom and a regular option are mutually exclusive in single-select')
  assert.equal(button(customSelected, 'submit').disabled, true, 'an empty custom choice is not an answer')
  await nav(2)
  await settled(() => clickOption(0))
  await setCustom('Neither — ask me later')
  await frame()
  const typed = await probe()
  assert.equal(typed.rows[0].checked, 'false', 'typing an answer releases the single pick')
  assert.equal(typed.input.checked, true, 'typing directly selects the custom answer')
  assert.equal(button(typed, 'submit').disabled, false, 'the free text alone counts as an answer')
  await evaluate(`document.querySelector('[data-ask-user-custom] input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))`)
  await frame()
  assert.deepEqual(await responds(), [], 'confirming text composition does not submit the answer')
  const customSubmit = await settled(() => clickAction('submit'))
  assert.equal(customSubmit.state, 'sent', 'the free-text answer submits')
  const customPayload = (await responds()).at(-1)[1]
  assert.deepEqual(
    customPayload.answers[2],
    { question: 'Does the panel itself look right?', selected: [], custom: 'Neither — ask me later' },
    'the free text travels as the answer'
  )

  // --- collapse parks the set without settling it; expand reopens in place
  await load()
  await pause(200)
  await nav(1)
  await evaluate(`document.querySelector('[data-ask-user-action="collapse"]').focus()`)
  const collapsed = await settled(() => clickAction('collapse'))
  assert.equal(collapsed.state, 'collapsed', 'collapse folds the panel')
  assert.ok(collapsed.height <= 52, `the folded panel is one line (${collapsed.height}px)`)
  assert.equal(collapsed.heading.fontSize, state.input.fontSize, 'the folded question reads at the answer text size')
  assert.equal(collapsed.heading.text, 'Which paths should be verified?', 'the folded line shows the question at body size')
  assert.ok(
    collapsed.height < openHeight / 3,
    `the folded panel is a fraction of the open one (${collapsed.height}px vs ${openHeight}px)`
  )
  assert.match(collapsed.text, /Which paths should be verified\?/, 'the folded line names the question')
  assert.equal(collapsed.counter, '2 / 3', 'the folded summary identifies the position')
  assert.equal(collapsed.rows.length, 0, 'and hides the options')
  assert.deepEqual(actions(collapsed).sort(), ['close', 'expand'], 'the folded line keeps expand and close')
  assert.equal(collapsed.focusedAction, 'expand', 'focus follows the same control into the folded line')
  assert.deepEqual(await responds(), [], 'collapsing settles nothing')
  await screenshot('panel-collapsed')
  const reopened = await settled(() => clickAction('expand'))
  assert.equal(reopened.state, 'open', 'expand reopens the panel')
  assert.equal(reopened.question, 'Which paths should be verified?', 'on the question it was folded on')
  assert.equal(reopened.focusedAction, 'collapse', 'focus stays on the control when the card reopens')
  assert.deepEqual(await responds(), [], 'and still settles nothing')

  // --- close means unanswered: settle as cancelled with local feedback
  await clickAction('collapse')
  await frame()
  const closed = await settled(() => clickAction('close'))
  assert.equal(closed.state, 'cancelled', 'closing the panel settles it')
  assert.deepEqual(await responds(), [['req-1', { cancelled: true }]], 'close reaches main as a dismissal')
  assert.match(closed.settled ?? '', /not answered/i, `the panel says the question went unanswered: ${closed.settled}`)

  // --- Skip and Esc dismiss the same way
  await load()
  await pause(200)
  const skipped = await settled(() => clickAction('skip'))
  assert.equal(skipped.state, 'cancelled', 'Skip dismisses the questions')
  assert.deepEqual((await responds()).at(-1), ['req-1', { cancelled: true }], 'Skip reaches main as a dismissal')
  await load()
  await pause(200)
  const escaped = await settled(() => evaluate("window.pressKey('Escape')"))
  assert.equal(escaped.state, 'cancelled', 'Esc dismisses the questions too')
  assert.deepEqual((await responds()).at(-1), ['req-1', { cancelled: true }], 'Esc reaches main as a dismissal')

  // --- Simplified Chinese labels and unchanged geometry in dark mode
  await evaluate("localStorage.setItem('pi-app:locale','zh-CN')")
  await load()
  await pause(300)
  const zh = await probe()
  assert.equal(zh.input.placeholder, '其他（自定义回答）', 'the Chinese placeholder is used')
  assert.equal(zh.input.textOrigin, zh.rows[0].labelLeft, 'the localized custom field stays aligned')
  assert.equal(button(zh, 'collapse').label, '收起提问', 'the collapse action is translated')
  assert.equal(button(zh, 'close').label, '关闭提问（视为未回答）', 'the close action is translated')
  assert.deepEqual(zh.tabs.map((tab) => tab.label), ['第 1 题 · Database', '第 2 题 · Verify', '第 3 题 · Panel'], 'question numbers are localized around the original titles')
  const zhCollapsed = await settled(() => clickAction('collapse'))
  assert.equal(button(zhCollapsed, 'expand').label, '展开提问', 'the folded row offers the translated expand action')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await evaluate('document.documentElement.classList.add("dark")')
  await frame()
  const darkCollapsed = await probe()
  assert.equal(darkCollapsed.height, zhCollapsed.height, 'dark mode does not change the folded row’s height')
  await screenshot('panel-dark-zh')

  // --- the auto-settle countdown runs until the user engages, then stops
  // Back to English: the locale block above left the fixture in Chinese.
  await evaluate("localStorage.setItem('pi-app:locale','en')")
  await load()
  await pause(200)
  const counting = await probe()
  assert.ok(counting.countdown, 'an untouched question shows its auto-close countdown')
  assert.ok(
    counting.countdown.seconds > 110 && counting.countdown.seconds <= 120,
    `the countdown starts at the configured deadline (${counting.countdown?.seconds}s)`
  )
  assert.match(counting.countdown.text, /Closes in/, 'and says what it means')
  await pause(1200)
  const ticked = await probe()
  assert.ok(
    ticked.countdown && ticked.countdown.seconds < counting.countdown.seconds,
    `the countdown ticks down (${counting.countdown.seconds}s to ${ticked.countdown?.seconds}s)`
  )
  assert.deepEqual(await evaluate('window.engages'), [], 'merely reading the panel is not engagement')
  const engaged = await settled(() => clickOption(0))
  assert.deepEqual(await evaluate('window.engages'), ['req-1'], 'picking an option engages the question')
  assert.equal(engaged.countdown, null, 'and the countdown is gone for good')
  assert.equal(engaged.question, 'Which paths should be verified?', 'the pick itself still registered (and advanced)')

  // --- engagement is reported once, whichever interaction comes first
  await load()
  await pause(200)
  await clickAction('collapse')
  await frame()
  assert.equal((await probe()).state, 'collapsed', 'the question is folded away')
  assert.deepEqual(await evaluate('window.engages'), [], 'folding it away does NOT count as engaging')
  const expandedAgain = await clickAction('expand')
  assert.equal(expandedAgain, true, 'the folded row reopens it')
  await frame()
  assert.deepEqual(await evaluate('window.engages'), ['req-1'], 'reopening it does count')
  await setCustom('typed by hand')
  await frame()
  await nav(2)
  assert.deepEqual(await evaluate('window.engages'), ['req-1'], 'later interactions do not report again')
  assert.equal((await probe()).countdown, null, 'and the countdown stays away')

  // --- an engaged question draws no countdown, and neither does a session with
  //     no deadline configured
  await load('?engaged=1')
  await pause(200)
  assert.equal((await probe()).countdown, null, 'a question already engaged shows no countdown')
  await load('?noTimeout=1')
  await pause(200)
  assert.equal((await probe()).countdown, null, 'a zero deadline means no countdown at all')

  // --- the transcript card's own states: async receipt, timeout, dismissal
  await load('?card=pending')
  await pause(150)
  const pendingCard = await evaluate('window.probeCard()')
  assert.equal(pendingCard.status, 'pending', 'an async dispatch renders as a receipt')
  assert.equal(pendingCard.reason, 'pending', 'marked as still open')
  assert.match(pendingCard.text, /Async/, 'with its async badge')
  assert.match(pendingCard.text, /Sent/, 'and a waiting note')
  assert.ok(
    !/Not answered/.test(pendingCard.text),
    'the receipt never claims the user left a question unanswered'
  )
  await load('?card=timeout')
  await pause(150)
  const timeoutCard = await evaluate('window.probeCard()')
  assert.equal(timeoutCard.badge, 'timeout', 'a timed-out question says so')
  assert.match(timeoutCard.text, /Timed out/, 'with the timeout badge')
  await load('?card=dismissed')
  await pause(150)
  assert.equal((await evaluate('window.probeCard()')).badge, 'dismissed', 'a dismissal keeps its own badge')
  await load('?card=answered')
  await pause(150)
  const answeredCard = await evaluate('window.probeCard()')
  assert.equal(answeredCard.badge, null, 'an answered question carries no status badge')
  assert.equal(answeredCard.status, 'answered')
  assert.match(answeredCard.text, /Postgres/, 'and lists what was picked')
  assert.match(answeredCard.text, /later/, 'including free text')

  // --- the Q&A record panel: every outcome, newest first, expandable
  await load('?panel=records')
  await pause(200)
  const listed = await evaluate('window.probeRecords()')
  assert.deepEqual(
    listed.rows.map((row) => row.id),
    ['r6', 'r5', 'r4', 'r3', 'r2', 'r1'],
    'records are listed newest first'
  )
  assert.deepEqual(
    listed.rows.map((row) => row.kind),
    ['pending', 'aborted', 'timeout', 'dismissed', 'answered', 'answered'],
    'each record labels its own outcome'
  )
  assert.ok(listed.rows.every((row) => !row.hasCard), 'a collapsed row carries no Q&A card')
  // The row is the sibling panels' quiet row: no frame of its own, a 4px list
  // inset plus its own 6px, and the shared 8px rhythm.
  assert.ok(
    listed.rows.every((row) => row.frame.outer.startsWith('0px/0px/')),
    `a record row draws no border of its own (${JSON.stringify(listed.rows.map((row) => row.frame.outer))})`
  )
  assert.ok(
    listed.rows.every((row) => row.frame.inner.startsWith('0px/') && row.frame.trigger.startsWith('0px/')),
    `nor does anything inside it (${JSON.stringify(listed.rows.map((row) => [row.frame.inner, row.frame.trigger]))})`
  )
  assert.deepEqual(
    [...new Set(listed.rows.map((row) => row.frame.indent))],
    [4],
    'every row starts at the list’s own 4px inset, whatever its outcome'
  )
  assert.deepEqual(
    [...new Set(listed.rows.map((row) => row.frame.gap).filter((gap) => gap !== null))],
    [8],
    'rows keep the shared 8px gap'
  )
  assert.match(listed.rows[0].text, /Awaiting answer/, 'an open question reads as awaiting')
  assert.match(listed.rows[1].text, /Interrupted/, 'an interrupted one says so')
  assert.match(listed.rows[2].text, /Timed out/, 'a timed-out one says so')
  assert.match(listed.rows[3].text, /Dismissed/, 'a dismissed one says so')
  assert.match(listed.rows[4].text, /Answered/, 'an answered one says so')
  assert.match(listed.rows[0].text, /Async/, 'an async record is marked as such')
  assert.match(listed.rows[4].text, /Async/, 'including one that came back answered')
  assert.ok(!/Async/.test(listed.rows[1].text), 'a blocking record carries no async badge')
  assert.match(listed.rows[0].text, /Awaiting question/, 'the row names the first question')
  await screenshot('records-panel')

  assert.equal(await evaluate("window.clickRecord('r2')"), true, 'a record row expands')
  await frame()
  const expanded = await evaluate('window.probeRecords()')
  const expandedRow = expanded.rows.find((row) => row.id === 'r2')
  assert.equal(expandedRow.expanded, true, 'the row reports itself expanded')
  assert.equal(expandedRow.hasCard, true, 'and mounts the Q&A card')
  assert.match(expandedRow.text, /Async answered question/, 'showing the question')
  assert.match(expandedRow.text, /B/, 'and what was picked')
  assert.equal(expanded.rows.filter((row) => row.hasCard).length, 1, 'only one record is open at a time')
  assert.equal(await evaluate("window.clickRecord('r2')"), true)
  await frame()
  assert.equal(
    (await evaluate('window.probeRecords()')).rows.filter((row) => row.hasCard).length,
    0,
    'clicking it again closes it'
  )

  // --- the transcript's ask row names the question and opens into its Q&A
  await load('?panel=row')
  await pause(150)
  const askRow = await evaluate('window.probeRow()')
  assert.ok(askRow, 'the transcript still shows that a question was asked')
  assert.match(askRow.text, /Ask user/, 'naming the tool')
  assert.match(askRow.text, /Which database should the migration target/, 'and the first question')
  assert.match(askRow.text, /Answered/, 'with the outcome chip')
  assert.equal(askRow.expanded, false, 'collapsed until the reader opens it')
  assert.equal(askRow.hasAnswers, false, 'a collapsed row mounts no Q&A')
  const clickAskRow = () => evaluate("document.querySelector('[data-ask-user-row] button[aria-expanded]').click()")
  await clickAskRow()
  await frame()
  const openedAskRow = await evaluate('window.probeRow()')
  assert.equal(openedAskRow.expanded, true, 'clicking the row opens it')
  assert.equal(openedAskRow.hasAnswers, true, 'and mounts the question/answer pairs')
  assert.match(openedAskRow.answers, /Which database should the migration target/, 'the question it asked')
  assert.match(openedAskRow.answers, /Yes/, 'and the answer it got')
  assert.equal(openedAskRow.hasCard, false, 'without the record panel card around them')
  await clickAskRow()
  await frame()
  assert.equal((await evaluate('window.probeRow()')).expanded, false, 'clicking it again closes it')

  // --- async answers update the existing transcript row, with the original
  //     receipt still pending; other calls and sessions keep their own state.
  await load('?panel=async-row&locale=zh-CN')
  await frame()
  const asyncRows = () => evaluate('window.probeAsyncRows()')
  assert.deepEqual((await asyncRows()).map(row => row.kind), ['pending', 'pending'])
  await evaluate("window.originalAsyncRow = document.querySelector('[data-ask-user-row]'); window.settleAsyncRow('async-first', 'answered')")
  await frame()
  const answeredRows = await asyncRows()
  assert.deepEqual(answeredRows.map(row => row.kind), ['answered', 'pending'], 'an async answer replaces only its own waiting chip')
  assert.match(answeredRows[0].text, /已回答/, 'the updated outcome stays localized')
  assert.ok(await evaluate("window.originalAsyncRow === document.querySelector('[data-ask-user-row]')"), 'the answer updates the mounted row')
  assert.equal(await evaluate("window.asyncStore.getState().messages.find(message => message.role === 'toolResult').details.status"), 'pending', 'the model receipt remains unchanged')

  await evaluate('window.answeredAsyncRecords = window.asyncStore.getState().askUserRecords; window.restoreAsyncRows(window.asyncInitialRecords, "/tmp/other-async-chat.jsonl")')
  await frame()
  assert.deepEqual((await asyncRows()).map(row => row.kind), ['pending', 'pending'], 'switching chats cannot reuse another chat’s outcome')
  await load('?panel=async-row&locale=en&restored=1')
  await frame()
  assert.deepEqual((await asyncRows()).map(row => row.kind), ['answered', 'pending'], 'a cold session reads the persisted async outcome')
  await evaluate('window.answeredAsyncRecords = window.asyncStore.getState().askUserRecords; window.restoreAsyncRows(window.asyncInitialRecords)')
  await frame()
  assert.deepEqual((await asyncRows()).map(row => row.kind), ['pending', 'pending'], 'restoring the pre-answer branch restores waiting')
  await evaluate('window.restoreAsyncRows(window.answeredAsyncRecords)')
  await frame()
  assert.deepEqual((await asyncRows()).map(row => row.kind), ['answered', 'pending'], 'a restored outcome overrides its pending receipt')
  for (const reason of ['dismissed', 'timeout', 'aborted']) {
    await evaluate('window.restoreAsyncRows(window.asyncInitialRecords)')
    await evaluate(`window.settleAsyncRow('async-second', 'cancelled', ${JSON.stringify(reason)})`)
    await frame()
    assert.deepEqual((await asyncRows()).map(row => row.kind), ['pending', reason], `an async ${reason} updates its own chip`)
  }

  await load('?single=1')
  await frame()
  const single = await probe()
  assert.deepEqual(actions(single).sort(), ['close', 'collapse', 'skip', 'submit'], 'a single question has only its own actions')
  assert.equal(single.tabs.length, 0, 'one question needs no navigation')
  assert.equal(button(single, 'submit').label, 'Submit', 'one question can be submitted directly')

  await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 560, deviceScaleFactor: 2, mobile: false })
  await load('?narrow=1&locale=zh-TW')
  await frame()
  const narrow = await probe()
  assert.match(narrow.text, /子代理 · 資料庫架構/, 'the narrow card identifies the subagent')
  assert.equal(narrow.input.placeholder, '其他（自定義回答）', 'the narrow card uses Traditional Chinese')
  assert.equal(narrow.tabs.length, 4, 'the narrow card fits all four question tabs')
  assert.ok(narrow.tabs.every((tab) => Math.abs(tab.centerY - button(narrow, 'submit').centerY) <= 1), 'the narrow card keeps navigation and actions on a single footer line')
  assert.equal(narrow.overflowX, 0, 'long labels stay within the card at the largest interface text size')
  await screenshot('panel-narrow-zh')
  await clickOption(0)
  await frame()
  await clickCustom()
  await frame()
  await setCustom('在測試環境跑一次完整復原')
  await frame()
  assert.equal(button(await probe(), 'submit').disabled, false, 'the narrow layout can still select answers')
  assert.ok(await evaluate(`(() => {
    const button = document.querySelector('[data-ask-user-action="submit"]');
    const { left, top, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  })()`), 'the narrow layout keeps the enabled action within reach')
  await screenshot('panel-narrow-zh-picked')
  await nav(3)
  const narrowLast = await probe()
  assert.ok(narrowLast.tabs.every((tab) => Math.abs(tab.centerY - button(narrowLast, 'submit').centerY) <= 1), 'an active long title and the longer submit label still fit on one line')
  assert.equal(narrowLast.overflowX, 0, 'an active long title can shrink without crowding the actions')
  await clickOption(0)
  await frame()
  assert.equal((await settled(() => clickAction('submit'))).state, 'sent', 'a selection can be submitted in the narrow card')
  assert.deepEqual((await responds()).at(-1)[1].answers[0], {
    question: '遷移前，要在哪些環境驗證資料庫的寫入權限和復原流程？',
    selected: ['測試環境'],
    custom: '在測試環境跑一次完整復原'
  }, 'selected custom text is submitted alongside the other multi-select answers')

  assert.deepEqual(exceptions, [], 'no renderer exceptions')
  console.log('check-ask-user-ui: the panel renders, collapses, dismisses and answers as designed')
} finally {
  try {
    ws?.close()
  } catch {}
  child?.kill('SIGTERM')
  await server?.close()
}
