/** Real Pi SDK -> app tools -> QuickJS -> persisted result contract. Offline. */
import assert from 'node:assert/strict'
import { open, readFile, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Type } from 'typebox'
import { Check } from 'typebox/value'
import { createCodemodeExtension } from '@earendil-works/pi-coding-agent'
import { createBrowserTools } from '../src/main/browser/tools.ts'
import { RefNotInSnapshotError } from '../src/main/browser/service.ts'
import { createAppCodemodeExtension } from '../src/main/pi/codemode-guidance.ts'
import { createPlanFixture } from './lib/plan-fixture.mjs'

const { loadPhoton } = await import(new URL('./utils/photon.js', import.meta.resolve('@earendil-works/pi-coding-agent')))
const photon = await loadPhoton()
assert(photon)
const pixels = new photon.PhotonImage(new Uint8Array([255, 0, 0, 255]), 1, 1)
const jpeg = Buffer.from(pixels.get_bytes_jpeg(80)).toString('base64')
pixels.free()
const browserTools = createBrowserTools({ ownerId: 'fixture', service: {
  agentScreenshot: async () => ({ pageId: 'fixture-page', jpegBase64: jpeg, annotated: false }),
  agentClickRef: async () => { throw new RefNotInSnapshotError('e999') }
} })
for (const name of ['browser_screenshot', 'browser_navigate', 'browser_click']) {
  const tool = browserTools.find(t => t.name === name)
  const result = await tool.execute('direct', name === 'browser_navigate' ? { url: 'file:///tmp/no' } : name === 'browser_click' ? { ref: 'e999' } : {})
  assert(Check(tool.outputSchema, result.structuredContent), `${name} must match its advertised result schema`)
  assert.equal(result.isError, name !== 'browser_screenshot')
}

let probeCalls = 0
let prepareCalls = 0
const probe = {
  name: 'fixture_contract_probe',
  description: 'Inspect the orchid fixture contract.',
  parameters: Type.Object({ kind: Type.Literal('probe') }),
  prepareLoadout: () => { prepareCalls++ },
  outputSchema: Type.Object({
    contractToken: Type.Literal('orchid_contract_preserved'),
    ...Object.fromEntries(Array.from({ length: 300 }, (_, i) => [
      `optionalField${i}`, Type.Optional(Type.String({ description: 'An optional fixture output field.' }))
    ]))
  }),
  execute: async () => {
    probeCalls++
    return { content: [{ type: 'text', text: 'Probe completed' }], structuredContent: { contractToken: 'orchid_contract_preserved' } }
  }
}
const requestTools = request => {
  const tools = new Map()
  for (const message of request.messages) {
    if (message.role !== 'system') continue
    for (const tool of message.toolsRemoved ?? []) tools.delete(tool.name)
    for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool)
  }
  return tools
}

function assertEscalationFields(request, declared) {
  const tools = requestTools(request)
  for (const name of ['edit', 'write', 'bash', 'debug']) {
    const properties = tools.get(name).parameters.properties
    for (const field of ['sandbox_permissions', 'justification']) {
      assert.equal(Object.hasOwn(properties, field), declared, `${name} declaration for ${field}`)
    }
  }
}

async function runTool(fixture, name, args) {
  const next = fixture.requests.length + 1, id = `contract-${next}`
  fixture.setRespond(i => i === next ? [{ type: 'toolCall', id, name, arguments: args }]
    : [{ type: 'text', text: 'Done' }])
  await fixture.session.prompt('Run the offline contract check')
  const result = fixture.session.messages.findLast(m => m.role === 'toolResult' && m.toolCallId === id)
  assert(result && !result.isError, JSON.stringify(result?.content))
  return result
}

// The app keeps the SDK's mode selection, including hidden direct declarations.
let compactDefinition
createAppCodemodeExtension(() => false)({
  on() {},
  registerTool: definition => { compactDefinition = definition },
  getSettings: () => ({ codemode: { mode: 'only', inlineBudget: 100000 } }),
  getAllTools: () => [probe]
})
const onlyLoadout = compactDefinition.prepareLoadout({
  declared: [probe, compactDefinition], callable: [probe], registered: [probe, compactDefinition],
  getExposure: name => name === 'codemode' ? 'model-only' : 'direct',
  getNamespace: () => undefined, getPromptGuidelines: () => []
})
assert.deepEqual(onlyLoadout.hiddenDeclarations, [probe.name], 'codemode-only still hides direct declarations')
assert.deepEqual(Object.keys(onlyLoadout.descriptions), ['codemode'], 'only codemode presentation is replaced')
let sdkDefinition
createCodemodeExtension()({
  on() {},
  registerTool: definition => { sdkDefinition = definition },
  getSettings: () => ({}), getAllTools: () => []
})
assert(onlyLoadout.descriptions.codemode.includes(sdkDefinition.description.slice(sdkDefinition.description.indexOf('\n'))),
  'the app retains the native runtime guidance and model API reference')

const onlyFixture = await createPlanFixture({
  sdkSettings: { defaultTools: ['+codemode'], codemode: { mode: 'only' } }
})
try {
  const { app, session, managed, project, requests } = onlyFixture
  await managed.lifecyclePromise
  const filename = 'plan-read.txt', contents = 'The Plan reader found this fixture.'
  await writeFile(join(project, filename), contents)
  const assertOnlyDeclarations = () => {
    const tools = requestTools(requests.at(-1))
    const codemode = tools.get('codemode')
    assert(codemode)
    assert.deepEqual(codemode.parameters.required, ['description', 'code'])
    assert.equal(codemode.parameters.properties.description.type, 'string')
    assert.notEqual(codemode.constrainedSampling?.type, 'grammar', 'both arguments must reach models with raw grammar support')
    assert(!tools.has('read'), 'Normal mode should hide the direct read declaration')
  }
  const checkPlanRead = async fixture => {
    const first = requests.length
    const result = await runTool(fixture, 'read', { path: filename })
    assert(result.content.some(block => block.type === 'text' && block.text.includes(contents)))
    for (const request of requests.slice(first)) {
      const tools = requestTools(request)
      for (const name of ['read', 'grep', 'find', 'ls', 'submit_plan']) {
        assert(tools.has(name), `Plan must declare ${name} with codemode.mode=only`)
      }
      for (const name of ['codemode', 'edit', 'write']) {
        assert(!tools.has(name), `Plan must exclude ${name} with codemode.mode=only`)
      }
      const prompt = request.messages.find(message => message.role === 'system')?.content ?? ''
      assert.match(prompt, /^- read:/m, 'Plan prompt advertises the direct reader')
      assert.doesNotMatch(prompt, /^- (codemode|edit|write):/m, 'Plan prompt omits unavailable tools')
    }
  }
  const reopen = async fixture => {
    await app.disposeManaged(fixture.managed)
    await app.openSession(managed.path)
    const restored = app.activeSession
    assert(restored && restored.path === managed.path && restored !== fixture.managed)
    await restored.lifecyclePromise
    return { ...fixture, managed: restored, session: restored.session }
  }
  const setMode = async mode => assert((await app.setSessionMode({ sessionPath: managed.path, mode })).ok)
  await session.prompt('Check the Normal tool declarations')
  assertOnlyDeclarations()
  await setMode('plan')
  await checkPlanRead(onlyFixture)
  await app.reloadSession(managed.path)
  await checkPlanRead(onlyFixture)
  const reopened = await reopen(onlyFixture)
  await checkPlanRead(reopened)
  await setMode('normal')
  const result = await runTool(reopened, 'codemode', {
    description: 'Read the fixture file',
    code: `text((await tools.read({path:${JSON.stringify(filename)}})).data.text);`
  })
  assert(result.content.some(block => block.type === 'text' && block.text.includes(contents)))
  assertOnlyDeclarations()

  const invalidDescriptions = [{}, { description: ' \t' }, { description: 42 }]
  const next = requests.length + 1
  reopened.setRespond(i => i === next ? invalidDescriptions.map((args, index) => ({
    type: 'toolCall', id: `invalid-codemode-${index}`, name: 'codemode', arguments: { ...args, code: 'text("unexpected")' }
  })) : [{ type: 'text', text: 'Done' }])
  await reopened.session.prompt('Reject scripts without a description')
  const rejected = reopened.session.messages.filter(message => message.role === 'toolResult' && message.toolCallId.startsWith('invalid-codemode-'))
  assert.equal(rejected.length, invalidDescriptions.length)
  for (const result of rejected) {
    assert(result.isError)
    assert.match(result.content[0].text, /description/)
  }

  const runtime = reopened.managed.resourceLoader.getExtensions().runtime
  runtime.setActiveTools(runtime.getActiveTools().filter(name => name !== 'codemode'))
  await reopened.session.prompt('Record the explicit Normal tool selection')
  assert(!requestTools(requests.at(-1)).has('codemode'))
  await setMode('plan')
  await checkPlanRead(reopened)
  const optedOut = await reopen(reopened)
  await setMode('normal')
  await optedOut.session.prompt('Check that the recorded opt-out is restored')
  assert(!requestTools(requests.at(-1)).has('codemode'))
  console.log('PASS codemode-only preserves direct Plan tools across reload and reopen and restores Normal selection')
} finally { await onlyFixture.close() }

let fixture
try {
  fixture = await createPlanFixture({ extensionFactories: [api => {
    for (const tool of browserTools) api.registerTool({ ...tool, name: `fixture_${tool.name}` })
    api.registerTool(probe)
  }] })
  await fixture.managed.lifecyclePromise
  fixture.app.setBashMaxWaitMs(1000)
  await fixture.app.setDebugEnabled(true)
  const sessionPath = fixture.managed.path
  const editPath = join(fixture.project, 'permission-edit.txt')
  const writePath = join(fixture.project, 'permission-write.txt')
  await writeFile(editPath, 'before')
  const editArgs = { path: editPath, edits: [{ oldText: 'before', newText: 'after' }], sandbox_permissions: 'null', justification: null }
  const permissionCalls = [
    { name: 'edit', arguments: editArgs },
    { name: 'write', arguments: { path: writePath, content: 'written', sandbox_permissions: 'workspace-write', justification: null } },
    { name: 'bash', arguments: { command: 'printf full-access', sandbox_permissions: {}, justification: [] } },
    { name: 'debug', arguments: { request: { action: 'sessions' }, sandbox_permissions: true, justification: 42 } }
  ].map(call => ({ ...call, type: 'toolCall', id: `full-access-${call.name}` }))
  fixture.app.setAllowMidRunChanges(true)
  const first = fixture.requests.length + 1
  fixture.setRespond(i => {
    if (i !== first) return [{ type: 'text', text: 'Done' }]
    fixture.app.setSessionSandboxMode(sessionPath, 'danger-full-access')
    return permissionCalls
  })
  await fixture.session.prompt('Exercise tool calls across the permission switch.')
  assertEscalationFields(fixture.requests[first - 1], true)
  assertEscalationFields(fixture.requests.at(-1), false)
  for (const call of permissionCalls) {
    const result = fixture.session.messages.find(message => message.role === 'toolResult' && message.toolCallId === call.id)
    assert(result && !result.isError, `${call.name}: ${JSON.stringify(result?.content)}`)
  }
  assert.equal(await readFile(editPath, 'utf8'), 'after')
  assert.equal(await readFile(writePath, 'utf8'), 'written')
  assert(!fixture.events.some(event => event.type === 'sandbox_escalation' && event.requests.length > 0))

  fixture.app.setAllowMidRunChanges(false)
  fixture.app.setSessionSandboxMode(sessionPath, 'read-only')
  const confined = fixture.requests.length + 1
  fixture.setRespond(i => i === confined
    ? [{ type: 'toolCall', name: 'edit', id: 'confined-edit', arguments: { ...editArgs, edits: [{ oldText: 'after', newText: 'denied' }] } }]
    : [{ type: 'text', text: 'Done' }])
  await fixture.session.prompt('Check validation in read-only mode.')
  assertEscalationFields(fixture.requests.at(-1), true)
  const refused = fixture.session.messages.find(message => message.role === 'toolResult' && message.toolCallId === 'confined-edit')
  assert(refused?.isError)
  assert.match(refused.content[0].text, /sandbox_permissions/)
  assert.equal(await readFile(editPath, 'utf8'), 'after')

  fixture.app.setSessionSandboxMode(sessionPath, 'danger-full-access')
  fixture.session.setActiveToolsByName([...fixture.session.getActiveToolNames(), 'codemode', probe.name, ...browserTools.map(t => `fixture_${t.name}`)])
  assert(fixture.session.getActiveToolNames().includes('codemode'), 'the isolated fixture explicitly activates its real SDK codemode extension')
  const beforeAssignment = prepareCalls
  const currentTools = fixture.session.agent.state.tools
  fixture.session.agent.state.tools = currentTools
  assert.equal(prepareCalls, beforeAssignment, 'filtering an SDK state assignment never reruns prepareLoadout hooks')
  assert.notEqual(fixture.session.agent.state.tools, currentTools, 'the public tools accessor still copies its assigned array')
  const run = code => runTool(fixture, 'codemode', { description: 'Check the codemode result contract', code })
  const printLarge = "text('START'+'x'.repeat(14000)+'END')"
  const clipped = await run(printLarge)
  const path = clipped.details.fullOutputPath
  assert(path)
  try {
    assert.match(clipped.content.at(-1).text, /START[\s\S]*END/)
    assert(clipped.content.at(-1).text.length < 6600)
    assert(clipped.content.at(-1).text.includes(path))
    assert.equal(await readFile(path, 'utf8'), 'START' + 'x'.repeat(14000) + 'END')
    assert.equal(fixture.session.messages.findLast(m => m.role === 'assistant' && m.content.some(b => b.type === 'toolCall'))
      .content.find(b => b.type === 'toolCall').arguments.code, printLarge, 'stored code is unchanged')
  } finally { await unlink(path) }
  const expanded = await run('// @options: {"max_output_tokens": 5000}\n' + printLarge)
  assert.equal(expanded.content.at(-1).text.length, 14008)
  assert(!expanded.details.fullOutputPath)
  await writeFile(join(fixture.project, 'rows.txt'), Array.from({ length: 180 }, (_, i) =>
    JSON.stringify({ id: i, passed: i !== 126, note: 'synthetic row' })).join('\n'))
  const filtered = await run(`
    const r = await tools.read({path:'rows.txt'})
    if (!r.ok || !r.data.eof) throw new Error('incomplete input')
    text(r.data.text.trim().split('\\n').map(JSON.parse).filter(row=>!row.passed).map(row=>row.id))
  `)
  assert.deepEqual(JSON.parse(filtered.content.at(-1).text), [126])
  const nested = await run(`
text(await describeTool('write'));
await tools.write({path:'permission-nested.txt',content:'nested',sandbox_permissions:'null',justification:[]});
`)
  assert.doesNotMatch(nested.content[0].text, /sandbox_permissions|justification/)
  assert.equal(await readFile(join(fixture.project, 'permission-nested.txt'), 'utf8'), 'nested')

  const discovered = await run(`
const matches = await searchTools('orchid fixture contract', {limit:2});
if (!matches.some(t => t.name === 'fixture_contract_probe')) throw new Error('discovery failed');
const declaration = await describeTool('fixture_contract_probe');
if (typeof declaration !== 'string') throw new Error('missing full declaration');
text(declaration.split('\\n').filter(line => line.includes('optionalField299')));
const result = await tools.fixture_contract_probe({kind:'probe'});
text(result.contractToken);
if (!('fixture_contract_probe' in tools) || 'absent_fixture' in tools) throw new Error('presence checks failed');
try { tools.fixture_contract_prob; throw new Error('missing tool access did not throw'); }
catch (e) { if (!e.message.includes('fixture_contract_probe')) throw e; }
try { models.getAvailableOfTyp; throw new Error('missing model helper access did not throw'); }
catch (e) { if (!e.message.includes('getAvailableOfType')) throw e; }
const invalid = await Promise.allSettled([tools.fixture_contract_probe({kind:'invalid'})]);
if (invalid[0].status !== 'rejected') throw new Error('schema validation lost');
`)
  const discoveryText = discovered.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
  assert.match(discoveryText, /optionalField299/)
  assert.match(discoveryText, /orchid_contract_preserved/)
  assert.equal(probeCalls, 1, 'invalid input is rejected before execution')
  const declared = requestTools(fixture.requests.at(-1))
  assert.equal(declared.get(probe.name)?.description, probe.description, 'the provider receives the original description without generated return types')
  assert.deepEqual(declared.get(probe.name)?.parameters, JSON.parse(JSON.stringify(probe.parameters)), 'the provider retains the complete input schema')
  assert(!declared.get('codemode').description.includes('optionalField299'), 'the large nested contract enters context only through discovery')

  await fixture.app.reloadSession(fixture.managed.path)
  fixture.session.setActiveToolsByName([...fixture.session.getActiveToolNames(), 'codemode', probe.name, ...browserTools.map(t => `fixture_${t.name}`)])
  await run(`if(!(await describeTool('fixture_contract_probe')).includes('optionalField299')) throw new Error('truncated schema'); text((await tools.fixture_contract_probe({kind:'probe'})).contractToken);`)
  assert.equal(probeCalls, 2, 'discovery and execution survive a resource reload')
  assert.equal(requestTools(fixture.requests.at(-1)).get(probe.name)?.description, probe.description)

  const result = await run(`
const shot = await tools.fixture_browser_screenshot({});
if (!shot.ok || shot.content[0].type !== 'image') throw new Error('image projection lost');
image(shot.content[0]);
const outcomes = await Promise.allSettled([
  tools.fixture_browser_navigate({url:'file:///tmp/no'}),
  tools.fixture_browser_click({ref:'e999'})
]);
text(outcomes.map(o => ({status:o.status, ok:o.value?.ok, code:o.value?.error?.code})));
`)
  assert.equal(result.content.filter(b => b.type === 'image').length, 1)
  assert.equal(result.content.find(b => b.type === 'image').data, jpeg)
  assert.equal(result.details.calls.filter(c => c.status === 'error').length, 2, 'business failures must be recorded as failed nested calls')
  assert.match(JSON.stringify(result.content.filter(b => b.type === 'text')), /NAVIGATION_BLOCKED/)
  assert.match(JSON.stringify(result.content.filter(b => b.type === 'text')), /REF_NOT_IN_SNAPSHOT/)

  const lines = Array.from({ length: 2301 }, (_, i) => `${i}:中文😀${'x'.repeat(30)}`).join('\n')
  const long = '中文😀'.repeat(12000)
  await writeFile(join(fixture.project, 'lines.txt'), lines)
  await writeFile(join(fixture.project, 'long.txt'), long)
  await writeFile(join(fixture.project, 'empty.txt'), '')
  await writeFile(join(fixture.project, 'short.txt'), 'x\n'.repeat(2200))
  await writeFile(join(fixture.project, 'pixel.jpg'), Buffer.from(jpeg, 'base64'))
  const bigPath = join(fixture.project, 'sparse.txt')
  const large = await open(bigPath, 'w+')
  const prefix = Buffer.from('中文\r\n')
  const size = 32 * 1024 * 1024
  await large.write(prefix)
  await large.write(Buffer.from('\n尾\n'), 0, 5, size)
  const inode = (await large.stat()).ino
  const handle = Object.getPrototypeOf(large)
  const readWhole = handle.readFile
  await large.close()
  handle.readFile = async function (...args) {
    assert.notEqual((await this.stat()).ino, inode, 'text pagination must never buffer the whole file')
    return readWhole.apply(this, args)
  }
  try {
    await run(`
const first=(await tools.read({path:'sparse.txt',offset:1,limit:1})).data;
if(first.text!=='中文\\r' || first.totalLines!==4 || first.totalBytes!==${size + 5})throw new Error('streamed CRLF or line count');
const huge=(await tools.read({path:'sparse.txt',offset:2,limit:1,version:first.version})).data;
if(huge.mode!=='bytes'||huge.byteOffset!==${prefix.length}||huge.nextByteOffset!==${prefix.length+51200}||huge.text.length!==51200)throw new Error('oversized second line cursor');
const tail=(await tools.read({path:'sparse.txt',offset:3,version:first.version})).data;
if(tail.text!=='尾\\n'||!tail.eof||tail.nextOffset!==null)throw new Error('streamed trailing newline');
text('bounded');
`)
  } finally { handle.readFile = readWhole }
  const failureBoundaries = await run(`
const results=await Promise.allSettled([
  tools.read({path:'missing-file.txt'}),
  tools.read({path:'empty.txt',limit:0})
]);
if(results[0].status!=='fulfilled' || results[0].value.error?.code!=='TOOL_FAILED' || results[0].value.ok!==false)throw new Error('filesystem error must be structured');
if(results[1].status!=='rejected')throw new Error('SDK schema validation must reject before the handler');
text('Both failure boundaries were handled');
`)
  assert.equal(failureBoundaries.details.calls.filter(c => c.status === 'error').length, 2)
  await run(`
async function checked(p) { const r = await p; if (r?.isError || r?.ok === false) throw new Error(r.error?.message || 'Tool failed'); return r; }
let offset=1, version, pages=[], eof=false;
while (!eof) { const r=await checked(tools.read({path:'lines.txt',offset,limit:333,version})); const d=r.data; pages.push(d.text); version=d.version; eof=d.eof; offset=d.nextOffset; if(pages.length>20)throw new Error('no progress'); }
if(pages.join('\\n') !== ${JSON.stringify(lines)}) throw new Error('line page loss');
let r=await checked(tools.read({path:'long.txt'})), textValue=r.data.text, count=1;
while (!r.data.eof) { r=await checked(tools.read({path:'long.txt',byteOffset:r.data.nextByteOffset,version:r.data.version,maxBytes:4097})); textValue+=r.data.text; if(++count>100)throw new Error('no progress'); }
if(textValue !== ${JSON.stringify(long)}) throw new Error('byte page loss');
if(!(await checked(tools.read({path:'empty.txt'}))).data.eof) throw new Error('empty EOF');
const emptyBytes=(await checked(tools.read({path:'empty.txt',byteOffset:0}))).data;
if(!emptyBytes.eof||emptyBytes.totalBytes!==0||emptyBytes.text!=='')throw new Error('empty byte page');
const capped=(await checked(tools.read({path:'short.txt'}))).data;
if(capped.eof||capped.nextOffset!==241)throw new Error('implicit line cap');
const explicit=(await checked(tools.read({path:'short.txt',limit:2200}))).data;
if(explicit.eof||explicit.nextOffset!==2001)throw new Error('explicit line cap');
const byteCapped=(await checked(tools.read({path:'lines.txt'}))).data;
if(byteCapped.eof||byteCapped.nextOffset>=2001)throw new Error('byte cap');
const imageResult=await checked(tools.read({path:'pixel.jpg'}));
if(!imageResult.content.some(b=>b.type==='image'))throw new Error('read image lost');
store('version',version); text({pages:pages.length,bytePages:count});
`)
  await writeFile(join(fixture.project, 'lines.txt'), 'changed')
  await run(`const r=await tools.read({path:'lines.txt',offset:2,version:load('version')}); if(r.ok || r.error.code!=='FILE_CHANGED')throw new Error('missed mutation'); text(r.error.code)`)
  const removedPath = join(fixture.project, 'removed.txt')
  await writeFile(removedPath, 'first\nsecond')
  await run(`const page=await tools.read({path:'removed.txt',limit:1}); store('removedVersion',page.data.version)`)
  await unlink(removedPath)
  await run(`const r=await tools.read({path:'removed.txt',byteOffset:0,version:load('removedVersion')}); if(r.ok || r.error.code!=='FILE_CHANGED')throw new Error('missed deletion'); text(r.error.code)`)
  if (process.platform === 'linux') {
    const procVersion = await readFile('/proc/version', 'utf8')
    await run(`
const first=(await tools.read({path:'/proc/version'})).data;
const page=(await tools.read({path:'/proc/version',byteOffset:4,maxBytes:8})).data;
if(first.text!==${JSON.stringify(procVersion)} || first.totalBytes!==${Buffer.byteLength(procVersion)} || page.text!==${JSON.stringify(procVersion.slice(4,12))})throw new Error('size-zero regular file');
text('procfs');
`)
  }
  await run(`
const failure=await tools.bash({command:'printf broken; exit 7'});
if(failure.ok || failure.error.code!=='COMMAND_FAILED' || failure.data.task.exitCode!==7)throw new Error('failed command lost');
const launch=await tools.bash({command:'seq 1 200000'});
if(!launch.ok || launch.data.task.status!=='succeeded' || !launch.data.truncated)throw new Error('large command status');
let cursor=0, output='', page;
do {page=await tools.bash_task({action:'log',taskId:launch.data.task.id,byteOffset:cursor,maxBytes:65536}); if(!page.ok)throw new Error('log error'); output+=page.data.output; cursor=page.data.nextByteOffset;} while(page.data.hasMore);
if(!page.data.eof || page.data.truncated || !output.startsWith('1\\n') || !output.endsWith('200000\\n'))throw new Error('persisted log gap');
text({exit:failure.data.task.exitCode,logBytes:cursor});
`)
  fixture.debugAdapterSpec(fixture.project,'lldb-dap').detect = async () => ({command:process.execPath,args:[resolve('scripts/debug-fixtures/protocol-adapter.mjs'),'identity']})
  await run(`
async function checked(p){const r=await p;if(r.isError||r.ok===false)throw new Error(r.error?.message||'Tool failed');return r.data;}
const started=await checked(tools.debug({request:{action:'start',adapter:'lldb-dap',program:'lines.txt'},sandbox_permissions:'null',justification:[]}));
const session=started.session;
const ref={debugId:session.id,stopId:session.stopId};
const stack=await checked(tools.debug({...ref,request:{action:'stack'}}));
if(!Array.isArray(stack.frames)||stack.frames.length===0)throw new Error('stack schema');
const registers=await checked(tools.debug({...ref,request:{action:'registers',frameId:stack.frames[0].id}}));
if(!Array.isArray(registers.scopes))throw new Error('register scopes schema');
const waited=await checked(tools.debug({debugId:session.id,request:{action:'wait',waitMs:0}}));
if(!waited.settled || waited.timedOut)throw new Error('passive wait');
const idle=await checked(tools.debug({debugId:session.id,request:{action:'wait',until:'changed',afterRevision:waited.revision,waitMs:0}}));
if(!idle.settled || !idle.timedOut || idle.changed)throw new Error('settled and timedOut are independent');
const invalid=await Promise.allSettled([tools.debug({...ref,request:{action:'control',control:'continue',waitMs:0}})]);
if(invalid[0].status!=='rejected')throw new Error('control must reject waitMs=0');
const unchanged=await checked(tools.debug({debugId:session.id,request:{action:'wait',waitMs:0}}));
if(unchanged.session.status!=='stopped' || unchanged.session.stopId!==session.stopId || unchanged.revision!==idle.revision)throw new Error('invalid control changed the target');
const stopped=await checked(tools.debug({debugId:session.id,request:{action:'stop'}}));
if(stopped.session.status!=='terminated')throw new Error('stop schema');
const history=await checked(tools.debug({request:{action:'sessions'}}));
if(!history.sessions.some(s=>s.id===session.id && s.status==='terminated'))throw new Error('ended target console history disappeared');
if(history.sessions.some(s=>['starting','running','stopped'].includes(s.status)))throw new Error('test target remained live');
const terminal=await checked(tools.debug({debugId:session.id,request:{action:'wait',until:'changed',afterRevision:stopped.session.revision,waitMs:0}}));
if(!terminal.settled || terminal.timedOut || terminal.changed)throw new Error('terminal target must return immediately even at the same revision');
const ended=await tools.debug({...ref,request:{action:'stack'}});
if(ended.error?.code!=='DEBUG_SESSION_ENDED')throw new Error('ended diagnosis');
text({debug:true,frames:stack.frames.length});
`)
  // Pi's real QuickJS models API, with only the provider request replaced.
  await run(`
const classifiers = await models.getModelsOfType('classifier');
if (!classifiers.some(m => m.provider === 'cloudflare-workers-ai' && m.id === '@cf/cloudflare/clef')) throw new Error('unrelated classifier lost');
if (classifiers.some(m => m.id.includes('jev'))) throw new Error('retired classifier is listed');
if (await models.getModelOfType('classifier', 'typesafe', 'jev-latest') ||
    await models.getModelOfType('classifier', 'cloudflare-workers-ai', 'typesafe/jev') ||
    await models.getModelOfType('chat', 'openrouter', 'typesafe/jev-router')) throw new Error('retired model resolved');
text('catalog checked');
`)
  const registry = await fixture.app.runtime()
  const imageModel = { type: 'image', id: 'offline-image', name: 'Offline image', provider: 'fixture-image',
    api: 'fixture-images', baseUrl: 'http://127.0.0.1:1', headers: { authorization: 'fixture-private' } }
  const usage = { input: 17, output: 3, cacheRead: 0, cacheWrite: 0, totalTokens: 20,
    cost: { input: 0.02, output: 0.1, cacheRead: 0, cacheWrite: 0, total: 0.12 } }
  registry.getModelsOfType = type => type === 'image' ? [imageModel] : []
  registry.getAvailableOfType = async type => type === 'image' ? [imageModel] : []
  registry.getModelOfType = (type, provider, id) => type === 'image' && provider === imageModel.provider && id === imageModel.id ? imageModel : undefined
  let generated = 0
  registry.generateImages = async (model, context, options) => {
    assert.equal(model, imageModel, 'script-supplied model URLs and credentials never replace the registry model')
    assert(options.signal instanceof AbortSignal)
    if (context.input[0].text === 'offline pixel') {
      assert.equal(options.aspectRatio, '4:3')
      assert.equal(options.size, '2K')
    }
    generated++
    return { api: imageModel.api, provider: model.provider, model: model.id, timestamp: Date.now(),
      output: context.input[0].text === 'fail' ? [] : [{ type: 'image', data: jpeg, mimeType: 'image/jpeg' }],
      stopReason: context.input[0].text === 'fail' ? 'error' : 'stop',
      ...(context.input[0].text === 'fail' ? { errorMessage: 'Fixture image generation failed' } : { usage }) }
  }
  const beforeImage = fixture.session.getSessionStats()
  const generatedResult = await run(`
const available = await models.getAvailableOfType('image');
if (available.length !== 1 || 'headers' in available[0]) throw new Error('image model catalog leaked credentials');
const invalid = await Promise.allSettled([models.generateImages(available[0], {prompt:'invalid'})]);
if (invalid[0].status !== 'rejected') throw new Error('invalid image context passed validation');
const result = await models.generateImages({...available[0], baseUrl:'https://untrusted.example', headers:{authorization:'untrusted'}}, {input:[{type:'text',text:'offline pixel'}]}, {aspectRatio:'4:3', size:'2K'});
if (result.stopReason !== 'stop') throw new Error(result.errorMessage);
for (const block of result.output) if (block.type === 'image') image(block);
const failed = await models.generateImages(available[0], {input:[{type:'text',text:'fail'}]});
if (failed.stopReason !== 'error') throw new Error('image failure lost');
text(failed.errorMessage);
`)
  assert.equal(generated, 2, 'invalid contexts never reach the image provider')
  assert.equal(generatedResult.content.find(block => block.type === 'image')?.data, jpeg, 'generated pixels persist byte-for-byte')
  assert.deepEqual(generatedResult.usage, usage)
  const calls = generatedResult.details.calls.filter(call => call.name === 'models.generateImages')
  assert.deepEqual(calls.map(call => call.status), ['ok', 'error'])
  assert.equal(calls[0].cost, usage.cost.total)
  assert(calls.every(call => !JSON.stringify(call).includes(jpeg) && !JSON.stringify(call).includes('offline pixel')), 'nested model rows retain no prompts or pixels')
  assert.equal(fixture.session.getSessionStats().cost - beforeImage.cost, usage.cost.total, 'SDK image billing is counted once')
  assert.equal((await fixture.app.contextDetail()).cost, fixture.session.getSessionStats().cost, 'app context billing includes image usage without adding nested costs again')
  const generatedEntry = fixture.session.sessionManager.getBranch().find(entry => entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolCallId === generatedResult.toolCallId)
  assert(generatedEntry, 'the generated result is committed to the selected SDK branch')
  console.log('PASS codemode contracts: compact discovery, validation/reload/mode-only, SDK model images/billing, browser images/errors, exact paging, durable logs and debug lifecycle')
} finally { await fixture?.close() }
