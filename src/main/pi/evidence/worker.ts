import { parentPort, workerData } from 'node:worker_threads'
import { EvidenceIndex, type EvidenceQuery } from './index'

const index = new EvidenceIndex(workerData)
parentPort!.on('message', ({ id, query }: { id: number; query: EvidenceQuery }) => {
  try { parentPort!.postMessage({ id, result: index.query(query) }) }
  catch { parentPort!.postMessage({ id }) }
})
parentPort!.on('close', () => index.close())
