/** Conversation and docked panel behaviour across one or many resize events. */
import assert from 'node:assert/strict'
import {
  DEFAULT_PANEL_LAYOUT, LEFT_PANEL_MAX, dragDivider, fitPanelLayout, resizeWindow
} from '../src/renderer/src/lib/panel-layout.ts'
import {
  CHAT_MIN, LEFT_PANEL_MIN, RIGHT_PANEL_MIN, WORKSPACE_NAV_WIDTH, WINDOW_MIN_WIDTH,
  PANEL_SNAP_DISTANCE, resizeEdge, windowResizeStop
} from '../src/shared/workspace-layout.ts'

const both = { left: true, right: true }
const prefer = DEFAULT_PANEL_LAYOUT
const start = fitPanelLayout(prefer, 1400, both, 'right')
const resize = (fit, viewport, edge) => resizeWindow(fit, prefer, viewport, edge)
const anchors = { x: -1300, width: 1100 }
assert.equal(resizeEdge(anchors, { x: -1250, width: 1050 }), 'left')
assert.equal(resizeEdge(anchors, { x: -1300, width: 1050 }), 'right')
assert.equal(resizeEdge(anchors, { x: -1275, width: 1050 }), 'right')
assert.equal(windowResizeStop({ left: 0, right: 0 }, 'right'), WINDOW_MIN_WIDTH)
for (const edge of ['left', 'right']) {
  const opposite = edge === 'left' ? 'right' : 'left'
  const min = opposite === 'left' ? LEFT_PANEL_MIN : RIGHT_PANEL_MIN
  const stop = windowResizeStop(start.panels, edge) - WORKSPACE_NAV_WIDTH
  const pinned = resize(start, stop, edge)
  assert.deepEqual(pinned.panels, { ...prefer, [opposite]: min })
  const folded = resize(pinned, stop - PANEL_SNAP_DISTANCE, edge)
  assert.deepEqual(folded.panels, { ...prefer, [opposite]: 0 })
  assert.deepEqual(resize(folded, stop, edge).panels, folded.panels)
  const onlyChat = resize(folded, CHAT_MIN, edge)
  assert.deepEqual(onlyChat.panels, { left: 0, right: 0 })
  assert.deepEqual(resize(onlyChat, start.viewport, edge).panels, prefer)
  assert.deepEqual(resize(start, CHAT_MIN, edge).panels, onlyChat.panels, 'one resize can cross both stops')
}
const switched = resize(resize(start, 1170, 'left'), 1120, 'right')
assert.deepEqual(switched.panels, { left: 230, right: 330 })
assert.deepEqual(resize(switched, start.viewport, 'right').panels, prefer)

assert.deepEqual(fitPanelLayout({ left: 300, right: 1000 }, 1350, both, 'right').panels,
  { left: 300, right: 490 }, 'restoring a wide rail does not squeeze sessions')

const wide = fitPanelLayout(prefer, 1900, both, 'left')
assert.equal(dragDivider(wide, 'right', 600).panels.right, 1000, 'a wide dock has no arbitrary maximum')
assert.equal(dragDivider(wide, 'right', 680).action, undefined)
assert.equal(dragDivider(wide, 'right', 700).action, 'fullscreen')
assert.deepEqual(dragDivider(wide, 'left', 1000).panels, { left: LEFT_PANEL_MAX, right: prefer.right })
const tight = fitPanelLayout(prefer, CHAT_MIN + LEFT_PANEL_MIN + RIGHT_PANEL_MIN, both, 'right')
const foldedAtBothFloors = resize(tight, tight.viewport - PANEL_SNAP_DISTANCE, 'right')
const barelyWider = resize(foldedAtBothFloors, foldedAtBothFloors.viewport + 1, 'right')
assert.deepEqual(barelyWider.panels, foldedAtBothFloors.panels, 'one pixel after a fold does not suddenly expand the survivor')
assert.deepEqual(resize(barelyWider, tight.viewport + PANEL_SNAP_DISTANCE, 'right').panels,
  { left: LEFT_PANEL_MIN + PANEL_SNAP_DISTANCE, right: RIGHT_PANEL_MIN })
assert.equal(dragDivider(tight, 'left', PANEL_SNAP_DISTANCE - 1).action, undefined)
assert.equal(dragDivider(tight, 'left', PANEL_SNAP_DISTANCE).action, 'fold-right')
assert.equal(dragDivider(tight, 'right', PANEL_SNAP_DISTANCE).action, 'fullscreen')
for (const side of ['left', 'right']) {
  assert.equal(dragDivider(tight, side, 1 - PANEL_SNAP_DISTANCE).action, undefined)
  assert.equal(dragDivider(tight, side, -PANEL_SNAP_DISTANCE).action, 'fold-' + side)
}
const single = fitPanelLayout(prefer, 840, { left: true, right: false }, 'left')
assert.equal(dragDivider(single, 'left', 500).panels.left, 280)
assert.equal(dragDivider(single, 'left', 500).action, undefined)

function check(panels, viewport) {
  const { left, right } = panels
  assert.ok(left === 0 || (left >= LEFT_PANEL_MIN && left <= LEFT_PANEL_MAX))
  assert.ok(right === 0 || right >= RIGHT_PANEL_MIN)
  assert.ok(viewport - left - right >= CHAT_MIN)
}
// Sweep asymmetric preferences, visibility, drag directions, mixed edge
// reversals, tiling jumps and fractional pointer travel at the sizing limits.
for (const preferred of [prefer, { left: 420, right: 1200 }, { left: 180, right: 260 }]) {
  for (const visible of [both, { left: true, right: false }, { left: false, right: true }, { left: false, right: false }]) {
    for (const edge of ['left', 'right']) {
      for (let viewport = CHAT_MIN; viewport <= 2200; viewport += 7) {
        const fit = fitPanelLayout(preferred, viewport, visible, edge)
        check(fit.panels, viewport)
        for (const side of ['left', 'right']) {
          if (!fit.panels[side]) continue
          for (const travel of [-2000, -110.5, -24, -1, 0, 1, 24, 101.5, 2000]) {
            const next = dragDivider(fit, side, travel)
            check(next.panels, viewport)
            if (side === 'right') assert.equal(next.panels.left, fit.panels.left)
          }
        }
        let next = fit
        for (const width of [CHAT_MIN, 1012, 750, 1080, 1050, 2400]) {
          next = resizeWindow(next, preferred, width, edge)
          check(next.panels, width)
        }
        assert.deepEqual(next.panels, { left: visible.left ? preferred.left : 0, right: visible.right ? preferred.right : 0 })
      }
    }
  }
}
console.log('PASS: divider limits, edge priorities, detents and restoration across narrow and wide windows')
