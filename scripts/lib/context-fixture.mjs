import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function setFileReferences(f, enabled) {
  const path = join(f.userData, 'app-settings.json')
  const settings = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...settings, referenceLargeFiles: enabled }))
}

export async function send(f, text, files = []) {
  const start = f.events.length
  const sessionPath = f.managed.path
  assert.deepEqual(f.app.prompt({ sessionPath, text, images: [], files }), { accepted: true })
  const deadline = Date.now() + 90000
  while (!f.events.slice(start).some(e => e.sessionPath === sessionPath && e.type === 'agent_settled' && !e.continuing)) {
    if (Date.now() >= deadline || f.events.slice(start).some(e => e.type === 'pi_error')) throw new Error('Prompt failed to settle')
    await delay(20)
  }
  const reply = f.session.messages.findLast(m => m.role === 'assistant')
  if (!reply || reply.stopReason === 'error') throw new Error('Model request failed')
  return reply.content.filter(b => b.type === 'text').map(b => b.text).join('')
}
