import assert from 'node:assert/strict'
import {
  CHAT_MIN, LEFT_PANEL_MIN, RIGHT_PANEL_MIN, WINDOW_MIN_WIDTH, PANEL_SNAP_DISTANCE
} from '../../src/shared/workspace-layout.ts'

/** Use the real window, both native anchoring directions and CDP pointer events.
 * All geometry is sampled on the rendered columns, including before mouseup. */
export async function checkWorkspacePanels({ evaluate, send, pause, waitFor, click, railToggle, fullAction, screenshot }) {
  const sidebar = '[data-slot="sidebar-trigger"]'
  const triggerLeft = await evaluate(`document.querySelector('${sidebar}').getBoundingClientRect().left`)
  const triggerRight = await evaluate(`innerWidth - document.querySelector('${railToggle}').getBoundingClientRect().right`)
  const read = () => evaluate(`(() => {
    const width = selector => Math.round(document.querySelector(selector)?.getBoundingClientRect().width ?? 0)
    const rail = document.querySelector('[data-panel="right"]')
    const chat = document.querySelector('[data-main-chat]')
    const title = chat.querySelector('[data-window-titlebar]').getBoundingClientRect()
    const toggle = document.querySelector('${railToggle}').getBoundingClientRect()
    const expand = document.querySelector('${fullAction}')
    return {
      title: [title.top, Math.round(title.left), Math.round(title.right)],
      trigger: document.querySelector('${sidebar}').getBoundingClientRect().left,
      toggleRight: innerWidth - toggle.right,
      hasFullscreen: !!expand,
      fullscreenFits: expand && rail.contains(expand) && expand.getBoundingClientRect().right <= toggle.left,
      left: width('aside[data-slot="sidebar"]'), right: width('[data-panel="right"]'),
      chat: Math.round(chat.getBoundingClientRect().width), full: !!rail?.dataset.panelFullscreen,
      inert: chat.inert, window: innerWidth, x: screenX, handle: !!document.querySelector('[data-panel-handle="left"]')
    }
  })()`)
  const expect = async (left, right, label) => {
    const g = await read()
    const chat = g.window - left - right
    assert.deepEqual(g.title, [0, left, g.window - right], label + ': the title tracks the conversation edges')
    assert.equal(g.trigger, triggerLeft, label + ': the sessions toggle stays fixed')
    assert.equal(g.toggleRight, triggerRight, label + ': the rail toggle stays fixed')
    assert.equal(g.hasFullscreen, !!right, label + ': fullscreen is available only with the rail open')
    if (right) assert.ok(g.fullscreenFits, label + ': fullscreen fits beside the rail toggle')
    assert.ok(chat >= CHAT_MIN && g.chat === chat && g.left === left && g.right === right &&
      !g.full && !g.inert && g.handle === !!right, label + ' ' + JSON.stringify(g))
  }
  const size = async (width, edge = 'right') => {
    await evaluate(`fixture.resize(${width}, 800, '${edge}')`)
    await waitFor(`innerWidth === ${width}`)
    await pause(420)
  }
  const press = async grow => {
    const point = await evaluate(`(()=>{const r=document.querySelector('[data-panel-handle="${grow}"]').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+100}})()`)
    const dispatch = (type, dx) => send('Input.dispatchMouseEvent', { type, x: point.x + dx, y: point.y,
      button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    await dispatch('mousePressed', 0)
    return {
      move: async dx => { await dispatch('mouseMoved', dx); await pause(90) },
      release: async dx => { await dispatch('mouseReleased', dx); await pause(420) }
    }
  }
  const saved = () => evaluate("localStorage.getItem('pi-app:panel-layout')")
  const original = await saved()
  await expect(280, 0, 'initial sessions width')
  const stop = WINDOW_MIN_WIDTH + LEFT_PANEL_MIN
  await size(stop)
  await expect(LEFT_PANEL_MIN, 0, 'a single panel reaches its floor')
  // Programmatic setBounds does not deliver Electron's cancellable manual
  // event. Exercise the installed listener separately using this live split.
  for (const over of [0, 1, PANEL_SNAP_DISTANCE - 1, PANEL_SNAP_DISTANCE]) {
    assert.equal(await evaluate(`fixture.probeResize(${stop - over})`), over > 0 && over < PANEL_SNAP_DISTANCE)
  }
  await size(1268)
  await click(railToggle)
  await expect(280, 400, 'both panels docked')
  await evaluate(`window.beforeResize = {rail: document.querySelector('[data-panel="right"]'), editor: document.querySelector('[data-prompt-editor]')};void 0`)
  let pointer = await press('right')
  await pointer.move(60)
  await expect(340, 368, 'sessions push the rail only after using spare chat width')
  await evaluate("window.dispatchEvent(new Event('blur'))")
  await pointer.release(60)
  await expect(280, 400, 'losing focus cancels a partial resize')
  pointer = await press('left')
  await pointer.move(-40)
  await expect(280, 428, 'the rail sticks at the chat floor without moving sessions')
  await pointer.move(-18)
  await expect(280, 418, 'reversal immediately leaves the stop')
  await pointer.move(-60)
  await pointer.release(-60)
  const full = await read()
  assert.ok(full.full && full.inert && !full.handle && full.left === 280, 'pulling through expands over chat ' + JSON.stringify(full))
  await click(fullAction)
  await expect(280, 400, 'leaving drag fullscreen restores the pre-drag width')
  assert.ok(await evaluate(`beforeResize.rail===document.querySelector('[data-panel="right"]') && beforeResize.editor===document.querySelector('[data-prompt-editor]')`))
  await size(1248)
  await expect(280, 400, 'the transcript gives up its spare room first')
  await size(1188)
  await expect(228, 400, 'shrinking the right window edge takes width from sessions')
  await size(1148, 'left')
  await expect(228, 360, 'switching to the left edge takes only the new deficit from the rail')
  pointer = await press('left')
  await pointer.move(-32)
  await pointer.release(-32)
  assert.ok((await read()).full, 'an already constrained rail expands without taking space from sessions')
  await click(fullAction)
  await expect(228, 360, 'leaving fullscreen restores a temporarily constrained split exactly')
  await size(1188, 'left')
  await size(1268)
  await expect(280, 400, 'window growth restores the preferred split')
  for (const edge of ['left', 'right']) {
    const stop = WINDOW_MIN_WIDTH + (edge === 'left' ? 280 + RIGHT_PANEL_MIN : LEFT_PANEL_MIN + 400)
    await size(stop, edge)
    await expect(edge === 'left' ? 280 : LEFT_PANEL_MIN, edge === 'left' ? RIGHT_PANEL_MIN : 400, 'opposite panel reaches its floor')
    await size(stop - PANEL_SNAP_DISTANCE, edge)
    await expect(edge === 'left' ? 280 : 0, edge === 'left' ? 0 : 400, 'the opposite panel folds before its neighbour shrinks')
    await size(stop + 1, edge)
    await expect(edge === 'left' ? 280 : 0, edge === 'left' ? 0 : 400, 'small reversals do not flicker at the boundary')
    await size(1320, edge)
    await expect(280, 400, 'automatic folds are reversible')
  }
  assert.equal(await saved(), original, 'the OS and fullscreen gestures leave preferences untouched')

  pointer = await press('left')
  await pointer.move(152)
  await expect(280, RIGHT_PANEL_MIN, 'rail resists before folding')
  await pointer.move(170)
  await pointer.release(170)
  await expect(280, 0, 'dragging the rail toward the window edge folds it')
  await click(railToggle)
  await expect(280, 400, 'reopening retains the last docked preference')

  await size(1140)
  await expect(LEFT_PANEL_MIN, 400, 'the right edge brings sessions to their floor before the drag')
  await evaluate("window.addEventListener('pointerdown', e => { window.resizePointerId = e.pointerId }, { once: true })")
  pointer = await press('right')
  await pointer.move(120)
  // An unrelated hover sample must not push the divider through its stop.
  await evaluate(`window.dispatchEvent(new PointerEvent('pointermove', {
    pointerId: window.resizePointerId, pointerType: 'mouse', clientX: innerWidth - 20, buttons: 0
  }))`)
  await pause(90)
  await expect(300, 280, 'dragging sessions shrinks the rail live')
  await pointer.move(155)
  await expect(320, RIGHT_PANEL_MIN, 'sessions wait for the rail to yield')
  await pointer.move(172)
  await pointer.move(184)
  await pointer.release(184)
  await expect(364, 0, 'the same drag continues after the rail folds')
  await size(868)
  pointer = await press('right')
  await pointer.move(80)
  await expect(308, 0, 'without a rail the divider stops below the sessions maximum')
  await pointer.release(80)
  await size(1268)
  await expect(364, 0, 'an ineffective drag never saves an incidental fit')
  pointer = await press('right')
  await pointer.move(-196)
  await expect(LEFT_PANEL_MIN, 0, 'sessions resist before folding')
  await pointer.move(-214)
  await pointer.release(-214)
  await expect(0, 0, 'sessions fold when pulled through the stop')
  await size(WINDOW_MIN_WIDTH)
  await expect(0, 0, 'the native window leaves exactly the chat minimum')
  assert.equal(await evaluate('fixture.window().then(w=>w.minimum - (w.bounds.width - w.content.width))'), WINDOW_MIN_WIDTH)
  await screenshot('minimum-workspace')
  await click(railToggle)
  assert.ok((await read()).full && (await read()).inert, 'a tab explicitly opened in a very narrow window remains usable')
  await click('[data-sidebar-tab="session"] [role="tab"]')
  assert.ok((await read()).full && !(await read()).inert, 'the minimum window can switch to its session in place')
  await screenshot('minimum-fullscreen-session')
  await click(fullAction)
  await expect(0, 0, 'exit fullscreen returns to chat when a dock cannot fit')
  await size(1388)
  await expect(0, 0, 'manual folds stay closed after growing the window')
  await click(railToggle)
  pointer = await press('left')
  await pointer.move(-380)
  await expect(0, 780, 'the rail passes the old 720px cap while chat still has space')
  await pointer.release(-380)
  await click(railToggle)
  await click(railToggle)
  await expect(0, 780, 'a docked width above 720px survives a toggle')
  pointer = await press('left')
  await pointer.move(-58)
  await expect(0, 828, 'the wide rail sticks only at the chat floor')
  await pointer.move(-80)
  await pointer.release(-80)
  assert.ok((await read()).full, 'the same full-screen gesture works without sessions')
  await click(fullAction)
  await expect(0, 780, 'the wide docked preference survives fullscreen')
  pointer = await press('left')
  await pointer.move(380)
  await pointer.release(380)
  await click(railToggle)
  await size(1268)
  await click(sidebar)
  await waitFor(`document.querySelector('aside[data-slot="sidebar"]').getBoundingClientRect().width === 364`)
  await expect(364, 0, 'the manual fold preserved its preference')
  pointer = await press('right')
  await pointer.move(-84)
  await pointer.release(-84)
  await expect(280, 0, 'release commits the shown width')
  assert.equal(await evaluate(`document.querySelector('[data-prompt-editor]') === beforeResize.editor`), true, 'resizing retains the composer')
  console.log('PASS: live divider limits, reversible window fits from both edges, fold detents, fullscreen and minimum window')
}
