import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/** Only used for children launched by the caller, in their own POSIX group. */
export async function terminateProcessTree(child: ChildProcess): Promise<void> {
  const pid = child.pid
  if (!pid) return
  if (process.platform === 'win32') {
    if (child.exitCode !== null || child.signalCode !== null) return
    await new Promise<void>((resolve, reject) => {
      const killer = spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      const timer = setTimeout(() => { killer.kill(); reject(new Error('Process tree cleanup timed out')) }, 3000)
      killer.once('error', error => { clearTimeout(timer); reject(error) })
      killer.once('close', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Process tree cleanup failed')) })
    })
    return
  }
  const signal = (value: NodeJS.Signals | 0): boolean => {
    try { process.kill(-pid, value); return true }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return true
      throw error
    }
  }
  if (!signal('SIGTERM')) return
  let deadline = Date.now() + 500
  while (signal(0) && Date.now() < deadline) await delay(20)
  if (!signal(0)) return
  signal('SIGKILL')
  deadline = Date.now() + 1500
  while (signal(0) && Date.now() < deadline) await delay(20)
  if (signal(0)) throw new Error('Process group did not exit')
}
