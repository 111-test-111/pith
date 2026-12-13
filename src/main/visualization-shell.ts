/** This document is app-owned and runs as the guest's top frame. The opaque
 * child gets a MessagePort and the validated component data, with no preload. */
export const visualizationShell = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body,iframe{width:100%;height:100%;margin:0;border:0;display:block;overflow:hidden;background:transparent}</style>
</head><body><iframe id="view" sandbox="allow-scripts"></iframe><script src="./shell.js" defer></script></body></html>`

export const visualizationShellScript = `
const frame = document.getElementById('view');
const channel = new MessageChannel();
let theme;
let connected = false;
let changes = {};
let timer;
let posting = false;
let failedPosts = 0;
const reportBackoff = [120, 260, 540, 1050];

function schedule(delay) {
  if (posting || (timer !== undefined && (delay > 0 || failedPosts > 0))) return;
  clearTimeout(timer);
  timer = setTimeout(flush, delay);
}

async function flush() {
  timer = undefined;
  const payload = changes;
  changes = {};
  posting = true;
  try {
    const response = await fetch('./event', {method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify(payload), signal: AbortSignal.timeout(3000)});
    if (!response.ok) throw new Error('Frame report was rejected');
    failedPosts = 0;
  } catch {
    // Wheel input is transient. Replaying a report could scroll twice.
    const {wheels, ...retryable} = payload;
    // The first measured height opens the guest. It may be the view's only
    // size event, so preserve it through the full startup retry budget.
    if (++failedPosts <= reportBackoff.length) changes = {...retryable, ...changes};
  } finally {
    posting = false;
    if (Object.keys(changes).length) schedule(reportBackoff[failedPosts - 1] ?? (changes.wheels ? 0 : 50));
  }
}

channel.port1.onmessage = ({data}) => {
  if (data?.type === 'size') changes.height = data.height;
  if (data?.type === 'state') changes.state = data.state;
  if (data?.type === 'select') changes.select = data.select;
  if (data?.type === 'wheel') {
    changes.wheels ??= [];
    if (changes.wheels.length < 32) changes.wheels.push(data.wheel);
  }
  if (data?.type === 'size' || data?.type === 'state' || data?.type === 'select' || data?.type === 'wheel') schedule(data.type === 'state' ? 80 : 0);
};

window.pithVisualizationTheme = (next) => {
  theme = next;
  if (connected) channel.port1.postMessage({type: 'theme', theme});
};

window.pithVisualizationSelect = (reply) => channel.port1.postMessage({type: 'select-reply', reply});

async function loadData() {
  for (const delay of [0, 120, 350]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    try {
      const response = await fetch('./data', {signal: AbortSignal.timeout(2500)});
      if (response.ok) return await response.json();
    } catch { /* A transient load error can occur while the guest starts. */ }
  }
}

async function connect(event) {
  if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.type !== 'pith-visualization-ready') return;
  window.removeEventListener('message', connect);
  const data = await frameData;
  if (!data) return;
  frame.title = data.title;
  frame.contentWindow.postMessage({type: 'pith-visualization-port', data: {...data, theme: theme ?? data.theme}}, '*', [channel.port2]);
  connected = true;
}

const frameData = loadData();
window.addEventListener('message', connect);
frame.src = './visualization.html';
`;
