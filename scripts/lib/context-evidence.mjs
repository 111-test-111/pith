import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'
import { createPlanFixture, planRepoRoot } from './plan-fixture.mjs'
import { send } from './context-fixture.mjs'

export const tool = 'history_search'
export const file = 'release.log'
export const call = (name, args, id) => [{ type: 'toolCall', name, arguments: args, id }]
export const done = [{ type: 'text', text: 'Recorded.' }]

export async function fixture(options = {}) {
  // The bundled session resolves its worker relative to modules.mjs.
  const temporaryRoot = options.temporaryRoot ?? await mkdtemp(join(tmpdir(), 'pith-evidence-'))
  try {
    await build({ entryPoints: [join(planRepoRoot, 'src/main/pi/evidence/worker.ts')], outfile: join(temporaryRoot, 'evidence-worker.mjs'), bundle: true, platform: 'node', format: 'esm' })
    const f = await createPlanFixture({ disableMcp: true, providerCallbacks: true,
      keepRecentTokens: 1024, sdkSettings: { cacheWarming: 'off' }, ...options, temporaryRoot })
    await f.managed.lifecyclePromise
    f.session.settingsManager.setProjectTrusted(true)
    return f
  } catch (error) {
    if (options.temporaryRoot == null) await rm(temporaryRoot, { recursive: true, force: true })
    throw error
  }
}

// Execute the actual app reader and persist a genuine SDK receipt. Only the
// initial decision to read the synthetic fixture is scripted.
export async function seed(f, log, enabled, path = file, search = enabled) {
  f.app.setHistoryEvidence(enabled)
  f.managed.gate.setAppActiveTools(['read', 'grep', ...(search ? [tool] : [])])
  const first = f.requests.length + 1
  f.setRespond(n => n === first ? call('read', { path, limit: 500 }, 'read-' + first) : done)
  await writeFile(join(f.project, path), log)
  await send(f, 'Inspect the staging snapshot ' + path + '. No production release is authorized.')
  const receipt = f.session.messages.findLast(m => m.role === 'toolResult')
  assert.equal(receipt?.isError, false)
  assert.equal(receipt.content[0].text, log)
  return receipt
}

export function usageTotals(receipts) {
  const totals = { input: 0, fresh: 0, read: 0, write: 0, output: 0 }
  for (const u of receipts) {
    for (const n of [u.input, u.output, u.cacheRead, u.cacheWrite]) assert(Number.isSafeInteger(n) && n >= 0)
    totals.fresh += u.input
    totals.read += u.cacheRead
    totals.write += u.cacheWrite
    totals.input += u.input + u.cacheRead + u.cacheWrite
    totals.output += u.output
  }
  return totals
}
