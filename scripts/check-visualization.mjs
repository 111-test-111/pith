/** Contract and persistence checks using the installed SDK SessionManager. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { SessionManager } from '@earendil-works/pi-coding-agent'
import { fromMarkdown } from 'mdast-util-from-markdown'
import {
  libraryCalendar, libraryCharts, libraryDiagnostics, libraryDiagram, libraryMap, librarySteps, libraryView,
  readConvolutionExample, visualizationSkillFiles
} from './fixtures/visualization-library.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'pith-visualization-'))
const slider = '<pith-slider label="Quantity &amp; size" bind="count" min="0" max="10" step="3"></pith-slider>'
const source = { version: 1, title: 'Quantity', summary: 'Adjust quantity and read the new total.',
  html: `<pith-row>${slider}<pith-number label="Total" value-ref="total"></pith-number></pith-row>`,
  state: { count: 3 }, derived: { total: { op: 'mul', args: [{ ref: 'count' }, 4] } } }

try {
  const outfile = join(temp, 'contract.mjs')
  await build({ stdin: { resolveDir: repo, contents: `
    export * from './src/main/pi/visualization-document'
    export * from './src/main/pi/visualization'
    export { evaluateFunction } from './src/shared/visualization-function'
    export * from './src/renderer/src/lib/remark-visualizations'
    export { groupContent } from './src/renderer/src/lib/tool-runs'
    export { installVisualizationSkill, VISUALIZATION_SKILL_REFERENCES } from './src/main/pi/visualization-skill'
    export { setDisableModelInvocation } from './src/main/pi/skill-frontmatter'
  ` },
    bundle: true, format: 'esm', platform: 'node', tsconfig: join(repo, 'tsconfig.web.json'), outfile,
    plugins: [{ name: 'dependencies', setup(builder) {
      builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$/ }, args => ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }))
    } }] })
  const { parseVisualization, visualizationState, createVisualizationTool, projectVisualization, readVisualization, evaluateFunction,
    groupContent, remarkVisualizations, stripVisualizationReferences, VISUALIZATION_MAX_BYTES,
    installVisualizationSkill, VISUALIZATION_SKILL_REFERENCES, setDisableModelInvocation } = await import(pathToFileURL(outfile).href)
  for (const file of visualizationSkillFiles) {
    const markdown = await readFile(new URL(`../resources/skills/pith-visualize/${file}`, import.meta.url), 'utf8')
    for (const [, input] of markdown.matchAll(/\x60\x60\x60json\n([\s\S]+?)\n\x60\x60\x60/g)) {
      assert.doesNotThrow(() => parseVisualization(JSON.parse(input)), `the sample in ${file} follows the shipped contract`)
    }
  }
  // The shipped directory, the installer's reference list, the model-facing
  // links and the install manifest must describe one file set. A reference that
  // ships without being installed is invisible to the model even though the
  // skill links to it.
  const skillDirectory = join(repo, 'resources/skills/pith-visualize')
  const shipped = ['SKILL.md', ...VISUALIZATION_SKILL_REFERENCES]
  assert.deepEqual([...visualizationSkillFiles].sort(), [...shipped].sort(), 'the example fixture covers exactly the installed files')
  const onDisk = (await readdir(skillDirectory, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => relative(skillDirectory, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter(entry => entry !== '.DS_Store').sort()
  assert.deepEqual(onDisk, [...shipped].sort(), 'the shipped skill directory holds SKILL.md and exactly its installed references')
  const linked = [...(await readFile(join(skillDirectory, 'SKILL.md'), 'utf8'))
    .matchAll(/\]\(\.?\/?references\/([^)\s#]+\.md)(?:#[^)]*)?\)/g)].map(match => `references/${match[1]}`)
  assert.deepEqual([...new Set(linked)].sort(), [...VISUALIZATION_SKILL_REFERENCES].sort(), 'SKILL.md links every installed reference and nothing else')
  const profile = join(temp, 'profile skills', 'pith-visualize')
  assert.equal(installVisualizationSkill(skillDirectory, profile), join(profile, 'SKILL.md'))
  const manifestFile = join(profile, '.bundled-hashes.json')
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  assert.deepEqual(Object.keys(manifest).sort(), [...shipped].sort(), 'the manifest covers exactly the installed files')
  for (const file of shipped) {
    const bytes = await readFile(join(skillDirectory, file))
    assert.equal(await readFile(join(profile, file), 'utf8'), bytes.toString('utf8'), `${file} installs the shipped bytes`)
    assert.equal(manifest[file], createHash('sha256').update(bytes).digest('hex'), `${file} is hashed from its shipped bytes`)
  }

  // An update follows upstream, keeps a local edit and keeps the Settings toggle.
  const upstream = join(temp, 'upstream')
  await cp(skillDirectory, upstream, { recursive: true })
  const editedMaps = `${await readFile(join(profile, 'references/maps.md'), 'utf8')}\nLocal note.\n`
  await writeFile(join(profile, 'references/maps.md'), editedMaps)
  await writeFile(join(profile, 'SKILL.md'), setDisableModelInvocation(await readFile(join(profile, 'SKILL.md'), 'utf8'), true))
  const revisedSkill = `${await readFile(join(upstream, 'SKILL.md'), 'utf8')}\nUpstream revision.\n`
  const revisedCharts = `${await readFile(join(upstream, 'references/charts.md'), 'utf8')}\nUpstream charts revision.\n`
  await writeFile(join(upstream, 'SKILL.md'), revisedSkill)
  await writeFile(join(upstream, 'references/charts.md'), revisedCharts)
  installVisualizationSkill(upstream, profile)
  assert.equal(await readFile(join(profile, 'SKILL.md'), 'utf8'), setDisableModelInvocation(revisedSkill, true), 'an upstream update keeps the model-invocation preference')
  assert.equal(await readFile(join(profile, 'references/charts.md'), 'utf8'), revisedCharts, 'unmodified references follow upstream')
  assert.equal(await readFile(join(profile, 'references/maps.md'), 'utf8'), editedMaps, 'a local reference edit survives an update')
  installVisualizationSkill(upstream, profile)
  assert.equal(await readFile(join(profile, 'references/maps.md'), 'utf8'), editedMaps, 'a repeated install keeps the local edit')

  // A bundle missing one reference must fail before publishing anything.
  const broken = join(temp, 'broken upstream')
  await cp(skillDirectory, broken, { recursive: true })
  await rm(join(broken, VISUALIZATION_SKILL_REFERENCES.at(-1)))
  const fresh = join(temp, 'fresh profile', 'pith-visualize')
  assert.throws(() => installVisualizationSkill(broken, fresh), error => error.code === 'ENOENT', 'a missing reference fails the install')
  assert.equal(existsSync(fresh), false, 'a rejected first install creates no partial skill')
  const before = Object.fromEntries(await Promise.all(shipped.map(async file => [file, await readFile(join(profile, file), 'utf8')])))
  const baseline = await readFile(manifestFile, 'utf8')
  assert.throws(() => installVisualizationSkill(broken, profile), error => error.code === 'ENOENT')
  for (const file of shipped) assert.equal(await readFile(join(profile, file), 'utf8'), before[file], `${file} is untouched by a rejected update`)
  assert.equal(await readFile(manifestFile, 'utf8'), baseline, 'a rejected update leaves the baseline intact')

  const convolution = await readConvolutionExample()
  assert.doesNotThrow(() => parseVisualization({ ...source, html: convolution }), 'the complete convolution diagram fits the shipped component bounds')
  const { document } = parseVisualization(source)
  assert.equal(document.nodes[0].children[0].label, 'Quantity & size')
  const mathSource = String.raw`<p><pith-math>x&lt;5</pith-math></p><pith-math>\frac{1}{2}</pith-math>`
  assert.deepEqual(parseVisualization({ ...source, html: mathSource }).document.nodes, [
    { type: 'p', children: [{ type: 'math', display: false, source: 'x<5' }] },
    { type: 'math', display: true, source: String.raw`\frac{1}{2}` }
  ])
  assert.throws(() => parseVisualization({ ...source, html: '<pith-math><strong>x</strong></pith-math>' }), /one LaTeX expression/)
  assert.throws(() => parseVisualization({ ...source, html: `<pith-math>${'x'.repeat(1025)}</pith-math>` }), /1024/)
  assert.equal(visualizationState(document, { count: 6, unknown: 'ignored' }).count, 6)
  assert.deepEqual(visualizationState(document, { count: 10, unknown: 'ignored' }), { count: 10 }, 'slider max counts as a valid extra endpoint')
  assert.deepEqual(visualizationState(document, { count: 8 }), { count: 3 }, 'off-step saved values fall back to the initial value')
  const precise = parseVisualization({ ...source, html: slider.replace('min="0" max="10" step="3"',
    'min="999999999" max="1000000000" step="0.000001"'), state: { count: 999999999.000001 } }).document
  assert.equal(visualizationState(precise, { count: 999999999.000002 }).count, 999999999.000002)
  for (const html of [
    `${slider}<script>document.title='unexpected'</script>`, `${slider}<p style="color:red">Text</p>`,
    `<pith-slider onclick="noop()" label="Quantity" bind="count" min="0" max="10" step="3"></pith-slider>`,
    `${slider}<a href="file:///example.txt">Path</a>`, `${slider}<iframe src="about:blank"></iframe>`,
    `<body>${slider}</body>`, `<pith-stack>${slider}`, `${slider}<p>中文</p>`.repeat(120), `${slider}${slider}`
  ]) assert.throws(() => parseVisualization({ ...source, html }), undefined, `rejects ${html.slice(0, 42)}`)
  assert.throws(() => parseVisualization({ ...source, html: `${slider}<p>${'测'.repeat(9000)}</p>` }), /24 KiB/)
  assert.throws(() => parseVisualization({ ...source, derived: { total: { op: 'add', args: [{ ref: 'total' }, 1] } } }), /earlier calculation/)
  assert.throws(() => parseVisualization({ ...source, state: { count: Number.NaN } }), /finite/)
  assert.throws(() => parseVisualization({ ...source, state: JSON.parse('{"count":3,"constructor":5}') }), /binding name/)
  assert.throws(() => parseVisualization({ ...source, html: `${slider}<pith-grid label="Window" rows="3" columns="3" window-rows="9" window-columns="3"></pith-grid>` }), /Grid dimensions/)
  assert.throws(() => parseVisualization({ ...source, html: `${slider}<pith-chart label="Values"><pith-series label="Unknown" value-ref="missing"></pith-series></pith-chart>` }), /Unknown numeric binding/)
  assert.throws(() => parseVisualization({ ...source, html: '<p>Text only</p>' }), /component or control/)
  const axes = 'x-min="-5" x-max="5" y-min="-5" y-max="5"'
  const curve = `<pith-function-plot label="Reciprocal" ${axes} probe-ref="count"><pith-curve label="f(x)" expr='["div", "count", "x"]' breaks="0"></pith-curve></pith-function-plot>`
  const { document: functionView } = parseVisualization({ ...source, html: `${slider}${curve}` })
  const [, plot] = functionView.nodes
  assert.equal(plot.type, 'function-plot')
  assert.deepEqual(plot.curves[0].breaks, [0])
  assert.equal(evaluateFunction(plot.curves[0].expression, 0, new Map([['count', 3]])), undefined)
  const liveState = visualizationState(functionView, { count: 6 })
  assert.equal(evaluateFunction(plot.curves[0].expression, 3, new Map(Object.entries(liveState))), 2)
  assert.throws(() => parseVisualization({ ...source, html: curve.replace('"div"', '"call"') }), /Unsupported function operation/)
  assert.throws(() => parseVisualization({ ...source, html: curve.replace('"count", "x"', '"missing", "x"') }), /Unknown numeric binding/)
  assert.throws(() => parseVisualization({ ...source, html: curve.replace('breaks="0"', 'breaks="0, 0"') }), /distinct/)
  assert.throws(() => parseVisualization({ ...source, html: curve.replace('x-max="5"', 'x-max="-5"') }), /minimum smaller/)
  assert.throws(() => parseVisualization({ ...source, html: curve.repeat(9) }), /eight coordinate views/)
  const geometry = `<pith-geometry label="Line AB" ${axes}><pith-point id="a" label="A" x="0" y="0"></pith-point><pith-point id="b" label="B" x-ref="count" y="2"></pith-point><pith-segment from="a" to="b"></pith-segment></pith-geometry>`
  const construction = parseVisualization({ ...source, html: geometry }).document.nodes[0]
  assert.equal(construction.type, 'geometry')
  assert.deepEqual(construction.points[1].x, { ref: 'count' })
  assert.deepEqual(construction.shapes[0], { type: 'segment', from: 'a', to: 'b', tone: undefined })
  assert.throws(() => parseVisualization({ ...source, html: geometry.replace('to="b"', 'to="z"') }), /point IDs/)
  assert.throws(() => parseVisualization({ ...source, html: geometry.replace('x-ref="count"', 'x="3" x-ref="count"') }), /either x/)
  const toggle = { ...source, html: '<pith-toggle label="Reviewed" bind="reviewed"></pith-toggle>', state: { count: 3, reviewed: 'off' } }
  const toggleDocument = parseVisualization(toggle).document
  assert.equal(visualizationState(toggleDocument, { reviewed: 'on' }).reviewed, 'on')
  assert.equal(visualizationState(toggleDocument, { reviewed: 'yes' }).reviewed, 'off')
  assert.throws(() => parseVisualization({ ...toggle, state: { count: 3, reviewed: false } }), /finite|toggle/i)
  assert.throws(() => parseVisualization({ ...source,
    html: '<pith-meter label="Load" value-ref="count" min="10" max="0"></pith-meter>' }), /maximum greater/)
  const { state: _state, ...staticView } = libraryView
  assert.deepEqual(parseVisualization({ ...staticView, html: libraryCharts.donut }).document.state, {},
    'a dataset chart can stand alone without bindings or state')
  const { document: library } = parseVisualization(libraryView)
  const [diagram, ...components] = library.nodes[0].children
  assert.deepEqual(components.filter(node => node.type === 'row').flatMap(row => row.children.map(chart => chart.kind)), Object.keys(libraryCharts))
  assert.deepEqual(components.filter(node => node.type === 'diagnostics').map(node => node.kind), Object.keys(libraryDiagnostics))
  assert.ok(components.some(node => node.type === 'calendar') && components.some(node => node.type === 'map'))
  assert.equal(visualizationState(library, { phase: 'combine' }).phase, 'combine')
  assert.equal(visualizationState(library, { phase: 'unavailable' }).phase, 'locate')
  assert.deepEqual(diagram.edges.map(edge => [edge.from, edge.to]), [['samples', 'sum'], ['sum', 'result']])
  assert.equal(diagram.items[0].cells.length, 4)
  assert.equal(diagram.items[2].ref, 'total')
  for (const [html, error] of [
    [libraryCharts.pie.replace('data-ref="channels" category="channel" value="assisted"', 'data-ref="changes" category="stage" value="value"'), /nonnegative/],
    [libraryCharts.column.replace('mode="stacked"', 'mode="stacked" value="direct"'), /single value/],
    [libraryCharts.scatter.replace(' x="visits"', ''), /field or binding/],
    [libraryCharts.bubble.replace('size="returns"', 'size="channel"'), /numeric/],
    [libraryCharts.heatmap.replace('y-category="day"', 'y-category="shift"'), /unique category pairs/],
    [libraryDiagram.replace('to="result"', 'to="missing"'), /distinct item IDs/],
    [libraryDiagram.replace('column="2" label="B"', 'column="1" label="B"'), /coordinate once/],
    [libraryDiagram.replace('value-ref="total"', 'value-ref="missing"'), /Unknown numeric binding/],
    [libraryDiagram.replace('tone="blue"', 'style="color:red"'), /Unexpected attribute|Unexpected field/],
    [libraryCalendar.replace('date="day"', 'date="count"'), /date/i],
    [libraryCalendar.replace('value="count"', 'value="day"'), /integer/i],
    [libraryCharts['box-plot'].replace('value="wait"', 'value="wait" min="wait"'), /raw observations or a five-number summary/],
    [libraryCharts.ranking.replace('value="value"', 'value="value" sort="random"'), /ranking order/],
    [libraryDiagnostics['flame-chart'].replace('start="4"', 'start="3"'), /siblings must not overlap/],
    [libraryDiagnostics['stack-trace'].replace('line="41"', 'line="40"'), /consecutive/]
  ]) assert.throws(() => parseVisualization({ ...libraryView, html }), error)
  assert.throws(() => parseVisualization({ ...libraryView, html: libraryCharts.sankey,
    data: { routes: [...libraryView.data.routes, libraryView.data.routes[0]] } }), /path only once/)
  assert.throws(() => parseVisualization({ ...libraryView, html: libraryMap,
    data: { sites: [{ ...libraryView.data.sites[0], latitude: 91 }] } }), /latitude|coordinate/i)
  assert.throws(() => parseVisualization({ ...libraryView, html: librarySteps, state: { ...libraryView.state, phase: 'missing' } }), /initial|step/i)

  const refA = { id: '00000000-0000-0000-0000-000000000001', inline: true }
  const refB = { id: '00000000-0000-0000-0000-000000000002', inline: true }
  const legacy = { id: '00000000-0000-0000-0000-000000000003' }
  const unplaced = { id: '00000000-0000-0000-0000-000000000004', inline: true }
  const markerA = `[pith-view:${refA.id}]`, markerB = `[pith-view:${refB.id}]`
  const commentary = { type: 'text', text: `Checking\n\n${markerA}\n\n`,
    textSignature: '{"v":1,"id":"msg_process","phase":"commentary"}' }
  const answerPart = { type: 'text', text: `Here is the result\n\n${markerA}\n\n`,
    textSignature: '{"v":1,"id":"msg_reply","phase":"final_answer"}' }
  const opaque = { type: 'text', text: 'Older provider text', textSignature: '{"phase":"final_answer"}' }
  assert.deepEqual(groupContent([commentary, answerPart, opaque]), [
    { kind: 'text', parts: [commentary], phase: 'commentary' },
    { kind: 'text', parts: [answerPart], phase: 'final_answer' },
    { kind: 'text', parts: [opaque], phase: undefined }
  ], 'adjacent reply and commentary blocks stay separate and opaque signatures do not establish a phase')
  const escaped = `\\${markerA}`
  const reply = `Before\n\n${markerB}\n\nBetween\n\n${markerA}\n\nAfter\n\n${markerA}\n\n${escaped}\n\n\`\`\`text\n${markerA}\n\`\`\``
  const parseReply = (value, streaming) => {
    const tree = fromMarkdown(value)
    remarkVisualizations({ references: [refA, refB, legacy, unplaced], streaming })(tree, { value })
    return tree
  }
  const views = tree => tree.children.flatMap(child => child.data?.hProperties?.['data-pith-view'] ?? [])
  const blocks = parseReply(reply, false)
  assert.deepEqual(views(blocks), [refB.id, refA.id, legacy.id])
  assert.equal(blocks.children.find(node => node.type === 'code').value, markerA)
  assert.match(stripVisualizationReferences(reply), /Before\n\nBetween\n\nAfter/)
  assert.ok(stripVisualizationReferences(reply).endsWith(`\`\`\`text\n${markerA}\n\`\`\``))
  for (const tail of ['[', '[pith-v', markerA.slice(0, -8), markerA, `${markerA}\n`]) {
    const pending = parseReply(`Before\n\n${tail}`, true)
    assert.deepEqual(views(pending), [], 'a stream must close the marker paragraph before mounting a view')
    assert.deepEqual(pending.children.map(node => node.children[0].value), ['Before'], 'partial and open markers are concealed')
  }
  assert.deepEqual(views(parseReply(`${markerA}\r\n \r\n`, true)), [refA.id], 'a standalone marker renders after a blank line arrives')
  assert.deepEqual(views(parseReply(`# Before\n${markerA}\n\n`, true)), [], 'the live marker must have its own blank-line boundary')
  assert.deepEqual(views(parseReply(`Before\n\n${markerA}`, false)), [refA.id, legacy.id], 'a settled reply may end at the marker')
  const unknown = '[pith-view:00000000-0000-0000-0000-000000000005]'
  const live = parseReply(`${reply}\n\n${unknown}\n\n${markerB.slice(0, -8)}`, true)
  assert.deepEqual(views(live), [refB.id, refA.id], 'committed views follow anchor order without duplicating or appending unplaced views')
  assert.ok(live.children.some(node => node.type === 'code' && node.value === markerA), 'fenced markers remain code during streaming')
  assert.ok(live.children.some(node => node.type === 'paragraph' && node.children[0]?.value === markerA), 'escaped markers remain text')

  const sessions = join(temp, 'sessions')
  const manager = SessionManager.create(temp, sessions)
  const started = manager.appendMessage({ role: 'user', content: [{ type: 'text', text: 'Show a view' }], timestamp: 1 })
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: {} }
  const call = { role: 'assistant', content: [{ type: 'toolCall', id: 'viz-call', name: 'visualize', arguments: source }],
    timestamp: 2, api: 'openai-completions', provider: 'fixture', model: 'fixture', usage, stopReason: 'toolUse' }
  manager.appendMessage(call)
  let allowed = false
  const tool = createVisualizationTool({ canStart: () => allowed, branch: () => manager.getBranch() })
  assert.equal(tool.exposure, 'model-only')
  await assert.rejects(() => tool.execute('viz-call', source), /ordinary interactive turn/)
  allowed = true
  await assert.rejects(() => tool.execute('viz-call', source, AbortSignal.abort()), { name: 'AbortError' })
  const output = await tool.execute('viz-call', source)
  const pending = { role: 'toolResult', toolName: 'visualize', toolCallId: 'viz-call', ...output, isError: false, timestamp: 3 }
  assert.equal(projectVisualization(pending).visualization, undefined, 'uncommitted receipts have no render reference')
  const id = manager.appendMessage(pending)
  const rendered = projectVisualization(pending, id)
  assert.equal(rendered.details, undefined)
  assert.equal(rendered.visualization.entryId, id)
  assert.deepEqual(projectVisualization(call).content[0].arguments, { title: source.title })
  assert.deepEqual(call.content[0].arguments, source, 'model-visible tool calls stay unchanged')
  assert.equal(projectVisualization({ ...pending, isError: true }, id).visualization, undefined)
  const location = { entryId: id, id: rendered.visualization.id }
  assert.deepEqual(readVisualization(manager.getBranch(), location), document)
  assert.equal(readVisualization(manager.getBranch(), { ...location, id: 'wrong' }), undefined)
  const second = await tool.execute('second-viz', source)
  manager.appendMessage({ ...pending, ...second, toolCallId: 'second-viz', timestamp: 4 })
  await assert.rejects(() => tool.execute('extra-viz', source), /two interactive visualizations/)
  const answer = manager.appendMessage({ ...call, stopReason: 'stop', content: [{ type: 'text', text: 'View ready' }], timestamp: 5 })
  const next = manager.appendMessage({ role: 'user', content: [{ type: 'text', text: 'Next question' }], timestamp: 6 })
  manager.appendCompaction('Earlier thread', next, 100)
  const reopened = SessionManager.open(manager.getSessionFile())
  assert.deepEqual(readVisualization(reopened.getBranch(), location), document, 'compaction and cold open preserve the full branch receipt')
  assert.match(await readFile(reopened.getSessionFile(), 'utf8'), /pithVisualization/)
  reopened.branch(started)
  assert.equal(readVisualization(reopened.getBranch(), location), undefined, 'rewinding before the result revokes the receipt')
  assert.ok(reopened.getEntries().some(entry => entry.id === id), 'the successful receipt is still in the abandoned branch')
  reopened.branch(answer)
  assert.deepEqual(readVisualization(reopened.getBranch(), location), document, 'reselecting the branch restores the receipt')
  const forkPath = reopened.createBranchedSession(answer)
  assert.ok(forkPath)
  assert.deepEqual(readVisualization(SessionManager.open(forkPath).getBranch(), location), document)
  // The documented limit counts the document, not the receipt's padded empty
  // `state`/`derived`/`data`: a submission that fits has to be readable again.
  const padded = pad => `<pith-grid label="Window" rows="3" columns="3" window-rows="3" window-columns="3"></pith-grid><p>${'A'.repeat(pad)}</p>`
  const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8')
  const boundaryBase = { version: 1, title: 'Boundary', summary: 'The largest document the tool accepts.', html: padded(0) }
  const boundary = { ...boundaryBase, html: padded(VISUALIZATION_MAX_BYTES - bytes(boundaryBase)) }
  assert.equal(bytes(boundary), VISUALIZATION_MAX_BYTES, 'the boundary fixture sits exactly on the 24 KiB limit')
  assert.deepEqual(['state', 'derived', 'data'].filter(key => key in boundary), [], 'the boundary fixture omits the optional collections')
  assert.throws(() => parseVisualization({ ...boundaryBase, html: padded(VISUALIZATION_MAX_BYTES - bytes(boundaryBase) + 1) }), /24 KiB/)
  const explicitEmpty = { ...boundary, state: {}, derived: {}, data: {} }
  assert.ok(bytes(explicitEmpty) > VISUALIZATION_MAX_BYTES, 'the explicitly padded document is larger than the limit')
  assert.doesNotThrow(() => parseVisualization(explicitEmpty), 'empty collections never count against the document limit')
  const boundarySession = SessionManager.create(join(temp, 'boundary'), join(temp, 'boundary', 'sessions'))
  boundarySession.appendMessage({ role: 'user', content: [{ type: 'text', text: 'Largest view' }], timestamp: 1 })
  const boundaryTool = createVisualizationTool({ canStart: () => true, branch: () => boundarySession.getBranch() })
  const boundaryReceipt = await boundaryTool.execute('boundary-viz', boundary)
  const boundaryEntry = boundarySession.appendMessage({ role: 'toolResult', toolName: 'visualize', toolCallId: 'boundary-viz', ...boundaryReceipt, isError: false, timestamp: 2 })
  const boundaryStored = boundaryReceipt.details.pithVisualization
  assert.deepEqual(boundaryStored.source.state, {}, 'the receipt stores the empty collections the input omitted')
  assert.ok(bytes(boundaryStored.source) > VISUALIZATION_MAX_BYTES, 'the padded receipt is larger than the submitted document')
  assert.deepEqual(readVisualization(boundarySession.getBranch(), { entryId: boundaryEntry, id: boundaryStored.id }),
    parseVisualization(boundary).document, 'the boundary document is readable from its own receipt')

  console.log('PASS: shipped visualization contracts and examples, shipped skill installation, 24 KiB submit/read boundary, bounded fragments, model-only admission, branch receipts, compaction and fork')
} finally {
  await rm(temp, { recursive: true, force: true })
}
