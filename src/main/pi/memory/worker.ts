import { parentPort, workerData } from 'node:worker_threads'
import type { MemoryCall } from './client'
import { MemoryStore } from './store'

let store: MemoryStore | undefined

function execute(store: MemoryStore, call: MemoryCall) {
  switch (call[0]) {
    case 'list': return store.list(call[1])
    case 'get': return store.get(call[1])
    case 'save': return store.save(call[1], call[2], call[3])
    case 'forget': return store.forget(call[1])
    case 'search': return store.search(call[1], call[2], call[3])
    case 'select': return store.select(call[1], call[2], call[3])
    case 'hasRecords': return store.hasRecords()
    case 'lastOrganization': return store.lastOrganization()
    case 'backupForOrganization': return store.backupForOrganization(call[1])
    case 'commitOrganization': return store.commitOrganization(call[1])
  }
}

parentPort!.on('message', ({ id, call }: { id: number; call: MemoryCall }) => {
  try {
    store ??= new MemoryStore(workerData)
    const value = execute(store, call)
    const changed = (call[0] === 'save' || call[0] === 'forget' || call[0] === 'commitOrganization') && (value as { ok: boolean }).ok
    parentPort!.postMessage({ id, value, changed, hasRecords: store.hasRecords() })
  } catch {
    parentPort!.postMessage({ id, error: true })
  }
})
