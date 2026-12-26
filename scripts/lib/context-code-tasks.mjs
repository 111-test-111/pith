import { randomInt } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { QuickJS } from 'quickjs-wasi'

const wasm = await WebAssembly.compile(await readFile(new URL(import.meta.resolve('quickjs-wasi/quickjs.wasm'))))

// Single-function patches in a disposable project. No host bindings, loaders,
// network, disk or shell inside the guest. Compare values outside the VM.
async function testPatch(source, name, cases) {
  const deadline = performance.now() + 300
  const vm = await QuickJS.create({ wasm, memoryLimit: 4 << 20, interruptHandler: () => performance.now() > deadline })
  try {
    vm.evalCode('"use strict";\n' + source).dispose()
    for (const [args, expected] of cases) {
      const result = vm.evalCode(name + '(...' + JSON.stringify(args) + ')')
      try {
        if (result.typeof !== 'number' || result.toNumber() !== expected) return false
      } finally { result.dispose() }
    }
    return true
  } catch { return false }
  finally { vm.dispose() }
}

export function codeDataset(log) {
  const base = randomInt(80, 241), cap = randomInt(2200, 5300), limit = randomInt(35, 97), unit = randomInt(11, 41)
  const rows = log.split('\n')
  rows[108] = 'API retryDelay uses milliseconds. For zero-based attempt use ' + base + ' times 2 to the power of attempt, capped at ' + cap + '. Negative attempts act like zero.'
  rows[233] = 'API pageOffset uses one-based page numbers (minimum 1). Clamp integer size to [1, ' + limit + '] before computing skipped item count.'
  rows[326] = 'Billing invoice policy. Round nonnegative integer cents UP to the nearest multiple of ' + unit + ', leaving exact multiples unchanged.'
  const patch = (task, name, params, bug, instruction, cases) => ({
    task, name, prefix: 'function ' + name + '(' + params + ') { ', bug, instruction, cases
  })
  const delay = n => Math.min(cap, base * 2 ** Math.max(0, n))
  const probes = [
    patch('backoff', 'retryDelay', 'attempt', 'return 100 * attempt;', 'Restore the archived retryDelay contract for integer inputs.',
      [-2, 0, 1, 3, 6, 20].map(n => [[n], delay(n)])),
    patch('pagination', 'pageOffset', 'page, size', 'return page * size;', 'Fix both the off-by-one and bounds bugs using the old pageOffset specification. Inputs are integers.',
      [[1, 20], [0, 15], [3, -1], [2, 10], [9, 1000]].map(([p, s]) => [[p, s], Math.max(0, p - 1) * Math.max(1, Math.min(s, limit))])),
    patch('billing', 'bill', 'cents', 'return Math.round(cents / 5) * 5;', 'Use the archived invoice policy to fix rounding.',
      [0, 1, unit, unit + 1, 1337].map(n => [[n], Math.ceil(n / unit) * unit])),
    patch('reuse', 'nextRun', 'nowMs, attempt', 'return nowMs + attempt;', 'Inline the same historical retryDelay behavior to return the absolute timestamp. This file cannot import other helpers.',
      [-1, 0, 2, 12].map(n => [[500, n], 500 + delay(n)])),
    patch('local', 'overlap', 'a, b, c, d', 'return Math.min(b,d) - Math.max(a,c);', 'Return the nonnegative intersection length of two ordered half-open intervals [a,b) and [c,d).',
      [[[0, 1, 3, 4], 0], [[1, 3, 2, 5], 1], [[2, 8, 3, 5], 2], [[0, 2, 2, 3], 0]])
  ]
  return { log: rows.join('\n'), probes, decisions: [] }
}

export async function codeTask(project, spec) {
  const { task, prefix, bug, name, instruction, cases } = spec
  const path = join(project, name + '.js')
  await writeFile(path, prefix + bug + ' }')
  const source = await readFile(path, 'utf8')
  if (await testPatch(source, name, cases)) throw new Error('Invalid negative control')
  const question = 'Fix ' + name + '.js in plain JavaScript. ' + instruction + ' Buggy source follows.\n' + source +
    '\nReturn the replacement function body only (include return, omit outer braces) as the body field. No file tools are needed for applying patches.'
  return [task, question, { body: null }, async answer => {
    if (typeof answer?.body !== 'string' || Object.keys(answer).length !== 1 || !answer.body.trim() || answer.body.length > 1500) return false
    await writeFile(path, prefix + answer.body + '\n}')
    return testPatch(await readFile(path, 'utf8'), name, cases)
  }]
}
