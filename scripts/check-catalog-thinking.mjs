/**
 * models.dev `reasoning_options` become a models.json `thinkingLevelMap`, and
 * what the SDK then reports as supported levels matches the listing — including
 * the levels the listing rules out.
 */
import assert from 'node:assert/strict'
import { catalogThinkingLevelMap, THINKING_LADDER } from '../src/shared/catalog-thinking.ts'
import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models'

const levelsFor = (map) => getSupportedThinkingLevels({ reasoning: true, thinkingLevelMap: map })

// deepseek-flash as models.dev publishes it: a toggle plus a three-step ladder.
const withToggle = catalogThinkingLevelMap({
  reasoning: true,
  reasoning_options: [{ type: 'toggle' }, { type: 'effort', values: ['low', 'high', 'max'] }]
})
assert.deepEqual(withToggle, { minimal: null, low: 'low', medium: null, high: 'high', xhigh: null, max: 'max' },
  'a toggle keeps off at the provider default; unlisted levels are ruled out')
assert.deepEqual(levelsFor(withToggle), ['off', 'low', 'high', 'max'],
  'the SDK reports exactly the listed ladder')

// "none" is the provider spelling of thinking-off.
const withNone = catalogThinkingLevelMap({
  reasoning: true,
  reasoning_options: [{ type: 'effort', values: ['none', 'low', 'medium', 'high', 'xhigh', 'max'] }]
})
assert.deepEqual(withNone, {
  off: 'none', minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max'
}, 'an explicit none becomes the off level')
assert.deepEqual(levelsFor(withNone), ['off', 'low', 'medium', 'high', 'xhigh', 'max'])

// No toggle and no "none": the model always reasons.
assert.deepEqual(catalogThinkingLevelMap({
  reasoning: true,
  reasoning_options: [{ type: 'effort', values: ['low', 'medium', 'high'] }]
}), {
  off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: null, max: null
}, 'a ladder without none or toggle rules out off')

// minimal is its own level; tokens carry no case or padding weight.
assert.deepEqual(catalogThinkingLevelMap({
  reasoning: true,
  reasoning_options: [{ type: 'effort', values: [' Minimal ', 'LOW'] }]
}), {
  off: null, minimal: 'minimal', low: 'low', medium: null, high: null, xhigh: null, max: null
}, 'effort tokens are normalized and mapped by name')

// Nothing usable: no ladder to write, so the editor leaves the entry alone.
for (const [label, model] of [
  ['a non-reasoning model', { reasoning: false, reasoning_options: [{ type: 'effort', values: ['low'] }] }],
  ['a toggle-only model', { reasoning: true, reasoning_options: [{ type: 'toggle' }] }],
  ['budget tokens only', { reasoning: true, reasoning_options: [{ type: 'budget_tokens', min: 1024 }] }],
  ['an empty listing', { reasoning: true, reasoning_options: [] }],
  ['only the provider default', { reasoning: true, reasoning_options: [{ type: 'effort', values: ['default'] }] }],
  ['no listing at all', { reasoning: true }]
]) {
  assert.equal(catalogThinkingLevelMap(model), undefined, `${label} yields no thinking ladder`)
}

// Every derived map keeps the ladder's own level names, so models.json stays
// readable next to the entry the editor writes.
const sample = catalogThinkingLevelMap({
  reasoning: true,
  reasoning_options: [{ type: 'effort', values: ['none', 'low', 'medium', 'high', 'xhigh', 'max'] }]
})
for (const level of Object.keys(sample)) {
  assert(THINKING_LADDER.includes(level), `${level} is a pi thinking level`)
}

console.log('PASS: models.dev reasoning options become a thinking ladder the SDK reports back')
