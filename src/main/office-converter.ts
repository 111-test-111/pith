import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, copyFile, mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, join, posix, win32 } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { prepareMacOfficeLauncher } from './office-macos'
import { terminateProcessTree } from './process-tree'

type OfficeConverter = (input: string, output: string, signal: AbortSignal) => Promise<void>
export interface OfficeConverterHost {
  warmup(): Promise<void>
  find(): Promise<OfficeConverter | undefined>
  reset(): Promise<void>
}

interface Installation {
  executable: string
  key: string
}

interface ConverterResources {
  root?: Promise<string>
  launchers: Map<string, Promise<string>>
  profiles: Map<string, string[]>
  running: Set<Promise<void>>
  abort: AbortController
  resident?: ResidentSlot
  retry?: { key: string; timer: ReturnType<typeof setTimeout> }
  retryMs: number
}

interface ResidentSlot {
  key: string
  engine?: ResidentOffice
  busy: boolean
  startup?: Promise<void>
  retiring?: Promise<void>
}

const RESIDENT_START_MS = 30_000
const FIRST_RETRY_MS = 5_000
const MAX_RETRY_MS = 5 * 60_000

// Each private profile retains LibreOffice's initialization data across jobs.
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
  <item oor:path="/org.openoffice.Office.Common/Security/Scripting">
    <prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>
    <prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop>
    <prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop>
  </item>
</oor:items>`

export function officeConverterCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string, optEntries: string[] = []): string[] {
  const windows = platform === 'win32'
  const path = windows ? win32 : posix
  const searchPath = windows ? env.Path ?? env.PATH : env.PATH
  const directories = (searchPath ?? '').split(path.delimiter).map(directory => directory.replace(/^"(.*)"$/, '$1'))
  if (windows) {
    const programRoots = [env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)'],
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]
    for (const root of programRoots) {
      if (root && path.isAbsolute(root)) directories.push(path.join(root, 'LibreOffice', 'program'))
    }
  } else if (platform === 'darwin') {
    const bundle = 'LibreOffice.app/Contents/MacOS'
    directories.push(path.join('/Applications', bundle), path.join(home, 'Applications', bundle), '/opt/homebrew/bin', '/usr/local/bin')
  } else {
    directories.push('/usr/bin', '/usr/local/bin', '/usr/lib/libreoffice/program', '/usr/lib64/libreoffice/program')
    // The Document Foundation's Linux packages install versioned trees in /opt.
    const byVersion = new Intl.Collator('en', { numeric: true })
    const packages = optEntries.filter(name => /^libreoffice(?:-?\d+(?:\.\d+)*)?$/i.test(name))
      .sort((a, b) => byVersion.compare(b, a))
    directories.push(...packages.map(name => path.join('/opt', name, 'program')))
  }
  const names = windows ? ['soffice.com', 'soffice.exe'] : ['soffice', 'libreoffice']
  return [...new Set(directories.filter(directory => path.isAbsolute(directory)).flatMap(directory => names.map(name => path.join(directory, name))))]
}

async function findInstallation(): Promise<Installation | undefined> {
  const mac = process.platform === 'darwin'
  const optEntries = process.platform === 'linux' ? await readdir('/opt').catch(() => []) : []
  const candidates = officeConverterCandidates(process.platform, process.env, homedir(), optEntries)
  const available = await Promise.all(candidates.map(async candidate => {
    try {
      await access(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK)
      // Package managers can put a shell wrapper on PATH. The background
      // launcher needs the real executable from the installed app bundle.
      const executable = mac ? await realpath(candidate) : candidate
      if (mac && !dirname(executable).endsWith('.app/Contents/MacOS')) return
      const info = await stat(executable, { bigint: true })
      if (info.isFile()) {
        return { executable, key: [executable, info.dev, info.ino, info.size, info.ctimeNs].join('\0') }
      }
    } catch { /* absent installation */ }
  }))
  return available.find(installation => installation !== undefined)
}

/** Keep one engine warm between exports. Concurrent jobs retain exclusive
 * processes and profiles, so a slow document cannot serialize other panes. */
export class OfficeConverters implements OfficeConverterHost {
  private resources?: ConverterResources

  private current(): ConverterResources {
    return this.resources ??= {
      launchers: new Map(), profiles: new Map(), running: new Set(), abort: new AbortController(), retryMs: FIRST_RETRY_MS
    }
  }

  private directory(resources: ConverterResources): Promise<string> {
    return resources.root ??= mkdtemp(join(tmpdir(), 'pith-office-converters-')).catch(error => {
      resources.root = undefined
      throw error
    })
  }

  private track(resources: ConverterResources, work: Promise<void>): Promise<void> {
    const job = work.finally(() => resources.running.delete(job))
    resources.running.add(job)
    return job
  }

  warmup(): Promise<void> {
    const resources = this.current()
    return this.track(resources, findInstallation().then(installation => {
      if (installation) return this.ensureResident(resources, installation)
    }))
  }

  async find(): Promise<OfficeConverter | undefined> {
    const installation = await findInstallation()
    if (!installation) return
    return (input, output, signal) => {
      signal.throwIfAborted()
      const resources = this.current()
      return this.track(resources, this.run(resources, installation, input, output, AbortSignal.any([signal, resources.abort.signal])))
    }
  }

  async reset(): Promise<void> {
    const resources = this.resources
    this.resources = undefined
    if (!resources) return
    resources.abort.abort()
    clearTimeout(resources.retry?.timer)
    if (resources.resident) void this.retire(resources, resources.resident)
    await Promise.allSettled(resources.running)
    const root = await resources.root?.catch(() => undefined)
    if (root) await removeScratch(root)
  }

  private async run(resources: ConverterResources, installation: Installation, input: string, output: string, signal: AbortSignal): Promise<void> {
    const root = await this.directory(resources)
    signal.throwIfAborted()
    const launcher = await this.launcher(resources, installation, root)
    signal.throwIfAborted()
    const current = resources.resident
    if (current?.engine && !current.busy && current.key === installation.key) {
      current.busy = true
      try {
        await current.engine.export([input], output, signal)
        signal.throwIfAborted()
        current.busy = false
        return
      } catch {
        await this.retire(resources, current)
        void this.ensureResident(resources, installation)
        signal.throwIfAborted()
        // A crashed engine may have started writing this job's private output.
        await rm(join(output, basename(input, extname(input)) + '.pdf'), { force: true })
      }
    }

    let profiles = resources.profiles.get(installation.key)
    if (!profiles) resources.profiles.set(installation.key, profiles = [])
    const profile = profiles.pop() ?? await createProfile(root)
    try {
      await convert(launcher, [input], profile, output, signal)
      signal.throwIfAborted()
    } catch (error) {
      await removeScratch(profile)
      throw error
    }
    profiles.push(profile)
    // Also covers LibreOffice being installed while the app is open.
    void this.ensureResident(resources, installation)
  }

  private ensureResident(resources: ConverterResources, installation: Installation): Promise<void> {
    if (resources.abort.signal.aborted || resources.retry?.key === installation.key ||
        (process.platform === 'win32' && extname(installation.executable).toLowerCase() !== '.com')) return Promise.resolve()
    if (resources.retry) {
      clearTimeout(resources.retry.timer)
      resources.retry = undefined
      resources.retryMs = FIRST_RETRY_MS
    }
    const current = resources.resident
    if (current) {
      if (current.key === installation.key || current.busy) return current.startup ?? Promise.resolve()
      void this.retire(resources, current)
    }
    const slot: ResidentSlot = { key: installation.key, busy: true }
    resources.resident = slot
    slot.startup = this.track(resources, this.warm(resources, slot, installation))
    return slot.startup
  }

  private async warm(resources: ConverterResources, slot: ResidentSlot, installation: Installation): Promise<void> {
    const signal = resources.abort.signal
    let profile: string | undefined
    try {
      const root = await this.directory(resources)
      const launcher = await this.launcher(resources, installation, root)
      signal.throwIfAborted()
      profile = await createProfile(root)
      signal.throwIfAborted()
      slot.engine = new ResidentOffice(launcher, profile)
      await slot.engine.start(signal)
      signal.throwIfAborted()
      slot.busy = false
      resources.retryMs = FIRST_RETRY_MS
      // A running job owns its own cancellation/retry. An idle crash needs
      // a replacement even if nobody opens a document afterwards.
      void slot.engine.exited.then(async () => {
        if (resources.resident !== slot || slot.busy) return
        await this.retire(resources, slot)
        await this.ensureResident(resources, installation)
      })
    } catch {
      if (!signal.aborted && resources.resident === slot) {
        const timer = setTimeout(() => {
          resources.retry = undefined
          void this.ensureResident(resources, installation)
        }, resources.retryMs)
        timer.unref()
        resources.retry = { key: slot.key, timer }
        resources.retryMs = Math.min(resources.retryMs * 2, MAX_RETRY_MS)
      }
      await this.retire(resources, slot)
      if (!slot.engine && profile) await removeScratch(profile)
    }
  }

  private retire(resources: ConverterResources, slot: ResidentSlot): Promise<void> {
    if (slot.retiring) return slot.retiring
    if (resources.resident === slot) resources.resident = undefined
    if (!slot.engine) return Promise.resolve()
    const cleanup = slot.engine.stop().finally(() => resources.running.delete(cleanup))
    slot.retiring = cleanup
    resources.running.add(cleanup)
    return cleanup
  }

  private launcher(resources: ConverterResources, installation: Installation, root: string): string | Promise<string> {
    if (process.platform !== 'darwin') return installation.executable
    const { executable, key } = installation
    let launcher = resources.launchers.get(key)
    if (!launcher) {
      launcher = mkdtemp(join(root, 'launcher-')).then(async directory => {
        try { return await prepareMacOfficeLauncher(executable, directory, resources.abort.signal) }
        catch (error) { await removeScratch(directory); throw error }
      }).catch(error => { resources.launchers.delete(key); throw error })
      resources.launchers.set(key, launcher)
    }
    return launcher
  }
}

function removeScratch(directory: string): Promise<void> {
  return rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 }).catch(() => {})
}

async function createProfile(root: string): Promise<string> {
  const profile = await mkdtemp(join(root, 'profile-'))
  try {
    const user = join(profile, 'user')
    await mkdir(user)
    await writeFile(join(user, 'registrymodifications.xcu'), PROFILE, { mode: 0o600 })
    return profile
  } catch (error) { await removeScratch(profile); throw error }
}

function officeArgs(profile: string): string[] {
  return [`-env:UserInstallation=${pathToFileURL(profile).href}`, '--headless', '--nologo', '--norestore', '--nodefault']
}

/** LibreOffice forwards a CLI export to the running instance for the same
 * private profile and acknowledges it after the PDF is written. An empty
 * built-in Writer frame keeps it alive when the exported document closes. */
class ResidentOffice {
  private readonly host
  readonly exited: Promise<void>
  private readonly ended = new AbortController()
  private readonly marker: string

  constructor(private readonly executable: string, private readonly profile: string) {
    this.marker = join(profile, 'engine.pid')
    const helper = fileURLToPath(new URL('./office-host.mjs', import.meta.url))
    this.host = spawn(process.execPath, [helper, executable, ...officeArgs(profile),
      `--pidfile=${this.marker}`, 'private:factory/swriter'], {
      cwd: profile, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    })
    this.host.stdin.on('error', () => {})
    this.host.once('error', error => this.ended.abort(error))
    this.exited = new Promise(resolve => this.host.once('close', () => {
      this.ended.abort(new Error('LibreOffice engine exited'))
      resolve()
    }))
  }

  async start(signal: AbortSignal): Promise<void> {
    // The marker is only a readiness signal. Process cleanup uses owned
    // child handles and never takes a PID from disk.
    const startup = AbortSignal.any([signal, this.ended.signal, AbortSignal.timeout(RESIDENT_START_MS)])
    while (!(await stat(this.marker).catch(() => undefined))?.size) {
      await delay(25, undefined, { signal: startup })
    }
    startup.throwIfAborted()
    // Both real import filters, layout engines and PDF exporters have run
    // before the first user document is handed to this engine.
    const work = join(this.profile, 'warmup')
    await mkdir(work)
    try {
      const inputs = await Promise.all(['writer.docx', 'impress.pptx'].map(async name => {
        const input = join(work, name)
        await copyFile(new URL('../../resources/office-warmup/' + name, import.meta.url), input)
        return input
      }))
      await this.export(inputs, work, startup)
      for (const file of ['writer.pdf', 'impress.pdf']) {
        if (!(await stat(join(work, file))).size) throw new Error('LibreOffice warmup export failed')
      }
    } finally { await removeScratch(work) }
  }

  async export(inputs: string[], output: string, signal: AbortSignal): Promise<void> {
    const active = AbortSignal.any([signal, this.ended.signal])
    await convert(this.executable, inputs, this.profile, output, active)
    active.throwIfAborted()
  }

  async stop(): Promise<void> {
    this.host.stdin.end()
    await this.exited
    await removeScratch(this.profile)
  }
}

async function convert(executable: string, inputs: string[], profile: string, output: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const child = spawn(executable, [
    ...officeArgs(profile),
    '--convert-to', 'pdf', '--outdir', output, ...inputs
  ], { cwd: output, windowsHide: true, detached: process.platform !== 'win32', stdio: 'ignore' })
  const exited = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  let stop!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    stop = async () => {
      try { await terminateProcessTree(child) }
      catch { try { child.kill('SIGKILL') } catch { /* the launcher is gone */ } }
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
  })
  try {
    const code = await Promise.race([exited, cancelled])
    if (code !== 0) throw new Error('LibreOffice PDF export failed')
  } finally {
    signal.removeEventListener('abort', stop)
    // If the launcher exited during cancellation, wait for its process tree.
    if (signal.aborted) await cancelled
  }
}
