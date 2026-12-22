import { execFile } from 'node:child_process'
import { open, readdir, stat, realpath } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type { FileBrowserError, FileBrowserRequest, FileDirectoryDTO, FileDocumentDTO, FileGitDiffDTO, FilePathKind, FileTreeSearchDTO, FileTreeSearchRequest } from '../shared/types'
import { fileSearchExpression, hasWholeWordBoundaries, pathWildcardMatcher, unescapeFileWildcards } from '../shared/file-search'
import { previewKindOf, readsAsText, textReadLimit } from '../shared/preview'
import { resolveFilePath } from './file-path'
import { decodeFileText } from './text-decoding'
import type { TextEncoding } from '../shared/file-preview'

const exec = promisify(execFile)
const PAGE_SIZE = 300

async function readTreeEntries(path: string) {
  return (await readdir(path, { withFileTypes: true })).filter(entry => entry.name !== '.git' && entry.name !== '.DS_Store')
}

function errorCode(error: unknown): FileBrowserError {
  return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable'
}

async function git(cwd: string, args: string[], diffExit = false): Promise<string> {
  const result = await exec('git', ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotePath=false', '-c', 'color.ui=false', ...args], {
    cwd, encoding: 'utf8', timeout: 5000, maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' }
  }).catch(error => {
    if (diffExit && error.code === 1 && typeof error.stdout === 'string') return { stdout: error.stdout }
    throw error
  })
  return result.stdout
}

async function gitRoot(path: string): Promise<string | null> {
  // A deleted file (including one whose parent was removed) still has a diff.
  let dir = dirname(path)
  while (true) {
    try { if ((await stat(dir)).isDirectory()) break } catch { /* climb */ }
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
  return git(dir, ['rev-parse', '--show-toplevel']).then(value => value.trimEnd()).catch(() => null)
}

async function physicalFilePath(path: string): Promise<string> {
  // Git reports a physical root, while a workspace may use /var → /private/var
  // or another directory alias. Preserve the final symlink as a Git entry.
  let parent = dirname(path)
  while (true) {
    try { return resolve(await realpath(parent), relative(parent, path)) } catch {
      const next = dirname(parent)
      if (next === parent) return path
      parent = next
    }
  }
}

/** Bounded decoder shared by source panes and archive thumbnails. Callers gate
 * document reads through readsAsText before using it. */
export async function readFileText(path: string, limit: number, encoding: TextEncoding = 'auto'): Promise<Pick<FileDocumentDTO, 'text' | 'encoding' | 'size' | 'truncated' | 'error'>> {
  // O_NONBLOCK keeps FIFO/device paths from hanging the Electron main process.
  const { constants } = await import('node:fs')
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (!info.isFile()) return { size: 0, truncated: false, error: info.isDirectory() ? 'directory' : 'unreadable' }
    const buffer = Buffer.alloc(limit + 1)
    let bytesRead = 0
    while (bytesRead < buffer.length) {
      const read = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead)
      if (!read.bytesRead) break
      bytesRead += read.bytesRead
    }
    const truncated = bytesRead > limit || info.size > limit
    const bytes = buffer.subarray(0, Math.min(bytesRead, limit))
    const decoded = decodeFileText(bytes, truncated, encoding)
    return decoded ? { ...decoded, size: info.size, truncated } : { size: info.size, truncated: false, error: 'binary' }
  } finally { await handle.close() }
}

/** Resolve a path solely to pick the folder vs file icon for links. */
export async function filePathKind(request: FileBrowserRequest): Promise<FilePathKind> {
  try {
    const info = await stat(resolveFilePath(request))
    if (info.isDirectory()) return 'directory'
    if (info.isFile()) return 'file'
    return 'other'
  } catch {
    return 'other'
  }
}

export async function listFileDirectory(request: FileBrowserRequest, offset = 0): Promise<FileDirectoryDTO> {
  let path = ''
  try {
    path = resolveFilePath(request)
    const entries = (await readTreeEntries(path))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, 'en', { numeric: true }))
    const start = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0
    // Do not expand symlink directories: cycles and outside trees remain links.
    return { path, entries: entries.slice(start, start + PAGE_SIZE).map(entry => ({ name: entry.name, path: resolve(path, entry.name).split(sep).join('/'), directory: entry.isDirectory(), symlink: entry.isSymbolicLink() })),
      ...(start + PAGE_SIZE < entries.length ? { nextOffset: start + PAGE_SIZE } : {}) }
  } catch (error) { return { path, entries: [], error: errorCode(error) } }
}

function matchesFilePath(expression: RegExp, text: string, wholeWord: boolean): boolean {
  expression.lastIndex = 0
  if (!wholeWord) return expression.test(text)
  let match: RegExpExecArray | null
  while ((match = expression.exec(text))) {
    const end = match.index + match[0].length
    if (hasWholeWordBoundaries(text, match.index, end)) return true
    if (end === match.index) expression.lastIndex += (text.codePointAt(end) ?? 0) > 0xffff ? 2 : 1
  }
  return false
}

/** Runs in a disposable worker because filename patterns can backtrack. */
export async function searchFileTree({ cwd, query, options }: FileTreeSearchRequest): Promise<FileTreeSearchDTO> {
  const paths: string[] = []
  try {
    const root = resolveFilePath({ cwd, path: '.' })
    const needle = options.regex ? query : (sep === '\\' ? query.replaceAll('\\', '/') : query).trim().normalize()
    if (!needle) return { paths, truncated: false }
    let matches: (path: string, name: string) => boolean
    try {
      const wildcard = !options.regex && pathWildcardMatcher(needle, options.matchCase)
      if (wildcard) matches = path => wildcard(path.normalize())
      else {
        const expression = fileSearchExpression(options.regex ? needle : unescapeFileWildcards(needle), options)
        // Anchored regular expressions can target a basename inside any folder.
        matches = options.regex
          ? (path, name) => matchesFilePath(expression, path, options.wholeWord) || path !== name && matchesFilePath(expression, name, options.wholeWord)
          : path => matchesFilePath(expression, path.normalize(), options.wholeWord)
      }
    } catch { return { paths, truncated: false, error: 'invalidRegex' } }
    const pending = ['']
    while (pending.length) {
      const prefix = pending.pop()!
      const entries = await readTreeEntries(resolve(root, prefix)).catch(error => {
        if (!prefix) throw error
        return []
      })
      for (const entry of entries) {
        const path = prefix + entry.name
        // Match the browser's tree: symlinks appear as leaves and are never descended into.
        if (entry.isDirectory()) { pending.push(path + '/'); continue }
        if (matches(path, entry.name)) {
          if (paths.length === PAGE_SIZE) return { paths, truncated: true }
          paths.push(path)
        }
      }
    }
    return { paths, truncated: false }
  } catch { return { paths: [], truncated: false, error: 'unavailable' } }
}

export async function readFileDocument(request: FileBrowserRequest): Promise<FileDocumentDTO> {
  let path = '', root: string | null = null
  try {
    path = resolveFilePath(request)
    // The routing table decides whether this path is text at all. A medium, a
    // PDF, a spreadsheet or a font read as a 512 KiB document would come back
    // as "binary" — or, for a 2 GiB video, as its first 512 KiB claiming to be
    // a file. This is the invariant, not a renderer convention: `shared/preview.ts`
    // is what the pane dispatches on, so the two cannot disagree.
    const kind = previewKindOf(path)
    // Git discovery and the bounded read are independent; don't put a child
    // process round trip in front of the first source buffer.
    const [gitDirectory, content] = await Promise.all([
      gitRoot(path),
      readsAsText(kind)
        ? readFileText(path, textReadLimit(kind), request.encoding).catch(error => ({ size: 0, truncated: false, error: errorCode(error) }))
        : Promise.resolve({ size: 0, truncated: false, error: 'binary' as const })
    ])
    root = gitDirectory
    return { path, relativePath: relative(request.cwd, path), gitRoot: root, ...content }
  } catch (error) {
    return { path, relativePath: path, gitRoot: root, size: 0, truncated: false, error: errorCode(error) }
  }
}

/** HEAD → working file includes staged and unstaged changes. Git itself handles
 * renames/deletions and attributes; external diff/textconv programs never run. */
export async function readFileGitDiff(request: FileBrowserRequest): Promise<FileGitDiffDTO> {
  let root: string | null = null
  try {
    const path = resolveFilePath(request)
    root = await gitRoot(path)
    if (!root) return { gitRoot: null, patch: '', binary: false }
    const rel = relative(root, await physicalFilePath(path))
    let existsAtHead = false
    try { await git(root, ['cat-file', '-e', `HEAD:${rel.replaceAll('\\', '/')}`]); existsAtHead = true } catch { /* unborn HEAD or new file */ }
    if (existsAtHead) {
      const patch = await git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=3', 'HEAD', '--', rel])
      return { gitRoot: root, patch, binary: /^Binary files .* differ$/m.test(patch) }
    }
    // Untracked files and newly staged files are additions relative to HEAD.
    const content = await readFileText(path, textReadLimit(previewKindOf(path))).catch(error => {
      if (errorCode(error) === 'missing') return null
      throw error
    })
    // A staged addition may be gone from the working tree already. Neither
    // endpoint of the HEAD comparison then contains the file.
    if (!content) return { gitRoot: root, patch: '', binary: false }
    if (content.error) return { gitRoot: root, patch: '', binary: content.error === 'binary', error: content.error === 'binary' ? undefined : content.error }
    if (content.truncated) return { gitRoot: root, patch: '', binary: false, error: 'tooLarge' }
    const patch = await git(root, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--unified=3', '--', '/dev/null', rel], true)
    return { gitRoot: root, patch, binary: /^Binary files .* differ$/m.test(patch) }
  } catch (error) {
    return { gitRoot: root, patch: '', binary: false, error: (error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'tooLarge' : 'git' }
  }
}
