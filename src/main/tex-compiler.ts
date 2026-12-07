import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, extname, isAbsolute, join } from 'node:path'
import type { TexEngine, TexPreviewFailure } from '../shared/tex-preview'
import { terminateProcessTree } from './process-tree'
import { localSandboxProvider } from './sandbox/local'

const ENGINES: readonly TexEngine[] = ['pdflatex', 'xelatex', 'lualatex']
const MODES: Record<TexEngine, string> = { pdflatex: '-pdf', xelatex: '-pdfxe', lualatex: '-pdflua' }
const FLAGS = ['-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-no-shell-escape']
const LOG_HALF = 32 * 1024

export class TexPreviewError extends Error {
  constructor(readonly failure: TexPreviewFailure) { super(failure.error) }
}

export interface TexCompileRequest {
  path: string
  source: string
  directory: string
  runtime: string
  signal: AbortSignal
}

export type TexCompiler = (request: TexCompileRequest) => Promise<string>

export function texEngineCandidates(source: string): readonly TexEngine[] {
  const head = source.split(/\r?\n/, 40).join('\n')
  for (const [, hint] of head.matchAll(/^[\t \uFEFF]*%[ \t]*![ \t]*tex[ \t]+(?:ts-)?program[ \t]*=[ \t]*(\w+)[ \t]*$/gim)) {
    const engine = ENGINES.find(name => name === hint!.toLowerCase())
    if (engine) return [engine]
  }
  const uncommented = source.replace(/(?<!\\)(?:\\\\)*%[^\r\n]*/g, '')
  const packages = [...uncommented.matchAll(/\\(?:usepackage|RequirePackage|documentclass)\s*(?:\[[^\]]*\]\s*)?\{([^}]+)\}/g)]
    .flatMap(([, names]) => names!.split(',').map(name => name.trim()))
  if (/\\(?:directlua|latelua)\b/.test(uncommented) || packages.some(name => /^(?:luatexja(?:-.*)?|luacode)$/.test(name))) return ['lualatex']
  if (/\\XeTeX\w+/.test(uncommented) || packages.some(name => name === 'xeCJK' || name === 'xltxtra')) return ['xelatex']
  if (packages.some(name => /^(?:ctex(?:art|rep|book|beamer)?|fontspec|unicode-math|polyglossia)$/.test(name)) ||
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(uncommented)) return ['xelatex', 'lualatex']
  return ENGINES
}

function toolDirectories(): string[] {
  const envPath = process.platform === 'win32' ? process.env.Path ?? process.env.PATH : process.env.PATH
  return [...new Set([
    ...(envPath ?? '').split(delimiter).map(directory => directory.replace(/^"(.*)"$/, '$1')),
    ...(process.platform === 'darwin' ? ['/Library/TeX/texbin', '/opt/homebrew/bin'] : []),
    '/usr/local/bin', '/usr/bin', '/bin'
  ].filter(isAbsolute))]
}

async function findTool(tool: TexEngine | 'latexmk', directories: string[]): Promise<string | undefined> {
  const name = process.platform === 'win32' ? tool + '.exe' : tool
  // Do not resolve the executable symlink: TeX chooses its format by argv[0].
  const matches = await Promise.all(directories.map(async directory => {
    const path = join(directory, name)
    try {
      await access(path, process.platform === 'win32' ? constants.F_OK : constants.X_OK)
      if ((await stat(path)).isFile()) return path
    } catch { /* continue looking */ }
  }))
  return matches.find(Boolean)
}

function compilerEnvironment(directories: string[], directory: string, runtime: string): NodeJS.ProcessEnv {
  return {
    PATH: [...new Set(directories)].join(delimiter),
    HOME: homedir(),
    LANG: process.env.LANG ?? 'en_US.UTF-8',
    TMPDIR: directory, TMP: directory, TEMP: directory,
    TEXMFVAR: runtime, TEXMFCACHE: runtime, TEXMFCONFIG: runtime, VARTEXFONTS: runtime,
    XDG_CACHE_HOME: runtime, PAR_GLOBAL_TMPDIR: runtime, PAR_TMPDIR: runtime,
    openout_any: 'p'
  }
}

async function runTool(argv: string[], cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  signal.throwIfAborted()
  const child = spawn(argv[0]!, argv.slice(1), {
    cwd, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']
  })
  let head = '', tail = ''
  const collect = (chunk: string) => {
    const keep = Math.min(chunk.length, LOG_HALF - head.length)
    head += chunk.slice(0, keep)
    tail = (tail + chunk.slice(keep)).slice(-LOG_HALF)
  }
  child.stdout.setEncoding('utf8').on('data', collect)
  child.stderr.setEncoding('utf8').on('data', collect)
  const exited = new Promise<number | null>((resolve, reject) => {
    child.once('close', resolve)
    child.once('error', reject)
  })
  let rejectCancelled!: (reason?: unknown) => void
  const cancelled = new Promise<never>((_, reject) => { rejectCancelled = reject })
  let stopped: Promise<void> | undefined
  const stop = () => {
    stopped ??= terminateProcessTree(child).catch(() => {
      try { child.kill('SIGKILL') } catch { /* already exited */ }
    })
    void stopped.then(() => rejectCancelled(signal.reason))
  }
  signal.addEventListener('abort', stop, { once: true })
  if (signal.aborted) stop()
  try {
    const code = await Promise.race([exited, cancelled])
    signal.throwIfAborted()
    return { code, log: head + (tail ? '\n' + tail : '') }
  } finally {
    signal.removeEventListener('abort', stop)
    await stopped
  }
}

function shortDetail(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, 180)
}

export function texFailureFromLog(log: string): TexPreviewFailure {
  if (/^(?:sandbox-exec|bwrap|landlock-run): /m.test(log)) return { error: 'sandboxUnavailable' }
  if (/^sh:.*\bbiber: (?:command )?not found\b/im.test(log)) return { error: 'dependencyMissing', name: 'Biber' }
  if (/^sh:.*\bbibtex: (?:command )?not found\b/im.test(log)) return { error: 'dependencyMissing', name: 'BibTeX' }
  const missing = /(?:\b(?:file|font)\s+[\x60'"“]([^'"\r\n”]+)['"”](?:\s+(?:cannot be |was )?not found|\s+cannot be found)|\bcan(?:not|'t) find(?: the format file)?\s+[\x60'"“]([^'"\r\n”]+)['"”])/i.exec(log)
  if (missing) return { error: 'dependencyMissing', name: shortDetail(missing[1] ?? missing[2]!) }
  const located = /^[^\n]+?\.(?:tex|sty|cls|cfg|def|fd|bib|bbl):(\d+):[ \t]*([^\r\n]+)/im.exec(log)
  if (located) return { error: 'compilationFailed', line: Number(located[1]), detail: shortDetail(located[2]!) }
  const message = /^(?:! |(?:biber|bibtex): )([^\r\n]+)/im.exec(log)?.[1]
  return message ? { error: 'compilationFailed', detail: shortDetail(message) } : { error: 'compilationFailed' }
}

function requiredEngines(log: string): readonly TexEngine[] | undefined {
  const requirement = /\b(?:requires|(?:must|need to) (?:use|run))\s+(either\s+)?(Xe(?:La)?TeX|Lua(?:La)?TeX)\b/i.exec(log)
  if (!requirement) return
  if (requirement[1]) return ['xelatex', 'lualatex']
  return [requirement[2]!.toLowerCase().startsWith('lua') ? 'lualatex' : 'xelatex']
}

export const compileTex: TexCompiler = async ({ path, source, directory, runtime, signal }) => {
  const candidates = texEngineCandidates(source)
  const directories = toolDirectories().filter(folder => folder !== dirname(path))
  const [engines, latexmk] = await Promise.all([
    Promise.all(candidates.map(async name => ({ name, executable: await findTool(name, directories) }))),
    findTool('latexmk', directories)
  ])
  signal.throwIfAborted()

  const available = engines.filter((engine): engine is { name: TexEngine; executable: string } => !!engine.executable)
  let selected = available[0]
  if (!selected) throw new TexPreviewError({ error: 'engineMissing', engine: candidates.length === 1 ? candidates[0] : undefined })

  const cwd = dirname(path)
  const filename = basename(path)
  // The leading ./ disambiguates names starting with a switch or a TeX command.
  const input = './' + filename
  for (let attempt = 0; attempt < 2; attempt++) {
    const { name, executable } = selected
    const output = join(directory, name)
    await mkdir(output)
    const actualExecutable = await realpath(executable)
    const miktex = /miktex/i.test(actualExecutable)
    const useLatexmk = !!latexmk && !miktex
    const env = compilerEnvironment([dirname(executable), ...directories], directory, runtime)
    const options = [...FLAGS, miktex ? '--dont-parse-first-line' : '-no-parse-first-line']
    const luaFlags = name === 'lualatex' ? ['--no-socket'] : []
    const latexmkLua = luaFlags.length ? ['-e', '$lualatex = "lualatex --no-socket %O %S";'] : []
    const argv = useLatexmk
      ? [latexmk, '-norc', '-view=none', MODES[name], ...latexmkLua, ...options, `-outdir=${output}`, input]
      : [executable, ...options, ...luaFlags, ...(miktex ? ['--disable-installer'] : []), `-output-directory=${output}`, input]
    const confined = localSandboxProvider().confineToScratch(argv, [directory, runtime])
    if (!confined) throw new TexPreviewError({ error: 'sandboxUnavailable' })

    let result = await runTool(confined, cwd, env, signal)
    if (result.code !== 0 && attempt === 0 && candidates.length > 1) {
      const required = requiredEngines(result.log)
      if (required && !required.includes(name)) {
        const fallback = available.find(engine => required.includes(engine.name))
        if (!fallback) throw new TexPreviewError({ error: 'engineMissing', engine: required.length === 1 ? required[0] : undefined })
        selected = fallback
        continue
      }
    }
    if (result.code === 0 && !useLatexmk) {
      if (/Please \(re\)run Biber|No file [^\r\n]+\.bbl\./i.test(result.log)) {
        throw new TexPreviewError({ error: 'dependencyMissing', name: 'latexmk' })
      }
      if (/Rerun to get (?:cross-references|outlines)|Label\(s\) may have changed/i.test(result.log)) {
        result = await runTool(confined, cwd, env, signal)
      }
    }
    if (result.code !== 0) throw new TexPreviewError(texFailureFromLog(result.log))
    return join(output, basename(filename, extname(filename)) + '.pdf')
  }
  throw new TexPreviewError({ error: 'compilationFailed' })
}
