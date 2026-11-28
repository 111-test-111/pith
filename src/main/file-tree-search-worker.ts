import { parentPort, workerData } from 'node:worker_threads'
import type { FileTreeSearchRequest } from '../shared/types'
import { searchFileTree } from './file-browser'

if (parentPort) {
  parentPort.postMessage(await searchFileTree(workerData as FileTreeSearchRequest))
  parentPort.close()
}
