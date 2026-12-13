import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { roomMentionTokens } from '../../../shared/room-mentions'
import { matchesPresetName, ROOM_BOT_PRESET_NAMES } from '../../../shared/room-bot-names'
import {
  ROOM_BOT_PRESET_IDS, ROOM_LIMITS, type RoomActivity, type RoomAuthor, type RoomBot, type RoomBotInput, type RoomBotPresetId, type RoomError, type RoomInput, type RoomInstallPresetInput,
  type RoomClearInput, type RoomContextDivider, type RoomMember, type RoomMemberInput, type RoomMessage, type RoomModel, type RoomResult,
  type RoomRun, type RoomSendInput, type RoomSnapshot, type RoomSummary, type RoomTranscriptEntry, type RoomsCatalog, type RoomsEvent
} from '../../../shared/rooms'
import type { ThinkingLevel } from '../../../shared/types'
import type { RoomCapability, RoomExecution, RoomExecutionResult, RoomPublicMessage, RoomRunner } from './runner-contract'
import { RoomStore, type RoomRecord, type RoomSeat, type StoredRun } from './store'
import { coordinatorForLocale, roomBotPresets } from './presets'

const MAX_DEPTH = 3
const MAX_CHAIN_RUNS = 6
const MAX_PENDING = 32
const MAX_APP_PENDING = 128
const MAX_ROOM_RUNS = 2
const MAX_APP_RUNS = 4
const HISTORY_CHARS = 24_000
const ACTIVITY_DWELL_MS = 220
const HUMAN: RoomAuthor = { id: null, name: '', handle: 'me', color: -1 }
const THINKING_LEVELS = new Set<ThinkingLevel>(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const ROOM_CAPABILITIES = ['room discussion', 'read and edit files', 'run commands and manage background jobs', 'codemode scripting']

class RoomFailure extends Error {
  constructor(readonly code: RoomError) { super(code) }
}

function bounded(value: unknown, limit: number, required = false): string {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) throw new RoomFailure('invalid')
  return value.trim()
}

function modelValue(value: RoomModel | null): RoomModel | null {
  return value == null ? null : { providerId: bounded(value.providerId, 200, true), id: bounded(value.id, 400, true) }
}

function thinkingValue(value: ThinkingLevel | null): ThinkingLevel | null {
  if (value == null) return null
  if (!THINKING_LEVELS.has(value)) throw new RoomFailure('invalid')
  return value
}

function pathValue(value: string | null): string | null {
  if (value === null) return null
  try {
    if (!isAbsolute(bounded(value, 8192, true))) throw new Error('relative')
    const canonical = realpathSync(value)
    if (statSync(canonical).isDirectory()) return canonical
  } catch { /* Reject an unusable project grant. */ }
  throw new RoomFailure('invalid')
}

function asSummary({ id, name, revision, projectPath, seats, updatedAt }: RoomRecord): RoomSummary {
  return { id, name, revision, projectPath, updatedAt, botIds: seats.map(seat => seat.memberId) }
}

function asMessage({ id, seq, author, kind, text, mentionIds, replyTo, createdAt }: RoomPublicMessage): RoomMessage {
  return { id, seq, author, ...(kind ? { kind } : {}), text, mentionIds, replyTo, createdAt }
}

function asRun({ id, memberId, triggerId, status, error }: StoredRun): RoomRun {
  return { id, memberId, triggerId, status, ...(error ? { error } : {}) }
}

function publicDescription(bot: RoomBot): string {
  return bot.presetId ? roomBotPresets[bot.presetId].description : bot.description
}

function asMember(seat: RoomSeat, bot: RoomBot, defaultModel: RoomModel | null = null): RoomMember {
  return {
    id: bot.id, name: bot.name, namePresetId: bot.namePresetId ?? null, handle: bot.handle, color: seat.color,
    ...(bot.presetId ? { presetId: bot.presetId } : {}), description: publicDescription(bot),
    model: seat.model, thinkingLevel: seat.thinkingLevel,
    defaultModel: bot.model ?? defaultModel, defaultThinkingLevel: bot.thinkingLevel
  }
}

function author(member: RoomMember): RoomAuthor {
  return { id: member.id, name: member.name, namePresetId: member.namePresetId, handle: member.handle, color: member.color }
}

type RoomRevision = { id: string; expectedRevision: number }

interface RoomServiceOptions {
  directory: string
  runner: RoomRunner
  emit(event: RoomsEvent): void
  defaultModel(presetId?: RoomBotPresetId): RoomModel | null
  locale?: string
  acquireProject?(path: string, signal: AbortSignal): Promise<() => void>
}

interface ActiveRun {
  run: StoredRun
  controller: AbortController
  done: Promise<void>
  activity: RoomActivity
  activityAt: number
  pendingActivity?: RoomActivity
  activityTimer?: ReturnType<typeof setTimeout>
  progressStorageFailed?: boolean
  progressMentioned?: Set<string>
}

export class RoomService {
  private readonly store: RoomStore
  private readonly active = new Map<string, ActiveRun>()
  private readonly deleting = new Map<string, Promise<void>>()
  private closing = false
  private scheduled = false
  private closingPromise?: Promise<void>

  constructor(private readonly options: RoomServiceOptions) {
    this.store = new RoomStore(options.directory, coordinatorForLocale(options.locale ?? 'en'), () => { void this.dispose().catch(() => {}) })
  }

  catalog(): RoomsCatalog {
    if (this.closing) throw new Error('Rooms unavailable')
    return { bots: this.store.bots(), rooms: this.store.rooms().map(asSummary), template: this.store.template() }
  }

  listArchivedRooms(): RoomResult<RoomSummary[]> {
    return this.attempt(() => this.store.rooms(true).map(asSummary))
  }

  snapshot(roomId: string, beforeSeq = Number.MAX_SAFE_INTEGER): RoomResult<RoomSnapshot> {
    return this.attempt(() => {
      if (!Number.isSafeInteger(beforeSeq) || beforeSeq < 1) throw new RoomFailure('invalid')
      const room = this.requireRoom(roomId)
      const page = this.store.entries(room.id, room.historyAfterSeq, beforeSeq, ROOM_LIMITS.page + 1)
      const activeIds = [...this.active.values()].filter(({ run }) => run.roomId === room.id).map(({ run }) => run.id)
      return {
        room: asSummary(room), members: this.members(room), messages: this.publicEntries(page.slice(-ROOM_LIMITS.page)),
        runs: this.store.runs(room.id, room.contextAfterSeq, activeIds).map(run => this.displayRun(run)),
        hasOlder: page.length > ROOM_LIMITS.page,
        historyAfterSeq: room.historyAfterSeq, contextAfterSeq: room.contextAfterSeq,
        paused: room.paused, stoppedMemberIds: room.seats.filter(seat => seat.stopped).map(seat => seat.memberId)
      }
    })
  }

  private publicEntries(entries: (RoomPublicMessage | RoomContextDivider)[]): RoomTranscriptEntry[] {
    const bots = new Map<string, RoomBot | undefined>()
    return entries.map(message => {
      if (message.kind === 'context-cleared') return message
      const { author } = message
      if (!author.id || author.namePresetId !== undefined) return asMessage(message)
      if (!bots.has(author.id)) bots.set(author.id, this.store.bot(author.id, true))
      const bot = bots.get(author.id)
      if (!bot?.presetId || (bot.namePresetId === null && bot.name === author.name) ||
        !matchesPresetName(bot.presetId, author.name)) return asMessage(message)
      return asMessage({ ...message, author: { ...author, namePresetId: bot.presetId } })
    })
  }

  saveBot(input: RoomBotInput): RoomResult<RoomBot> {
    return this.attempt(() => {
      const previous = input.id === undefined ? undefined : this.requireBot(input.id, input.expectedRevision, true)
      const handle = bounded(input.handle, ROOM_LIMITS.handle, true).toLowerCase()
      if (!/^[a-z][a-z0-9_-]*$/.test(handle) || ['all', 'me'].includes(handle)) throw new RoomFailure('invalid')
      const owner = this.store.handleOwner(handle)
      if (owner && owner !== previous?.id) throw new RoomFailure('handle-taken')
      const name = bounded(input.name, ROOM_LIMITS.name, true)
      const nameChanged = input.nameChanged === true || name !== previous?.name
      const bot: RoomBot = {
        id: previous?.id ?? randomUUID(), revision: (previous?.revision ?? 0) + 1,
        name, handle,
        description: previous?.presetId ? publicDescription(previous) : bounded(input.description, ROOM_LIMITS.description),
        prompt: bounded(input.prompt, ROOM_LIMITS.prompt),
        model: modelValue(input.model), thinkingLevel: thinkingValue(input.thinkingLevel),
        ...(previous?.presetId ? { presetId: previous.presetId, namePresetId: nameChanged ? null : previous.namePresetId } : {})
      }
      this.store.putBot(bot)
      this.options.emit({ type: 'catalog' })
      return bot
    })
  }

  installPreset(input: RoomInstallPresetInput): RoomResult<RoomBot> {
    return this.attempt(() => {
      const { presetId } = input
      if (!ROOM_BOT_PRESET_IDS.includes(presetId)) throw new RoomFailure('invalid')
      const existing = this.store.activePreset(presetId)
      if (existing) return existing
      const preset = roomBotPresets[presetId]
      const bot: RoomBot = {
        id: randomUUID(), revision: 1, presetId, namePresetId: presetId, handle: this.store.availableHandle(preset.handle),
        name: ROOM_BOT_PRESET_NAMES.en[presetId], description: preset.description,
        prompt: preset.prompt, model: null, thinkingLevel: null
      }
      this.store.putBot(bot)
      this.options.emit({ type: 'catalog' })
      return bot
    })
  }

  archiveBot({ id, expectedRevision }: { id: string; expectedRevision: number }): RoomResult<null> {
    return this.attempt(() => {
      this.requireBot(id, expectedRevision, true)
      if (this.store.rooms().some(room => room.seats.some(seat => seat.memberId === id))) throw new RoomFailure('in-use')
      this.store.archiveBot(id)
      this.options.emit({ type: 'catalog' })
      return null
    })
  }

  setTemplate({ text, expectedRevision }: { text: string; expectedRevision: number }): RoomResult<null> {
    return this.attempt(() => {
      if (this.store.template().revision !== expectedRevision) throw new RoomFailure('conflict')
      this.store.setTemplate(bounded(text, ROOM_LIMITS.prompt))
      this.options.emit({ type: 'catalog' })
      return null
    })
  }

  saveRoom(input: RoomInput): RoomResult<RoomSummary> {
    return this.attempt(() => {
      const previous = input.id === undefined ? undefined : this.requireRoom(input.id, input.expectedRevision, true)
      if (!Array.isArray(input.botIds) || input.botIds.length > ROOM_LIMITS.bots || new Set(input.botIds).size !== input.botIds.length) throw new RoomFailure('invalid')
      input.botIds.forEach(id => this.requireBot(id))
      const saved = (previous?.seats ?? []).filter(seat => input.botIds.includes(seat.memberId))
      const remainingColors = Array.from({ length: ROOM_LIMITS.bots }, (_, n) => n).filter(color => !saved.some(seat => seat.color === color))
      const room: RoomRecord = {
        id: previous?.id ?? randomUUID(), revision: (previous?.revision ?? 0) + 1,
        name: bounded(input.name, ROOM_LIMITS.name, true),
        projectPath: input.projectPath === undefined ? previous?.projectPath ?? null : pathValue(input.projectPath),
        updatedAt: Date.now(), paused: previous?.paused ?? false,
        historyAfterSeq: previous?.historyAfterSeq ?? 0, contextAfterSeq: previous?.contextAfterSeq ?? 0,
        seats: input.botIds.map(memberId => saved.find(seat => seat.memberId === memberId) ?? {
          memberId, color: remainingColors.shift()!, model: null, thinkingLevel: null, stopped: false
        })
      }
      const affected = this.store.transaction(() => {
        const cancelled = this.cancelRuns(room.id, run => previous?.projectPath !== room.projectPath || !input.botIds.includes(run.memberId))
        this.store.putRoom(room)
        return cancelled
      })
      this.abort(affected)
      this.options.emit({ type: 'catalog' })
      this.change(room.id)
      return asSummary(room)
    })
  }

  saveMember(input: RoomMemberInput): RoomResult<RoomMember> {
    return this.attempt(() => {
      const room = this.requireRoom(input.roomId, input.expectedRevision, true)
      const seat = this.requireSeat(room, input.memberId)
      if (this.store.runs(room.id).some(run => run.memberId === seat.memberId) ||
        [...this.active.values()].some(({ run }) => run.roomId === room.id && run.memberId === seat.memberId)) throw new RoomFailure('busy')
      seat.model = modelValue(input.model)
      seat.thinkingLevel = thinkingValue(input.thinkingLevel)
      room.revision++
      this.store.putRoom(room)
      this.options.emit({ type: 'catalog' })
      this.change(room.id)
      const bot = this.requireBot(seat.memberId)
      return asMember(seat, bot, this.options.defaultModel(bot.presetId))
    })
  }

  archiveRoom({ id, expectedRevision }: RoomRevision): RoomResult<null> {
    return this.attempt(() => {
      const { room, cancelled } = this.store.transaction(() => {
        const room = this.requireRoom(id, expectedRevision, true)
        const cancelled = this.cancelRuns(room.id, () => true)
        this.store.setArchived(room, true)
        return { room, cancelled }
      })
      this.abort(cancelled)
      this.options.emit({ type: 'catalog' })
      this.change(room.id)
      return null
    })
  }

  restoreRoom(input: RoomRevision): RoomResult<null> {
    return this.attempt(() => {
      const room = this.store.transaction(() => {
        const room = this.requireArchivedRoom(input)
        // Archived rooms do not pin Bots. Keep historical authors, never revive or substitute a Bot.
        room.seats = room.seats.filter(seat => this.store.bot(seat.memberId))
        this.store.setArchived(room, false)
        return room
      })
      this.options.emit({ type: 'catalog' })
      this.change(room.id)
      return null
    })
  }

  async deleteArchivedRoom(input: RoomRevision): Promise<RoomResult<null>> {
    const prepared = this.attempt(() => {
      const room = this.requireArchivedRoom(input)
      return { room, runs: this.store.runOwners(room.id) }
    })
    if (!prepared.ok) return prepared
    const { room, runs } = prepared.value
    // Reserve before session shutdown can re-enter the service. Keep SQLite ownership records
    // until cleanup succeeds, so failures and interrupted deletes can retry after a restart.
    const cleanup = Promise.resolve().then(() => this.options.runner.deleteRoomData(room.id, runs))
    this.deleting.set(room.id, cleanup)
    try { await cleanup }
    catch { return { ok: false, code: 'storage' } }
    finally { this.deleting.delete(room.id) }
    return this.attempt(() => {
      this.store.transaction(() => {
        this.requireArchivedRoom({ id: room.id, expectedRevision: room.revision })
        this.store.deleteArchivedRoom(room.id)
      })
      this.options.emit({ type: 'catalog' })
      this.change(room.id)
      return null
    })
  }

  clear({ roomId, action }: RoomClearInput): RoomResult<null> {
    return this.attempt(() => {
      if (action !== 'context' && action !== 'history' && action !== 'reset') throw new RoomFailure('invalid')
      const room = this.requireRoom(roomId)
      const clearContext = action !== 'history'
      const cancelled = this.store.transaction(() => {
        const last = this.store.lastSeq(room.id)
        const now = Date.now()
        if (action === 'context' && (room.contextAfterSeq !== last || room.historyAfterSeq === last)) {
          room.contextAfterSeq = this.store.append(room.id, { id: randomUUID(), kind: 'context-cleared', createdAt: now }).seq
        }
        if (action !== 'context') room.historyAfterSeq = last
        if (action === 'reset') {
          room.contextAfterSeq = last
          room.paused = false
          for (const seat of room.seats) seat.stopped = false
        }
        const runs = clearContext ? this.cancelRuns(room.id, () => true) : []
        room.updatedAt = now
        this.store.putRoom(room)
        return runs
      })
      if (clearContext) {
        this.abort(cancelled)
        this.options.runner.clearContext(room.id)
      }
      this.change(room.id)
      return null
    })
  }

  send(input: RoomSendInput): RoomResult<RoomMessage> {
    return this.attempt(() => {
      const room = this.requireRoom(input.roomId)
      const clean = bounded(input.text, ROOM_LIMITS.message, true)
      if (typeof input.requestId !== 'string' || !/^[\w-]{1,120}$/.test(input.requestId)) throw new RoomFailure('invalid')
      const replyTo = input.replyTo ?? null
      const existing = this.store.sentMessage(room.id, input.requestId)
      if (existing) {
        if (existing.text !== clean || existing.replyTo !== replyTo) throw new RoomFailure('conflict')
        return asMessage(existing)
      }
      const replyAfterSeq = Math.max(room.contextAfterSeq, room.historyAfterSeq)
      if (replyTo !== null && !this.store.message(room.id, bounded(replyTo, 120, true), replyAfterSeq)) throw new RoomFailure('not-found')
      const tokens = new Set(roomMentionTokens(clean).map(token => token.handle))
      const targets = this.members(room).filter(member => tokens.has('all') || tokens.has(member.handle)).map(member => member.id)
      if (!room.paused && targets.length > this.capacity(room.id)) throw new RoomFailure('busy')
      const message = this.store.transaction(() => {
        const next = this.store.append(room.id, { id: randomUUID(), author: HUMAN, text: clean, mentionIds: targets,
          replyTo, createdAt: Date.now(), evidence: [] }, input.requestId)
        if (!room.paused) for (const id of targets) {
          const seat = this.requireSeat(room, id)
          if (seat.stopped) {
            seat.stopped = false
            room.updatedAt = next.createdAt
            this.store.putRoom(room)
          }
          this.enqueue(room.id, id, next.id, next.id, 0)
        }
        return next
      })
      this.change(room.id)
      this.schedule()
      return asMessage(message)
    })
  }

  setPaused({ roomId, paused }: { roomId: string; paused: boolean }): RoomResult<null> {
    return this.attempt(() => {
      if (typeof paused !== 'boolean') throw new RoomFailure('invalid')
      const room = this.requireRoom(roomId)
      room.paused = paused
      const cancelled = this.store.transaction(() => {
        this.store.putRoom(room)
        return paused ? this.cancelRuns(roomId, () => true) : []
      })
      this.abort(cancelled)
      this.change(roomId)
      return null
    })
  }

  stopMember({ roomId, memberId }: { roomId: string; memberId: string }): RoomResult<null> {
    return this.attempt(() => {
      const room = this.requireRoom(roomId)
      this.requireSeat(room, memberId).stopped = true
      const cancelled = this.store.transaction(() => {
        this.store.putRoom(room)
        return this.cancelRuns(roomId, run => run.memberId === memberId)
      })
      this.abort(cancelled)
      this.change(roomId)
      return null
    })
  }

  retry({ roomId, runId }: { roomId: string; runId: string }): RoomResult<null> {
    return this.attempt(() => {
      const room = this.requireRoom(roomId)
      const run = this.store.run(roomId, bounded(runId, 120, true))
      if (!run || !this.store.message(room.id, run.triggerId, room.contextAfterSeq)) throw new RoomFailure('not-found')
      if (room.paused) throw new RoomFailure('paused')
      if (!['failed', 'interrupted'].includes(run.status) || this.capacity(room.id) <= 0) throw new RoomFailure('busy')
      const seat = this.requireSeat(room, run.memberId)
      this.store.transaction(() => {
        if (!this.enqueue(roomId, run.memberId, run.triggerId, randomUUID(), 0, run.id)) throw new RoomFailure('conflict')
        if (seat.stopped) {
          seat.stopped = false
          this.store.putRoom(room)
        }
      })
      this.change(roomId)
      this.schedule()
      return null
    })
  }

  dispose(): Promise<void> {
    if (this.closingPromise) return this.closingPromise
    this.closing = true
    for (const { controller } of this.active.values()) controller.abort()
    this.closingPromise = Promise.allSettled([this.options.runner.dispose(), ...this.deleting.values(), ...[...this.active.values()].map(run => run.done)])
      .then(() => this.store.close())
    return this.closingPromise
  }

  private attempt<T>(work: () => T): RoomResult<T> {
    try {
      if (this.closing) throw new RoomFailure('busy')
      return { ok: true, value: work() }
    } catch (error) {
      return { ok: false, code: error instanceof RoomFailure ? error.code : 'storage' }
    }
  }

  private requireRoom(id: string, expectedRevision?: number, edit = false): RoomRecord {
    const room = this.store.room(bounded(id, 120, true))
    if (!room) throw new RoomFailure('not-found')
    if (edit && expectedRevision !== room.revision) throw new RoomFailure('conflict')
    return room
  }

  private requireArchivedRoom({ id, expectedRevision }: RoomRevision): RoomRecord {
    const room = this.store.room(bounded(id, 120, true), true)
    if (!room) throw new RoomFailure('not-found')
    if (room.revision !== expectedRevision) throw new RoomFailure('conflict')
    // Cancellation is committed before the runner drains processes and releases its project lease.
    if (this.deleting.has(room.id) || [...this.active.values()].some(({ run }) => run.roomId === room.id)) throw new RoomFailure('busy')
    return room
  }

  private requireBot(id: string, revision?: number, edit = false): RoomBot {
    const bot = this.store.bot(bounded(id, 120, true))
    if (!bot) throw new RoomFailure('not-found')
    if (edit && revision !== bot.revision) throw new RoomFailure('conflict')
    return bot
  }

  private requireSeat(room: RoomRecord, id: string): RoomSeat {
    const seat = room.seats.find(entry => entry.memberId === id)
    if (!seat) throw new RoomFailure('not-found')
    return seat
  }

  private members(room: RoomRecord): RoomMember[] {
    return room.seats.map(seat => {
      const bot = this.requireBot(seat.memberId)
      return asMember(seat, bot, bot.model ?? this.options.defaultModel(bot.presetId))
    })
  }

  private displayRun(run: StoredRun): RoomRun {
    const active = this.active.get(run.id)
    if (!active) return asRun(run)
    if (run.status === 'running') return { ...asRun(run), activity: active.activity }
    const activity = active.pendingActivity ?? active.activity
    if (run.status === 'cancelled') return { ...asRun(run), status: 'stopping', activity: {
      ...activity, commands: activity.commands?.map(command => ({ ...command, status: 'stopping' }))
    } }
    return asRun(run)
  }

  private enqueue(roomId: string, memberId: string, triggerId: string, rootId: string, depth: number, retryOf?: string): boolean {
    return this.store.queue({ id: randomUUID(), status: 'queued', roomId, memberId, triggerId, rootId, depth }, retryOf)
  }

  private capacity(roomId: string): number {
    return Math.min(MAX_PENDING - this.store.runs(roomId).length, MAX_APP_PENDING - this.store.pendingCount())
  }

  private change(roomId: string): void {
    if (!this.closing) this.options.emit({ type: 'room', roomId })
  }

  private cancelRuns(roomId: string, matches: (run: StoredRun) => boolean): string[] {
    const runs = this.store.runs(roomId).filter(matches)
    for (const run of runs) this.store.finish(run.id, 'cancelled')
    return runs.map(run => run.id)
  }

  private abort(ids: string[]): void {
    for (const id of ids) this.active.get(id)?.controller.abort()
  }

  private schedule(): void {
    if (this.closing || this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      if (this.closing) return
      try { this.pump() } catch { void this.dispose().catch(() => {}) }
    })
  }

  private pump(): void {
    for (const run of this.store.queued()) {
      if (this.active.size >= MAX_APP_RUNS) break
      const room = this.store.room(run.roomId)
      const seat = room?.seats.find(candidate => candidate.memberId === run.memberId)
      if (!room || room.paused || !seat || seat.stopped) {
        this.store.finish(run.id, 'cancelled')
        this.change(run.roomId)
        continue
      }
      const siblings = [...this.active.values()].filter(active => active.run.roomId === room.id)
      if (siblings.length >= MAX_ROOM_RUNS || siblings.some(active => active.run.memberId === run.memberId)) continue
      const input = this.execution(run, room, seat)
      this.store.start(run.id, { botRevision: input.bot.revision, templateRevision: input.template.revision,
        roomRevision: room.revision, throughSeq: input.throughSeq, model: input.model, thinkingLevel: input.thinkingLevel })
      const active: ActiveRun = { run, controller: new AbortController(), done: Promise.resolve(), activity: { phase: 'preparing' }, activityAt: Date.now() }
      this.active.set(run.id, active)
      active.done = this.execute(active, input)
      this.change(room.id)
    }
  }

  private execution(run: StoredRun, room: RoomRecord, seat: RoomSeat): RoomExecution {
    const bot = this.requireBot(seat.memberId)
    const trigger = this.store.message(room.id, run.triggerId, room.contextAfterSeq)!
    const replyTarget = trigger.replyTo ? this.store.message(room.id, trigger.replyTo, room.contextAfterSeq) ?? null : null
    const members: RoomCapability[] = this.members(room).map(member => ({ ...author(member), description: member.description ?? '', capabilities: ROOM_CAPABILITIES }))
    const recent = this.store.entries(room.id, room.contextAfterSeq, Number.MAX_SAFE_INTEGER, ROOM_LIMITS.page)
    const messages: RoomPublicMessage[] = []
    let remaining = HISTORY_CHARS
    for (let i = recent.length - 1; i >= 0; i--) {
      const item = recent[i]
      if (item.kind === 'context-cleared') continue
      const size = JSON.stringify(item).length
      if (size > remaining && messages.length) break
      messages.unshift(item)
      remaining -= size
    }
    return { roomId: room.id, roomName: room.name, runId: run.id, bot, model: seat.model ?? bot.model ?? null,
      fallbackModel: this.options.defaultModel(),
      thinkingLevel: seat.thinkingLevel ?? bot.thinkingLevel, template: this.store.template(), projectPath: room.projectPath, members,
      messages, trigger, replyTarget, contextAfterSeq: room.contextAfterSeq, throughSeq: recent.at(-1)?.seq ?? trigger.seq }
  }

  private reportActivity(active: ActiveRun, activity: RoomActivity): void {
    if (this.closing || active.controller.signal.aborted || !this.active.has(active.run.id)) return
    active.pendingActivity = activity
    if (active.activityTimer) return
    const flush = () => {
      active.activityTimer = undefined
      const next = active.pendingActivity
      active.pendingActivity = undefined
      if (!next || this.closing || active.controller.signal.aborted || !this.active.has(active.run.id) ||
        (next.phase === active.activity.phase && next.detail === active.activity.detail &&
          next.editTarget === active.activity.editTarget && next.codemodeDescription === active.activity.codemodeDescription &&
          JSON.stringify(next.commands) === JSON.stringify(active.activity.commands))) return
      active.activity = next
      active.activityAt = Date.now()
      this.options.emit({ type: 'activity', roomId: active.run.roomId, runId: active.run.id, activity: next })
    }
    const wait = ACTIVITY_DWELL_MS - (Date.now() - active.activityAt)
    if (wait > 0) active.activityTimer = setTimeout(flush, wait)
    else flush()
  }

  private reportProgress(active: ActiveRun, bot: RoomBot, text: string): void {
    const { run, controller } = active
    if (this.closing || controller.signal.aborted || this.active.get(run.id) !== active || active.progressStorageFailed) return
    const clean = text.trim()
    if (!clean) return
    // The public transcript uses the same message size for progress and final replies.
    const clipped = clean.length > ROOM_LIMITS.message
      ? clean.slice(0, ROOM_LIMITS.message - 1).replace(/[\uD800-\uDBFF]$/, '') + '…'
      : clean
    const handles = new Set(roomMentionTokens(clipped).map(token => token.handle))
    let published: string[] | undefined
    try {
      published = this.store.transaction(() => {
        const room = this.store.room(run.roomId)
        const seat = room?.seats.find(entry => entry.memberId === run.memberId)
        if (!room || room.paused || !seat || seat.stopped || this.store.run(room.id, run.id)?.status !== 'running') return
        const capacity = handles.size && run.depth < MAX_DEPTH
          ? Math.min(MAX_CHAIN_RUNS - this.store.rootCount(run.rootId), this.capacity(room.id))
          : 0
        const targets = capacity > 0 ? room.seats.filter(target =>
          target.memberId !== run.memberId && !target.stopped && !active.progressMentioned?.has(target.memberId) &&
          handles.has(this.requireBot(target.memberId).handle)).slice(0, capacity).map(target => target.memberId) : []
        const message = this.store.append(room.id, { id: randomUUID(), author: author(asMember(seat, bot)), kind: 'progress',
          text: clipped, mentionIds: targets, replyTo: null, evidence: [], createdAt: Date.now() })
        for (const memberId of targets) this.enqueue(room.id, memberId, message.id, run.rootId, run.depth + 1)
        return targets
      })
    } catch {
      active.progressStorageFailed = true
      return
    }
    if (!published) return
    if (published.length) {
      const mentioned = active.progressMentioned ??= new Set()
      for (const memberId of published) mentioned.add(memberId)
      this.schedule()
    }
    this.change(run.roomId)
  }

  private async execute(active: ActiveRun, input: RoomExecution): Promise<void> {
    const { run, controller } = active
    let release: (() => void) | undefined
    try {
      let result: RoomExecutionResult
      try {
        if (input.projectPath) release = await this.options.acquireProject?.(input.projectPath, controller.signal)
        controller.signal.throwIfAborted()
        result = await this.options.runner.run(input, controller.signal, activity => this.reportActivity(active, activity),
          text => this.reportProgress(active, input.bot, text))
      } catch {
        result = { kind: 'error', code: 'provider' }
      }
      if (!this.closing) this.settle(run, input.bot, active.progressStorageFailed ? { kind: 'error', code: 'storage' } : result, controller.signal.aborted)
    } catch {
      try { if (!this.closing) this.store.finish(run.id, 'failed', 'storage') } catch { void this.dispose().catch(() => {}) }
    } finally {
      clearTimeout(active.activityTimer)
      release?.()
      this.active.delete(run.id)
      this.change(run.roomId)
      this.schedule()
    }
  }

  private settle(run: StoredRun, bot: RoomBot, result: RoomExecutionResult, aborted: boolean): void {
    this.store.transaction(() => {
      if (this.store.run(run.roomId, run.id)?.status !== 'running') return
      const room = this.store.room(run.roomId)
      const seat = room?.seats.find(entry => entry.memberId === run.memberId)
      if (aborted || !room || room.paused || !seat || seat.stopped) {
        this.store.finish(run.id, 'cancelled')
        return
      }
      if (result.kind === 'error') {
        this.store.finish(run.id, 'failed', result.code)
        return
      }
      if (result.kind === 'reply') {
        const replyTo = result.replyTo ?? run.triggerId
        if (!result.text.trim() || result.text.length > ROOM_LIMITS.message || !this.store.message(room.id, replyTo, room.contextAfterSeq)) {
          this.store.finish(run.id, 'failed', 'invalid-reply')
          return
        }
        const targets = room.seats.filter(target => target.memberId !== seat.memberId && result.mentions.includes(target.memberId))
        const evidence = result.evidence.filter(item => item.sourceRunId === run.id && item.kind === 'file' &&
          item.label.length <= 300 && item.excerpt.length <= 1800).slice(0, 4)
        const published = this.store.append(room.id, { id: randomUUID(), author: author(asMember(seat, bot)),
          text: result.text.trim(), mentionIds: targets.map(target => target.memberId), evidence, replyTo, createdAt: Date.now() })
        const capacity = Math.min(MAX_CHAIN_RUNS - this.store.rootCount(run.rootId), this.capacity(room.id) + 1)
        if (run.depth < MAX_DEPTH && capacity > 0) for (const target of targets.filter(target => !target.stopped).slice(0, capacity)) {
          this.enqueue(room.id, target.memberId, published.id, run.rootId, run.depth + 1)
        }
      }
      this.store.finish(run.id, 'completed')
    })
  }
}
