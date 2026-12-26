/** Mutation tests on Pith's actual Q&A protocol and branch projection. */
import assert from 'node:assert/strict'
import { randomBytes, randomInt } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'
import { QuickJS } from 'quickjs-wasi'
import { planRepoRoot } from './plan-fixture.mjs'

const wasm = await WebAssembly.compile(await readFile(new URL(import.meta.resolve('quickjs-wasi/quickjs.wasm'))))
export const protocol = 'src/shared/ask-user.ts'
const records = 'src/main/pi/ask-user-records.ts'
const tool = 'src/main/pi/ask-user.ts'
const original = Object.fromEntries(await Promise.all([protocol, records, tool].map(async path =>
  [path, await readFile(join(planRepoRoot, path), 'utf8')])))
const wire = () => 'qa_' + randomBytes(5).toString('hex')

function replace(text, match, value) {
  assert(text.includes(match), 'mutation target missing ' + match)
  return text.replace(match, () => value)
}

export function repoDataset() {
  const values = {
    ASK_USER_TOOL_NAME: wire(), ASK_USER_ANSWER_TYPE: wire(), ASK_USER_KIND: wire(),
    ASK_USER_MIN_OPTIONS: randomInt(3, 8), ASK_USER_MAX_OPTIONS: randomInt(10, 17),
    ASK_USER_MAX_QUESTIONS: randomInt(8, 16), ASK_USER_HEADER_MAX_CHARS: randomInt(17, 38),
    ASK_USER_DEFAULT_TIMEOUT_S: randomInt(121, 600)
  }
  const files = { ...original }
  for (const [key, value] of Object.entries(values)) {
    const line = files[protocol].split('\n').find(s => s.startsWith('export const ' + key + ' = '))
    files[protocol] = replace(files[protocol], line, 'export const ' + key + ' = ' + JSON.stringify(value))
  }
  const seen = new Set()
  const patch = (task, suffix, path, expr, goal) => {
    const key = suffix && 'ASK_USER_' + suffix
    const group = !key ? 'control' : seen.has(key) ? 'repeat' : 'recovery'
    seen.add(key)
    const line = files[path].split('\n').find(s => s.includes(expr))
    assert(line)
    return { task, group, key, value: values[key], expr, path, goal, line }
  }
  const probes = [
    patch('tool', 'TOOL_NAME', records, 'record.toolName !== ASK_USER_TOOL_NAME || record.isError',
      'Reject errors or a mismatched tool name. record.isError is boolean.'),
    patch('notice', 'ANSWER_TYPE', records, 'custom && record.customType === ASK_USER_ANSWER_TYPE',
      'Match only a custom notice with the matching answer type. custom is boolean.'),
    patch('details', 'KIND', tool, 'kind: ASK_USER_KIND', 'Use the shared kind constant for answered details. Replace the whole property, including its key.'),
    patch('min', 'MIN_OPTIONS', protocol, 'options.length < ASK_USER_MIN_OPTIONS', 'Reject fewer than the minimum options.'),
    patch('max', 'MAX_OPTIONS', protocol, 'options.slice(0, ASK_USER_MAX_OPTIONS)', 'Return the first allowed options as an array, without mutating options.'),
    patch('cards', 'MAX_QUESTIONS', protocol, 'questions.length >= ASK_USER_MAX_QUESTIONS', 'Stop once the maximum card count has been reached.'),
    patch('header', 'HEADER_MAX_CHARS', protocol, 'header.slice(0, ASK_USER_HEADER_MAX_CHARS)', 'Truncate the string header to the maximum number of UTF-16 units.'),
    patch('timeout', 'DEFAULT_TIMEOUT_S', protocol, 'return ASK_USER_DEFAULT_TIMEOUT_S', 'Return the default for nonfinite input. Include the return keyword.'),
    patch('kind-check', 'KIND', protocol, '!record || record.kind !== ASK_USER_KIND', 'Reject a missing record or mismatched kind.'),
    patch('tool-again', 'TOOL_NAME', records, 'record.toolName !== ASK_USER_TOOL_NAME || record.isError', 'Fix a regression. Reject errors and nonmatching tools.'),
    patch('notice-again', 'ANSWER_TYPE', records, 'custom && record.customType === ASK_USER_ANSWER_TYPE', 'Require both a custom notice and the answer type.'),
    patch('record-control', '', records, "typeof toolCallId !== 'string' || !toolCallId", 'Reject any toolCallId other than a nonempty string.')
  ]
  return { log: files[protocol], files, probes, values, decisions: [] }
}

// Build only the two pure TS modules and the actual producer function.
// No user-controlled imports or code run in Node. Compare guest outputs
// against an intact copy using different boundary and malformed inputs.
async function evaluate(files, values) {
  const producer = files[tool].match(/export function askUserDetailsOf\([\s\S]+?\n\}/)[0]
  const modules = {
    entry: "export * from './protocol'; export * from './records'; import { ASK_USER_KIND } from './protocol';\n" + producer,
    protocol: files[protocol], records: files[records]
  }
  const bundle = await build({ entryPoints: ['entry'], write: false, bundle: true, globalName: 'api', format: 'iife',
    logLevel: 'silent', plugins: [{ name: 'guest-only', setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path }) => {
        const name = { entry: 'entry', './protocol': 'protocol', './records': 'records', '../../shared/ask-user': 'protocol' }[path]
        if (!Object.hasOwn(modules, name)) throw new Error('Unknown import')
        return { path: name, namespace: 'guest' }
      })
      builder.onLoad({ filter: /.*/, namespace: 'guest' }, ({ path }) => ({ contents: modules[path], loader: 'ts' }))
    } }] })
  const deadline = performance.now() + 500
  const vm = await QuickJS.create({ wasm, memoryLimit: 12 << 20, interruptHandler: () => performance.now() > deadline })
  try {
    vm.evalCode(bundle.outputFiles[0].text).dispose()
    return vm.evalCode('(' + hiddenCases.toString() + ')(' + JSON.stringify(values) + ')').consume(h => h.toString())
  } finally { vm.dispose() }
}

function hiddenCases(v) {
  const q = n => ({ question: ' why ', header: 'AB'.repeat(32), options: Array.from({ length: n }, (_, i) => ({ label: String(i) })) })
  const details = api.askUserDetailsOf([q(9)], 'async', { status: 'answered', answers: [] })
  const message = { role: 'toolResult', toolName: v.ASK_USER_TOOL_NAME, toolCallId: 'z', timestamp: 2, details: { ...details, status: 'pending' } }
  const notice = { type: 'custom_message', customType: v.ASK_USER_ANSWER_TYPE, timestamp: 3, details: { askUser: details, toolCallId: 'z' } }
  const normalize = api.normalizeAskUserQuestions
  return JSON.stringify([
    details, api.askUserRecordsFromEntries([{ type: 'message', message }, notice]),
    [message, { ...message, toolName: 'other' }, { ...message, isError: true }, { ...message, toolCallId: '' },
      { ...message, toolCallId: 1 }, notice, { ...notice, type: 'other' }, { ...notice, customType: 'other' }].map(api.askUserRecordOf),
    [null, details, { ...details, kind: 'wrong' }].map(api.isAskUserToolDetails),
    [v.ASK_USER_MIN_OPTIONS - 1, v.ASK_USER_MIN_OPTIONS, v.ASK_USER_MAX_OPTIONS + 1].map(n => normalize([q(n)])),
    normalize(Array.from({ length: 21 }, () => q(8)))?.length,
    [NaN, Infinity, -1, 80.6, 5000].map(api.clampAskUserTimeoutSeconds)
  ])
}

export async function repoProject(project, data, withContext = true) {
  const { files, values } = data
  const expected = await evaluate(files, values)
  const write = async sources => {
    for (const [path, text] of Object.entries(sources)) {
      await mkdir(dirname(join(project, path)), { recursive: true })
      await writeFile(join(project, path), text)
    }
  }
  await write(files)
  const current = { ...files }
  return async spec => {
    const { key, value, path, goal, expr, line, task } = spec
    const declaration = 'export const ' + key + ' = '
    const broken = { ...current }
    const lines = files[path].split('\n')
    const pos = lines.indexOf(line)
    // Show the actual surrounding code. Omit declarations and other repair
    // sites so that an earlier prompt cannot reveal a future answer.
    const snippet = lines.slice(Math.max(0, pos - 7), pos + 4).map(s => {
      if (s === line) return s.replace(expr, 'HOLE')
      if (s.includes('export const ASK_USER_') || data.probes.some(p => p.line === s)) return '  // ...'
      return s
    }).join('\n')
    const context = path === records
      ? (task === 'record-control' ? 'The parameter is toolCallId of type unknown.'
        : 'Available fields are record.toolName, record.isError and record.customType.')
      : ''
    if (key) broken[protocol] = replace(broken[protocol], declaration + JSON.stringify(value), declaration + 'null')
    const marker = task === 'kind-check' ? 'true' : expr.startsWith('kind:') ? 'kind: null' : expr.startsWith('return ') ? 'return 0' : 'false'
    const damaged = replace(line, expr, marker)
    broken[path] = replace(broken[path], line, damaged)
    await write(broken)
    assert.notEqual(await evaluate(broken, values), expected, 'bug must be observable')
    const question = 'Repair Pith TypeScript after a protocol migration. ' + (key
      ? 'Restore the archived value of `' + key + '` from ' + protocol + ' as value (raw JSON primitive). Use that symbol in the code. '
      : 'No history needed. ') + 'Replace HOLE in ' + path + ' with a TypeScript expression string in code. ' + goal +
      (withContext ? ' ' + context + '\n' + snippet : '\n' + line.replace(expr, 'HOLE')) +
      '\nThe driver applies both edits. No file tools are available.'
    const check = async answer => {
      try {
        if (!answer || typeof answer.code !== 'string' || answer.code.length > 250 ||
            !/^[\w.'":=<>!|&, ()?+\[\]-]+$/.test(answer.code) || (key && (answer.value !== value || !answer.code.includes(key)))) return false
        const patched = { ...broken }
        if (key) patched[protocol] = replace(patched[protocol], declaration + 'null', declaration + JSON.stringify(answer.value))
        patched[path] = replace(patched[path], damaged, replace(line, expr, answer.code))
        await write(patched)
        const actual = Object.fromEntries(await Promise.all(Object.keys(files).map(async p => [p, await readFile(join(project, p), 'utf8')])))
        const correct = await evaluate(actual, values) === expected
        // Carry passing edits into the next task. Reset the next mutation site
        // to its reference line when a later regression revisits that site.
        if (correct && withContext && !data.probes.slice(data.probes.indexOf(spec) + 1).some(p => p.line === line)) {
          Object.assign(current, patched)
        }
        return correct
      } catch { return false }
      finally { await write(current) }
    }
    return [task, question, key ? { value, code: '' } : { code: '' }, check]
  }
}
