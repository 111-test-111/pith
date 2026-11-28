/** Exercise the actual LibreOffice CLI, the built process guard, and completed PDFs. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { zipFixture } from './lib/file-preview-fixtures.mjs'

const repo = fileURLToPath(new URL('../', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'pith-office-native-'))
const scratch = join(temp, 'scratch')
await mkdir(scratch)
Object.assign(process.env, { TMPDIR: scratch, TMP: scratch, TEMP: scratch })

function wordFile(label) {
  const rels = 'http://schemas.openxmlformats.org/'
  return zipFixture([
    { name: '[Content_Types].xml', data: '<Types xmlns="' + rels + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: '<Relationships xmlns="' + rels + 'package/2006/relationships"><Relationship Id="rId1" Type="' + rels + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: '<w:document xmlns:w="' + rels + 'wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + label + ' first</w:t><w:br w:type="page"/><w:t>' + label + ' second</w:t></w:r></w:p></w:body></w:document>' }
  ])
}

async function checkPages(file, label) {
  const task = getDocument({ data: new Uint8Array(await readFile(file)), useSystemFonts: true })
  try {
    const pdf = await task.promise
    assert.equal(pdf.numPages, 2)
    for (const [index, suffix] of ['first', 'second'].entries()) {
      const page = await pdf.getPage(index + 1)
      const text = (await page.getTextContent()).items.map(item => item.str).join('').trim()
      assert.equal(text, label + ' ' + suffix)
    }
  } finally { await task.destroy() }
}

async function until(predicate, message) {
  for (let i = 0; i < 400; i++) {
    const value = await predicate()
    if (value) return value
    await delay(50)
  }
  assert.fail(message)
}

function alive(pid) {
  try { process.kill(pid, 0); return true }
  catch (error) { if (error.code === 'ESRCH') return false; throw error }
}

async function resident(root) {
  for (const entry of await readdir(root)) {
    if (!entry.startsWith('profile-')) continue
    const profile = join(root, entry)
    const marker = await readFile(join(profile, 'engine.pid'), 'utf8').catch(() => '')
    const pid = Number(marker)
    if (Number.isSafeInteger(pid) && pid > 0 && alive(pid)) return { pid, profile }
  }
}

let host
try {
  const bundle = join(temp, 'office-converter.mjs')
  await build({
    entryPoints: [join(repo, 'src/main/office-converter.ts')], outfile: bundle,
    bundle: true, platform: 'node', format: 'esm', logLevel: 'silent',
    // Resolve the helper exactly where Electron main loads the production entry.
    define: { 'import.meta.url': JSON.stringify(pathToFileURL(join(repo, 'out/main/index.mjs')).href) }
  })
  const { OfficeConverters, officeConverterCandidates } = await import(pathToFileURL(bundle))
  host = new OfficeConverters()
  const convert = await host.find()
  if (!convert) {
    console.log('SKIP: LibreOffice is not installed')
  } else {
    const names = ['Initial', 'Next', 'Parallel']
    for (const label of names) await writeFile(join(temp, label + '.docx'), wordFile(label))
    const run = async (label, signal = AbortSignal.timeout(45_000)) => {
      const out = await mkdtemp(join(temp, 'export-'))
      await convert(join(temp, label + '.docx'), out, signal)
      return join(out, label + '.pdf')
    }
    const interrupted = host.warmup()
    await host.reset()
    await interrupted
    assert.deepEqual(await readdir(scratch), [], 'disabling during discovery must not start a late engine')
    await Promise.all([host.warmup(), host.warmup()])
    const canReuseEngine = process.platform !== 'win32' || extname(officeConverterCandidates('win32', process.env, homedir()).find(existsSync) ?? '').toLowerCase() === '.com'
    if (!canReuseEngine) await checkPages(await run('Initial'), 'Initial')
    const [entry] = (await readdir(scratch)).filter(name => name.startsWith('pith-office-converters-'))
    const root = join(scratch, entry)
    if (canReuseEngine) {
      const first = await resident(root)
      assert.ok(first, 'the engine is ready before any user file is opened')
      assert.equal(existsSync(join(first.profile, 'warmup')), false, 'completed probe inputs and PDFs are discarded')
      await checkPages(await run('Initial'), 'Initial')
      console.log('PASS: preheating starts one private engine before the first user document')
      await delay(61_000)
      assert.equal((await resident(root))?.pid, first.pid, 'the engine survived the former 60-second idle deadline')
      await checkPages(await run('Next'), 'Next')
      assert.equal((await resident(root))?.pid, first.pid)
      console.log('PASS: the same engine serves complete PDFs after more than one idle minute')
      if (process.platform !== 'win32') {
        // Pause only the engine under this test's private root. The independent
        // conversion must finish while the first remains held and cancellable.
        process.kill(first.pid, 'SIGSTOP')
        const controller = new AbortController()
        const held = run('Initial', controller.signal)
        const cancelled = assert.rejects(held, { name: 'AbortError' })
        try {
          await delay(100)
          await checkPages(await run('Parallel'), 'Parallel')
        } finally {
          controller.abort()
          await cancelled
        }
        await until(() => !alive(first.pid), 'cancelling a forwarded export left the engine alive')
        const replacement = await until(() => resident(root), 'no replacement after cancellation')
        await host.warmup()
        await checkPages(await run('Initial'), 'Initial')
        process.kill(replacement.pid, 'SIGKILL')
        await until(() => !alive(replacement.pid), 'the test engine did not exit')
        await until(() => resident(root), 'an idle crash did not start a replacement before the next request')
        await host.warmup()
        await checkPages(await run('Parallel'), 'Parallel')
        console.log('PASS: concurrent exports are independent and the next file recovers from a cancellation or engine crash')
      }
      const last = await until(() => resident(root), 'no engine to dispose')
      await host.reset()
      assert.equal(alive(last.pid), false)
    } else {
      await checkPages(await run('Next'), 'Next')
      await host.reset()
    }
    assert.equal(existsSync(root), false)
    console.log('PASS: resetting releases the private converter workspace')
  }
} finally {
  await host?.reset()
  await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
}
