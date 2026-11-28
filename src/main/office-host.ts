import { spawn } from 'node:child_process'
import { terminateProcessTree } from './process-tree'

// Electron holds the write end of stdin for this worker's lifetime. EOF also
// arrives if main crashes, so the headless office cannot linger in the background.
const [executable, ...args] = process.argv.slice(2)
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const office = spawn(executable, args, {
  env, stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32'
})
let stopping: Promise<void> | undefined
function stop(): void {
  stopping ??= terminateProcessTree(office).catch(() => {
    try { office.kill('SIGKILL') } catch { /* already exited */ }
  })
}
process.stdin.on('end', stop).on('error', stop).resume()
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
office.once('error', () => { process.exitCode = 1 })
office.once('close', code => {
  process.exitCode = code ?? 1
  process.stdin.destroy()
})
