/** Offline provider contracts, filesystem races and real SDK image receipts. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile, readFile, readdir, symlink, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { deflateSync } from 'node:zlib'
import { readdirSync } from 'node:fs'
import { createPlanFixture } from './lib/plan-fixture.mjs'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'

const repo = fileURLToPath(new URL('..', import.meta.url))
await mkdir(join(repo, '.test-results'), {recursive:true})
const root = await mkdtemp(join(repo, '.test-results/image-tool-'))
await mkdir(root, { recursive: true })
const outfile = join(root, 'modules.mjs')
await build({ stdin: { contents: `export { createImageTool } from './src/main/pi/image';
export * from './src/main/pi/image-protocol';
export { uncoveredWrites } from './src/main/rewind/coverage';
export { extractSubagentWrittenFiles } from './src/main/pi/subagents/derive';
export { extractTurnWrittenFiles } from './src/renderer/src/lib/turn-written-files';
export * from './src/main/pi/usage-stats';`, resolveDir: repo },
  bundle: true, format: 'esm', platform: 'node', outfile,
  plugins: [{ name: 'sdk', setup(builder) {
    builder.onResolve({ filter: /^@earendil-works\/pi-coding-agent$|^@resvg\/resvg-js$/ }, args => ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }))
  } }]
})
const { createImageTool, uncoveredWrites, extractSubagentWrittenFiles, extractTurnWrittenFiles, createUsageAccumulator, accumulateSessionFile, finalizeUsage } = await import(pathToFileURL(outfile))
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0) }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out
}
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6
export const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0,255,0,0,255]))), chunk('IEND', Buffer.alloc(0))])
let sequence = 0
const results = []
const args = extra => ({ action: 'generate', prompt: 'A red square', protocol: 'native', ...extra })
const success = (model, blocks) => ({ ...model, output: blocks ?? [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }], stopReason: 'stop', timestamp: Date.now() })
async function fixture(handler, options = {}) {
  const cwd = join(root, `workspace-${Date.now()}-${++sequence}`), outside = join(root, `outside-${Date.now()}-${sequence}`)
  await mkdir(cwd); await mkdir(outside)
  const id = `test/model-${sequence}`, requests = []
  const source = { type: 'image', id, name: id, api: 'openrouter-images', provider: 'openrouter', input: ['text','image'], output: ['image'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }
  const runtime = { getModelOfType: (_type, provider) => provider === 'openrouter' ? source : undefined,
    getAvailableOfType: async () => [source], generateImages: async (model, context, opts) => { requests.push({ model, context, options: opts }); return handler ? handler(model, context, opts, { cwd, outside }) : success(model) } }
  const tool = createImageTool({ cwd, runtime, canStart: () => true, getMode: () => 'workspace-write', ...options })
  return { cwd, outside, id, requests, tool, run: (extra, signal) => tool.execute('probe', args({ model: id, ...extra }), signal) }
}
async function test(name, fn) { try { const evidence = await fn(); results.push({ name, status: 'PASS', evidence }); console.log('PASS', name, evidence ?? '') } catch (e) { results.push({ name, status: 'FAIL', error: e.message }); console.log('FAIL', name, e.stack) } }

await test('native generation saves exact bytes', async () => { const f = await fixture(); const r = await f.run(); assert.deepEqual(await readFile(r.details.files[0].path), png); assert.equal(r.details.files[0].width, 1) })
await test('edit passes source image bytes', async () => { const f = await fixture(); await writeFile(join(f.cwd,'input.png'), png); await f.run({ action: 'edit', input_images: ['input.png'] }); assert.equal(f.requests[0].context.input[1].data, png.toString('base64')) })
await test('Plan and read-only reject before provider call', async () => { for (const options of [{ isPlanRestricted: () => true }, { getMode: () => 'read-only' }]) { const f = await fixture(null, options); await assert.rejects(f.run()); assert.equal(f.requests.length, 0) } })
await test('existing explicit path rejects before provider call', async () => { const f = await fixture(); await writeFile(join(f.cwd,'old.png'),'old'); await assert.rejects(f.run({ output_path: 'old.png' })); assert.equal(f.requests.length, 0) })
await test('first auto call falls back from native to chat', async () => { const f = await fixture(model => model.api === 'openrouter-images' ? { ...success(model), output: [], stopReason: 'error', errorMessage: 'Use the chat/completions endpoint for this model' } : success(model)); await f.run({ protocol: 'auto' }); assert.equal(f.requests.length, 2); assert.equal(f.requests[1].model.api,'openrouter-chat-images') })
await test('extension correction rechecks sandbox target', async () => { const f = await fixture(); const victim = join(f.outside,'victim.png'); await writeFile(victim, 'untouched'); await symlink(victim,join(f.cwd,'out.png')); let error; try { await f.run({ output_path: 'out.jpg', overwrite: true }) } catch (e) { error = e.message } assert.equal((await readFile(victim)).toString(), 'untouched', `outside-workspace bytes changed (tool error=${error})`) })
await test('explicit target rejects symlink swap during generation', async () => { let victim; const f = await fixture(async (model, _ctx, _opts, env) => { victim = join(env.outside,'victim.png'); await writeFile(victim,'untouched'); await rm(join(env.cwd,'target'), { recursive: true }); await symlink(env.outside, join(env.cwd,'target')); return success(model) }); await f.run({ output_path: 'target/victim.png' }); assert.equal((await readFile(victim)).toString(), 'untouched') })
await test('overwrite false does not clobber file created during request', async () => { const f = await fixture(async (model, _ctx, _opts, env) => { await writeFile(join(env.cwd,'out.png'),'other session output'); return success(model) }); try { await f.run({ output_path: 'out.png' }) } catch {} assert.equal((await readFile(join(f.cwd,'out.png'))).toString(), 'other session output') })
await test('fixed path rechecks live read-only policy', async () => { let mode = 'workspace-write'; const f = await fixture(model => { mode = 'read-only'; return success(model) }, { getMode: () => mode }); assert.equal((await f.run({ output_path: 'out.png' })).isError, true) })
await test('chat preserves restrictive provider routing', async () => { const f = await fixture(); await f.run({ protocol: 'chat', data_collection: 'deny', only: ['trusted'], allow_fallbacks: false }); const forwarded = JSON.stringify(await f.requests[0].options.onPayload({ model:f.id })); assert(forwarded.includes('deny') && forwarded.includes('trusted'), 'chat request options dropped data_collection, only and allow_fallbacks: ' + forwarded) })
await test('corrupt provider image is rejected before saving success', async () => { const f = await fixture(model => success(model,[{ type: 'image', data: Buffer.from('not an image').toString('base64'), mimeType: 'image/png' }])); assert.equal((await f.run()).isError, true) })
await test('dotted directory accepts multiple images', async () => { const f = await fixture(model => success(model, [1,2].map(() => ({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' })))); await mkdir(join(f.cwd,'v1.0')); const r = await f.run({ n: 2, output_path: 'v1.0/' }); assert.equal(r.details.files.length, 2) })
await test('successful image write appears in Rewind coverage', async () => { const f = await fixture(null,{ getMode: () => 'danger-full-access' }); const r = await f.run({ output_path: join(f.outside,'out.png') }); const branch = [{ type: 'message', id: 'a', message: { role: 'assistant', content: [{ type: 'toolCall', id: 'probe', name: 'image', arguments: args({ output_path: join(f.outside,'out.png') }) }] } }, { type: 'message', id: 'b', message: { role: 'toolResult', toolName: 'image', toolCallId: 'probe', isError: false, ...r } }]; const uncovered = await uncoveredWrites(branch,f.cwd,f.cwd,null,[]); assert.equal(uncovered.length,1, 'outside-workspace image write missing from skip/consent coverage') })
await test('auto remembers working protocol without retrying authorization failures', async () => {
  const f = await fixture(model => model.api === 'openrouter-images' ? { ...success(model), output: [], stopReason: 'error', errorMessage: 'Use the chat/completions endpoint' } : success(model))
  assert.equal((await f.run({ protocol: 'auto' })).details.protocol, 'chat')
  await f.run({ protocol: 'auto' }); assert.equal(f.requests.length, 3)
  const denied = await fixture(model => ({ ...success(model), output: [], stopReason: 'error', errorMessage: '401: Unauthorized' }))
  assert.equal((await denied.run({ protocol: 'auto' })).isError, true); assert.equal(denied.requests.length, 1)
})
await test('chat explicitly reports unsupported controls and fails required downgrade', async () => {
  const f = await fixture()
  const result = await f.run({ protocol:'chat', resolution:'2K', aspect_ratio:'4:3', size:'1280x960', quality:'high' })
  assert.deepEqual(result.details.ignoredParameters, ['size','quality'])
  assert.equal(f.requests[0].options.size,'2K')
  assert.equal(f.requests[0].options.aspectRatio,'4:3')
  assert.match(result.content[0].text, /Not applied/)
  const before = f.requests.length
  assert.equal((await f.run({ protocol:'chat', size:'1280x960', require_parameters:true })).isError, true)
  assert.equal(f.requests.length, before)
})
await test('cancelled and closed admission calls cannot write after the request', async () => {
  const abort = new AbortController()
  const f = await fixture(model => { abort.abort(); return success(model) })
  assert.equal((await f.run({ output_path:'cancelled.png' }, abort.signal)).isError, true)
  assert.deepEqual(await readdir(f.cwd), [])
  let allowed = true
  const closed = await fixture(model => { allowed = false; return success(model) }, { canStart:() => allowed })
  assert.equal((await closed.run({ output_path:'closed.png' })).isError, true)
  assert.deepEqual(await readdir(closed.cwd), [])
})
await test('atomic overwrite and unique default names preserve complete bytes', async () => {
  const f = await fixture()
  await writeFile(join(f.cwd,'out.png'), 'old')
  const r = await f.run({ output_path:'out.png', overwrite:true })
  assert.deepEqual(await readFile(r.details.files[0].path), png)
  const [a,b] = await Promise.all([f.run(),f.run()])
  assert.notEqual(a.details.files[0].path,b.details.files[0].path)
  assert.deepEqual(await readFile(a.details.files[0].path),png)
  assert.deepEqual(await readFile(b.details.files[0].path),png)
  assert(!(await readdir(join(f.cwd,'images'))).some(name=>name.endsWith('.tmp')))
})
await test('whole-batch validation rejects corruption, excessive count and oversized headers', async () => {
  const good = { type:'image',data:png.toString('base64'),mimeType:'image/png' }
  const huge = Buffer.from(png); huge.writeUInt32BE(100000,16)
  for (const blocks of [[good,{...good,data:png.subarray(0,26).toString('base64')}], [good,good,good], [{...good,data:huge.toString('base64')}], [{...good,data:'!invalid!'}]]) {
    const f = await fixture(model=>success(model,blocks))
    const r = await f.run({ n:2 })
    assert.equal(r.isError,true); assert.deepEqual(r.details.files,[])
    assert.deepEqual(await readdir(join(f.cwd,'images')),[])
  }
})
await test('actual image encoding determines saved extension and valid SVG keeps original bytes', async () => {
  const f = await fixture(model=>success(model,[{type:'image',data:png.toString('base64'),mimeType:'image/jpeg'}]))
  const r = await f.run({ output_path:'wrong.jpg' })
  assert.equal(r.details.files[0].path, join(f.cwd,'wrong.png')); assert.equal(r.details.renamed,true)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"><rect width="24" height="16" fill="red"/></svg>'
  const vector = await fixture(model=>success(model,[{type:'image',data:Buffer.from(svg).toString('base64'),mimeType:'image/svg+xml'}]))
  const v = await vector.run({ output_format:'svg' })
  assert.equal(v.isError,undefined); assert.equal((await readFile(v.details.files[0].path)).toString(),svg)
  assert.equal(v.content[1].mimeType,'image/png'); assert.equal(v.details.files[0].width,24)
  for (const source of [svg.replace('<rect','<script>alert(1)</script><rect'),svg.replace('<rect','<image href="https://invalid.example/image.png"/><rect')]) {
    const invalid = await fixture(model=>success(model,[{type:'image',data:Buffer.from(source).toString('base64'),mimeType:'image/svg+xml'}]))
    assert.equal((await invalid.run()).isError,true)
  }
})
await test('invalid edit source fails before the provider', async () => {
  const f = await fixture(); await writeFile(join(f.cwd,'bad.png'), png.subarray(0,26))
  await assert.rejects(f.run({action:'edit', input_images:['bad.png']})); assert.equal(f.requests.length,0)
})
const billedUsage = {input:24,output:4096,cacheRead:0,cacheWrite:0,totalTokens:4120,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0.014}}
await test('failed saves retain billing and only committed partial writes across every consumer', async () => {
  let directory
  const partial = await fixture(model=>({...success(model,Array.from({length:2},()=>({type:'image',data:png.toString('base64'),mimeType:'image/png'}))),usage:billedUsage}), {
    getMode:()=> directory && readdirSync(directory).some(name=>name.endsWith('.png')) ? 'read-only' : 'workspace-write'
  })
  directory=join(partial.cwd,'images');await mkdir(directory)
  // Simulate a policy transition after the first atomic publication.
  const result = await partial.run({n:2})
  assert.equal(result.isError,true); assert.equal(result.details.files.length,1)
  assert.equal(result.usage.cost.total,0.014)
  const assistant = { role:'assistant', content:[{type:'toolCall',id:'probe',name:'image',arguments:{}}] }
  const message = {role:'toolResult',toolName:'image',toolCallId:'probe',timestamp:Date.now(),...result}
  const childWrites=extractSubagentWrittenFiles([assistant,message],partial.cwd)
  assert.equal(childWrites.length,1)
  assert.equal(childWrites[0].kind,'generated-image')
  assert.equal(extractTurnWrittenFiles([assistant],new Map([['probe',message]]),partial.cwd).length,0,'generated images are not code changes')
  const textFile={filePath:join(partial.cwd,'note.txt'),displayPath:'note.txt',patch:'--- /dev/null\n+++ b/note.txt\n@@ -0,0 +1 @@\n+note',added:1}
  const svgEdit={filePath:join(partial.cwd,'icon.svg'),displayPath:'icon.svg',patch:'--- a/icon.svg\n+++ b/icon.svg\n@@ -1 +1 @@\n-old\n+new',added:1,removed:1}
  for(const written of [childWrites[0],{...childWrites[0],kind:undefined}]) {
    const subagent={sessionId:'child',runId:'image-run',writtenFilesScope:'run',writtenFiles:[written,textFile,svgEdit]}
    const parent={role:'assistant',content:[{type:'toolCall',id:'child-call',name:'agent',arguments:{}}]}
    const childResult={role:'toolResult',toolName:'agent',timestamp:1,details:{subagent}}
    const notice={role:'custom',customType:'subagent_completion',timestamp:2,details:{subagent}}
    for(const files of [
      extractTurnWrittenFiles([parent],new Map([['child-call',childResult]]),partial.cwd),
      extractTurnWrittenFiles([],new Map(),partial.cwd,[notice])
    ]) assert.deepEqual(files.map(file=>file.filePath),[textFile.filePath,svgEdit.filePath],'foreground, background and legacy image receipts stay outside diffs; text edits remain')
  }
  const entries = [{type:'message',id:'a',message:assistant},{type:'message',id:'b',message}]
  assert.equal((await uncoveredWrites(entries,partial.cwd,partial.cwd,null,[{path:'images',reason:'ignored'}])).length,1)
  const accumulator=createUsageAccumulator(); accumulateSessionFile(accumulator, entries.map(e=>JSON.stringify({...e,timestamp:new Date().toISOString()})).join('\n'))
  const stats=finalizeUsage(accumulator,100); assert.equal(stats.totalCost,0.014)
  assert.equal(stats.models[0].model,partial.id); assert.equal(stats.models[0].provider,'openrouter')
})
// Exercise the installed Pi transports through the real runtime and stub only HTTP.
async function sdkImageFixture(name) {
  const dir=join(root,name)
  await mkdir(dir)
  const runtime=await ModelRuntime.create({authPath:join(dir,'auth.json'),modelsPath:join(dir,'models.json'),modelsStorePath:join(dir,'models-store'),refreshOnCreate:false,allowModelNetwork:false})
  await runtime.setRuntimeApiKey('openrouter','old-key')
  const model=runtime.getModelsOfType('image','openrouter').find(entry=>entry.api==='openrouter-images')
  assert(model)
  const tool=createImageTool({cwd:dir,runtime,getMode:()=> 'workspace-write',canStart:()=>true})
  return {dir, runtime, model, tool, request:{action:'generate',prompt:'fixture',model:model.id,protocol:'native'}}
}
await test('Pi native edit preserves advanced fields, live authorization, revisions and missing MIME recovery', async () => {
  const {dir,runtime,tool,request}=await sdkImageFixture('wire-edit')
  await writeFile(join(dir,'ref.png'),png)
  const originalFetch=globalThis.fetch, sent=[]
  globalThis.fetch=async(url,init)=>{
    sent.push({url:new URL(url).pathname,key:new Headers(init.headers).get('authorization'),body:JSON.parse(init.body)})
    if(sent.length===1){
      await runtime.setRuntimeApiKey('openrouter','new-key')
      return new Response('{"error":{"message":"expired"}}',{status:401})
    }
    return Response.json({data:[{b64_json:png.toString('base64'),revised_prompt:'Adjusted prompt'}],usage:{prompt_tokens:20,completion_tokens:5,total_tokens:25,cost:0.012}})
  }
  try {
    const result=await tool.execute('edit',{...request,action:'edit',input_images:['ref.png'],output_path:'batch/',n:2,seed:0,
      resolution:'2K',aspect_ratio:'4:3',size:'2048x1536',quality:'high',output_format:'webp',output_compression:0,background:'opaque',
      only:['trusted'],allow_fallbacks:false,data_collection:'deny',require_parameters:true,order:['trusted'],ignore:['other']})
    assert.equal(result.isError,undefined,result.details.error)
    assert.equal(result.usage.cost.total,0.012)
    assert.equal(result.details.text,'Adjusted prompt')
    assert.deepEqual(await readFile(result.details.files[0].path),png)
    assert.deepEqual(sent.map(item=>item.key),['Bearer old-key','Bearer new-key'])
    assert.equal(sent[0].url,'/api/v1/images')
    assert.deepEqual(sent[0].body,sent[1].body)
    assert.deepEqual(sent[1].body,{model:request.model,prompt:'fixture',response_format:'b64_json',n:2,seed:0,resolution:'2K',
      aspect_ratio:'4:3',size:'2048x1536',quality:'high',output_format:'webp',output_compression:0,background:'opaque',
      provider:{only:['trusted'],allow_fallbacks:false,data_collection:'deny',require_parameters:true,order:['trusted'],ignore:['other']},
      input_references:[{type:'image_url',image_url:{url:`data:image/png;base64,${png.toString('base64')}`}}]})
    await runtime.removeRuntimeApiKey('openrouter')
    const revoked=await tool.execute('revoked',request)
    assert.equal(revoked.isError,true)
    assert.equal(sent.length,2,'the same tool cannot send a revoked key')
  } finally {globalThis.fetch=originalFetch}
})
await test('malformed and oversized responses, cancellation and timeout leave no writes on either Pi route', async () => {
  const {dir,tool,runtime,request}=await sdkImageFixture('wire-failure')
  const original=globalThis.fetch
  try {
    for(const protocol of ['native','chat']){
      for(const response of [new Response('invalid'),new Response('{"data":[]}'),new Response('oversized',{headers:{'content-length':String(129*1024*1024)}})]) {
        globalThis.fetch=async()=>response
        const r=await tool.execute('bad',{...request,protocol})
        assert.equal(r.isError,true)
        assert.equal(r.details.files.length,0)
      }
      globalThis.fetch=()=>assert.fail('aborted request sent')
      await assert.rejects(tool.execute('aborted',{...request,protocol},AbortSignal.abort()),/abort/i)
      let receivedSignal
      globalThis.fetch=async(_url,options)=>new Promise(resolve=>{
        receivedSignal=options.signal
        const timer=setTimeout(()=>resolve(Response.json({})),250)
        options.signal.addEventListener('abort',()=>{clearTimeout(timer);resolve(new Response('{}',{status:499}))},{once:true})
      })
      const timed=createImageTool({cwd:dir,runtime,getMode:()=> 'workspace-write',canStart:()=>true,getTimeoutMs:()=>50})
      const timeout=await timed.execute('slow',{...request,protocol})
      assert.equal(receivedSignal?.aborted,true)
      assert.match(timeout.details.error,/timed out/)
    }
    globalThis.fetch=async()=>Response.json({data:[{b64_json:png.toString('base64'),media_type:'image/png'},{}],usage:{cost:0.001}})
    const invalid=await tool.execute('batch',{...request,n:2})
    assert.equal(invalid.isError,true)
    assert.equal(invalid.usage.cost.total,0.001)
    assert.equal(invalid.details.files.length,0)
    const url = 'data:image/png;base64,' + png.toString('base64')
    globalThis.fetch=async()=>Response.json({choices:[{message:{images:[{image_url:{url}},{}]}}],usage:{cost:0.002}})
    const partial=await tool.execute('chat-batch',{...request,protocol:'chat'})
    assert.equal(partial.isError,true,'a malformed second chat image must not be silently discarded')
    assert.equal(partial.usage.cost.total,0.002)
    assert.equal(partial.details.files.length,0)
    assert.deepEqual(await readdir(join(dir,'images')).catch(e=>{if(e.code==='ENOENT')return [];throw e}),[])
  } finally {globalThis.fetch=original}
})
await test('real SDK default schema, accounting, credential rotation and revocation', async () => {
  const f=await createPlanFixture()
  try {
    await f.managed.lifecyclePromise
    assert.deepEqual(f.session.getActiveToolNames().filter(name => name === 'image'), ['image'], 'one first-party saved-image tool')
    assert(!f.session.getCallableToolNames().includes('image'), 'nested calls cannot bypass file receipts')
    const runtime=await f.app.runtime(), getModel=runtime.getModelOfType.bind(runtime)
    runtime.getAuth=async()=>undefined
    runtime.getModelOfType=(type,provider,id)=>type==='image'?{type,id,provider,api:'openrouter-images',input:['text','image'],output:['image'],cost:billedUsage.cost}:getModel(type,provider,id)
    runtime.generateImages=async model=>({...success(model),usage:billedUsage})
    const next=f.requests.length+1
    f.setRespond(index=>index===next?[{type:'toolCall',id:'sdk-image',name:'image',arguments:{action:'generate',prompt:'square',model:'test/image',output_path:'sdk.png'}}]:[{type:'text',text:'done'}])
    await f.session.prompt('Generate an image')
    const result=f.session.messages.find(m=>m.role==='toolResult'&&m.toolCallId==='sdk-image')
    assert.equal(result.isError,false);assert.equal(result.usage.cost.total,0.014)
    assert.equal(result.content.filter(b=>b.type==='image').length,1);assert.equal(f.session.getSessionStats().cost,0.014)
  } finally { await f.close() }
  const {runtime,model,tool}=await sdkImageFixture('auth')
  const catalog=runtime.getModelsOfType('image','openrouter')
  const chatModel=catalog.find(entry=>entry.api==='openrouter-chat-images')
  assert(chatModel)
  await runtime.setRuntimeApiKey('openrouter','new-key')
  const originalFetch=globalThis.fetch, requests=[]
  let failure
  globalThis.fetch=async(_url,init)=>{
    let body;try{body=JSON.parse(init.body)}catch{throw new Error('Fixture image request body must be JSON')}
    const path=new URL(_url).pathname
    requests.push({path,body})
    const usage={prompt_tokens:10,completion_tokens:7,total_tokens:17,cost:0.025,
      prompt_tokens_details:{cached_tokens:4,cache_write_tokens:1},completion_tokens_details:{image_tokens:5,reasoning_tokens:1}}
    const native=path==='/api/v1/images'
    const rejected=failure
    failure=undefined
    return new Response(JSON.stringify(rejected ? {error:{message:rejected.message},usage} : native ? {
      data:[{b64_json:png.toString('base64'),media_type:'image/png'}],
      usage:{...usage,is_byok:true,cost_details:{upstream_inference_cost:0.1}}
    } : {
      id:'fixture-image',choices:[{message:{content:'A square',images:[{image_url:{url:`data:image/png;base64,${png.toString('base64')}`}}]}}],usage
    }),{status:rejected?.status??200,headers:{'content-type':'application/json'}})
  }
  try {
    const inputs={action:'generate',prompt:'fixture',protocol:'chat',model:model.id,only:['trusted'],data_collection:'deny',allow_fallbacks:false}
    const chat=await tool.execute('wire',inputs)
    assert.equal(chat.isError,undefined);assert.equal(chat.usage.cost.total,0.025,'actual API billing overrides the SDK token-price estimate')
    assert.equal(requests[0].path,'/api/v1/chat/completions')
    assert.equal(runtime.getModelOfType('image','openrouter',model.id).api,'openrouter-images')
    assert.deepEqual([chat.usage.input,chat.usage.cacheRead,chat.usage.cacheWrite,chat.usage.output,chat.usage.imageOutput,chat.usage.reasoning,chat.usage.totalTokens],[6,3,1,7,5,1,17])
    assert.deepEqual(requests[0].body.provider,{only:['trusted'],data_collection:'deny',allow_fallbacks:false})
    const byCatalog=await tool.execute('wire-auto-chat',{...inputs,protocol:'auto',model:chatModel.id})
    assert.equal(byCatalog.details.protocol,'chat')
    assert.equal(requests[1].path,'/api/v1/chat/completions')
    const native=await tool.execute('wire-auto-native',{...inputs,protocol:'auto'})
    assert.equal(native.isError,undefined)
    assert.equal(requests[2].path,'/api/v1/images')
    assert.equal(native.usage.cost.total,0.125,'include upstream BYOK charges once')
    assert.equal(native.usage.imageOutput,5)
    const advanced=await tool.execute('wire-advanced',{...inputs,protocol:'auto',model:chatModel.id,quality:'high'})
    assert.equal(advanced.details.protocol,'native')
    assert.equal(requests[3].path,'/api/v1/images')
    assert.equal(requests[3].body.quality,'high')
    for(const tier of [{resolution:'2K'},{size:'2K'}]){
      const output=await tool.execute('chat-tier',{...inputs,protocol:'auto',model:chatModel.id,aspect_ratio:'16:9',...tier,require_parameters:true})
      assert.equal(output.isError,undefined,output.details.error)
      assert.equal(output.details.ignoredParameters,undefined)
      const {path,body}=requests.at(-1)
      assert.equal(path,'/api/v1/chat/completions')
      assert.deepEqual(body.image_config,{aspect_ratio:'16:9',image_size:'2K'})
      assert.equal(body.size,undefined)
      assert.equal(body.provider.require_parameters,true)
    }
    const beforeRequired=requests.length
    for (const resolution of ['512','768','1.5K']) {
      const denied=await tool.execute('no-rounding',{...inputs,resolution,require_parameters:true})
      assert.equal(denied.isError,true)
      assert.deepEqual(denied.details.ignoredParameters,['resolution'])
    }
    const pinned=await tool.execute('fixed-chat',{...inputs,size:'512'})
    assert.equal(pinned.isError,true)
    const privateTier=await tool.execute('private-tier',{...inputs,protocol:'auto',resolution:'512'})
    assert.equal(privateTier.isError,true)
    assert.equal(requests.length,beforeRequired,'unsupported tiers never round or bypass a chat privacy restriction')
    const nativeTier=await tool.execute('native-tier',{...inputs,model:chatModel.id,data_collection:undefined,protocol:'auto',resolution:'512'})
    assert.equal(nativeTier.isError,undefined)
    assert.equal(requests.at(-1).path,'/api/v1/images')
    assert.equal(requests.at(-1).body.resolution,'512')
    failure={status:404,message:'Use the chat/completions endpoint'}
    const mismatch=await tool.execute('tier-mismatch',{...inputs,data_collection:undefined,protocol:'auto',size:'512'})
    assert.equal(mismatch.isError,true)
    assert.equal(requests.length,beforeRequired+2,'a mismatch cannot fall back to an incompatible chat size')
    const beforeFailure=requests.length
    failure={status:400,message:'Fixture rejected'}
    const rejected=await tool.execute('wire-failed',inputs)
    assert.equal(rejected.isError,true);assert.equal(rejected.usage.cost.total,0.025,'charged failures retain actual usage')
    assert.equal(requests.length,beforeFailure+1,'a failed generation is not retried automatically')
    for (const status of [401,402,429,503]) {
      failure={status,message:'Images endpoint unavailable'}
      const before=requests.length
      const blocked=await tool.execute('wire-no-retry-'+status,{...inputs,protocol:'auto'})
      assert.equal(blocked.isError,true)
      assert.equal(requests.length,before+1,'endpoint text does not permit retries on HTTP '+status)
    }
    failure={status:404,message:'Use the chat/completions endpoint'}
    const fallback=await tool.execute('wire-mismatch',{...inputs,protocol:'auto'})
    assert.equal(fallback.isError,undefined)
    assert.deepEqual(requests.slice(-2).map(request=>request.path),['/api/v1/images','/api/v1/chat/completions'])
    assert.deepEqual([fallback.usage.totalTokens,fallback.usage.output,fallback.usage.reasoning,fallback.usage.imageOutput],[34,14,2,10])
    assert.equal(fallback.usage.cost.total,0.05,'include each billed attempt once')
  } finally {globalThis.fetch=originalFetch}
  const available=await runtime.getAvailableOfType('image')
  assert.equal(available.filter(entry=>entry.id===model.id && entry.provider.startsWith('openrouter')).length,1,'the SDK catalog has no mirrored provider')
  assert.equal(runtime.getProvider('openrouter-native'),undefined)
  await runtime.removeRuntimeApiKey('openrouter')
  assert.equal(runtime.getRegisteredProviderConfig('openrouter-native'),undefined)
})
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length}))
await rm(root,{recursive:true,force:true})
if(results.some(r=>r.status==='FAIL'))process.exitCode=1
