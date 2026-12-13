import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/main/pi/rooms/model-policy.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node'
})
const { preferredRoomPresetModel: choose } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)
const model = (provider, id, extra) => ({ provider, id, api: 'openai-responses', input: ['text'], ...extra })

const astra = model('openai-codex', 'gpt-6.2-astra')
const earlierAstra = model('openai-codex', 'gpt-6-astra')
const sol = model('openai-codex', 'gpt-6.2-sol')
const opus = model('anthropic', 'claude-opus-5-5')
const sonnet = model('anthropic', 'claude-sonnet-5-5')
const direct = model('openai', 'gpt-6.2-astra')
const deepseekPro = model('deepseek', 'deepseek-v4-pro')
const deepseekFlash = model('deepseek', 'deepseek-flash')
const all = [deepseekFlash, deepseekPro, earlierAstra, sonnet, sol, opus, astra, direct]

assert.equal(choose('coordinator', all), astra, 'pick the flagship on the authenticated Codex transport')
assert.equal(choose('coordinator', all.toReversed()), astra, 'catalog arrival order does not choose the flagship')
assert.equal(choose('coordinator', [direct, opus]), direct, 'an eligible direct OpenAI flagship is next')
assert.equal(choose('coordinator', [deepseekFlash, deepseekPro]), deepseekPro)
assert.equal(choose('reviewer', all), opus)
assert.equal(choose('qa', all), sol)
assert.equal(choose('code-guide', all), sol)
assert.equal(choose('docs', all), sonnet)
assert.equal(choose('contrarian', all), opus)
assert.equal(choose('qa', [deepseekFlash, deepseekPro]), deepseekFlash)
assert.equal(choose('docs', [model('openai', 'gpt-6.1-terra'), deepseekFlash])?.id, 'gpt-6.1-terra')
assert.equal(choose('coordinator', [model('openrouter', 'openai/gpt-6.2-astra'), sol])?.provider, 'openrouter')
assert.equal(choose('coordinator', [model('custom', 'openai/gpt-6.2-astra'), model('openrouter', 'other/gpt-6.2-astra')]), null)
assert.equal(choose('coordinator', [model('openai-codex', 'gpt-6.10-astra'), astra, earlierAstra]).id, 'gpt-6.10-astra')
assert.equal(choose('coordinator', [model('openai-codex', 'gpt-6.2-astra-2026-12-01'), astra]), astra)
assert.equal(choose('qa', [model('deepseek', 'deepseek-v4-flash'), deepseekFlash]), deepseekFlash)
assert.equal(choose('coordinator', [
  model('openai-codex', 'gpt-6.2-astra', { api: 'pi-virtual' }),
  model('openai', 'gpt-6.2-astra', { input: ['image'] }),
  model('anthropic', 'claude-opus-5-5', { type: 'classifier' })
]), null, 'an unusable candidate never shadows the configured default')
assert.equal(choose('docs', [model('local', 'favorite')]), null)
assert.equal(choose('coordinator', []), null)
console.log('PASS role model preferences choose eligible published families, rank versions and return control to the app for unsupported catalogs')
