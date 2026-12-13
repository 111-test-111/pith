/** Opt-in live test. Uses the configured model with an isolated credential copy. */
import assert from 'node:assert/strict'
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  captureVisualizationWindow, currentVisualizations, eventually, inVisualization, quitVisualizationApp,
  savedVisualizationState, sendVisualizationPrompt, setupVisualizationApp
} from './lib/visualization-fixture.mjs'

const scenario = process.env.PITH_VISUALIZATION_LIVE_SCENARIO ?? 'convolution'
assert.ok(scenario === 'convolution' || scenario === 'coordinate', 'use convolution or coordinate for PITH_VISUALIZATION_LIVE_SCENARIO')
const convolutionPrompt = '请用 Pith 的 visualize 工具做一个图形优先的 1×1 卷积瓶颈对比。用滑块调整中间通道 B，范围 1 到 192，步长 1，初始 164。直接卷积固定为 173408256 次乘法，带瓶颈的乘法数为 1053696 × B。用纵向柱状图同时显示两种方案。视图内只留控件和图形。把视图插在简短介绍和 B=164 与 165 的观察点之间。'
const coordinatePrompt = '我想对照看两个随参数变化的数学图，请在同一个可交互视图里画出来。第一张画函数 y=a·x²，用滑块让 a 从 1 到 3，步长 1，初始值 1。第二张在坐标系里画直角三角形 A(0,0)、B(4,0)、C(0,h)，另一个滑块让 h 从 2 到 5，步长 1，初始值 3。分别拖动时，只改变对应的图。先用一句话介绍，在图后再用一句话解释变化。'

async function verifyCoordinateView(inner, source, sessionPath, profile) {
  assert.match(source?.html ?? '', /<pith-function-plot(?:\s|>)/, 'the committed view uses the native function-plot component')
  assert.match(source.html, /<pith-geometry(?:\s|>)/, 'the same committed view uses the native coordinate geometry component')
  const plot = () => inner(`(() => {
    const curve = document.querySelector('[data-visualization-function]');
    const triangle = document.querySelector('[data-visualization-geometry]');
    if (!curve?.getClientRects().length || !triangle?.getClientRects().length) return null;
    const path = [...curve.querySelectorAll('[data-function-curve][d]')].map(node => node.getAttribute('d')).join(' ');
    const points = [...triangle.querySelectorAll('[data-geometry-point]')].map(point =>
      [Number(point.getAttribute('cx')), Number(point.getAttribute('cy'))]);
    const outline = triangle.querySelector('[data-geometry-polygon]') || triangle.querySelectorAll('[data-geometry-segment]').length >= 3;
    return path && points.length === 3 && outline ? { path, points } : null;
  })()`)
  const slider = (min, max) => `[role="slider"][aria-valuemin="${min}"][aria-valuemax="${max}"]`
  const current = selector => inner(`document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-valuenow')`)
  const increment = selector => inner(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`)
  const coefficient = slider(1, 3), height = slider(2, 5)
  const before = await eventually(plot, 'the function curve, triangle outline, and three vertices are present in one view')
  assert.equal(await inner(`document.querySelectorAll('[role=slider]').length`), 2, 'each plot has its own slider')
  assert.equal(await current(coefficient), '1', 'the function coefficient starts at 1')
  assert.equal(await current(height), '3', 'the triangle height starts at 3')
  const sessionBefore = await readFile(sessionPath)

  await increment(coefficient)
  const withCoefficient = await eventually(async () => {
    const rendered = await plot()
    return rendered && rendered.path !== before.path && await current(coefficient) === '2' && rendered
  }, 'changing a from 1 to 2 redraws the function curve')
  assert.deepEqual(withCoefficient.points, before.points, 'the triangle stays fixed when a changes')

  await increment(height)
  const withHeight = await eventually(async () => {
    const rendered = await plot()
    const moved = rendered?.points.some((point, index) => point[1] !== before.points[index][1])
    return moved && await current(height) === '4' && rendered
  }, 'changing h from 3 to 4 moves the height vertex')
  assert.equal(withHeight.path, withCoefficient.path, 'the function curve stays fixed when h changes')
  assert.deepEqual(withHeight.points.map(point => point[0]), before.points.map(point => point[0]), 'all three x coordinates stay fixed')
  const directions = withHeight.points.map((point, index) => Math.sign(point[1] - before.points[index][1])).filter(Boolean)
  assert.deepEqual(directions, [-1], 'only one vertex moves, upward')

  await eventually(async () => (await savedVisualizationState(profile)).some(state => {
    const changed = Object.keys(source.state).filter(key => source.state[key] !== state[key])
    return changed.length === 2 && changed.some(key => source.state[key] === 1 && state[key] === 2) &&
      changed.some(key => source.state[key] === 3 && state[key] === 4)
  }), 'the two slider values persist in local visualization state')
  assert.ok((await readFile(sessionPath)).equals(sessionBefore), 'the control changes append no model turn or session entries')
}

const root = await mkdtemp(join(tmpdir(), 'pith-visualization-live-'))
const configuredAgent = process.env.PI_CODING_AGENT_DIR
const source = configuredAgent ? resolve(configuredAgent.replace(/^~(?=\/)/, homedir())) : join(homedir(), '.pi', 'agent')
let app

try {
  const settings = JSON.parse(await readFile(join(source, 'settings.json'), 'utf8'))
  settings.defaultProvider = process.env.PITH_VISUALIZATION_PROVIDER ?? settings.defaultProvider
  settings.defaultModel = process.env.PITH_VISUALIZATION_MODEL ?? settings.defaultModel
  assert.ok(settings.defaultProvider && settings.defaultModel, 'configure a provider and model or set PITH_VISUALIZATION_PROVIDER and PITH_VISUALIZATION_MODEL')
  const fixture = await setupVisualizationApp(root, { settings })
  for (const name of ['auth.json', 'models.json']) {
    const target = join(fixture.agent, name)
    try { await copyFile(join(source, name), target); await chmod(target, 0o600) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  const launch = await fixture.launch()
  app = launch.app
  const page = launch.page
  const selected = await page.evaluate(async cwd => (await window.pi.init(cwd)).model, fixture.project)
  assert.equal(selected?.providerId, settings.defaultProvider, 'live run selected the configured provider')
  assert.equal(selected?.id, settings.defaultModel, 'live run selected the configured model')
  await sendVisualizationPrompt(page, scenario === 'coordinate' ? coordinatePrompt : convolutionPrompt)
  const card = page.locator('[data-inline-visualization]')
  await card.locator('webview[data-visualization-ready]').waitFor({ timeout: 150_000 })
  const inner = script => inVisualization(app, script)
  if (scenario === 'convolution') {
    const heights = () => inner(`[...document.querySelectorAll('[data-visualization-chart="column"] [data-visualization-mark]')].map(node => +node.getAttribute('height'))`)
    await eventually(async () => await inner('document.querySelector("[role=slider]")?.getAttribute("aria-valuenow")') === '164', 'the real-model slider displayed its initial value')
    const initial = await heights()
    assert.equal(initial?.length, 2)
    assert.notEqual(initial[0], initial[1])
    await inner(`document.querySelector('[role=slider]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`)
    await eventually(async () => {
      const current = await heights()
      return current?.length === 2 && Math.sign(current[0] - current[1]) === -Math.sign(initial[0] - initial[1])
    }, 'the model-generated chart reverses the comparison at B=165')
  }
  const { path, receipts } = await eventually(async () => {
    const snapshot = await currentVisualizations(page, fixture.project)
    return !snapshot.isStreaming && snapshot
  }, 'the real-model response settles after the view becomes interactive', 150_000)
  assert.ok(await card.evaluate(node => node.parentElement.hasAttribute('data-markdown') &&
    node.previousElementSibling?.textContent.trim() && node.nextElementSibling?.textContent.trim()), 'the model placed the view between reply paragraphs')
  const committed = receipts.filter(result => !result.isError && result.visualization?.inline === true)
  assert.ok(committed.length > 0)
  const entries = (await readFile(path, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  const skillPath = join(fixture.agent, 'skills', 'pith-visualize', 'SKILL.md')
  const read = entries.flatMap(entry => Array.isArray(entry.message?.content) ? entry.message.content : [])
    .find(part => part.type === 'toolCall' && part.name === 'read' && part.arguments?.path === skillPath)
  assert.ok(read && entries.some(entry => entry.message?.role === 'toolResult' &&
    entry.message.toolCallId === read.id && entry.message.isError === false), 'the model found and read the installed skill')
  if (scenario === 'coordinate') {
    assert.equal(committed.length, 1, 'both coordinate plots are committed in one view')
    const stored = entries.find(entry => entry.id === committed[0].visualization.entryId)?.message?.details?.pithVisualization
    await verifyCoordinateView(inner, stored?.source, path, fixture.profile)
  }
  const screenshots = process.env.PI_VISUALIZATION_SCREENSHOT_DIR
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await captureVisualizationWindow(app, join(screenshots, scenario === 'coordinate' ? 'live-inline-coordinate.png' : 'live-inline-chart.png'))
  }
  const result = scenario === 'coordinate'
    ? 'placed a function plot and a coordinate triangle in one view. Both sliders updated their graphs and persisted locally without a new turn.'
    : 'placed a live column chart between paragraphs. Changing B from 164 to 165 reversed the comparison.'
  console.log(`PASS: ${selected.providerId}/${selected.id} read the bundled skill and ${result}`)
  await quitVisualizationApp(app)
  app = undefined
} catch (error) {
  if (app) console.error('Visualization guest log:', await app.evaluate(() => globalThis.visualizationLogs).catch(() => []))
  throw error
} finally {
  await app?.close().catch(() => {})
  await rm(root, { recursive: true, force: true })
}
