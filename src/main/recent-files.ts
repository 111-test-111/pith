import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { app, ipcMain } from 'electron'
import type { FileBrowserRequest } from '../shared/types'
import { resolveFilePath } from './file-path'

const RECENT_FILES_LIMIT = 5

async function readRecentFiles(journal: string): Promise<string[]> {
  const file = await open(journal, 'r').catch(error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (!file) return []
  try {
    if ((await file.stat()).size > 1024 * 1024) return []
    const text = await file.readFile('utf8')
    let saved: unknown
    try { saved = JSON.parse(text) } catch { return [] }
    if (!Array.isArray(saved)) return []
    const paths = saved.filter((path): path is string =>
      typeof path === 'string' && isAbsolute(path) && !path.includes('\0'))
    return [...new Set(paths)].slice(0, RECENT_FILES_LIMIT)
  } finally { await file.close() }
}

export function registerRecentFilesIpc(onChanged: () => void, isDefaultWorkspace: (cwd: string) => boolean = () => false): () => Promise<void> {
  const directory = join(app.getPath('userData'), 'recent-files')
  const pending = new Map<string, Promise<void>>()
  let accepting = true

  // Reads, opens and clears share a queue per project. A slow file check can
  // finish after a session switch without changing its owner or click order.
  function inProject<T>(cwd: string, work: (journal: string) => Promise<T>): Promise<T> | undefined {
    if (!accepting) return
    const project = resolveFilePath({ cwd, path: '.' })
    if (isDefaultWorkspace(project)) return
    const journal = join(directory, `${createHash('sha256').update(project).digest('hex')}.json`)
    const result = (pending.get(journal) ?? Promise.resolve()).then(() => work(journal))
    const settled = result.then(() => {}, () => {})
    pending.set(journal, settled)
    void settled.then(() => { if (pending.get(journal) === settled) pending.delete(journal) })
    return result
  }

  ipcMain.handle('files:listRecent', (_event, cwd: string) => inProject(cwd, readRecentFiles) ?? [])
  ipcMain.handle('files:recordRecent', (_event, request: FileBrowserRequest) => inProject(request.cwd, async journal => {
    const path = resolveFilePath(request)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) return
    const paths = await readRecentFiles(journal)
    if (paths[0] === path) return
    const updated = [path, ...paths.filter(previous => previous !== path)].slice(0, RECENT_FILES_LIMIT)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const temporary = `${journal}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, JSON.stringify(updated), { mode: 0o600, flag: 'wx', flush: true })
      await rename(temporary, journal)
    } finally { await rm(temporary, { force: true }).catch(() => {}) }
    onChanged()
  }))
  ipcMain.handle('files:clearRecent', (_event, cwd: string) => inProject(cwd, async journal => {
    await rm(journal, { force: true })
    onChanged()
  }))

  return async () => {
    accepting = false
    await Promise.all(pending.values())
  }
}
