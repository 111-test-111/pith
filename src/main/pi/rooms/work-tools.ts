import { createCodemodeExtension, createEditToolDefinition, createWriteToolDefinition, defineTool, getShellConfig,
  type ExtensionFactory, type SettingsManager, type ToolDefinition } from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { BashTaskManager, taskIsLive } from '../../bash/manager'
import type { CheckoutCoordinator } from '../../rewind/coordinator'
import { BASH_DEFAULT_MAX_WAIT_MS, BASH_MAX_WAIT_MS, type BashTaskDTO } from '../../../shared/types'
import type { RoomActivity } from '../../../shared/rooms'
import { createAppReadTool } from '../read-tool'
import { codemodeReach } from '../codemode-guidance'
import type { RoomExecution } from './runner-contract'

type ShellSettings = Pick<SettingsManager, 'getShellPath' | 'getShellCommandPrefix'>

const commandOwner = (runId: string) => `room-run:${runId}`

function label(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 160)
}

function editTarget(cwd: string, path: string): string {
  const target = relative(cwd, resolve(cwd, path))
  return label(!isAbsolute(target) && target !== '..' && !target.startsWith(`..${sep}`) ? target : path) || '.'
}

function workspaceUnchanged(cwd: string): boolean {
  try { return realpathSync(cwd) === cwd } catch { return false }
}

function toolResult(value: unknown, isError = false) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], details: undefined, isError }
}

export class RoomWorkRuntime {
  private readonly active = new Map<string, RoomTurnWork>()
  private manager?: BashTaskManager

  constructor(private readonly directory: string, readonly coordinator?: CheckoutCoordinator,
    readonly maxWaitMs = () => BASH_DEFAULT_MAX_WAIT_MS) {}

  begin(input: RoomExecution, cwd: string, shell: ShellSettings, signal: AbortSignal, changed: () => void): RoomTurnWork {
    const owner = new RoomTurnWork(this, input, cwd, shell, signal, changed)
    this.active.set(owner.id, owner)
    return owner
  }

  commands(): BashTaskManager {
    return this.manager ??= new BashTaskManager(this.directory, task => this.active.get(task.sessionPath)?.observe(task),
      () => {}, this.coordinator)
  }

  deleteHistory(runs: ReadonlyMap<string, string>): void {
    const owners = new Map<string, string>()
    for (const [runId, memberId] of runs) owners.set(commandOwner(runId), memberId)
    BashTaskManager.deleteHistory(this.directory, owners, this.manager)
  }

  forget(owner: RoomTurnWork): void { this.active.delete(owner.id) }

  async stop(id: string): Promise<void> { await this.manager?.stopSession(id) }

  async dispose(): Promise<void> { await this.manager?.dispose() }
}

export class RoomTurnWork {
  readonly id: string
  private readonly live = new Map<string, BashTaskDTO>()
  private readonly unreportedFailures = new Set<string>()
  private readonly pending = new Set<Promise<unknown>>()
  private accepting = true
  private readonly edits = new Map<symbol, string>()
  private latestEdit?: string
  private script?: string
  private latestScript?: string
  private draining = false
  private stopPromise?: Promise<void>

  constructor(private readonly runtime: RoomWorkRuntime, private readonly input: RoomExecution, private readonly cwd: string,
    private readonly shell: ShellSettings, private readonly signal: AbortSignal, private readonly changed: () => void) {
    this.id = commandOwner(input.runId)
    signal.addEventListener('abort', this.onAbort, { once: true })
  }

  private readonly onAbort = () => {
    this.accepting = false
    void this.stop().catch(() => {})
  }

  private stop(): Promise<void> {
    return this.stopPromise ??= this.runtime.stop(this.id)
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    this.pending.add(promise)
    const release = () => this.pending.delete(promise)
    void promise.then(release, release)
    return promise
  }

  private admission(signal?: AbortSignal): AbortSignal {
    if (!this.accepting) throw new Error('This room turn is no longer admitting work.')
    const combined = signal ? AbortSignal.any([this.signal, signal]) : this.signal
    combined.throwIfAborted()
    return combined
  }

  get activity(): Partial<RoomActivity> {
    const commands = [...this.live.values()].flatMap(task => task.status === 'running' || task.status === 'stopping' ? [{
      taskId: task.id, status: task.status, label: task.description ?? '',
      background: task.background, startedAt: task.startedAt, outputChars: task.outputChars
    }] : [])
    const activeCommand = commands.find(command => !command.background) ?? (this.draining ? commands[0] : undefined)
    const editing = [...this.edits.values()].at(-1)
    return {
      commands,
      ...(this.latestEdit ? { editTarget: this.latestEdit } : {}),
      ...(this.latestScript ? { codemodeDescription: this.latestScript } : {}),
      ...(editing ? { phase: 'editing-file', detail: editing } : this.script ? { phase: 'codemode', detail: this.script }
        : activeCommand ? { phase: 'running-command', detail: activeCommand.label } : {})
    }
  }

  observe(task: BashTaskDTO): void {
    if (taskIsLive(task)) this.live.set(task.id, task)
    else {
      this.live.delete(task.id)
      if (task.background && task.status !== 'succeeded') this.unreportedFailures.add(task.id)
    }
    this.changed()
  }

  launch(toolCallId: string, args: {
    command: string; description?: string; mode?: 'blocking' | 'background'; timeout?: number; waitMs?: number
  }, signal?: AbortSignal) {
    const cancel = this.admission(signal)
    const description = args.description && label(args.description)
    return this.track((async () => {
      const tasks = this.runtime.commands()
      const shell = getShellConfig(this.shell.getShellPath())
      const prefix = this.shell.getShellCommandPrefix()
      const command = prefix ? `${prefix}\n${args.command}` : args.command
      const task = await tasks.start({ ...shell, sessionId: this.input.bot.id, sessionPath: this.id, toolCallId, cwd: this.cwd,
        command, description, sandboxMode: 'danger-full-access', timeout: args.timeout,
        env: process.env,
        signal: cancel, retainUntilReleased: true,
        canStart: () => this.accepting && !cancel.aborted && workspaceUnchanged(this.cwd) })
      const stop = () => { void tasks.stop(this.id, task.id).catch(() => {}) }
      cancel.addEventListener('abort', stop, { once: true })
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        if (cancel.aborted) { await tasks.stop(this.id, task.id); cancel.throwIfAborted() }
        const maxWait = this.runtime.maxWaitMs()
        const waitMs = args.mode === 'background' ? 0 : Math.min(args.waitMs ?? maxWait, maxWait)
        if (waitMs > 0 && taskIsLive(task)) {
          await Promise.race([tasks.wait(this.id, task.id), new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs) })])
        }
        if (cancel.aborted) await tasks.stop(this.id, task.id)
        cancel.throwIfAborted()
        if (taskIsLive(tasks.get(this.id, task.id))) {
          tasks.detach(this.id, task.id, args.mode === 'background' ? 'requested' : 'wait_threshold')
        }
        return this.result(task.id)
      } finally {
        clearTimeout(timer)
        cancel.removeEventListener('abort', stop)
        tasks.release(task.id)
      }
    })())
  }

  private result(taskId: string) {
    const { task, output, truncated } = this.runtime.commands().output(this.id, taskId)
    const failed = !taskIsLive(task) && task.status !== 'succeeded'
    if (failed) this.unreportedFailures.delete(taskId)
    return toolResult({ id: task.id, status: task.status, background: task.background, exitCode: task.exitCode,
      description: task.description, output, truncated,
      ...(task.denied ? { error: 'The workspace sandbox denied the command.' } : task.error ? { error: task.error } : {}) }, failed)
  }

  inspect(action: 'list' | 'status' | 'wait' | 'stop', taskId: string | undefined, signal?: AbortSignal) {
    const cancel = this.admission(signal)
    const tasks = this.runtime.commands()
    if (action === 'list') return Promise.resolve(toolResult(tasks.list(this.id).map(({ id, status, background, description }) =>
      ({ id, status, background, description }))))
    if (!taskId) throw new Error('Provide a command ID from this room turn.')
    tasks.get(this.id, taskId)
    tasks.retain(taskId)
    return this.track((async () => {
      if (action === 'stop') await tasks.stop(this.id, taskId)
      if (action === 'wait') {
        const stop = () => { void tasks.stop(this.id, taskId).catch(() => {}) }
        cancel.addEventListener('abort', stop, { once: true })
        try {
          if (cancel.aborted) stop()
          await tasks.wait(this.id, taskId)
        } finally { cancel.removeEventListener('abort', stop) }
      }
      cancel.throwIfAborted()
      return this.result(taskId)
    })().finally(() => tasks.release(taskId)))
  }

  mutate<T>(target: string, signal: AbortSignal | undefined, mutate: (cancel: AbortSignal) => Promise<T>): Promise<T> {
    const cancel = this.admission(signal)
    const id = Symbol()
    const current = editTarget(this.cwd, target)
    this.edits.set(id, current)
    this.latestEdit = current
    this.changed()
    return this.track((async () => {
      const release = await this.runtime.coordinator?.enter(this.cwd, 'tool', this.id, cancel)
      try {
        cancel.throwIfAborted()
        if (!workspaceUnchanged(this.cwd)) throw new Error('The room workspace changed before the edit.')
        return await mutate(cancel)
      }
      finally { release?.() }
    })().finally(() => { this.edits.delete(id); this.changed() }))
  }

  codemode<T>(description: string, signal: AbortSignal | undefined, execute: (cancel: AbortSignal) => Promise<T>): Promise<T> {
    const cancel = this.admission(signal)
    if (this.script) throw new Error('A Codemode script is already running in this room turn.')
    this.script = label(description)
    if (!this.script) throw new Error('Provide a short description for the script.')
    this.latestScript = this.script
    this.changed()
    return this.track(Promise.resolve().then(() => { cancel.throwIfAborted(); return execute(cancel) })
      .finally(() => { this.script = undefined; this.changed() }))
  }

  /** Publication and the checkout owner wait for every detached command and tool call. */
  async drain(success: boolean): Promise<boolean> {
    this.accepting = false
    this.draining = true
    this.changed()
    if (!success || this.signal.aborted) await this.stop()
    await Promise.allSettled([...this.pending])
    if (!success || this.signal.aborted) await this.runtime.stop(this.id)
    if (this.live.size) await Promise.all([...this.live.keys()].map(id => this.runtime.commands().wait(this.id, id)))
    return this.unreportedFailures.size === 0
  }

  dispose(): void {
    this.signal.removeEventListener('abort', this.onAbort)
    this.runtime.forget(this)
  }
}

export function roomWorkTools(cwd: string, turn: () => RoomTurnWork): ToolDefinition[] {
  const edit = createEditToolDefinition(cwd)
  const write = createWriteToolDefinition(cwd)
  return [createAppReadTool(cwd), defineTool({
    name: 'bash', label: 'Bash', executionMode: 'sequential',
    description: 'Run a noninteractive command in the room workspace with Full access. Background mode or reaching the initial wait threshold returns a task ID while the process continues. Use bash_task wait before relying on its result. Keep children in the foreground.',
    parameters: Type.Object({ command: Type.String({ minLength: 1 }),
      description: Type.Optional(Type.String({ description: 'Short label for the activity panel.' })),
      mode: Type.Optional(Type.Union([Type.Literal('blocking'), Type.Literal('background')])),
      waitMs: Type.Optional(Type.Number({ minimum: 0, maximum: BASH_MAX_WAIT_MS, description: 'Maximum initial wait in milliseconds.' })),
      timeout: Type.Optional(Type.Number({ exclusiveMinimum: 0, description: 'Optional total runtime limit in seconds.' })) }, { additionalProperties: false }),
    execute: (id, args, signal) => turn().launch(id, args, signal)
  }), defineTool({
    name: 'bash_task', label: 'Bash task', executionMode: 'sequential',
    description: 'List this turn’s active and recent commands, inspect a command, wait for it to finish or stop its process tree. An ID from another turn is inaccessible.',
    parameters: Type.Object({ action: Type.Union([Type.Literal('list'), Type.Literal('status'), Type.Literal('wait'), Type.Literal('stop')]),
      taskId: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })) }, { additionalProperties: false }),
    execute: (_id, args, signal) => turn().inspect(args.action, args.taskId, signal)
  }), defineTool({
      ...edit, executionMode: 'sequential',
      execute(id, args, signal, update, ctx) {
        return turn().mutate(args.path, signal, cancel => edit.execute(id, args, cancel, update, ctx))
      }
    }), defineTool({
      ...write, executionMode: 'sequential',
      execute(id, args, signal, update, ctx) {
        return turn().mutate(args.path, signal, cancel => write.execute(id, args, cancel, update, ctx))
      }
    })]
}

export function roomCodemode(turn: () => RoomTurnWork): ExtensionFactory {
  const upstream = createCodemodeExtension({ inlineBudget: 0 })
  return api => upstream(new Proxy(api, {
    get(target, property) {
      if (property !== 'registerTool') {
        const value = Reflect.get(target, property, target)
        return typeof value === 'function' ? value.bind(target) : value
      }
      const register = target.registerTool.bind(target)
      return (definition: ToolDefinition) => {
        if (definition.name !== 'codemode') { register(definition); return }
        register({ ...definition, defaultActive: true, constrainedSampling: false, executionMode: 'sequential', prepareArguments: undefined,
          reachesTools: codemodeReach,
          parameters: Type.Object({ description: Type.String({ minLength: 1, maxLength: 160 }),
            code: Type.String({ minLength: 1 }) }, { additionalProperties: false }),
          execute: (id, args, signal, update, ctx) => turn().codemode(args.description, signal,
            cancel => definition.execute(id, args, cancel, update, ctx)) })
      }
    }
  }))
}
