import { ipcMain } from 'electron'
import { Worker } from 'node:worker_threads'
import type { FileTreeSearchDTO, FileTreeSearchRequest } from '../shared/types'

const EMPTY_RESULT: FileTreeSearchDTO = { paths: [], truncated: false }
const REGEX_DEADLINE_MS = 5000

function runSearch(workerUrl: string | URL, request: FileTreeSearchRequest, signal: AbortSignal): Promise<FileTreeSearchDTO> {
  return new Promise(resolve => {
    const unavailable: FileTreeSearchDTO = { ...EMPTY_RESULT, error: 'unavailable' }
    let worker: Worker
    try { worker = new Worker(workerUrl, { workerData: request }) }
    catch { resolve(unavailable); return }
    let settled = false
    const finish = (result: FileTreeSearchDTO) => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      signal.removeEventListener('abort', abort)
      void worker.terminate().catch(() => {})
      resolve(result)
    }
    const abort = () => finish(EMPTY_RESULT)
    const deadline = request.options?.regex ? setTimeout(() => finish({ ...EMPTY_RESULT, error: 'timeout' }), REGEX_DEADLINE_MS) : undefined
    worker.once('message', finish)
    worker.once('error', () => finish(unavailable))
    worker.once('exit', () => finish(unavailable))
    signal.addEventListener('abort', abort, { once: true })
  })
}

export function registerFileTreeSearchIpc(workerUrl: string | URL): void {
  const searches = new Map<number, { id: string; controller: AbortController }>()
  ipcMain.handle('files:searchTree', async ({ sender }, request: FileTreeSearchRequest) => {
    if (typeof request?.id !== 'string') return { ...EMPTY_RESULT, error: 'unavailable' }
    const owner = sender.id
    searches.get(owner)?.controller.abort()
    const controller = new AbortController()
    searches.set(owner, { id: request.id, controller })
    const abort = () => controller.abort()
    sender.once('destroyed', abort)
    try { return await runSearch(workerUrl, request, controller.signal) }
    finally {
      sender.removeListener('destroyed', abort)
      if (searches.get(owner)?.controller === controller) searches.delete(owner)
    }
  })
  ipcMain.on('files:cancelTreeSearch', ({ sender }, id: string) => {
    const search = searches.get(sender.id)
    if (search && search.id === id) search.controller.abort()
  })
}
