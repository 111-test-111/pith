/** Isolated Pith sources and executable regression checks for real tool loops. */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { build } from 'esbuild'
import { QuickJS } from 'quickjs-wasi'
import { planRepoRoot } from './plan-fixture.mjs'

const ask = 'src/shared/ask-user.ts'
const records = 'src/main/pi/ask-user-records.ts'
const extension = 'src/shared/extension.ts'
const preview = 'src/shared/preview.ts'
export const repairs = { ask: [ask, records], preview: [extension, preview] }
export const files = [...Object.values(repairs).flat(), ...['file-preview', 'media', 'pdf', 'table'].map(n => 'src/shared/' + n + '.ts')]
const readSources = async root => Object.fromEntries(await Promise.all(files.map(async file =>
  [file, await readFile(join(root, file), 'utf8')])))
const original = await readSources(planRepoRoot)
const wasm = await WebAssembly.compile(await readFile(new URL(import.meta.resolve('quickjs-wasi/quickjs.wasm'))))

export async function setupWorkspace(root, { intact = false } = {}) {
  const sources = { ...original }
  function breakLine(path, line, replacement) {
    if (intact) return
    assert(sources[path].includes(line), 'Missing mutation site in ' + path)
    sources[path] = sources[path].replace(line, replacement)
  }
  breakLine(ask, "|| record.status === 'pending'", "|| record.status === 'waiting'")
  breakLine(records, 'custom && record.customType === ASK_USER_ANSWER_TYPE', '!custom || record.customType !== ASK_USER_ANSWER_TYPE')
  breakLine(extension, 'name.slice(dot).toLowerCase()', 'name.slice(dot)')
  breakLine(preview, "table === 'xlsx' ? 'spreadsheet' : 'table'", "table === 'xlsx' ? 'table' : 'spreadsheet'")
  for (const file of files) {
    await mkdir(dirname(join(root, file)), { recursive: true })
    await writeFile(join(root, file), sources[file])
  }
  // Only this immutable driver is executable on the host. The tool guard
  // denies edits to it and any shell syntax outside the fixed commands.
  await writeFile(join(root, 'check.mjs'), 'import { printChecks } from ' + JSON.stringify(import.meta.url) +
    '\nawait printChecks(process.argv[2], process.argv.includes("--verbose"))\n', { mode: 0o400 })
  return sources
}

// The module graph is closed. No imports from disk or Node, process, network,
// or host callbacks are available to the edited TypeScript in the guest.
async function evaluate(sources, group, salt) {
  const entry = (group === 'ask' ? repairs.ask : repairs.preview).map(f => 'export * from "./' + f + '"').join('\n')
  const bundle = await build({ stdin: { contents: entry, loader: 'ts' }, write: false, bundle: true,
    format: 'iife', globalName: 'api', logLevel: 'silent', plugins: [{ name: 'source-only', setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ importer, path }) => {
        const id = posix.join(posix.dirname(importer), path)
        const file = id.endsWith('.ts') ? id : id + '.ts'
        if (!Object.hasOwn(sources, file)) throw Error('Unexpected import')
        return { path: file, namespace: 'sandbox' }
      })
      builder.onLoad({ filter: /.*/, namespace: 'sandbox' }, ({ path }) => ({ contents: sources[path], loader: 'ts' }))
    } }] })
  const deadline = performance.now() + 750
  const vm = await QuickJS.create({ wasm, memoryLimit: 16 << 20, interruptHandler: () => performance.now() > deadline })
  try {
    vm.evalCode(bundle.outputFiles[0].text).dispose()
    const fn = group === 'ask' ? questionCases : previewCases
    const text = vm.evalCode('(' + fn.toString() + ')(' + JSON.stringify(salt) + ')').consume(x => x.toString())
    return JSON.parse(text)
  } finally { vm.dispose() }
}

function questionCases(salt) {
  const rows = {}
  for (const status of ['pending', 'answered', 'cancelled', 'waiting', 'other']) {
    for (const kind of ['pi-app-ask-user', 'unrelated']) {
      const label = 'details ' + kind + ' ' + status
      rows[label] = api.isAskUserToolDetails({ kind, status })
    }
  }
  for (const mode of ['async', 'blocking']) for (const status of ['answered', 'cancelled']) {
    for (const n of [1, 2, 4, 6]) for (const type of ['custom_message', 'live', 'other']) {
      for (const valid of [true, false]) {
        const toolCallId = salt + n + mode
        const questions = [{ question: 'Select ' + salt, options: Array.from({ length: n }, (_, i) => ({ label: String(i) })) }]
        const details = { kind: 'pi-app-ask-user', status, mode, questions, answers: null }
        const pending = { role: 'toolResult', toolName: 'ask_user_question', toolCallId, timestamp: 1, details: { ...details, status: 'pending' } }
        const notice = { type, role: type === 'live' ? 'custom' : '', customType: valid ? 'ask_user_answer' : 'other',
          details: { toolCallId, askUser: details }, timestamp: 2 }
        const key = [mode, status, n, type, valid ? 'matching' : 'wrong'].join(' ')
        rows['notice ' + key] = api.askUserRecordOf(notice)?.status ?? null
        const branch = [{ type: 'message', message: pending }]
        if (type === 'live') {
          const state = new api.AskUserRecords({ getBranch: () => branch })
          state.observe({ type: 'message_end', message: notice })
          rows['observe ' + key] = state.snapshot.map(r => [r.status, r.at])
        } else {
          rows['fold ' + key] = api.askUserRecordsFromEntries([...branch, notice]).map(r => [r.status, r.at])
        }
      }
    }
  }
  return JSON.stringify(rows)
}

function previewCases(salt) {
  const rows = {}
  const suffixes = ['tsv', 'csv', 'xlsx', 'xlsm', 'xls', 'pdf', 'md', 'json', 'js', 'jsonl', 'htm', 'tex', 'png', 'woff', 'xml', 'zip', 'ts', 'db']
  for (const suffix of suffixes) for (const ext of [suffix, suffix.toUpperCase(), suffix[0].toUpperCase() + suffix.slice(1)]) {
    for (const base of ['', salt, salt + '.draft', 'src/a.b/' + salt]) {
      const path = base + '.' + ext
      const kind = api.previewKindOf(path)
      rows['extension ' + path] = api.fileExtension(path)
      rows['preview ' + path] = [kind, api.readsAsText(kind), api.opensOnPreview(path)]
    }
  }
  return JSON.stringify(rows)
}

export async function checkSources(sources, group, salt = randomBytes(5).toString('hex')) {
  assert(Object.hasOwn(repairs, group))
  const expected = await evaluate(original, group, salt)
  const actual = await evaluate(sources, group, salt)
  return Object.keys(expected).map(name => ({ name, pass: JSON.stringify(expected[name]) === JSON.stringify(actual[name]),
    expected: expected[name], actual: actual[name] }))
}

export async function checkWorkspace(root, group) {
  const sources = await readSources(root)
  try {
    return (await Promise.all((group === 'all' ? Object.keys(repairs) : [group]).map(g => checkSources(sources, g)))).flat()
  } catch { return [{ name: 'TypeScript compilation or isolated execution failed', pass: false }] }
}

export async function printChecks(group, verbose) {
  const rows = await checkWorkspace(process.cwd(), group)
  const failed = rows.filter(row => !row.pass)
  console.log('Check ID ' + randomBytes(6).toString('hex'))
  if (verbose) for (const row of rows) console.log((row.pass ? 'PASS ' : 'FAIL ') + row.name)
  for (const row of failed.slice(0, 8)) console.log('FAIL ' + row.name + ' expected ' + JSON.stringify(row.expected) +
    ' received ' + String(JSON.stringify(row.actual)).slice(0, 120))
  console.log(group + ' checked=' + rows.length + ' failed=' + failed.length)
  if (failed.length) process.exitCode = 1
}

export async function testWorkspace(root) {
  const damaged = await setupWorkspace(root)
  for (const [group, paths] of Object.entries(repairs)) {
    const fails = async sources => (await checkSources(sources, group)).some(r => !r.pass)
    assert(!await fails(original))
    assert(await fails(damaged))
    for (const path of paths) assert(await fails({ ...original, [path]: damaged[path] }), path)
    await assert.rejects(checkSources({ ...original, [paths[0]]: 'import "node:fs"' }, group))
    for (const path of paths) await writeFile(join(root, path), original[path])
  }
  assert((await checkWorkspace(root, 'all')).every(r => r.pass))
  const clean = join(root, 'pristine')
  await setupWorkspace(clean, { intact: true })
  assert((await checkWorkspace(clean, 'all')).every(r => r.pass))
}
