import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import lockfile from 'proper-lockfile'
import { matchesPresetName } from '../../../shared/room-bot-names'
import type { RoomBot, RoomBotPresetId, RoomContextDivider, RoomMemberInput, RoomRun, RoomRunError, RoomRunStatus } from '../../../shared/rooms'
import type { RoomPublicMessage } from './runner-contract'

export type RoomSeat = Pick<RoomMemberInput, 'memberId' | 'model' | 'thinkingLevel'> & { color: number; stopped: boolean }

export interface RoomRecord {
  id: string
  name: string
  projectPath: string | null
  revision: number
  seats: RoomSeat[]
  updatedAt: number
  paused: boolean
  historyAfterSeq: number
  contextAfterSeq: number
}

export interface StoredRun extends RoomRun {
  roomId: string
  rootId: string
  depth: number
}

type RoomRow = { id: string; data: string; updatedAt: number }
type RunRow = Omit<StoredRun, 'error'> & { error: RoomRunError | null }
type StoredEntry = RoomPublicMessage | RoomContextDivider
type NewEntry = Omit<RoomPublicMessage, 'seq'> | Omit<RoomContextDivider, 'seq'>
const runColumns = 'id, room_id AS roomId, member_id AS memberId, trigger_id AS triggerId, root_id AS rootId, depth, status, error'
const parseRoom = ({ id, data, updatedAt }: RoomRow): RoomRecord => ({
  revision: 1, projectPath: null, paused: false, historyAfterSeq: 0, contextAfterSeq: 0, ...JSON.parse(data), id, updatedAt
})
const parseRun = ({ error, ...run }: RunRow): StoredRun => ({ ...run, ...(error ? { error } : {}) })

function parseBot(data: string): RoomBot {
  const bot: RoomBot = JSON.parse(data)
  if (bot.presetId && bot.namePresetId === undefined) {
    bot.namePresetId = matchesPresetName(bot.presetId, bot.name) ? bot.presetId : null
  }
  return bot
}

export class RoomStore {
  readonly db: DatabaseSync
  private readonly unlock: () => void

  constructor(directory: string, coordinator: RoomBot, onLost: () => void) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    this.unlock = lockfile.lockSync(directory, { stale: 15_000, onCompromised: onLost })
    const path = join(directory, 'rooms.sqlite')
    let db: DatabaseSync | undefined
    try {
      db = new DatabaseSync(path)
      chmodSync(path, 0o600)
      db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;')
      const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
      if (version === 0) db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE bots (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, data TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE template (singleton INTEGER PRIMARY KEY CHECK (singleton=1), text TEXT NOT NULL, revision INTEGER NOT NULL);
        INSERT INTO template VALUES (1, '', 0);
        CREATE TABLE messages (
          id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), seq INTEGER NOT NULL, data TEXT NOT NULL, request_id TEXT,
          UNIQUE (room_id, seq), UNIQUE (room_id, request_id)
        );
        CREATE TABLE runs (
          id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), member_id TEXT NOT NULL REFERENCES bots(id),
          trigger_id TEXT NOT NULL REFERENCES messages(id), root_id TEXT NOT NULL, depth INTEGER NOT NULL,
          status TEXT NOT NULL, error TEXT, retry_of TEXT UNIQUE REFERENCES runs(id), admission TEXT,
          UNIQUE (root_id, trigger_id, member_id)
        );
        CREATE INDEX runs_queue ON runs(status);
        CREATE INDEX runs_room ON runs(room_id, status);
        PRAGMA user_version=1;
        COMMIT;
      `)
      else if (version !== 1 && version !== 2) throw new Error('Unsupported room database version')
      this.db = db
      if (version < 2) this.transaction(() => {
        this.db.exec('ALTER TABLE bots ADD COLUMN preset_id TEXT')
        this.db.exec('CREATE UNIQUE INDEX bots_active_preset ON bots(preset_id) WHERE archived=0 AND preset_id IS NOT NULL')
        this.putBot({ ...coordinator, handle: this.availableHandle(coordinator.handle) })
        this.db.exec('PRAGMA user_version=2')
      })
      db.exec("UPDATE runs SET status='interrupted' WHERE status IN ('queued','running')")
    } catch (error) {
      try { db?.close() } finally { this.unlock() }
      throw error
    }
  }

  transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  template(): { text: string; revision: number } {
    const { text, revision } = this.db.prepare('SELECT text,revision FROM template').get() as { text: string; revision: number }
    return { text, revision }
  }

  setTemplate(text: string): void {
    this.db.prepare('UPDATE template SET text=?,revision=revision+1').run(text)
  }

  bots(): RoomBot[] {
    return this.db.prepare('SELECT data FROM bots WHERE archived=0 ORDER BY handle').all().map(row => parseBot(row.data as string))
  }

  bot(id: string, includeArchived = false): RoomBot | undefined {
    const data = this.db.prepare('SELECT data FROM bots WHERE id=? AND (archived=0 OR ?)').get(id, Number(includeArchived))?.data
    return typeof data === 'string' ? parseBot(data) : undefined
  }

  handleOwner(handle: string): string | undefined {
    return this.db.prepare('SELECT id FROM bots WHERE handle=?').get(handle)?.id as string | undefined
  }

  availableHandle(base: string): string {
    let handle = base
    for (let suffix = 2; this.handleOwner(handle); suffix++) handle = `${base}-${suffix}`
    return handle
  }

  activePreset(presetId: RoomBotPresetId): RoomBot | undefined {
    const row = this.db.prepare('SELECT data FROM bots WHERE preset_id=? AND archived=0').get(presetId)
    return row ? parseBot(row.data as string) : undefined
  }

  putBot(bot: RoomBot): void {
    this.db.prepare(`INSERT INTO bots(id,handle,data,preset_id) VALUES(?,?,?,?) ON CONFLICT(id)
      DO UPDATE SET handle=excluded.handle,data=excluded.data,preset_id=excluded.preset_id`)
      .run(bot.id, bot.handle, JSON.stringify(bot), bot.presetId ?? null)
  }

  archiveBot(id: string): void {
    this.db.prepare('UPDATE bots SET archived=1 WHERE id=?').run(id)
  }

  rooms(archived = false): RoomRecord[] {
    return (this.db.prepare('SELECT id,data,updated_at AS updatedAt FROM rooms WHERE archived=? ORDER BY updated_at DESC,id')
      .all(Number(archived)) as RoomRow[]).map(parseRoom)
  }

  room(id: string, archived = false): RoomRecord | undefined {
    const row = this.db.prepare('SELECT id,data,updated_at AS updatedAt FROM rooms WHERE id=? AND archived=?')
      .get(id, Number(archived)) as RoomRow | undefined
    return row ? parseRoom(row) : undefined
  }

  putRoom(room: RoomRecord): void {
    const { updatedAt, ...data } = room
    this.db.prepare('INSERT INTO rooms(id,data,updated_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at')
      .run(room.id, JSON.stringify(data), updatedAt)
  }

  setArchived(room: RoomRecord, archived: boolean): void {
    const { updatedAt, ...data } = room
    data.revision++
    this.db.prepare('UPDATE rooms SET archived=?,data=?,updated_at=? WHERE id=? AND archived=?')
      .run(Number(archived), JSON.stringify(data), Date.now(), room.id, Number(!archived))
  }

  // The current roster omits past members; every private session originated in a durable run.
  runOwners(roomId: string): Map<string, string> {
    const owners = new Map<string, string>()
    for (const row of this.db.prepare('SELECT id,member_id FROM runs WHERE room_id=?').iterate(roomId)) {
      owners.set(row.id as string, row.member_id as string)
    }
    return owners
  }

  deleteArchivedRoom(id: string): void {
    this.db.prepare('DELETE FROM runs WHERE room_id=?').run(id)
    this.db.prepare('DELETE FROM messages WHERE room_id=?').run(id)
    if (this.db.prepare('DELETE FROM rooms WHERE id=? AND archived=1').run(id).changes !== 1) {
      throw new Error('Missing archived room')
    }
  }

  message(roomId: string, id: string, afterSeq: number): RoomPublicMessage | undefined {
    const row = this.db.prepare('SELECT data FROM messages WHERE room_id=? AND id=? AND seq>?').get(roomId, id, afterSeq)
    const entry: StoredEntry | undefined = row && JSON.parse(row.data as string)
    return entry?.kind === 'context-cleared' ? undefined : entry
  }

  sentMessage(roomId: string, requestId: string): RoomPublicMessage | undefined {
    const row = this.db.prepare('SELECT data FROM messages WHERE room_id=? AND request_id=?').get(roomId, requestId)
    return row ? JSON.parse(row.data as string) : undefined
  }

  entries(roomId: string, afterSeq: number, beforeSeq: number, limit: number): StoredEntry[] {
    return this.db.prepare('SELECT data FROM messages WHERE room_id=? AND seq>? AND seq<? ORDER BY seq DESC LIMIT ?')
      .all(roomId, afterSeq, beforeSeq, limit).map(row => JSON.parse(row.data as string)).reverse()
  }

  lastSeq(roomId: string): number {
    return this.db.prepare('SELECT coalesce(max(seq),0) AS seq FROM messages WHERE room_id=?').get(roomId)!.seq as number
  }

  append<T extends NewEntry>(roomId: string, entry: T, requestId?: string): T & { seq: number } {
    const next = { ...entry, seq: this.lastSeq(roomId) + 1 }
    this.db.prepare('INSERT INTO messages(id,room_id,seq,data,request_id) VALUES(?,?,?,?,?)')
      .run(entry.id, roomId, next.seq, JSON.stringify(next), requestId ?? null)
    this.db.prepare('UPDATE rooms SET updated_at=? WHERE id=?').run(entry.createdAt, roomId)
    return next
  }

  queue(run: StoredRun, retryOf?: string): boolean {
    return this.db.prepare(`INSERT INTO runs(id,room_id,member_id,trigger_id,root_id,depth,status,retry_of)
      VALUES(?,?,?,?,?,?,'queued',?) ON CONFLICT DO NOTHING`)
      .run(run.id, run.roomId, run.memberId, run.triggerId, run.rootId, run.depth, retryOf ?? null).changes === 1
  }

  queued(): StoredRun[] {
    return (this.db.prepare(`SELECT ${runColumns} FROM runs WHERE status='queued' ORDER BY rowid`).all() as unknown as RunRow[]).map(parseRun)
  }

  pendingCount(): number {
    return this.db.prepare("SELECT count(*) AS count FROM runs WHERE status IN ('queued','running')").get()!.count as number
  }

  run(roomId: string, id: string): StoredRun | undefined {
    const row = this.db.prepare(`SELECT ${runColumns} FROM runs WHERE room_id=? AND id=?`).get(roomId, id) as RunRow | undefined
    return row ? parseRun(row) : undefined
  }

  runs(roomId: string, contextAfterSeq?: number, activeIds: string[] = []): StoredRun[] {
    const history = contextAfterSeq === undefined ? '' : `OR (
      rowid IN (SELECT rowid FROM runs WHERE room_id=? ORDER BY rowid DESC LIMIT 28)
      AND (SELECT seq FROM messages WHERE id=runs.trigger_id)>?
    )`
    const draining = activeIds.length ? `OR id IN (${activeIds.map(() => '?').join(',')})` : ''
    const args = contextAfterSeq === undefined ? [roomId] : [roomId, roomId, contextAfterSeq]
    return (this.db.prepare(`SELECT ${runColumns} FROM runs WHERE room_id=? AND
      (status IN ('queued','running') ${history} ${draining}) ORDER BY rowid DESC`).all(...args, ...activeIds) as unknown as RunRow[]).map(parseRun)
  }

  rootCount(rootId: string): number {
    return this.db.prepare('SELECT count(*) AS count FROM runs WHERE root_id=?').get(rootId)!.count as number
  }

  start(id: string, admission: unknown): void {
    this.db.prepare("UPDATE runs SET status='running',admission=? WHERE id=? AND status='queued'").run(JSON.stringify(admission), id)
  }

  finish(id: string, status: RoomRunStatus, error?: RoomRunError): void {
    this.db.prepare("UPDATE runs SET status=?,error=? WHERE id=? AND status IN ('queued','running')").run(status, error ?? null, id)
  }

  close(): void {
    try { this.db.close() } finally { this.unlock() }
  }
}
