/** Built Pith, real Pi tool calls over a deterministic loopback provider. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  captureVisualizationWindow, currentVisualizations, eventually, inVisualization, quitVisualizationApp, savedVisualizationState,
  sendVisualizationPrompt, setupVisualizationApp, visualizationPointer
} from './lib/visualization-fixture.mjs'
import {
  convolutionChain, labelLayoutGallery, libraryCharts, libraryDiagnostics, libraryView, readConvolutionExample, readMathTemplate,
  readNextVisualizationTemplates, visualizationSkillFiles
} from './fixtures/visualization-library.mjs'

const packagedExecutable = process.env.PITH_TEST_VISUALIZATION_PACKAGED_EXECUTABLE
const startupFaults = !packagedExecutable
const signedArea = `<pith-chart kind="area" label="Signed area" data-ref="changes" category="stage" mode="stacked">
  <pith-series label="Base" field="base"></pith-series>
  <pith-series label="Adjustment" field="adjustment"></pith-series>
</pith-chart>`
const mathTemplate = await readMathTemplate()
const controlsGallery = `<pith-stack>
  <pith-row><pith-slider label="估算每批任务可使用的最大并行数" bind="batch" min="123456789" max="123456789.5" step="0.000001"></pith-slider>
    <pith-number label="当前配置下的任务处理量" value-ref="batch"></pith-number></pith-row>
  <pith-meter label="Peak throughput against the agreed service capacity" value-ref="throughput" min="0" max="1500" unit="requests per second"></pith-meter>
  <pith-toggle label="Include scheduled imports when estimating peak throughput" bind="imports"></pith-toggle>
  <pith-select label="Scenario for the service capacity estimate" bind="scenario">
    <pith-option label="预计高峰流量与所有已排期的批量导入同时发生" value="peak"></pith-option>
    <pith-option label="Steady traffic" value="steady"></pith-option>
  </pith-select>
  <pith-tabs label="数据检查" bind="auditTab">
    <pith-tab label="空间采样窗口" value="grid"><pith-grid label="当前覆盖的采样区域" rows="4" columns="5" window-rows="2" window-columns="3"></pith-grid></pith-tab>
    <pith-tab label="请求量与渠道对照" value="table"><p>比较各渠道的处理量。</p></pith-tab>
    <pith-tab label="Estimated peak throughput" value="peak"><p>Review the scenario assumptions.</p></pith-tab>
  </pith-tabs>
  <pith-table label="各渠道已处理请求明细" data-ref="channels">
    <pith-column label="来源渠道" field="channel"></pith-column><pith-column label="自助处理请求量" field="direct"></pith-column>
    <pith-column label="客服协助处理请求量" field="assisted"></pith-column>
  </pith-table>
</pith-stack>`
const galleryView = {
  ...libraryView, html: `${libraryView.html}\n${signedArea}\n${await readConvolutionExample()}\n${convolutionChain}\n${mathTemplate.html}\n${controlsGallery}`,
  state: { ...libraryView.state, ...mathTemplate.state, batch: 123456789.123456, throughput: 1120, imports: 'off', scenario: 'peak', auditTab: 'grid' },
  data: {
    ...libraryView.data,
    changes: [...libraryView.data.changes, { stage: 'Margin', value: 0 }].map((change, index) => ({
      ...change, base: index === 0 ? 6 : -2, adjustment: [3, -3, 0, 2][index]
    })),
    sites: libraryView.data.sites.map((site, index) => ({ ...site, requests: [0.01, -0.10, 0][index] }))
  }
}
const nextTemplates = await readNextVisualizationTemplates()
const reciprocal = `<pith-function-plot label="Reciprocal across zero" x-min="-4" x-max="4" y-min="-4" y-max="4">
  <pith-curve label="y = 1/x" expr='["div",1,"x"]' breaks="0"></pith-curve>
</pith-function-plot>`
const peakTraffic = `<pith-stack>
  <pith-toggle label="模拟大促流量" bind="surge"></pith-toggle>
  <pith-chart kind="column" label="分时需求" unit="QPS" data-ref="traffic" filter-field="scenario" filter-ref="surge" category="hour" value="qps"></pith-chart>
</pith-stack>`
const staffingTable = `<pith-table label="实例方案" data-ref="staffing">
  <pith-column label="加派人数" field="people"></pith-column>
  <pith-column label="处理量（单/天）" field="orders"></pith-column>
  <pith-column label="达成率" field="attainment"></pith-column>
</pith-table>`
const staffing = [0, 4, 6, 8].map((people, index) => ({
  people, orders: [48, 80, 96, 112][index], attainment: ['50%', '83%', '100%', '117%'][index]
}))
const waitlistChart = `<pith-stack>
  <pith-toggle label="图表只显示有候补的场次" bind="waitlist"></pith-toggle>
  <pith-chart kind="bar" label="所有城市的报名人数" unit="人" data-ref="registrations" filter-field="mode" filter-ref="waitlist"
    category="session" value="attendees"></pith-chart>
</pith-stack>`
const registrations = ['杭州上午', '杭州下午', '成都周六', '成都周日', '广州周六'].flatMap((session, index) => {
  const row = { session, attendees: [72, 50, 60, 41, 48][index] }
  return index === 2 || index === 4 ? [{ ...row, mode: 'off' }, { ...row, mode: 'on' }] : [{ ...row, mode: 'off' }]
})
const peakValues = [420, 380, 520, 980, 1500, 1800, 1420, 760]
const traffic = [320, 280, 350, 520, 740, 880, 760, 410].flatMap((qps, index) => {
  const hour = String(index * 3).padStart(2, '0')
  return [{ hour, qps, scenario: 'off' }, { hour, qps: peakValues[index], scenario: 'on' }]
})
const nextGalleryView = {
  version: 1, title: 'Coordinate views and decision templates',
  summary: 'Explore function parameters and geometry, then compare planning and release evidence.',
  html: `<pith-stack>${nextTemplates.map(template => template.html).join('\n')}${reciprocal}${labelLayoutGallery.html}${peakTraffic}${waitlistChart}${staffingTable}</pith-stack>`,
  state: Object.assign({ surge: 'off', waitlist: 'on' }, ...nextTemplates.map(template => template.state)),
  derived: Object.assign({}, ...nextTemplates.map(template => template.derived)),
  data: Object.assign({ traffic, staffing, registrations }, ...nextTemplates.map(template => template.data), labelLayoutGallery.data)
}
const root = await mkdtemp(join(tmpdir(), 'pith-visualization-ui-'))
const columns = Array.from({ length: 7 }, (_, i) => ({ field: `metric${i}`, label: `Metric ${i + 1}` }))
const history = Array.from({ length: 34 }, (_, i) => ({
  name: `History run ${i + 1}`, group: i === 33 ? 'B' : 'A',
  ...Object.fromEntries(columns.map(({ field }, n) => [field, 987654321.123456 - i * 10 - n]))
}))
const historyColumns = columns.map(({ field, label }) => `<pith-column field="${field}" label="${label}"></pith-column>`).join('')
const view = {
  version: 1, title: 'Batch explorer', summary: 'Adjust concurrency to inspect the number of batches.',
  html: `<pith-stack>
    <pith-row>
      <pith-slider label="Concurrency" bind="concurrency" min="1" max="8.5" step="1"></pith-slider>
      <pith-number label="Batches" value-ref="batches"></pith-number>
    </pith-row>
    <pith-chart kind="column" label="Live batches" unit="batches"><pith-series label="Current" value-ref="batches"></pith-series><pith-series label="Target" value-ref="target"></pith-series></pith-chart>
    <pith-tabs label="Display" bind="display">
      <pith-tab label="Chart" value="chart"><pith-chart kind="line" label="Time (ms)" data-ref="runs" category="name" value="time" filter-field="group" filter-ref="group"></pith-chart></pith-tab>
      <pith-tab label="Table" value="table"><p>History for each <code>run</code>.</p><pith-table label="Runs" data-ref="history" filter-field="group" filter-ref="group"><pith-column field="name" label="Name"></pith-column>${historyColumns}</pith-table></pith-tab>
      <pith-tab label="空间网格" value="grid">
        <pith-grid label="Window" rows="8" columns="5" window-rows="5" window-columns="3" row-ref="concurrency"></pith-grid>
        <pith-row>
          <pith-meter label="Batch load" value-ref="batches" min="0" max="6" unit="batches"></pith-meter>
          <pith-toggle label="Reviewed this estimate" bind="reviewed"></pith-toggle>
        </pith-row>
      </pith-tab>
    </pith-tabs>
    <pith-select label="Group" bind="group"><pith-option label="All groups" value=""></pith-option><pith-option label="Group A" value="A"></pith-option></pith-select>
  </pith-stack>`,
  state: { concurrency: 2, count: 24, target: 16, group: '', display: 'chart', reviewed: 'off' },
  derived: { batches: { op: 'div', args: [{ ref: 'count' }, { ref: 'concurrency' }] } },
  data: { runs: [{ name: 'Run alpha', group: 'A', time: 4 }, { name: 'Run beta', group: 'B', time: 8 }], history }
}
const firstPrompt = 'Make the interactive batch explorer.'
const badPrompt = 'Reject the invalid view fixture.'
const libraryPrompt = 'Show the built-in visualization gallery.'
const nextGalleryPrompt = 'Show the coordinate, budget, risk and decision templates.'
const processProse = 'I will check the configuration before presenting the chart.'
const commentaryProse = 'The configuration matches the requested comparison.'
const reply = 'The batch explorer shows how concurrency changes the batch count.'
const after = 'The target stays at sixteen batches.'
const badReply = 'The invalid visualization was rejected.'
const libraryReply = 'The gallery shows the built-in chart and diagram components.'
const nextGalleryReply = 'The gallery combines adjustable coordinates with planning views.'
const requests = []
let processRound, streamedReply, galleryRound, releaseFinal, networkProbes = 0, app, page, skillPath

function completion(response) {
  const id = `resp_${randomUUID()}`
  const output = []
  let sequence = 0
  const event = (type, fields) => {
    if (!response.destroyed) {
      response.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequence++, ...fields })}\n\n`)
    }
  }
  response.writeHead(200, { 'Content-Type': 'text/event-stream' })
  event('response.created', { response: { id, status: 'in_progress', output: [] } })
  const add = item => {
    const index = output.push(item) - 1
    event('response.output_item.added', { output_index: index, item })
    return index
  }
  const done = (index, item) => {
    output[index] = { ...item, status: 'completed' }
    event('response.output_item.done', { output_index: index, item: output[index] })
  }
  return {
    text(phase) {
      const item = { type: 'message', role: 'assistant', id: `msg_${randomUUID()}`, status: 'in_progress',
        ...(phase ? { phase } : {}), content: [] }
      const index = add(item)
      let content = ''
      return {
        write(delta) {
          content += delta
          event('response.output_text.delta', { item_id: item.id, output_index: index, content_index: 0, delta })
        },
        finish({ omitPhase = false } = {}) {
          const completed = { ...item, content: [{ type: 'output_text', text: content, annotations: [] }] }
          if (omitPhase) delete completed.phase
          done(index, completed)
        }
      }
    },
    tool(name, args, callId) {
      const item = { type: 'function_call', id: `fc_${randomUUID()}`, call_id: callId,
        name, arguments: '', status: 'in_progress' }
      done(add(item), { ...item, arguments: JSON.stringify(args) })
    },
    finish() {
      event('response.completed', { response: { id, status: 'completed', output,
        usage: { input_tokens: 20, output_tokens: 10, total_tokens: 30 } } })
      if (!response.destroyed) response.end()
    }
  }
}

function answer(response, content) {
  const stream = completion(response)
  const text = stream.text()
  text.write(content)
  text.finish()
  stream.finish()
}

function callTool(response, name, args, callId) {
  const stream = completion(response)
  stream.tool(name, args, callId)
  stream.finish()
}

const provider = createServer(async (request, response) => {
  if (request.url === '/network-probe') { networkProbes += 1; response.end('probe'); return }
  if (request.method !== 'POST' || !request.url.endsWith('/responses')) {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":[{"id":"visualization-fixture"}]}')
    return
  }
  let raw = ''
  for await (const chunk of request) raw += chunk
  const body = JSON.parse(raw)
  const user = JSON.stringify(body.input.findLast(entry => entry.role === 'user')?.content)
  const invalid = user.includes(badPrompt)
  const gallery = user.includes(libraryPrompt)
  const nextGallery = user.includes(nextGalleryPrompt)
  const last = body.input.at(-1)
  requests.push({ invalid, gallery, nextGallery, last, tools: body.tools,
    system: body.input.filter(entry => entry.role === 'system' || entry.role === 'developer').map(entry => entry.content).join('\n') })
  if (last.type === 'function_call_output') {
    if (last.call_id.startsWith('process_read_')) {
      const stream = completion(response)
      const commentary = stream.text('commentary')
      const marker = processRound.marker
      let text
      streamedReply = { marker, partial: marker.slice(0, -8), writeCommentary: commentary.write,
        beginAnswer() { commentary.finish(); text = stream.text('final_answer') },
        write(content) { text.write(content) },
        closeAnswer() { text.finish({ omitPhase: true }) },
        finish: stream.finish }
      return
    }
    if (last.call_id.startsWith('viz_')) {
      if (invalid) answer(response, badReply)
      else {
        const marker = last.output.match(/\[pith-view:[a-f0-9-]{36}\]/)?.[0]
        assert.ok(marker, `successful visualization receipt provides an inline marker: ${last.output}`)
        if (nextGallery) answer(response, `${nextGalleryReply}\n\n${marker}\n\n`)
        else if (gallery || user.includes(firstPrompt)) {
          const stream = completion(response)
          const text = stream.text()
          if (gallery) {
            galleryRound = { marker, write: text.write, finish() { text.finish(); stream.finish() } }
          } else {
            const processCallId = `process_read_${requests.length}`
            processRound = { marker, write: text.write, finish() {
              text.finish()
              stream.tool('read', { path: skillPath }, processCallId)
              stream.finish()
            } }
          }
        } else releaseFinal = () => answer(response, `${reply}\n\n${marker}\n\n${after}\n\n${marker}`)
      }
      return
    }
    if (nextGallery && last.call_id.startsWith('read_function_')) {
      callTool(response, 'read', { path: join(dirname(skillPath), 'references', 'geometry.md') }, `read_geometry_${requests.length}`)
      return
    }
  }
  if (last.role === 'user' && !invalid) {
    if (nextGallery) {
      callTool(response, 'read', { path: join(dirname(skillPath), 'references', 'function-plots.md') }, `read_function_${requests.length}`)
      return
    }
    const path = gallery ? join(dirname(skillPath), 'references', 'charts.md') : skillPath
    callTool(response, 'read', { path }, `read_skill_${requests.length}`)
    return
  }
  const input = invalid ? { ...view, html: '<pith-stack style="color:red"></pith-stack>' }
    : nextGallery ? nextGalleryView : gallery ? galleryView : view
  callTool(response, 'visualize', input, `viz_${requests.length}`)
})

try {
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  const origin = `http://127.0.0.1:${provider.address().port}`
  const fixture = await setupVisualizationApp(root, { providerOrigin: origin, startupFaults, packagedExecutable, settings: {
    defaultProvider: 'fixture', defaultModel: 'visualization-fixture'
  } })
  skillPath = join(fixture.agent, 'skills', 'pith-visualize', 'SKILL.md')
  await writeFile(join(fixture.agent, 'auth.json'), JSON.stringify({ fixture: { type: 'api_key', key: 'local-fixture' } }), { mode: 0o600 })
  await writeFile(join(fixture.agent, 'models.json'), JSON.stringify({ providers: { fixture: {
    baseUrl: origin + '/v1', api: 'openai-responses', models: [{ id: 'visualization-fixture', name: 'Visualization Fixture',
      reasoning: false, input: ['text'], contextWindow: 32768, maxTokens: 4096 }]
  } } }))
  ;({ app, page } = await fixture.launch())
  let packagedResources
  if (packagedExecutable) {
    const runtime = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged, resources: process.resourcesPath, profile: app.getPath('userData')
    }))
    assert.equal(runtime.packaged, true, 'this run starts the real packaged application')
    assert.equal(await realpath(runtime.profile), await realpath(fixture.profile), 'the packaged app uses the isolated profile')
    packagedResources = runtime.resources
    console.log('Packaged runtime:', packagedResources)
  }
  const card = () => page.locator('[data-inline-visualization]')
  const inner = source => inVisualization(app, source)
  const slider = () => inner('document.querySelector("[role=slider]")?.getAttribute("aria-valuenow")')
  await page.evaluate(() => {
    window.visualizationReplyText = ''
    window.visualizationReplySettled = false
    window.visualizationReplyUpdates = 0
    window.stopVisualizationReplyTrace = window.pi.onEvent(event => {
      if (event.type === 'message_update' && event.message?.role === 'assistant') {
        const parts = event.message.content.filter(part => part.type === 'text')
        window.visualizationReplyText = parts.map(part => part.text).join('')
        window.visualizationReplySignature = parts.at(-1)?.textSignature
        window.visualizationReplyUpdates++
      }
      if (event.type === 'agent_settled') window.visualizationReplySettled = true
    })
  })
  await sendVisualizationPrompt(page, firstPrompt)
  const processReply = await eventually(() => processRound, 'provider received persisted visualization result')
  assert.ok(requests[0].tools.find(tool => tool.name === 'visualize')?.description.includes(skillPath), 'the tool points the model to the installed skill')
  assert.equal(requests[0].system.split(skillPath).length - 1, 1, 'native Pi discovery lists the installed skill once')
  assert.match(requests[0].system, /Use visualize even when unrequested.+Skip it for simple facts/,
    'the provider gets both proactive and skip criteria before selecting any tool')
  for (const file of visualizationSkillFiles) {
    const fromSource = await readFile(new URL(`../resources/skills/pith-visualize/${file}`, import.meta.url))
    if (packagedResources) assert.deepEqual(await readFile(join(packagedResources, 'skills', 'pith-visualize', file)), fromSource)
    assert.deepEqual(await readFile(join(dirname(skillPath), file)), fromSource)
  }
  assert.match(requests[1].last.output, /Component reference/, 'the model can read the skill through its normal tool')
  assert.match(requests[2].last.output, /Batch explorer/)
  assert.match(requests[2].last.output, /\[pith-view:[a-f0-9-]{36}\]/)
  assert.equal(await card().count(), 0, 'a committed receipt stays hidden until the assistant places its anchor')
  const waitForReplyText = async expected => {
    await eventually(() => page.evaluate(text => window.visualizationReplyText === text, expected),
      'the assistant stream delivered the gated chunk to the renderer')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  const assertHiddenMarker = async (prose, stage) => {
    const markdown = page.locator('[data-state=streaming] [data-markdown]').filter({ hasText: prose })
    await markdown.waitFor()
    assert.doesNotMatch(await markdown.textContent(), /\[pith-view:/, stage)
    assert.equal(await card().count(), 0, stage)
    if (startupFaults) assert.equal(await app.evaluate(() => globalThis.visualizationFaults.mount), 0, 'no process markup attempts a guest mount')
  }
  const processText = `${processProse}\n\n${processReply.marker}\n\n`
  processReply.write(processText)
  await waitForReplyText(processText)
  await assertHiddenMarker(processProse, 'an unclassified streaming round cannot place a visualization')
  processReply.finish()
  const liveReply = await eventually(() => streamedReply, 'the process tool completed and the final round started')
  const commentary = `${commentaryProse}\n\n${liveReply.marker}\n\n`
  liveReply.writeCommentary(commentary)
  await waitForReplyText(commentary)
  await assertHiddenMarker(commentaryProse, 'the native commentary phase cannot consume the final marker')
  liveReply.beginAnswer()
  let responseText = commentary
  const writeReply = async content => {
    responseText += content
    liveReply.write(content)
    await waitForReplyText(responseText)
  }
  const liveMarkdown = page.locator('[data-state=streaming] [data-markdown]').filter({ hasText: reply })
  await writeReply(`${reply}\n\n${liveReply.partial}`)
  await liveMarkdown.waitFor()
  assert.doesNotMatch(await liveMarkdown.textContent(), /\[pith-view:/, 'the partially received marker is concealed')
  assert.equal(await card().count(), 0, 'a partial marker cannot mount a guest')
  await writeReply(`${liveReply.marker.slice(liveReply.partial.length)}\n`)
  assert.doesNotMatch(await liveMarkdown.textContent(), /\[pith-view:/, 'an open marker paragraph is concealed')
  assert.equal(await card().count(), 0, 'a single newline leaves the marker paragraph open')
  await writeReply('\n')
  const guest = card().locator('webview[data-visualization-ready]')
  await guest.waitFor({ timeout: 8000 })
  await eventually(async () => await slider() === '2', 'the beUI slider loads before the reply settles')
  const guestUrl = await guest.getAttribute('src')
  const liveContentsId = await guest.evaluate(element => element.getWebContentsId())
  assert.equal(await card().evaluate(node => node.closest('[data-state=streaming]') !== null), true, 'the view belongs to the live reply')
  assert.equal(await page.evaluate(() => window.visualizationReplySettled), false, 'the provider has not completed the turn')
  if (startupFaults) {
    assert.deepEqual(await app.evaluate(() => globalThis.visualizationFaults), { mount: 2, shell: 1, report: 3 },
      'startup IPC rejection, capacity, a shell navigation failure and three lost reports recover without a click')
    assert.equal(await app.evaluate(() => globalThis.visualizationStartupOverlap), true,
      'the shell requests the chart data while the iframe is still loading')
  }
  const markHeight = await inner(`document.querySelector('[data-visualization-chart="column"] [data-visualization-mark="0"]').getAttribute('height')`)
  await inner(`document.querySelector('[role=slider]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`)
  await eventually(async () => await slider() === '3', 'keyboard changes the beUI slider inside the live reply')
  assert.equal(await inner('document.querySelector("dd").textContent'), '8')
  await eventually(async () => Number(await inner(`document.querySelector('[data-visualization-chart="column"] [data-visualization-mark="0"]').getAttribute('height')`)) < Number(markHeight),
    'the changed calculation updates the plotted column during streaming')
  const sliderKey = key => inner(`document.querySelector('[role=slider]').dispatchEvent(new KeyboardEvent('keydown',
    {key:${JSON.stringify(key)},bubbles:true}))`)
  await sliderKey('End')
  await eventually(async () => await slider() === '8.5', 'End reaches the extra endpoint')
  await sliderKey('ArrowLeft')
  await eventually(async () => await slider() === '8', 'left from the extra endpoint reaches the adjacent step')
  await sliderKey('Home')
  await eventually(async () => await slider() === '1', 'Home restores the minimum')
  await sliderKey('ArrowRight')
  await eventually(async () => await slider() === '2', 'right advances by one step')
  await sliderKey('ArrowRight')
  await eventually(async () => await slider() === '3', 'the explored value remains 3 for subsequent checks')
  await writeReply(`${after}\n\n${liveReply.marker}\n\n`)
  await page.getByText(after, { exact: true }).waitFor()
  assert.equal(await card().count(), 1, 'repeating an anchor during streaming does not make a second guest')
  assert.deepEqual(await card().evaluate(node => [node.previousElementSibling?.textContent, node.nextElementSibling?.textContent]),
    [reply, after], 'later prose streams below the anchored visualization')
  assert.equal(await guest.evaluate(element => element.getWebContentsId()), liveContentsId, 'later deltas preserve the native guest')
  const latestUpdate = await page.evaluate(() => window.visualizationReplyUpdates)
  liveReply.closeAnswer()
  await eventually(() => page.evaluate(update => window.visualizationReplyUpdates > update, latestUpdate),
    'the final output item closed before the provider ended its stream')
  const signature = await page.evaluate(() => window.visualizationReplySignature)
  assert.equal(signature && JSON.parse(signature).phase, 'final_answer', 'an omitted phase on the closing event preserves the trusted final phase')
  assert.equal(await guest.evaluate(element => element.getWebContentsId()), liveContentsId, 'closing the output item does not replace the live view')
  liveReply.finish()
  await eventually(() => page.evaluate(() => window.visualizationReplySettled), 'the provider finally settles the reply')
  await eventually(() => card().evaluate(node => node.closest('[data-state=complete]') !== null), 'the same answer enters its completed state')
  assert.equal(await guest.getAttribute('src'), guestUrl, 'settlement reuses the original visualization mount')
  assert.equal(await guest.evaluate(element => element.getWebContentsId()), liveContentsId, 'settlement preserves the native guest')
  assert.equal(await slider(), '3', 'local input keeps the value selected during streaming')
  const processBody = page.locator('[data-turn-process]').filter({ hasText: processProse })
  await processBody.waitFor({ state: 'attached' })
  assert.equal(await processBody.locator('[data-inline-visualization]').count(), 0, 'the folded process has no visualization')
  const toggleProcess = () => processBody.evaluate(node => node.parentElement.previousElementSibling.querySelector('button').click())
  await toggleProcess()
  await page.getByText(processProse, { exact: true }).waitFor()
  assert.equal(await processBody.locator('[data-inline-visualization]').count(), 0, 'expanding process text cannot mount its marker')
  assert.ok(!(await processBody.textContent()).includes(processReply.marker), 'the expanded process conceals the committed marker')
  await toggleProcess()
  assert.equal(await guest.evaluate(element => element.getWebContentsId()), liveContentsId, 'folding process rows leaves the final view intact')
  await page.evaluate(() => {
    window.stopVisualizationReplyTrace()
    delete window.stopVisualizationReplyTrace
    delete window.visualizationReplyText
    delete window.visualizationReplySettled
    delete window.visualizationReplyUpdates
    delete window.visualizationReplySignature
  })
  assert.equal(await card().count(), 1, 'repeating an anchor does not make a second guest')
  const layout = await card().evaluate(node => ({
    markdown: node.parentElement.hasAttribute('data-markdown'), before: node.previousElementSibling.textContent,
    after: node.nextElementSibling.textContent, gap: getComputedStyle(node).marginBlockStart,
    nextGap: getComputedStyle(node.nextElementSibling).marginBlockStart,
    border: getComputedStyle(node).borderTopWidth, background: getComputedStyle(node).backgroundColor
  }))
  assert.deepEqual(layout, { markdown: true, before: reply, after, gap: layout.nextGap, nextGap: layout.nextGap,
    border: '0px', background: 'rgba(0, 0, 0, 0)' })
  assert.ok(Number.parseFloat(layout.gap) > 0)
  const caps = await app.evaluate(({ webContents }) => {
    const guest = webContents.getAllWebContents().find(contents => contents.getURL().startsWith('pith-visualization:'))
    const prefs = guest.getLastWebPreferences()
    return { sandbox: prefs.sandbox, node: prefs.nodeIntegration, preload: prefs.preload ?? null, memory: guest.session.getStoragePath() === null }
  })
  assert.deepEqual(caps, { sandbox: true, node: false, preload: null, memory: true })
  assert.deepEqual(await inner(`({opaque: window.origin === 'null', bridge: typeof window.pi, require: typeof window.require,
    parent: (() => { try { return !!parent.document } catch { return false } })()})`),
  { opaque: true, bridge: 'undefined', require: 'undefined', parent: false })
  assert.equal(await inner(`fetch(${JSON.stringify(origin + '/network-probe')}).then(() => 'allowed', () => 'denied')`), 'denied')
  assert.equal(networkProbes, 0, 'guest could not reach the loopback server')
  const tooltip = () => inner(`(() => {
    const tip = document.querySelector('[data-visualization-tooltip]');
    return tip && getComputedStyle(tip).visibility === 'visible' ? tip.textContent : '';
  })()`)
  const chartMark = index => `document.querySelector('[data-visualization-chart="column"] [data-chart-hit="${index}"]')`
  await inner(`${chartMark(0)}.dispatchEvent(new PointerEvent('pointerover', {bubbles: true, pointerType: 'mouse'}))`)
  await eventually(async () => {
    const text = await tooltip()
    return text.includes('Current') && text.includes('8 batches')
  }, 'hover reveals the exact value with its unit')
  await inner(`${chartMark(0)}.dispatchEvent(new PointerEvent('pointerout', {bubbles: true, pointerType: 'mouse', relatedTarget: document.body}))`)
  await eventually(async () => !(await tooltip()), 'leaving the mark dismisses the tooltip')
  const pressChartKey = (index, key) => inner(`${chartMark(index)}.dispatchEvent(new KeyboardEvent('keydown',
    {key: ${JSON.stringify(key)}, bubbles: true, cancelable: true}))`)
  await inner(`${chartMark(0)}.focus({preventScroll: true})`)
  await pressChartKey(0, 'Home')
  await eventually(async () => (await tooltip()).includes('Current'), 'keyboard navigation exposes the focused chart readout')
  await pressChartKey(0, 'ArrowRight')
  assert.ok(await inner(`document.activeElement === ${chartMark(1)}`), 'arrow keys move focus to the next SVG mark')
  await eventually(async () => {
    const text = await tooltip()
    return text.includes('Target') && text.includes('16 batches')
  }, 'the next mark updates the focused detail')
  await inner(`${chartMark(1)}.dispatchEvent(new FocusEvent('focusout', {bubbles: true})); document.activeElement.blur()`)

  const transcript = page.locator('section.chat-gutter').first()
  const checkPointerReadout = async (kind, labels) => {
    const chart = `[data-visualization-chart="${kind}"]`
    const { first, second, gap, outside } = await inner(`(() => {
      const figure = document.querySelector(${JSON.stringify(chart)});
      const center = element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      };
      const first = center(figure.querySelector('[data-chart-hit="0"] [data-visualization-mark]'));
      const second = center(figure.querySelector('[data-chart-hit="1"] [data-visualization-mark]'));
      return { first, second, gap: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
        outside: center(figure.querySelector('figcaption')) };
    })()`)
    assert.ok(await inner(`!document.elementFromPoint(${gap.x}, ${gap.y})?.closest('[data-chart-hit]')`),
      `the ${kind} fixture has a clear gap between marks`)
    await transcript.evaluate(async (viewport, captionY) => {
      const view = viewport.querySelector('webview[data-visualization-ready]')
      const top = viewport.getBoundingClientRect().top + 34
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }))
      viewport.scrollTop += view.getBoundingClientRect().top + captionY - top
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, outside.y)
    const move = point => visualizationPointer(app, guestUrl, [{ type: 'mouseMoved', ...point }])
    const read = () => inner(`(() => {
      const tip = document.querySelector('[data-visualization-tooltip]');
      const figure = document.querySelector(${JSON.stringify(chart)});
      return {
        readout: tip && getComputedStyle(tip).visibility === 'visible' ? tip.textContent : '',
        marks: [...figure.querySelectorAll('[data-chart-hit]:is([data-active], [data-keyboard-focus]:focus)')].map(mark => mark.dataset.chartHit)
      };
    })()`)
    const expectMark = index => eventually(async () => {
      const state = await read()
      return state?.marks.length === 1 && state.marks[0] === String(index) &&
        state.readout.includes(labels[index]) && !state.readout.includes(labels[1 - index])
    }, `only the hovered ${kind} mark shows its highlight and readout`, 5000)
    const expectClear = location => eventually(async () => {
      const state = await read()
      return state?.marks.length === 0 && !state.readout
    }, `the clicked ${kind} mark does not return ${location}`, 5000)
    await move(first)
    await expectMark(0)
    await inner(`window.visualizationMouseClick = null;
      document.addEventListener('click', event => {
        window.visualizationMouseClick = event.isTrusted && event.target.closest('[data-chart-hit]')?.dataset.chartHit;
      }, {capture: true, once: true})`)
    await visualizationPointer(app, guestUrl, [
      { type: 'mousePressed', ...first, button: 'left', clickCount: 1, buttons: 1 },
      { type: 'mouseReleased', ...first, button: 'left', clickCount: 1, buttons: 0 }
    ])
    await eventually(() => inner('window.visualizationMouseClick === "0"'), `the native click reaches the first ${kind} mark`, 5000)
    await expectMark(0)
    await move(second)
    await expectMark(1)
    await move(gap)
    await expectClear('in the gap between marks')
    await move(first)
    await expectMark(0)
    await move(outside)
    await expectClear('outside the plot')
    await inner('delete window.visualizationMouseClick')
    if (kind !== 'column') return

    await inner(`${chartMark(0)}.focus({preventScroll: true})`)
    await pressChartKey(0, 'Home')
    await expectMark(0)
    await pressChartKey(0, 'Escape')
    await eventually(async () => !(await tooltip()), 'Escape dismisses the keyboard readout')
    await inner(`${chartMark(0)}.dispatchEvent(new FocusEvent('focusout', {bubbles: true})); document.activeElement.blur()`)

    // This desktop guest exercises the touch handlers with synthetic events.
    await inner(`(() => {
      const mark = ${chartMark(0)};
      const touch = {bubbles: true, pointerType: 'touch'};
      mark.dispatchEvent(new PointerEvent('pointerdown', touch));
      mark.dispatchEvent(new PointerEvent('click', touch));
      mark.dispatchEvent(new PointerEvent('pointerout', {...touch, relatedTarget: document.body}));
    })()`)
    await expectMark(0)
    await inner(`${chartMark(0)}.blur()`)
    await expectClear('after the tapped mark loses focus')
  }
  await checkPointerReadout('column', ['Current', 'Target'])

  const tabGeometry = () => inner(`[...document.querySelectorAll('[role=tab]')].map(tab => {
    const style = getComputedStyle(tab);
    return { height: tab.offsetHeight, start: style.paddingInlineStart, end: style.paddingInlineEnd };
  })`)
  const compactTabs = await tabGeometry()
  assert.deepEqual(compactTabs, Array(3).fill({ height: 32, start: '12px', end: '12px' }), 'visualization tabs use the desktop small-control geometry')
  await inner(`(() => {
    const tab = document.querySelector('[role=tab][aria-selected=true]');
    tab.focus({preventScroll:true});
    tab.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  })()`)
  await eventually(() => inner(`(() => {
    const tab = document.activeElement;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    return tab.textContent === 'Table' && tab.getAttribute('aria-selected') === 'true' &&
      panel?.getAttribute('role') === 'tabpanel' && panel.getAttribute('aria-labelledby') === tab.id && !panel.hidden;
  })()`), 'arrow navigation focuses the selected tab and reveals its named panel')
  await inner(`[...document.querySelectorAll('[role=tab]')].find(tab => tab.textContent === '空间网格').click()`)
  await eventually(async () => await inner(`(() => {
    const grid = document.querySelector('[data-visualization-grid]');
    return document.querySelector('[role=tab][aria-selected=true]')?.textContent === '空间网格' &&
      grid?.getClientRects().length > 0 && grid.dataset.gridCovered === '15';
  })()`), 'slider moves the visible clipped grid window to cover 15 cells')
  assert.ok(await inner(`(() => {
    const tab = document.querySelector('[role=tab][aria-selected=true]');
    const indicator = tab.lastElementChild;
    return getComputedStyle(tab).backgroundColor === 'rgba(0, 0, 0, 0)' && indicator &&
      indicator.offsetHeight > 0 && indicator.offsetHeight <= 2 && indicator.offsetTop >= tab.offsetHeight - 2;
  })()`), 'the active tab has a thin underline on its lower edge')
  const inactiveTab = await inner(`(() => {
    const tab = document.querySelector('[role=tab]');
    const { x, y, width, height } = tab.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2, fill: getComputedStyle(tab).backgroundColor };
  })()`)
  await visualizationPointer(app, guestUrl, [{ type: 'mouseMoved', x: inactiveTab.x, y: inactiveTab.y }])
  await eventually(() => inner(`(() => {
    const tab = document.querySelector('[role=tab]:hover');
    return tab?.textContent === 'Chart' && getComputedStyle(tab).backgroundColor !== ${JSON.stringify(inactiveTab.fill)};
  })()`), 'hover highlights an inactive tab')
  assert.deepEqual(await tabGeometry(), compactTabs, 'selecting and hovering tabs preserve button geometry')
  const checkbox = "document.querySelector('[data-visualization-toggle] [role=checkbox]')"
  assert.equal(await inner(`${checkbox}.getAttribute('aria-checked')`), 'false')
  await inner(`${checkbox}.click()`)
  await eventually(() => inner(`${checkbox}.getAttribute('aria-checked') === 'true'`), 'the bundled checkbox changes its declared state')
  assert.deepEqual(await inner(`(() => {
    const meter = document.querySelector('[data-visualization-meter] [role=meter]');
    const [heading, range, endpoints] = meter.parentElement.children;
    return [heading.firstElementChild.textContent, heading.lastElementChild.textContent.trim(),
      ...Array.from(endpoints.children, endpoint => endpoint.textContent), range.getAttribute('aria-valuenow'), range.getAttribute('aria-valuetext')];
  })()`), ['Batch load (batches)', '8', '0', '6', '6', '8 batches'],
  'the meter puts the shared unit in the heading and reports an exact readout even beyond its maximum')
  const screenshots = process.env.PI_VISUALIZATION_SCREENSHOT_DIR
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await captureVisualizationWindow(app, join(screenshots, 'inline-chart-and-grid.png'))
  }
  await inner(`[...document.querySelectorAll('[role=tab]')].find(tab => tab.textContent === 'Chart').click()`)
  const heightMatches = async () => Math.abs(
    await guest.evaluate(element => element.offsetHeight) -
    await inner('Math.ceil(document.getElementById("visualization-root").getBoundingClientRect().height)')
  ) <= 1
  await eventually(async () => await inner('document.querySelector("[role=tab][aria-selected=true]")?.textContent') === 'Chart' &&
    await heightMatches(), 'the chart height fits its content')
  await checkPointerReadout('line', ['Run alpha', 'Run beta'])
  await transcript.evaluate(async element => {
    element.scrollTop = element.scrollHeight
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const regularHeight = await guest.evaluate(element => element.offsetHeight)
  const menu = page.getByRole('listbox', { name: 'Group', exact: true })
  const showMenu = async () => {
    const rect = await inner(`document.querySelector('[aria-haspopup=listbox]').getBoundingClientRect().toJSON()`)
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, button: 'left', clickCount: 1 }
    await visualizationPointer(app, guestUrl, [
      { type: 'mousePressed', ...point, buttons: 1 }, { type: 'mouseReleased', ...point, buttons: 0 }
    ])
    await menu.waitFor({ state: 'visible', timeout: 5000 })
  }
  await showMenu()
  await menu.getByRole('option', { name: 'All groups' }).waitFor()
  await eventually(() => menu.getByRole('option', { name: 'All groups' }).evaluate(option => document.activeElement === option),
    'the selected option receives focus in the app')
  assert.equal(await guest.evaluate(element => element.offsetHeight), regularHeight, 'opening the dropdown does not resize the guest')
  assert.equal(await inner('document.querySelectorAll("[role=listbox]").length'), 0, 'the guest does not contain the floating list')
  const menuBox = await menu.boundingBox(), guestBox = await guest.boundingBox()
  assert.ok(menuBox.y + menuBox.height > guestBox.y + guestBox.height + 4, 'the listbox can extend past the bottom edge of the guest')
  if (screenshots) {
    await eventually(() => menu.evaluate(node => Number(getComputedStyle(node).opacity) >= 0.99), 'the menu has settled before capture')
    await captureVisualizationWindow(app, join(screenshots, 'inline-floating-select.png'))
  }
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await eventually(() => inner(`document.activeElement === document.querySelector('[aria-haspopup=listbox]') &&
    document.activeElement.getAttribute('aria-expanded') === 'false'`), 'Escape returns focus to the guest trigger')
  await showMenu()
  await menu.getByRole('option', { name: 'All groups' }).waitFor()
  await eventually(() => menu.getByRole('option', { name: 'All groups' }).evaluate(option => document.activeElement === option),
    'the menu can be opened again after dismissal')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await eventually(() => inner(`(() => {
    const marks = [...document.querySelectorAll('[data-visualization-chart="line"] [data-chart-hit]')];
    return marks.length === 1 && marks[0].getAttribute('aria-label').includes('Run alpha');
  })()`), 'select filters chart without a model request')
  await inner(`[...document.querySelectorAll('[role=tab]')].find(tab => tab.textContent === 'Table').click()`)
  await eventually(async () => await inner('document.querySelector("table").getClientRects().length > 0'), 'table tab is visible')
  await eventually(async () => await heightMatches() && await guest.evaluate(element => element.offsetHeight) > 640,
    'the transcript shows the complete tall table at its natural height')
  assert.equal(await inner('document.querySelectorAll("tbody tr").length'), 33)
  assert.ok(await inner(`(() => {
    const row = document.querySelector('[data-visualization-table] tbody tr');
    const name = row.cells[0];
    const range = document.createRange();
    range.selectNodeContents(name);
    const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
    return range.getBoundingClientRect().height <= lineHeight + 2 &&
      row.getBoundingClientRect().height < lineHeight * 2 && name.textContent === 'History run 1' &&
      row.cells[1].textContent.endsWith('.123456');
  })()`), 'short row names fit a single line beside full-precision numeric cells')
  await eventually(() => inner(`Boolean(document.querySelector('[data-visualization-table]').style.maskImage)`),
    'the wide table hints at additional horizontal content')
  assert.ok(await inner(`(() => {
    const table = document.querySelector('[data-visualization-table]');
    const title = document.querySelector('[data-visualization-table-title]');
    const left = title.getBoundingClientRect().left;
    table.scrollLeft = 80;
    return table.scrollLeft > 0 && table.scrollHeight <= table.clientHeight && title.getBoundingClientRect().left === left;
  })()`), 'the wide table scrolls horizontally with its title in place')
  const table = await inner('document.querySelector("[data-visualization-table]").getBoundingClientRect().toJSON()')
  if (screenshots) {
    await inner("document.querySelector('[data-visualization-table]').scrollLeft = 0")
    await transcript.evaluate(async (element, top) => {
      const view = element.querySelector('webview[data-visualization-ready]');
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }));
      element.scrollTop += view.getBoundingClientRect().top + top - element.getBoundingClientRect().top - 80;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, table.top)
    await captureVisualizationWindow(app, join(screenshots, 'inline-wide-table.png'))
  }
  await eventually(() => transcript.evaluate(async (element, tableTop) => {
    const guest = element.querySelector('webview[data-visualization-ready]')
    const target = element.scrollTop + guest.getBoundingClientRect().top - element.getBoundingClientRect().top + tableTop
    const scrollEnd = element.scrollHeight - element.clientHeight
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }))
    element.scrollTop = Math.min(target, scrollEnd - 160)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return element.scrollHeight - element.clientHeight - element.scrollTop > 120
  }, table.top), 'the tall table leaves space for a gesture in both directions')
  const scrollTop = () => transcript.evaluate(element => element.scrollTop)
  const initialTop = await scrollTop()
  const scrollEnd = await transcript.evaluate(element => element.scrollHeight - element.clientHeight)
  const visibleTranscript = await transcript.boundingBox(), tallGuest = await guest.boundingBox()
  const x = tallGuest.x + table.x + table.width / 2
  const y = Math.max(visibleTranscript.y, tallGuest.y + table.y) + 80
  assert.ok(y < Math.min(visibleTranscript.y + visibleTranscript.height, tallGuest.y + table.y + table.height),
    'the wheel is aimed inside the visible table')
  await inner(`window.testWheel = null; addEventListener('wheel', e => { window.testWheel = {
    x:e.clientX, y:e.clientY, dx:e.deltaX, dy:e.deltaY, cancelable:e.cancelable, prevented:e.defaultPrevented,
    table:!!e.target.closest('[data-visualization-table]')
  } }, {passive:true,once:true})`)
  await page.mouse.move(x, y)
  const tableLeft = () => inner('document.querySelector("[data-visualization-table]").scrollLeft')
  const initialLeft = await tableLeft()
  await page.mouse.wheel(100, 120)
  await eventually(async () => await scrollTop() > initialTop + 20, 'a wheel gesture over the visualization scrolls the transcript', 3000).catch(async error => {
    console.error('Wheel input:', { initialTop, scrollEnd, actualTop: await scrollTop(), initialLeft, actualLeft: await tableLeft(),
      x, y, table, visibleTranscript, tallGuest, event: await inner('window.testWheel') })
    throw error
  })
  await eventually(async () => await tableLeft() > initialLeft + 10, 'the same gesture scrolls a wide table horizontally', 3000)
  const [down, right] = await Promise.all([scrollTop(), tableLeft()])
  await page.mouse.wheel(-55, -55)
  await eventually(async () => await scrollTop() < down && await tableLeft() < right, 'both axes can reverse direction', 3000)
  assert.equal(await inner('window.scrollY'), 0, 'the visualization has no independent vertical scroll')
  await eventually(async () => (await savedVisualizationState(fixture.profile)).some(state =>
    state.concurrency === 3 && state.group === 'A' && state.display === 'table' && state.reviewed === 'on'),
    'local interaction state was saved')
  const requestCount = requests.length
  const smoothing = await page.evaluate(() => {
    document.documentElement.classList.add('dark')
    document.documentElement.style.setProperty('--app-text-ui-caption', '14px')
    document.documentElement.style.setProperty('--app-text-ui-sm', '17px')
    document.documentElement.style.setProperty('--app-font-ui', 'Georgia, serif')
    document.documentElement.style.setProperty('--app-text-content', '19px')
    document.documentElement.style.setProperty('--app-line-content', '33px')
    document.documentElement.style.setProperty('--app-text-code', '16px')
    document.documentElement.style.setProperty('-webkit-font-smoothing', 'antialiased')
    return getComputedStyle(document.documentElement).getPropertyValue('-webkit-font-smoothing')
  })
  await eventually(async () => await inner(`document.documentElement.classList.contains("dark") &&
    getComputedStyle(document.querySelector('[data-visualization-select] button')).fontSize === '17px' &&
    getComputedStyle(document.querySelector('[data-visualization-chart="column"] svg text')).fontSize === '14px' &&
    getComputedStyle(document.body).fontFamily.includes('Georgia')`), 'theme changes include the live guest’s typeface and size')
  assert.deepEqual(await inner(`(() => {
    const code = document.querySelector('p > code');
    const prose = getComputedStyle(code.parentElement);
    return [prose.fontSize, prose.lineHeight, getComputedStyle(code).fontSize, prose.getPropertyValue('-webkit-font-smoothing')];
  })()`), ['19px', '33px', '16px', smoothing], 'prose and inline code follow the chat preferences independently of UI text')
  const seriesColor = `getComputedStyle(document.querySelector('[data-visualization-chart="column"]')).getPropertyValue('--viz-series-0').trim()`
  const category = await inner(seriesColor)
  assert.ok(category, 'the guest has a category palette')
  const newAccent = await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.accent = 'rose'
    return getComputedStyle(root).getPropertyValue('--action-fill').trim()
  })
  assert.ok(newAccent)
  await eventually(async () => await inner(`getComputedStyle(document.documentElement).getPropertyValue('--action-fill').trim()`) === newAccent,
    'changing the accent updates actions inside a mounted visualization')
  assert.equal(await inner(seriesColor), category, 'accent changes do not recolor chart categories')
  for (const [style, shape] of [['round', 'superellipse(1)'], ['squircle', 'superellipse(1.5)']]) {
    await page.evaluate(value => { document.documentElement.dataset.cornerStyle = value }, style)
    await eventually(async () => await inner(`getComputedStyle(document.querySelector('[data-visualization-select] button')).cornerShape`) === shape,
      style + ' corners reach controls inside a mounted visualization')
  }
  assert.equal(await slider(), '3')
  assert.equal(requests.length, requestCount, 'interacting with the view never calls the provider')

  const saved = await currentVisualizations(page, fixture.project)
  assert.equal(saved.receipts.length, 1)
  assert.ok(saved.receipts[0].visualization.entryId)
  assert.equal(saved.receipts[0].details, undefined)
  assert.match(await readFile(saved.path, 'utf8'), /pithVisualization/)
  await quitVisualizationApp(app)
  ;({ app, page } = await fixture.launch())
  await card().waitFor()
  await eventually(async () => await slider() === '3', 'view and input state survive restart on the same branch')
  assert.equal(await inner('document.querySelector("[aria-selected=true][role=tab]").textContent'), 'Table')

  const original = { sessionPath: saved.path, sessionId: saved.sessionId, id: saved.receipts[0].visualization.id, entryId: saved.receipts[0].visualization.entryId }
  const finalTimestamp = await page.evaluate(async ({ cwd, text }) => (await window.pi.init(cwd)).messages.find(message =>
    message.role === 'assistant' && message.content.some(part => part.type === 'text' && part.text.startsWith(text))).timestamp,
  { cwd: fixture.project, text: reply })
  const fork = await page.evaluate(async timestamp => (await window.pi.forkFromMessage(timestamp)).snapshot.sessionPath, finalTimestamp)
  assert.notEqual(fork, saved.path)
  assert.deepEqual(await page.evaluate(async request => window.pi.openVisualization(request, {
    title: 'Old view', theme: { dark: false, reduceMotion: false, locale: 'en', palette: {}, labels: { empty: 'Empty', missing: 'Missing' } }
  }), original), { ok: false }, 'the old session cannot open a view in the fork')
  await page.reload()
  await card().waitFor()
  await eventually(async () => await slider() === '2', 'fork inherits the view and starts with its own initial state')
  assert.equal((await currentVisualizations(page, fixture.project)).path, fork)

  await sendVisualizationPrompt(page, badPrompt)
  await page.getByText(badReply, { exact: true }).waitFor()
  const invalid = (await currentVisualizations(page, fixture.project)).receipts.findLast(item => item.isError)
  assert.ok(invalid, 'malformed model markup returned a real failed tool result')
  assert.equal(invalid.visualization, undefined)
  assert.equal(await card().count(), 1)

  await page.evaluate(path => window.pi.openSession(path), saved.path)
  await page.reload()
  await card().waitFor()
  await eventually(async () => await slider() === '3', 'switching back restores the source view and its independent state')
  const checkpoint = await page.evaluate(async path => (await window.pi.rewindList(path)).value?.checkpoints.find(item => item.messageEntryId), saved.path)
  assert.ok(checkpoint, 'the source turn has a real conversation checkpoint')
  const rewind = async (target, action) => {
    const preview = await page.evaluate(({ path, target, action }) => window.pi.rewindPreview(path, target, action),
      { path: saved.path, target, action })
    assert.ok(preview.value?.token, JSON.stringify(preview.error))
    const restored = await page.evaluate(request => window.pi.rewindRestore(request), {
      sessionPath: saved.path, token: preview.value.token, mode: 'conversation', operationId: randomUUID()
    })
    assert.ok(restored.value?.operation, JSON.stringify(restored.error))
    return restored.value.operation.id
  }
  const rewindId = await rewind(checkpoint.id)
  await page.reload()
  assert.equal((await currentVisualizations(page, fixture.project)).receipts.length, 0)
  assert.equal(await card().count(), 0, 'rewinding before the tool result removes the card')
  await rewind(rewindId, 'undo')
  await page.reload()
  await card().waitFor()
  await eventually(async () => await slider() === '3', 'undo restores the branch visualization and its state')
  const firstCard = card().first()
  const firstGuest = firstCard.locator('webview[data-visualization-ready]')
  const firstUrl = await firstGuest.getAttribute('src')
  const firstGuestId = await firstGuest.evaluate(element => element.getWebContentsId())
  const cardHeight = () => firstCard.evaluate(element => element.getBoundingClientRect().height)
  await eventually(async () => Math.abs(await cardHeight() - await inner(
    'Math.ceil(document.getElementById("visualization-root").getBoundingClientRect().height)')) <= 1, 'the restored table is measured')
  const firstHeight = await cardHeight()
  await inVisualization(app, `document.querySelector('[role=slider]').dispatchEvent(new KeyboardEvent('keydown',
    { key: 'ArrowRight', bubbles: true }))`, firstUrl)
  for (let index = 1; index <= 8; index += 1) {
    releaseFinal = undefined
    await sendVisualizationPrompt(page, `Show another batch explorer, variant ${index}.`)
    await eventually(() => releaseFinal, 'a new turn committed a view')
    releaseFinal()
    const nextCard = card().nth(index)
    await nextCard.waitFor({ state: 'attached' })
    await nextCard.evaluate(element => element.scrollIntoView({ block: 'end', behavior: 'instant' }))
    await nextCard.locator('webview[data-visualization-ready]').waitFor()
  }
  const scrollFrames = await firstCard.evaluate(async element => {
    const scrollport = element.closest('section.chat-gutter')
    const away = scrollport.scrollTop
    const sample = () => {
      const bounds = scrollport.getBoundingClientRect(), box = element.getBoundingClientRect()
      return { visible: box.bottom > bounds.top && box.top < bounds.bottom, height: box.height,
        guestId: element.querySelector('webview[data-visualization-ready]')?.getWebContentsId() ?? null }
    }
    const frames = [sample()]
    for (const returning of [true, false, true]) {
      if (returning) element.scrollIntoView({ block: 'start', behavior: 'instant' })
      else scrollport.scrollTop = away
      await new Promise(resolve => requestAnimationFrame(resolve))
      frames.push(sample())
    }
    return frames
  })
  assert.deepEqual(scrollFrames, [false, true, false, true].map(visible => ({ visible, height: firstHeight, guestId: firstGuestId })),
    'the same ready guest and measured height persist on the first frame of each return')
  assert.equal(await inVisualization(app, 'document.querySelector("[role=slider]").getAttribute("aria-valuenow")', firstUrl), '4')
  assert.equal(await inVisualization(app, 'document.querySelector("[role=tab][aria-selected=true]").textContent', firstUrl), 'Table')

  const newProjectChat = page.getByRole('button', { name: /^(?:New chat in project|在 project 中新建会话|在 project 中新建會話)$/ })
  await newProjectChat.locator('xpath=ancestor::*[@role="treeitem"][1]').hover()
  await newProjectChat.click()
  await card().first().waitFor({ state: 'detached' })
  await eventually(() => app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().every(contents => !contents.getURL().startsWith('pith-visualization:'))),
  'changing chat releases all visited visualization guests')

  await sendVisualizationPrompt(page, libraryPrompt)
  const unmarkedReply = await eventually(() => galleryRound, 'the gallery receipt reached its phase-less assistant response')
  unmarkedReply.write(`${libraryReply}\n\n${unmarkedReply.marker}\n\n`)
  await page.getByText(libraryReply, { exact: true }).waitFor()
  assert.equal(await card().count(), 0, 'a final reply without explicit phase waits for settlement')
  unmarkedReply.finish()
  assert.match(requests.find(request => request.gallery && request.last.call_id?.startsWith('read_skill_')).last.output,
    /Choose the data format/, 'the model can read an installed skill reference')
  await card().first().evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  const galleryGuest = card().locator('webview[data-visualization-ready]')
  await galleryGuest.waitFor()
  const galleryUrl = await galleryGuest.getAttribute('src')
  const galleryTranscript = page.locator('section.chat-gutter').first()
  const inGallery = source => inVisualization(app, source, galleryUrl)
  const scrollGalleryTo = async (selector, source = inGallery, url = galleryUrl, topPadding = 34) => {
    const top = await source(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top`)
    await galleryTranscript.evaluate(async (element, { top, url, topPadding }) => {
      const guest = [...element.querySelectorAll('webview[data-visualization-ready]')].find(view => view.getAttribute('src') === url)
      const align = () => guest.getBoundingClientRect().top - element.getBoundingClientRect().top + top - topPadding
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }))
      for (let attempt = 0; attempt < 2 && Math.abs(align()) > 1; attempt++) {
        element.scrollTop += align()
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
    }, { top, url, topPadding })
  }
  const captureSections = async (folder, sections, source = inGallery, url = galleryUrl) => {
    const directory = join(screenshots, folder)
    await mkdir(directory, { recursive: true })
    for (const [name, selector] of sections) {
      await scrollGalleryTo(selector, source, url, 250)
      const bounds = await source(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`)
      assert.ok(bounds?.width && bounds.height, `visible screenshot target ${name}`)
      const clip = await galleryTranscript.evaluate((element, { bounds, url }) => {
        const view = [...element.querySelectorAll('webview[data-visualization-ready]')].find(item => item.getAttribute('src') === url)
        const guest = view.getBoundingClientRect(), viewport = element.getBoundingClientRect()
        const x = Math.max(0, Math.floor(guest.left + bounds.left) - 5)
        const y = Math.max(Math.ceil(viewport.top), Math.floor(guest.top + bounds.top) - 5)
        const right = Math.min(innerWidth, Math.ceil(guest.left + bounds.right) + 5)
        const bottom = Math.min(innerHeight, Math.floor(viewport.bottom), Math.ceil(guest.top + bounds.bottom) + 5)
        return { x, y, width: right - x, height: bottom - y }
      }, { bounds, url })
      assert.ok(clip.width > 0 && clip.height > 0, `${name} is visible in Electron`)
      await captureVisualizationWindow(app, join(directory, `${name}.png`), clip)
    }
  }
  const kinds = await inGallery(`[...document.querySelectorAll('[data-visualization-chart]')].map(chart => ({
    kind: chart.dataset.visualizationChart,
    marks: [...chart.querySelectorAll('[data-visualization-mark]')].filter(mark => {
      const box = mark.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    }).length
  }))`)
  assert.deepEqual(kinds.map(chart => chart.kind), [...Object.keys(libraryCharts), 'area'])
  assert.ok(kinds.every(chart => chart.marks > 0), JSON.stringify(kinds))
  const upperBands = await inGallery(`(() => {
    const plot = document.querySelectorAll('[data-visualization-chart="area"] svg')[1];
    const marks = plot.querySelectorAll('[data-visualization-mark]');
    const x = index => marks[index].cx.baseVal.value, y = index => marks[index].cy.baseVal.value;
    const first = x(0), step = x(2) - first, zero = y(5), six = y(0);
    const round = value => Math.round(value * 1000) / 1000;
    return [...plot.querySelectorAll('polygon')].slice(2).map(band => Array.from(band.points, ({x, y}) =>
      [round((x - first) / step), round(6 * (zero - y) / (zero - six))]));
  })()`)
  assert.deepEqual(upperBands, [
    [[0, 9], [0.5, 2], [0.5, 2], [0, 6]],
    [[2, 0], [3, 2], [3, 0], [2, 0]],
    [[0.5, 0], [0.75, -1.5], [1, -5], [2, -2], [2, -2], [1, -2], [0.75, 0], [0.5, 0]]
  ], 'signed stacked areas taper on their own baselines and bend where the lower band crosses zero')
  assert.equal(await inGallery(`document.querySelectorAll('[data-visualization-chart="box-plot"] [data-box-outlier]').length`), 1)
  const ranking = '[data-visualization-chart="ranking"]'
  assert.equal(await inGallery(`document.querySelectorAll('${ranking} [data-visualization-mark]').length`), 6)
  await inGallery(`document.querySelector('${ranking} [data-ranking-expand]').click()`)
  await eventually(() => inGallery(`document.querySelectorAll('${ranking} [data-visualization-mark]').length === 7`),
    'expanded ranking shows the remaining item')
  await inGallery(`document.querySelector('${ranking} [data-ranking-expand]').click()`)
  assert.deepEqual(await inGallery(`[...document.querySelectorAll('[data-visualization-chart="sankey"] [data-sankey-stage]')]
    .map(stage => stage.textContent.trim())`), ['Entry', 'Help', 'Outcome'])
  const sankey = "document.querySelector('[data-visualization-chart=sankey]')"
  await inGallery(`${sankey}.style.inlineSize = '350px'`)
  await eventually(() => inGallery(`(() => {
    const scroll = ${sankey}.querySelector('[data-sankey-scroll]');
    const labels = [...scroll.querySelectorAll('[data-sankey-node-label]')];
    const bounds = name => labels.find(label => label.textContent === name)?.getBoundingClientRect();
    const middle = bounds('验证并完成帐户信息设置'), last = bounds('订阅确认并发出欢迎邮件');
    return middle && last && middle.right < last.left && scroll.scrollWidth > scroll.clientWidth && Boolean(scroll.style.maskImage);
  })()`), 'long Sankey node labels remain legible and can be reached by horizontal scrolling')
  await inGallery(`${sankey}.style.removeProperty('inline-size')`)
  const sankeySelector = '[data-visualization-chart=sankey]'
  await scrollGalleryTo(sankeySelector, inGallery, galleryUrl, 260)
  await eventually(() => inGallery(`(() => {
    const chart = ${sankey};
    const headers = [...chart.querySelectorAll('[data-sankey-stage]')].map(label => label.getBoundingClientRect());
    const labels = [...chart.querySelectorAll('[data-sankey-node-label]')].map(label => label.getBoundingClientRect());
    return labels.slice(0, 4).every((label, index) => Math.abs(label.left - headers[Math.floor(index / 2)].left) <= 1) &&
      labels.slice(4).every(label => Math.abs(label.right - headers[2].right) <= 1);
  })()`), 'headings and labels align to their shared Sankey column edge')
  const middleNode = `${sankey}.querySelector('[data-sankey-node="2"]')`
  await inGallery(`${middleNode}.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))`)
  await eventually(() => inGallery(`(() => {
    const node = ${middleNode}.getBoundingClientRect();
    const tooltip = document.querySelector('[data-visualization-tooltip]');
    if (!tooltip || getComputedStyle(tooltip).visibility !== 'visible') return false;
    const box = tooltip.getBoundingClientRect();
    return tooltip.textContent.includes('验证并完成帐户信息设置') &&
      Math.abs(node.left + node.width / 2 - box.left - box.width / 2) <= 1;
  })()`), 'the Sankey readout centers over the visible node rather than over its text and hit area')
  if (screenshots) {
    await inGallery('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
    await captureVisualizationWindow(app, join(screenshots, 'sankey-centered-tooltip.png'))
  }
  await inGallery(`${middleNode}.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }))`)
  const radar = "document.querySelector('[data-visualization-chart=radar]')"
  await inGallery(`${radar}.style.inlineSize = '350px'`)
  await eventually(() => inGallery(`(() => {
    const figure = ${radar};
    const labels = [...figure.querySelectorAll('[data-radar-axis-key] li')].map(item => item.textContent);
    const axes = [...figure.querySelectorAll('[data-radar-axis]')].map(axis => axis.textContent);
    return labels.length === 3 && new Set(labels).size === 3 && labels.every(label => label.includes('渠道')) &&
      axes.join(',') === '1,2,3';
  })()`), 'a tight radar uses distinct axis numbers and retains whole category names')
  await inGallery(`${radar}.style.removeProperty('inline-size')`)
  const heatmapContrast = () => inGallery(`(() => {
    const canvas = document.createElement('canvas');
    const pixel = canvas.getContext('2d', {willReadFrequently:true});
    const luminance = color => {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(pixel.getImageData(0, 0, 1, 1).data, n => n / 255)
        .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll('[data-visualization-chart="heatmap"] [data-chart-hit]')].flatMap(cell => {
      const text = cell.querySelector('text');
      if (!text) return [];
      const ink = luminance(getComputedStyle(text).fill);
      const background = luminance(getComputedStyle(cell.querySelector('rect')).fill);
      return [(Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05)];
    });
  })()`)
  const lightContrast = await heatmapContrast()
  assert.ok(lightContrast.length && lightContrast.every(ratio => ratio >= 4.5), `heatmap digits retain contrast in light theme: ${lightContrast}`)
  assert.deepEqual(await inGallery(`['column', 'box-plot', 'funnel'].map(kind => {
    const caption = document.querySelector('[data-visualization-chart="' + kind + '"] figcaption');
    return { text: caption.textContent.trim(), elements: caption.childElementCount };
  })`), [
    { text: 'Channel volume (orders)', elements: 0 },
    { text: 'Wait times by queue (s)', elements: 0 },
    { text: 'Conversion stages (people)', elements: 0 }
  ], 'Latin figure captions use one text run and normalize an existing full-width unit suffix')
  assert.deepEqual(await inGallery(`[...document.querySelectorAll('[data-funnel-stage-value]')].map(value => ({
    visible: value.textContent,
    exact: value.closest('[data-chart-hit]').getAttribute('aria-label').split(' · ')[1]
  }))`), libraryView.data.stages.map(({ value }) => ({ visible: String(value), exact: `${value} people` })),
  'funnel stage numbers use the figure caption unit and keep it in accessible exact readouts')
  assert.deepEqual(await inGallery(`(() => {
    const diagram = document.querySelector('[data-visualization-diagram]');
    return {
      labels: [...diagram.querySelectorAll('[data-diagram-cell]')].map(cell => cell.textContent.trim()),
      edges: [...diagram.querySelectorAll('[data-diagram-edge]')].map(edge => edge.dataset.diagramEdge),
      value: diagram.querySelector('[data-diagram-node="result"]').textContent.includes('16')
    };
  })()`), { labels: ['A', 'B', 'C', 'D'], edges: ['samples sum', 'sum result'], value: true })
  assert.equal(await inGallery(`document.querySelector('[data-diagram-matrix="red-input"]').closest('[data-visualization-diagram]')
    .querySelectorAll('[data-diagram-matrix]').length`), 6, 'the gallery renders all six matrices from the RGB skill example')
  const chain = '[data-visualization-diagram]:has([data-diagram-matrix="chain-input"])'
  const chainFixture = `document.querySelector(${JSON.stringify(chain)})`
  const chainViewport = `${chainFixture}.querySelector('[data-visualization-scroll]')`
  const chainLayout = () => inGallery(`(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const figure = ${chainFixture};
    const viewport = ${chainViewport};
    const view = viewport.getBoundingClientRect();
    const canvas = figure.querySelector('.visualization-diagram-canvas').getBoundingClientRect();
    const item = id => figure.querySelector('[data-diagram-matrix="' + id + '"], [data-diagram-node="' + id + '"]').getBoundingClientRect();
    const edges = [...figure.querySelectorAll('[data-diagram-edge]')].map(line => {
      const key = line.dataset.diagramEdge;
      const [from, to] = key.split(' ');
      const source = item(from);
      const target = item(to);
      const stroke = line.getBoundingClientRect();
      const arrow = figure.querySelector('[data-diagram-arrowhead="' + key + '"]');
      const head = arrow.getBoundingClientRect();
      const text = figure.querySelector('[data-diagram-edge-label="' + key + '"]');
      const label = text.getBoundingClientRect();
      return {
        text: text.textContent,
        clearOfArrow: Math.min(stroke.top, head.top) - label.bottom,
        clearOfNodes: Math.min(label.left - source.right, target.left - label.right),
        fromNode: stroke.left - source.right,
        toNode: target.left - head.right,
        openArrow: arrow.points?.numberOfItems === 3 && getComputedStyle(arrow).fill === 'none' &&
          getComputedStyle(arrow).stroke !== 'none' && !line.hasAttribute('marker-end'),
        textFits: getComputedStyle(text).visibility === 'visible' &&
          text.scrollWidth <= text.clientWidth + 1 && text.scrollHeight <= text.clientHeight + 1
      };
    });
    return { left: canvas.left - view.left, right: view.right - canvas.right, overflow: viewport.scrollWidth - viewport.clientWidth, edges };
  })()`)
  const assertDiagramClearance = ({ edges }) => {
    assert.deepEqual(edges.map(edge => edge.text), ['3×3 卷积核', '3×3 卷积核', '全局平均池化'])
    for (const edge of edges) {
      assert.ok(edge.openArrow, 'each connector uses an open three-point chevron with no filled marker')
      assert.ok(edge.clearOfArrow >= 2 && edge.clearOfNodes >= 1 && edge.textFits,
        `connector text has room above the arrow and between the nodes ${JSON.stringify(edge)}`)
      assert.ok(edge.fromNode >= 1 && edge.toNode >= 1, `arrow leaves room at both nodes ${JSON.stringify(edge)}`)
    }
  }
  const wideChain = await chainLayout()
  assertDiagramClearance(wideChain)
  assert.ok(wideChain.left > 8 && Math.abs(wideChain.left - wideChain.right) < 2 && wideChain.overflow === 0,
    `a fitting diagram is centered inside the transcript ${JSON.stringify(wideChain)}`)
  await inGallery(`${chainFixture}.style.inlineSize = '380px'`)
  const narrowChain = await chainLayout()
  assertDiagramClearance(narrowChain)
  assert.ok(narrowChain.overflow > 150 && Math.abs(narrowChain.left) < 3, 'a narrow pane keeps the full diagram scrollable from its left edge')
  assert.ok(await inGallery(`(() => {
    const scroll = ${chainViewport};
    scroll.scrollLeft = scroll.scrollWidth;
    const output = scroll.querySelector('[data-diagram-node="chain-output"]');
    return scroll.scrollLeft > 0 && output.getBoundingClientRect().right <= scroll.getBoundingClientRect().right + 1;
  })()`), 'horizontal scrolling reaches the output node')
  await inGallery(`${chainViewport}.scrollLeft = 0; ${chainFixture}.style.removeProperty('inline-size')`)
  const chartRow = "document.querySelector('[data-visualization-chart=column]').parentElement"
  const chartPair = () => inGallery(`[...${chartRow}.children].map(chart => {
    const { left, top } = chart.getBoundingClientRect();
    return { left, top };
  })`)
  const [firstChart, secondChart] = await chartPair()
  assert.ok(Math.abs(firstChart.top - secondChart.top) < 2 && secondChart.left > firstChart.left, 'wide chart rows place visuals side by side')
  await inGallery(`${chartRow}.style.inlineSize = '430px'`)
  const [firstNarrowChart, secondNarrowChart] = await chartPair()
  assert.ok(Math.abs(firstNarrowChart.left - secondNarrowChart.left) < 2 && secondNarrowChart.top > firstNarrowChart.top,
    'narrow chart rows stack visuals')
  await inGallery(`${chartRow}.style.removeProperty('inline-size')`)
  assert.ok(await inGallery(`document.querySelector('[data-visualization-chart="donut"] [data-visualization-legend]').textContent.includes('Web')`))
  const calendar = await inGallery(`[...document.querySelectorAll('[data-visualization-calendar] [data-heat-cell]')]
    .map(cell => ({ week: cell.dataset.heatCell.split('-')[0], label: cell.getAttribute('aria-label'),
      fill: getComputedStyle(cell.firstElementChild).backgroundColor }))`)
  assert.equal(new Set(calendar.map(cell => cell.week)).size, 2, 'the calendar shows two week columns')
  assert.equal(calendar.length, 9, 'cells stop at the Tuesday of the second week')
  assert.deepEqual(await inGallery(`[...document.querySelector('[data-calendar-scale]').children].map(item => item.textContent)`),
    ['0', '', '6'], 'the calendar scale uses the single caption unit')
  assert.equal(await inGallery(`document.querySelector('[data-visualization-calendar] figcaption').textContent`), 'Daily jobs (jobs)')
  assert.ok(await inGallery(`(() => {
    const figure = document.querySelector('[data-visualization-calendar]');
    const left = selector => figure.querySelector(selector).getBoundingClientRect().left;
    return Math.abs(left('[data-heat-cell] > span') - left('figcaption')) <= 1 &&
      Math.abs(left('[data-calendar-scale]') - left('figcaption')) <= 1;
  })()`), 'the calendar cells and scale align with the caption leading edge')
  assert.ok(calendar.some(cell => cell.label?.includes('6 jobs')) && calendar.some(cell => cell.label?.includes('0 jobs')),
    'calendar cells expose activity counts and fill in unobserved days')
  const quietDay = calendar.find(cell => cell.label?.includes('1 jobs'))
  const zeroDay = calendar.find(cell => cell.label?.includes('0 jobs'))
  assert.ok(quietDay && zeroDay && quietDay.fill !== zeroDay.fill, 'positive activity below one fifth of the peak has a visible color')
  assert.equal(await inGallery(`document.querySelectorAll('[data-visualization-map] [data-map-land]').length`), 1)
  const radii = await inGallery(`[...document.querySelectorAll('[data-visualization-map] [data-visualization-mark]')]
    .map(mark => Number(mark.getAttribute('r')))`)
  assert.equal(radii.length, 3)
  assert.ok(Math.abs((radii[0] / radii[1]) ** 2 - 0.1) < 0.001 && radii[2] < radii[0],
    'sub-unit signed map values retain the area ratio of their magnitudes and zero remains visible')
  const mapKey = await inGallery(`[...document.querySelectorAll('[data-map-size-legend] li')]
    .map(item => ({ value: item.textContent.trim(), radius: Number(item.querySelector('[data-map-size-sample]').getAttribute('r')) }))`)
  assert.deepEqual(mapKey, [
    { value: '0', radius: radii[2] }, { value: '0.01', radius: radii[0] },
    { value: '0.1', radius: radii[1] }
  ], 'the map key shows magnitudes with the same sizes used on the map')
  assert.equal(await inGallery(`document.querySelector('[data-visualization-map] figcaption').textContent`), 'Service locations (requests)')
  assert.match(await inGallery(`document.querySelector('[data-visualization-map] [data-chart-hit="1"]').getAttribute('aria-label')`), /-0\.1 requests/)
  assert.deepEqual(await inGallery(`[...document.querySelectorAll('[data-visualization-diagnostics]')]
    .map(view => view.dataset.visualizationDiagnostics)`), Object.keys(libraryDiagnostics))
  assert.deepEqual(await inGallery(`[...document.querySelectorAll('[data-visualization-diagnostics="flame-chart"] [data-diagnostics-span]')]
    .map(span => span.dataset.diagnosticsSpan)`), ['root', 'parse', 'layout'])
  const timing = "document.querySelector('[data-visualization-diagnostics=timing]')"
  await scrollGalleryTo('[data-visualization-diagnostics=timing]')
  await inGallery(`${timing}.style.inlineSize = '320px'`)
  await galleryGuest.evaluate(element => element.focus({ preventScroll: true }))
  await inGallery(`(() => {
    const first = ${timing}.querySelector('[data-chart-hit]');
    first.focus({preventScroll:true});
    first.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
  })()`)
  await eventually(() => inGallery(`(() => {
    const mark = document.activeElement;
    if (!mark.matches('[data-chart-hit="2"]')) return false;
    const bar = mark.querySelector('[data-diagnostics-bar]').getBoundingClientRect();
    const view = ${timing}.querySelector('[data-visualization-scroll]').getBoundingClientRect();
    const tip = document.querySelector('[data-visualization-tooltip]');
    if (!tip || getComputedStyle(tip).visibility !== 'visible') return false;
    const readout = tip.getBoundingClientRect();
    return tip.textContent.includes('Render') && bar.left >= view.left && bar.right <= view.right + 1 &&
      readout.left < bar.right && readout.right >= bar.left;
  })()`), 'keyboard reveals the late timing bar and its tooltip stays anchored over the bar')
  const timingFocus = await inGallery(`(async () => {
    const mark = ${timing}.querySelector('[data-chart-hit="2"]');
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { focus: document.activeElement === mark, tip: Boolean(document.querySelector('[data-visualization-tooltip]')),
      keyboard: mark.hasAttribute('data-keyboard-focus'), nativeFocus: mark.matches(':focus'),
      stroke: getComputedStyle(mark.querySelector('[data-diagnostics-bar]')).strokeWidth };
  })()`)
  assert.ok(timingFocus?.focus && timingFocus.keyboard && !timingFocus.tip,
    `closing the timing readout keeps its selected keyboard mark: ${JSON.stringify(timingFocus)}`)
  if (timingFocus.nativeFocus) assert.equal(timingFocus.stroke, '2px', 'the focused timing bar keeps its outline')
  await inGallery(`document.activeElement.blur(); ${timing}.style.removeProperty('inline-size')`)
  assert.match(await inGallery(`document.querySelector('[data-diagnostics-source] [aria-current=location]').textContent`), /throw new Error/)
  await inGallery(`document.querySelector('[data-diagnostics-frame="1"]').click()`)
  await eventually(() => inGallery(`document.querySelector('[data-diagnostics-source]').getAttribute('aria-label') === 'processQueue'`),
    'selecting another stack frame updates the source detail')
  const stepButtons = "document.querySelectorAll('[data-visualization-steps] button')"
  const stepPanel = "document.querySelector('[data-visualization-step-panel]')"
  assert.ok(await inGallery(`${stepButtons}[0].disabled && ${stepPanel}.textContent.includes('Identify the four matrix samples')`))
  await inGallery(`${stepButtons}[1].focus({preventScroll:true}); ${stepButtons}[1].click()`)
  await eventually(() => inGallery(`${stepButtons}[1].disabled && ${stepPanel}.textContent.includes('Add the four selected samples') &&
    document.activeElement === ${stepButtons}[0]`), 'the final step leaves focus on Previous')
  await inGallery(`${stepButtons}[0].click()`)
  await eventually(() => inGallery(`${stepPanel}.textContent.includes('Identify the four matrix samples')`),
    'stepping back restores the initial panel')
  const equation = '[data-visualization-steps]:has([data-math-rendered])'
  await eventually(() => inGallery(`Boolean(document.querySelector('${equation} [data-math-rendered="inline"] math') &&
    document.querySelector('${equation} [data-math-rendered="display"] math'))`), 'the bundled math template renders inline and display MathML in the guest')
  await inGallery(`document.querySelector('${equation} button:last-child').click()`)
  await eventually(() => inGallery(`document.querySelector('${equation} math mtable')?.querySelectorAll('mtr').length === 2`),
    'the next template step renders aligned equations from escaped TeX')
  const setGalleryTheme = async (dark, narrow = false) => {
    await page.evaluate(({ dark, narrow }) => {
      const root = document.documentElement
      root.classList.toggle('dark', dark)
      if (narrow) {
        root.style.setProperty('--app-text-ui-sm', '17px')
        root.style.setProperty('--app-text-ui-caption', '14px')
      } else {
        root.style.removeProperty('--app-text-ui-sm')
        root.style.removeProperty('--app-text-ui-caption')
      }
    }, { dark, narrow })
  }
  assert.ok(await inGallery(`(() => {
    const matrix = document.querySelector('[data-diagram-matrix="chain-input"]');
    const cell = position => getComputedStyle(matrix.querySelector('[data-diagram-cell="' + position + '"]'));
    const plain = cell('3,2'), tinted = cell('3,3');
    const divider = getComputedStyle(document.querySelector('[data-visualization-table] tbody tr + tr td'));
    return plain.backgroundColor !== tinted.backgroundColor && plain.borderRightWidth === '0px' &&
      tinted.borderLeftColor === plain.borderLeftColor && tinted.borderLeftColor === divider.borderTopColor &&
      tinted.borderLeftWidth === divider.borderTopWidth && parseFloat(tinted.borderLeftWidth) > 0 &&
      cell('1,1').borderTopWidth === '0px' && cell('1,1').borderLeftWidth === '0px';
  })()`), 'tinted cells keep one shared divider matching table rows, with no second frame at the perimeter')
  const shapes = await inGallery(`(() => {
    const slider = document.querySelector('[role=slider][aria-label="估算每批任务可使用的最大并行数"]');
    const rail = slider.parentElement.querySelector('[aria-hidden="true"]');
    const meter = document.querySelector('[data-visualization-meter] [role=meter]');
    const ranking = document.querySelector('[data-visualization-chart=ranking] [data-visualization-mark]');
    const ramp = document.querySelector('.visualization-heatmap-ramp');
    const timing = document.querySelector('[data-visualization-diagnostics=timing] [data-diagnostics-bar]');
    const capsule = document.querySelector('[data-diagram-node="result"]');
    const matrix = document.querySelector('[data-diagram-matrix="samples"]');
    const semicircularEnds = element => {
      const style = getComputedStyle(element);
      const { width, height } = element.getBoundingClientRect();
      return width >= height && height > 0 && style.cornerShape === 'superellipse(1)' &&
        [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius]
          .every(radius => parseFloat(radius) >= height / 2);
    };
    const corner = element => {
      const style = getComputedStyle(element);
      return [style.borderTopLeftRadius, style.cornerShape];
    };
    return { slider: [rail, rail.firstElementChild].every(semicircularEnds),
      meter: [meter, meter.firstElementChild].every(semicircularEnds),
      ranking: [ranking.parentElement, ranking].every(semicircularEnds), ramp: semicircularEnds(ramp),
      timingHasStraightSides: parseFloat(getComputedStyle(timing).rx) < timing.getBoundingClientRect().height / 2,
      thumb: corner(slider.firstElementChild), capsule: corner(capsule), matrix: corner(matrix) };
  })()`)
  assert.deepEqual(shapes, { slider: true, meter: true, ranking: true, ramp: true, timingHasStraightSides: true,
    thumb: ['9999px', 'superellipse(1)'], capsule: ['9999px', 'superellipse(1)'], matrix: ['12px', 'superellipse(1.5)'] },
  'thin tracks and fills have semicircular ends while timing spans and diagrams keep their geometry')
  if (screenshots) {
    const librarySections = [
      ...Object.keys(libraryCharts).map(kind => [kind, `[data-visualization-chart="${kind}"]`]),
      ['calendar', '[data-visualization-calendar]'],
      ['map', '[data-visualization-map]'],
      ...Object.keys(libraryDiagnostics).map(kind => [kind, `[data-visualization-diagnostics="${kind}"]`]),
      ['steps', '[data-visualization-steps]'],
      ['math', equation],
      ['diagram', '[data-visualization-diagram]'],
      ['convolution', '[data-visualization-diagram]:has([data-diagram-matrix="red-input"])'],
      ['convolution-chain', chain],
      ['controls', '.visualization-stack:has(> [data-visualization-select])'],
      ['select', '[data-visualization-select]'],
      ['tabs', '[role=tablist][aria-label="数据检查"]'],
      ['grid', '[data-visualization-grid]'],
      ['table', 'figure:has(> [data-visualization-table-title])']
    ]
    await page.mouse.move(2, 2)
    for (const narrow of [false, true]) {
      await galleryGuest.evaluate((guest, narrow) => { guest.style.maxWidth = narrow ? '320px' : '' }, narrow)
      for (const dark of [false, true]) {
        await setGalleryTheme(dark, narrow)
        await eventually(() => inGallery(`document.documentElement.classList.contains('dark') === ${dark} &&
          (document.getElementById('visualization-root').clientWidth <= 320) === ${narrow}`), 'the gallery receives theme and chat width')
        if (dark) {
          const contrast = await heatmapContrast()
          assert.ok(contrast.length && contrast.every(ratio => ratio >= 4.5), `heatmap digits retain contrast in dark theme: ${contrast}`)
        }
        await captureSections(`${narrow ? 'narrow' : 'wide'}-${dark ? 'dark' : 'light'}`, librarySections)
      }
    }
    await galleryGuest.evaluate(guest => { guest.style.maxWidth = '' })
  }
  await setGalleryTheme(false)
  assert.ok(await inGallery(`(() => {
    const select = document.querySelector('[data-visualization-select]');
    select.style.inlineSize = '200px';
    const button = select.querySelector('button');
    const value = button.querySelector('[data-visualization-select-value]');
    const chevron = button.querySelector('svg').getBoundingClientRect();
    const fits = value.getBoundingClientRect().right <= chevron.left &&
      value.scrollWidth > value.clientWidth && value.title === value.textContent &&
      getComputedStyle(value).textOverflow === 'ellipsis' && value.clientHeight <= parseFloat(getComputedStyle(value).lineHeight) + 1;
    select.style.removeProperty('inline-size');
    return fits;
  })()`), 'a long selected option ellipsizes before the chevron and retains its full name')
  const sampleSlider = `document.querySelector('[role=slider][aria-label="估算每批任务可使用的最大并行数"]')`
  await inGallery(`${sampleSlider}.parentElement.parentElement.style.inlineSize = '174px'`)
  assert.ok(await inGallery(`(() => {
    const slider = ${sampleSlider};
    const value = slider.parentElement.parentElement.querySelector('[data-visualization-slider-value]');
    const text = new Range();
    text.selectNodeContents(value);
    const bounds = slider.parentElement.getBoundingClientRect();
    const [line] = text.getClientRects();
    return value.textContent === '123,456,789.123456' && text.getClientRects().length === 1 && line.right <= bounds.right + 1;
  })()`), 'the exact slider number remains intact on one line in a narrow control')
  for (const [key, expected, edge] of [['Home', '123456789', 'left'], ['End', '123456789.5', 'right']]) {
    await inGallery(`${sampleSlider}.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`)
    await eventually(() => inGallery(`(() => {
      const slider = ${sampleSlider};
      return Math.abs(slider.getBoundingClientRect().${edge} - slider.parentElement.getBoundingClientRect().${edge}) < 0.1;
    })()`), 'the thumb settles at the end of the rail')
    await inGallery(`(() => {
      const slider = ${sampleSlider}, thumb = slider.getBoundingClientRect();
      const pointer = { bubbles: true, pointerType: 'mouse', pointerId: 5,
        clientX: Math.${edge === 'left' ? 'floor' : 'ceil'}(thumb.left + thumb.width / 2), clientY: thumb.top + thumb.height / 2 };
      slider.dispatchEvent(new PointerEvent('pointerdown', pointer));
      slider.dispatchEvent(new PointerEvent('pointerup', pointer));
    })()`)
    assert.equal(await inGallery(`${sampleSlider}.getAttribute('aria-valuenow')`), expected, 'clicking the resting thumb keeps its endpoint value')
  }
  await sendVisualizationPrompt(page, nextGalleryPrompt)
  await page.getByText(nextGalleryReply, { exact: true }).waitFor()
  assert.match(requests.find(request => request.nextGallery && request.last.call_id?.startsWith('read_function_')).last.output,
    /pith-function-plot/, 'the normal reader exposes the packaged continuous-plot contract')
  assert.match(requests.find(request => request.nextGallery && request.last.call_id?.startsWith('read_geometry_')).last.output,
    /pith-geometry/, 'the normal reader exposes the packaged geometry contract')
  await eventually(async () => await card().count() === 2, 'the new templates produce a committed view')
  const nextCard = card().last()
  await nextCard.evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  const nextGuest = nextCard.locator('webview[data-visualization-ready]')
  await nextGuest.waitFor()
  const nextUrl = await nextGuest.getAttribute('src')
  const inNext = source => inVisualization(app, source, nextUrl)
  const readProbe = () => inNext(`[...document.querySelectorAll('[data-function-probe-value]')].map(node => node.textContent.trim())`)
  const mainCurve = () => inNext(`document.querySelector('[data-function-curve="0"]').getAttribute('d')`)
  const adjust = label => inNext(`[...document.querySelectorAll('[role=slider]')].find(node => node.getAttribute('aria-label') === ${JSON.stringify(label)})
    .dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))`)
  const openingCurve = await mainCurve()
  assert.ok(openingCurve?.startsWith('M') && !/NaN|Infinity/.test(openingCurve))
  assert.deepEqual(await readProbe(), ['1', '4'])
  await adjust('Curvature a')
  await eventually(async () => (await readProbe()).join() === '2,4' && await mainCurve() !== openingCurve,
    'adjusting curvature resamples the curve and keeps the reference value')
  await adjust('Probe x')
  await eventually(async () => (await readProbe()).join() === '2.796875,5.0625',
    'the moving probe evaluates each curve at the selected x')
  const circleFit = () => inNext(`(() => {
    const svg = document.querySelector('[data-visualization-geometry] svg');
    const circle = svg.querySelector('[data-geometry-circle]');
    const [cx, cy, radius] = ['cx','cy','r'].map(attr => Number(circle.getAttribute(attr)));
    const distance = id => {
      const p = svg.querySelector('[data-geometry-point="' + id + '"]');
      return Math.hypot(Number(p.getAttribute('cx')) - cx, Number(p.getAttribute('cy')) - cy);
    };
    return ['a','b','c'].every(id => Math.abs(distance(id) - radius) < 0.01);
  })()`)
  const triangleArea = () => inNext(`document.querySelector('[data-visualization-geometry]').parentElement.querySelector('dd').textContent`)
  assert.equal(await triangleArea(), '6')
  assert.ok(await circleFit(), 'the three points are on the same equal-scale circle')
  await adjust('Base AB')
  await eventually(async () => await triangleArea() === '6.75' && await circleFit(),
    'moving a triangle vertex updates the area, midpoint and circumcircle')
  assert.match(await inNext(`document.querySelector('[data-geometry-point="b"]').closest('[data-chart-hit]').getAttribute('aria-label')`), /4\.5, 0/)
  const splitCurve = await inNext(`[...document.querySelectorAll('[data-visualization-function]')].at(-1)
    .querySelector('[data-function-curve]').getAttribute('d')`)
  assert.equal((splitCurve.match(/M/g) ?? []).length, 2, 'a declared discontinuity stays split on both sides of zero')
  assert.equal(await inNext(`document.querySelector('[data-visualization-chart=waterfall]').parentElement.querySelector('dd').textContent`), '131')
  assert.equal(await inNext(`document.querySelector('[data-visualization-chart=heatmap]').querySelectorAll('[data-visualization-mark]').length`), 9)
  assert.deepEqual(await inNext(`[...document.querySelectorAll('[data-visualization-table] table')].map(table => table.tBodies[0].rows.length)`), [4, 3, 4])
  const tableSelector = '#visualization-root > .visualization-stack > .visualization-stack > figure:last-child'
  const checkTableAlignment = async () => {
    const layout = await inNext(`(() => {
      const table = document.querySelector('${tableSelector} table');
      const row = cells => Array.from(cells, cell => cell.firstElementChild.getBoundingClientRect().left);
      return { heading: row(table.tHead.rows[0].cells), rows: Array.from(table.tBodies[0].rows, tr => row(tr.cells)),
        last: Array.from(table.tBodies[0].rows[3].cells, cell => cell.textContent.trim()) };
    })()`)
    assert.deepEqual(layout.last, ['8', '112', '117%'])
    assert.deepEqual(layout.rows, Array(4).fill(layout.heading), 'text and numeric cells start at their column headers’ left edges')
  }
  const waitlistGroup = '.visualization-stack:has(> [data-visualization-toggle] [aria-label="图表只显示有候补的场次"])'
  const measureWaitlist = async () => {
    await galleryTranscript.evaluate((element, url) => {
      const guest = [...element.querySelectorAll('webview[data-visualization-ready]')].find(view => view.getAttribute('src') === url)
      window.waitlistHostTrace = new Promise(resolve => {
        const samples = []
        function sample() {
          const { top, height } = guest.getBoundingClientRect()
          samples.push({ at: Date.now(), top, height, scroll: element.scrollTop, end: element.scrollHeight - element.clientHeight })
          if (samples.at(-1).at - samples[0].at < 750) requestAnimationFrame(sample)
          else resolve(samples)
        }
        sample()
      })
    }, nextUrl)
    const innerSamples = await inNext(`new Promise(resolve => {
      const group = document.querySelector(${JSON.stringify(waitlistGroup)});
      const chart = group.querySelector('[data-visualization-chart=bar] svg[role=group]');
      const next = group.nextElementSibling;
      const checkbox = group.querySelector('[role=checkbox]');
      const samples = [];
      function sample() {
        samples.push({ at: Date.now(), below: next.getBoundingClientRect().top, height: document.getElementById('visualization-root').getBoundingClientRect().height,
          chart: chart.getBoundingClientRect().height, count: chart.querySelectorAll('[data-visualization-mark]').length });
        if (samples.at(-1).at - samples[0].at < 600) requestAnimationFrame(sample);
        else resolve(samples);
      }
      sample();
      checkbox.click();
    })`)
    const host = await page.evaluate(() => window.waitlistHostTrace)
    const changed = (samples, fields) => samples.filter((sample, index) => index === 0 || fields.some(key => sample[key] !== samples[index - 1][key]))
    return { guest: changed(innerSamples, ['below', 'height', 'chart', 'count']), host: changed(host, ['height', 'scroll', 'top', 'end']) }
  }
  await galleryTranscript.evaluate(element => { element.scrollTop = element.scrollHeight })
  const waitlistGrowth = await measureWaitlist()
  const waitlistShrink = await measureWaitlist()
  if (screenshots) await writeFile(join(screenshots, 'waitlist-layout.json'), JSON.stringify({ waitlistGrowth, waitlistShrink }, null, 2))
  for (const [trace, expected] of [[waitlistGrowth, [2, 5]], [waitlistShrink, [5, 2]]]) {
    assert.deepEqual(trace.guest.map(sample => sample.count), expected, 'only the chart row change moves the content below it')
    const [before, after] = trace.guest
    assert.equal(after.below - before.below, after.chart - before.chart, 'the toggle itself preserves its row height through the check mark animation')
    assert.deepEqual([...new Set(trace.host.map(sample => sample.height))], [before, after].map(sample => Math.ceil(sample.height)),
      'the host applies a single matching size change')
  }

  const engagementHeatmap = '[data-visualization-chart="heatmap"]:has(svg[aria-label="互动指数（0–100）"])'
  const checkChartCaptions = async () => {
    const captions = await inNext(`[...document.querySelectorAll('[data-visualization-chart="line"]')].map(figure => {
      const caption = figure.querySelector('figcaption');
      const axis = figure.querySelector('[data-chart-axis-title="y"]');
      return {
        text: caption.textContent.trim(),
        elements: caption.childElementCount,
        axis: axis ? [axis.textContent.trim(), Number(axis.getAttribute('x'))] : null,
        standalonePlotUnit: [...figure.querySelectorAll('svg text')].some(text => text.textContent.trim() === '人'),
        exactUnit: figure.querySelector('[data-chart-hit]')?.getAttribute('aria-label').includes('22 人')
      };
    })`)
    assert.deepEqual(captions, [
      ['每周付费人数（人）', null],
      ['按来源对照付费人数（人）', null],
      ['按周比较来源（人）', ['付费人数', 0]]
    ].map(([text, axis]) => ({ text, elements: 0, axis, standalonePlotUnit: false, exactUnit: true })),
    'CJK captions use one text run with full-width parentheses, preserving meaningful axes and exact readout units')
    const timeline = await inNext(`(() => {
      const figure = document.querySelector('[data-visualization-diagnostics="timing"]');
      const caption = figure.querySelector('figcaption');
      const labels = [...figure.querySelectorAll('[data-diagnostics-row-label]')];
      return {
        labels: labels.map(label => label.textContent.trim()),
        columns: new Set(labels.map(label => label.getBoundingClientRect().left)).size,
        caption: { text: caption.textContent.trim(), elements: caption.childElementCount },
        ticks: [...figure.querySelectorAll('[data-diagnostics-tick]')].map(tick => tick.textContent.trim()),
        child: figure.querySelector('[data-diagnostics-span="key"]').closest('[data-chart-hit]').getAttribute('aria-label')
      };
    })()`)
    assert.equal(timeline.columns, 1, 'timing rows of every depth have the same left edge')
    assert.deepEqual(timeline.labels.slice(0, 3), ['POST /orders', '鉴权', '读取幂等键'])
    assert.equal(timeline.labels.length, 9)
    assert.deepEqual(timeline.caption, { text: 'POST /orders 的耗时分布（ms）', elements: 0 },
      'the caption text determines parentheses even for a Latin unit')
    assert.ok(timeline.ticks.length > 1 && timeline.ticks.every(tick => !tick.includes('ms')), 'axis ticks have a shared unit')
    assert.match(timeline.child, /鉴权 › 读取幂等键.*34–52 ms.*18 ms/,
      'the span readout retains its parent name, exact time range and duration')
    const heatmap = await inNext(`(() => {
      const figure = document.querySelector(${JSON.stringify(engagementHeatmap)});
      const [low, ramp, high] = figure.querySelector('[data-visualization-legend]').children;
      const [first, strip, last] = [low, ramp, high].map(part => part.getBoundingClientRect());
      return {
        low: low.textContent, high: high.textContent,
        horizontal: first.right < strip.left && strip.right < last.left && Math.abs(first.y - last.y) < 1,
        gradient: getComputedStyle(ramp).backgroundImage,
        cells: figure.querySelectorAll('[data-visualization-mark]').length
      };
    })()`)
    assert.equal(heatmap.cells, 30)
    assert.equal(heatmap.low, '16')
    assert.equal(heatmap.high, '64')
    assert.ok(heatmap.horizontal, 'the heatmap legend brackets the ramp on the same row')
    assert.match(heatmap.gradient, /^linear-gradient\((?:to right|90deg)(?:\b|,)/, 'the ramp itself runs from low left to high right')
  }
  const topology = '[data-visualization-diagram]:has([data-diagram-node="order"])'
  const cramped = '[data-visualization-diagram]:has([data-diagram-node="request"])'
  const diagramsClear = selector => inNext(`(() => {
    const figure = document.querySelector(${JSON.stringify(selector)});
    const visible = element => getComputedStyle(element).visibility === 'visible' && element.getBoundingClientRect().width > 0;
    const inline = [...figure.querySelectorAll('[data-diagram-edge-label]')].filter(visible);
    const fallback = [...figure.querySelectorAll('[data-diagram-fallback-edge]')].filter(visible);
    const routes = [...figure.querySelectorAll('[data-diagram-edge], [data-diagram-arrowhead]')];
    const nodes = [...figure.querySelectorAll('[data-diagram-node]')].map(node => node.getBoundingClientRect());
    const enters = (a, b, box) => {
      // Sample the actual rendered path in screen space, including the open head.
      const steps = Math.max(1, Math.ceil(2 * Math.hypot(b.x - a.x, b.y - a.y)));
      for (let i = 0; i <= steps; i++) {
        const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
        if (x >= box.left - 0.75 && x <= box.right + 0.75 && y >= box.top - 0.75 && y <= box.bottom + 0.75) return true;
      }
      return false;
    };
    const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const labels = inline.map(label => label.getBoundingClientRect());
    const collisions = labels.flatMap((box, index) => {
      const hits = routes.some(route => {
        const matrix = route.getScreenCTM();
        const points = Array.from(route.points, point => new DOMPoint(point.x, point.y).matrixTransform(matrix));
        return points.slice(1).some((point, index) => enters(points[index], point, box));
      });
      return hits || nodes.some(node => intersects(box, node)) || labels.slice(0, index).some(label => intersects(box, label))
        ? [inline[index].textContent.trim()] : [];
    });
    return {
      labels: [...inline, ...fallback].map(node => node.textContent.trim()),
      fallback: fallback.map(node => node.textContent.trim()),
      arrowCount: figure.querySelectorAll('[data-diagram-arrowhead]').length,
      collisions
    };
  })()`)
  const checkDiagramLabels = async () => {
    const fanout = await eventually(async () => {
      const layout = await diagramsClear(topology);
      return layout?.labels.length === 3 && layout;
    }, 'each fan-out relationship stays visible, inline or in the relationship list')
    assert.equal(fanout.arrowCount, 6)
    const starts = await inNext(`[...document.querySelectorAll('[data-diagram-edge^="order "]')].map(line => {
      const { x, y } = line.points.getItem(0);
      return [x, y];
    })`)
    assert.equal(starts.length, 4)
    assert.deepEqual(starts, Array(4).fill(starts[0]), 'all four arrows share the same visible departure')
    assert.ok(starts[0][0] > 336 && starts[0][1] === 154, 'the departure clears the middle of the source boundary')
    assert.deepEqual(fanout.collisions, [], 'every visible connector label clears shapes, all shafts and all arrowheads')
    for (const name of ['预占', '扣款', '事件']) assert.ok(fanout.labels.some(label => label.includes(name)), name)
    const crowded = await eventually(async () => {
      const layout = await diagramsClear(cramped)
      return layout?.fallback.length === 1 && layout
    }, 'a label without routing space has a visible relationship fallback')
    assert.equal(crowded.arrowCount, 1)
    assert.deepEqual(crowded.collisions, [])
    assert.match(crowded.fallback[0], /发起请求\s*→\s*返回结果.*校验后转交同步状态/)
  }
  await checkChartCaptions()
  await checkDiagramLabels()
  await checkTableAlignment()

  const nextSections = ['function', 'geometry', 'budget', 'risk', 'decision', 'reciprocal'].map((name, index) =>
    [name, `#visualization-root > .visualization-stack > .visualization-stack > :nth-child(${index + 1})`])
  const updatedLayouts = [
    ['weekly-paid', '[data-visualization-chart="line"]'],
    ['nested-timing', '[data-visualization-diagnostics="timing"]'],
    ['heatmap-direction', engagementHeatmap],
    ['fanout', topology],
    ['dense-diagram', cramped],
    ['staffing-table', tableSelector]
  ]
  const trafficChart = '[data-visualization-chart=column]:has(svg[aria-label="分时需求"])'
  const trafficGroup = '.visualization-stack:has(> [data-visualization-toggle] [aria-label="模拟大促流量"])'
  const surgeToggle = `document.querySelector('${trafficGroup} [role=checkbox]')`
  const trafficLayout = () => inNext(`(() => {
    const figure = document.querySelector('${trafficChart}');
    const svg = figure.querySelector('svg');
    const ticks = selector => [...svg.querySelectorAll(selector)].map(tick =>
      [tick.textContent, tick.getAttribute('x'), tick.getAttribute('y')]);
    const marks = [...svg.querySelectorAll('[data-visualization-mark]')];
    return {
      axes: {
        viewBox: svg.getAttribute('viewBox'),
        groupHeight: figure.parentElement.getBoundingClientRect().height,
        categories: ticks('[data-chart-category-label]'), scale: ticks('[data-chart-y-tick]'),
        bars: marks.map(mark => [mark.getAttribute('x'), mark.getAttribute('width'),
          Math.round((Number(mark.getAttribute('y')) + Number(mark.getAttribute('height'))) * 1000)])
      },
      heights: marks.map(mark => Number(mark.getAttribute('height'))),
      values: marks.map(mark => mark.closest('[data-chart-hit]').getAttribute('aria-label'))
    };
  })()`)
  const checkTraffic = async (folder) => {
    const base = await trafficLayout()
    assert.deepEqual(base.axes.categories.map(([label]) => label), traffic.filter(point => point.scenario === 'off').map(point => point.hour),
      'all eight short hour labels fit even in the narrow chart')
    assert.ok(base.axes.scale.length && base.heights.length === 8)
    if (screenshots) await captureSections(folder, [['traffic-normal', trafficGroup]], inNext, nextUrl)
    await inNext(`${surgeToggle}.click()`)
    await eventually(() => inNext(`${surgeToggle}.getAttribute('aria-checked') === 'true'`), 'the promotion scenario activates')
    const peak = await trafficLayout()
    assert.deepEqual(peak.axes, base.axes, 'scenario changes retain both axes, category labels, and the horizontal bounds of every column')
    assert.ok(peak.heights.every((height, index) => height > base.heights[index]), 'the promotion uses higher bars on the same numeric scale')
    assert.match(peak.values[5], /1,800 QPS/)
    if (screenshots) await captureSections(folder, [['traffic-peak', trafficGroup]], inNext, nextUrl)
    await inNext(`${surgeToggle}.click()`)
    await eventually(async () => await inNext(`!${surgeToggle}.querySelector('[data-checkbox-mark]')`) &&
      (await trafficLayout()).values[5] === base.values[5], 'turning off the scenario restores the baseline after the mark exits')
    assert.deepEqual((await trafficLayout()).axes, base.axes, 'the checkbox animation leaves the fixed-height chart layout unchanged')
  }
  const captureNext = async (dark, narrow = false) => {
    const folder = `${narrow ? 'narrow' : 'wide'}-${dark ? 'dark' : 'light'}`
    await setGalleryTheme(dark, narrow)
    await eventually(() => inNext(`document.documentElement.classList.contains('dark') === ${dark}`), 'the chart theme reaches the Electron guest')
    if (screenshots) await captureSections(folder, [...nextSections, ...updatedLayouts], inNext, nextUrl)
    await checkTraffic(folder)
  }
  await captureNext(false)
  if (screenshots) await captureNext(true)
  const wideWidth = await inNext(`document.querySelector('[data-visualization-function]').offsetWidth`)
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find(item => item.isVisible())
    window.setSize(800, window.getSize()[1])
  })
  await setGalleryTheme(true, true)
  await eventually(() => inNext(`document.documentElement.classList.contains('dark') &&
    document.querySelector('[data-visualization-function]').offsetWidth < ${wideWidth - 50}`),
  'the coordinate components update on a narrower, dark window with larger interface text')
  assert.ok(await circleFit(), 'geometry retains equal scale after resizing')
  assert.deepEqual(await readProbe(), ['2.796875', '5.0625'], 'resizing preserves both interactive values')
  await checkChartCaptions()
  await checkDiagramLabels()
  await checkTableAlignment()
  if (screenshots) await captureNext(false, true)
  await captureNext(true, true)
  console.log('PASS: bundled skill, sandbox and branch restore, interactive coordinate views, shared units and label alignment, and clear diagram connectors')
} catch (error) {
  if (app) console.error('Visualization guest log:', await app.evaluate(() => globalThis.visualizationLogs).catch(() => []))
  throw error
} finally {
  await app?.close().catch(() => {})
  provider.closeAllConnections()
  await new Promise(resolve => provider.close(resolve))
  await rm(root, { recursive: true, force: true })
}
