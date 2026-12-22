import { randomUUID } from 'node:crypto'
import { chmodSync, closeSync, fsyncSync, linkSync, mkdirSync, mkdtempSync, openSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  MEMORY_PAGE_SIZE, MEMORY_QUERY_LIMIT, MEMORY_TOOL_SEARCH_LIMIT, memoryLength,
  type MemoryDraft, type MemoryListRequest, type MemoryRecord, type MemoryRef, type MemoryResult, type MemorySource
} from '../../../shared/memory'
import { normalizeSearchText, searchGrams } from '../session-search-text'
import { prepareMemoryContent } from './record-content'
import {
  MEMORY_ORGANIZATION_LOG_LIMIT, type MemoryOrganizationArchive, type MemoryOrganizationCommit, type MemoryOrganizationCommitResult,
  type MemoryOrganizationSnapshot
} from './organization-protocol'

type Row = Omit<MemoryRecord, 'aliases' | 'pinned' | 'source'> & {
  rowid: number; aliases: string; normalizedAliases: string; pinned: number; source: string | null; normalizedTitle: string; normalizedBody: string
}

const SCHEMA_VERSION = 3
const MAX_TERMS = 24
const MAX_CANDIDATES = 160
const words = new Intl.Segmenter('und', { granularity: 'word' })
const latinWord = /[\p{Script=Latin}\p{N}\p{M}_]/u
const common = new Set(['please', 'what', 'how', 'this', 'that', 'the', 'can', 'you', 'for', 'with', 'about', 'which',
  '这个', '這個', '什么', '什麼', '怎么', '怎麼', '如何', '哪个', '哪個', '仓库', '倉庫', '项目', '專案', '帮我', '幫我'])

function termsFor(query: string): string[] {
  const terms = new Set<string>()
  for (const match of query.matchAll(/"([^"\n]{2,80})"|[\p{L}\p{N}]+(?:[./_:-][\p{L}\p{N}]+)+/gu)) {
    terms.add(match[1] ?? match[0])
  }
  for (const { segment, isWordLike } of words.segment(query)) {
    if (isWordLike && memoryLength(segment) >= 2 && !common.has(segment)) terms.add(segment)
    if (terms.size >= MAX_TERMS) break
  }
  return [...terms].slice(0, MAX_TERMS)
}

// Match complete Latin words inside longer phrases while allowing unspaced CJK.
function containsKeyword(text: string, keyword: string): boolean {
  const start = latinWord.test(keyword.charAt(0))
  const end = latinWord.test(keyword.at(-1) ?? '')
  for (let at = text.indexOf(keyword); at !== -1; at = text.indexOf(keyword, at + 1)) {
    if ((!start || !latinWord.test(text.charAt(at - 1))) &&
        (!end || !latinWord.test(text.charAt(at + keyword.length)))) return true
  }
  return false
}

function rankMemory(row: Row, query: string, terms: readonly string[], explicit: boolean) {
  const aliases = row.normalizedAliases ? row.normalizedAliases.split('\n') : []
  if (query === row.normalizedTitle) return { priority: 5, evidence: 0 }
  if (aliases.includes(query)) return { priority: 4, evidence: 0 }
  if (containsKeyword(query, row.normalizedTitle)) return { priority: 3, evidence: 0 }
  if (aliases.some(alias => containsKeyword(query, alias))) return { priority: 2, evidence: 0 }
  if (explicit && containsKeyword(row.normalizedBody, query)) return { priority: 1, evidence: 0 }

  const evidence = terms.reduce((score, term) => {
    if (containsKeyword(row.normalizedTitle, term) || (explicit && aliases.some(alias => containsKeyword(alias, term)))) return score + 4
    if (!containsKeyword(row.normalizedBody, term)) return score
    return score + (/[./_:\s-]/u.test(term) ? 6 : 2)
  }, 0)
  return { priority: 0, evidence }
}

function record(row: Omit<Row, 'rowid'>): MemoryRecord {
  const { id, revision, title, body, aliases, pinned, source, createdAt, updatedAt } = row
  return { id, revision, title, body, aliases: JSON.parse(aliases), pinned: pinned === 1, ...(source ? { source: JSON.parse(source) } : {}), createdAt, updatedAt }
}

function syncArchiveDirectories(directory: string): void {
  if (process.platform === 'win32') return
  for (const path of [directory, dirname(directory)]) {
    const fd = openSync(path, 'r')
    try { fsyncSync(fd) }
    catch (error) {
      if (!['EINVAL', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
    } finally { closeSync(fd) }
  }
}

export class MemoryStore {
  private readonly db: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(path, { allowExtension: false })
    try {
      if (path !== ':memory:' && process.platform !== 'win32') chmodSync(path, 0o600)
      this.db.exec('PRAGMA busy_timeout = 1000; PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON;')
      this.transaction(() => {
        const version = Number(this.db.prepare('PRAGMA user_version').get()?.user_version)
        if (version === SCHEMA_VERSION) return
        if (version === 1) {
          this.db.exec(`
            ALTER TABLE memories ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]';
            ALTER TABLE memories ADD COLUMN normalizedAliases TEXT NOT NULL DEFAULT '';
          `)
        } else if (version === 0) {
          // Keep the legacy table so profiles created here remain readable by v2 builds.
          this.db.exec(`
            CREATE TABLE memories (
              id TEXT UNIQUE NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
              normalizedTitle TEXT UNIQUE NOT NULL, normalizedBody TEXT NOT NULL,
              pinned INTEGER NOT NULL CHECK(pinned IN (0,1)), source TEXT,
              revision INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
              aliases TEXT NOT NULL, normalizedAliases TEXT NOT NULL
            );
            CREATE INDEX memories_by_update ON memories(updatedAt DESC, id);
            CREATE UNIQUE INDEX memories_one_pin ON memories(pinned) WHERE pinned = 1;
            CREATE VIRTUAL TABLE memory_terms USING fts5(grams, detail=none);
            CREATE TABLE paused_sessions (sessionId TEXT PRIMARY KEY);
          `)
        } else if (version !== 2) throw new Error('Unsupported memory database version')
        this.db.exec(`CREATE TABLE memory_organization (
          singleton INTEGER PRIMARY KEY CHECK(singleton = 1), archive TEXT NOT NULL, completedAt INTEGER NOT NULL
        )`)
        this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      })
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  private transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = action()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private row(id: string): Row | undefined {
    return this.db.prepare('SELECT rowid, * FROM memories WHERE id = ?').get(id) as Row | undefined
  }

  private indexRow(rowid: number | bigint, row: Pick<Row, 'normalizedTitle' | 'normalizedBody' | 'normalizedAliases'>): void {
    const text = `${row.normalizedTitle} ${row.normalizedBody} ${row.normalizedAliases}`
    this.db.prepare('INSERT INTO memory_terms(rowid, grams) VALUES (?, ?)').run(rowid, searchGrams(text, true).join(' '))
  }

  private insertRow(row: Omit<Row, 'rowid'>): void {
    const { lastInsertRowid } = this.db.prepare(`INSERT INTO memories (id, title, body, normalizedTitle, normalizedBody, pinned, source,
      revision, createdAt, updatedAt, aliases, normalizedAliases) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(row.id, row.title, row.body, row.normalizedTitle, row.normalizedBody, row.pinned, row.source, row.revision,
        row.createdAt, row.updatedAt, row.aliases, row.normalizedAliases)
    this.indexRow(lastInsertRowid, row)
  }

  private deleteRow(rowid: number): void {
    this.db.prepare('DELETE FROM memory_terms WHERE rowid = ?').run(rowid)
    this.db.prepare('DELETE FROM memories WHERE rowid = ?').run(rowid)
  }

  hasRecords(): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM memories LIMIT 1').get())
  }

  list({ query, offset }: MemoryListRequest) {
    if (typeof query !== 'string' || !Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid memory list request')
    const filtered = normalizeSearchText(query.slice(0, MEMORY_QUERY_LIMIT * 2))
    const where = ' WHERE (instr(normalizedTitle, ?) > 0 OR instr(normalizedBody, ?) > 0 OR instr(normalizedAliases, ?) > 0)'
    const rows = this.db.prepare(`SELECT rowid, * FROM memories${where} ORDER BY updatedAt DESC, id LIMIT ? OFFSET ?`)
      .all(filtered, filtered, filtered, MEMORY_PAGE_SIZE, offset) as unknown as Row[]
    const total = Number(this.db.prepare(`SELECT count(*) AS total FROM memories${where}`).get(filtered, filtered, filtered)?.total)
    const pinned = this.db.prepare('SELECT id, revision FROM memories WHERE pinned = 1').get() as unknown as MemoryRef | undefined
    return { records: rows.map(record), total, pinned: pinned ?? null }
  }

  save(draft: MemoryDraft, expected?: MemoryRef, source?: MemorySource): MemoryResult<MemoryRecord> {
    const content = prepareMemoryContent(draft)
    if (!content || typeof draft.pinned !== 'boolean') return { ok: false, error: 'invalid' }
    return this.transaction(() => {
      const current = expected ? this.row(expected.id) : undefined
      if (expected && current?.revision !== expected.revision) {
        return { ok: false, error: 'conflict', ...(current ? { current: record(current) } : {}) }
      }
      const sameTitle = this.db.prepare('SELECT rowid, * FROM memories WHERE normalizedTitle = ?').get(content.normalizedTitle) as Row | undefined
      if (sameTitle && sameTitle.id !== current?.id) return { ok: false, error: 'conflict', current: record(sameTitle) }
      const now = Date.now()
      const id = current?.id ?? randomUUID()
      const saved = {
        ...content, id, pinned: Number(draft.pinned), source: current ? current.source : source ? JSON.stringify(source) : null,
        revision: (current?.revision ?? 0) + 1, createdAt: current?.createdAt ?? now, updatedAt: now,
        aliases: content.aliases ? JSON.stringify(content.aliases) : current?.aliases ?? '[]',
        normalizedAliases: content.normalizedAliases ?? current?.normalizedAliases ?? ''
      }
      if (draft.pinned) this.db.prepare('UPDATE memories SET pinned = 0, revision = revision + 1, updatedAt = ? WHERE pinned = 1 AND id <> ?').run(now, id)
      if (current) {
        this.db.prepare(`UPDATE memories SET title = ?, body = ?, normalizedTitle = ?, normalizedBody = ?, pinned = ?,
          revision = revision + 1, updatedAt = ?, aliases = ?, normalizedAliases = ? WHERE id = ?`)
          .run(saved.title, saved.body, saved.normalizedTitle, saved.normalizedBody, saved.pinned, now, saved.aliases, saved.normalizedAliases, id)
        this.db.prepare('DELETE FROM memory_terms WHERE rowid = ?').run(current.rowid)
        this.indexRow(current.rowid, saved)
      } else this.insertRow(saved)
      return { ok: true, value: record(saved) }
    })
  }

  forget(ref: MemoryRef): MemoryResult<null> {
    return this.transaction(() => {
      const row = this.row(ref.id)
      if (row && row.revision !== ref.revision) return { ok: false, error: 'conflict', current: record(row) }
      if (row) this.deleteRow(row.rowid)
      return { ok: true, value: null }
    })
  }

  get(ref: MemoryRef): MemoryRecord | null {
    const row = this.row(ref.id)
    return row?.revision === ref.revision ? record(row) : null
  }

  search(input: string | undefined, limit: number, offset = 0): MemoryRecord[] {
    if (input !== undefined) return this.relevant(input, limit, true)
    const rows = this.db.prepare('SELECT rowid, * FROM memories ORDER BY pinned DESC, updatedAt DESC, id LIMIT ? OFFSET ?')
      .all(limit, offset) as unknown as Row[]
    return rows.map(record)
  }

  private relevant(input: string, limit: number, explicit = false): MemoryRecord[] {
    const query = normalizeSearchText(Array.from(input).slice(0, MEMORY_QUERY_LIMIT).join(''))
    if (!query) return []
    const terms = termsFor(query)
    const grams = [...new Set([...terms, query].flatMap(term => searchGrams(term)))].slice(0, MAX_CANDIDATES)
    const candidates = this.db.prepare(`SELECT m.rowid, m.* FROM memory_terms JOIN memories m ON m.rowid = memory_terms.rowid
      WHERE memory_terms MATCH ? ORDER BY m.normalizedTitle = ? DESC,
        instr(char(10) || m.normalizedAliases || char(10), ?) > 0 DESC, memory_terms.rank, m.updatedAt DESC, m.id LIMIT ?`)
      .all(grams.join(' OR '), query, `\n${query}\n`, MAX_CANDIDATES) as unknown as Row[]
    return candidates.map(row => ({ row, ...rankMemory(row, query, terms, explicit) }))
      .filter(item => item.priority > 0 || item.evidence >= (explicit ? 2 : 4))
      .sort((a, b) => b.priority - a.priority || b.evidence - a.evidence || b.row.updatedAt - a.row.updatedAt || a.row.id.localeCompare(b.row.id))
      .slice(0, limit).map(item => record(item.row))
  }

  select(query: string, refs: MemoryRef[], includeTotal: boolean) {
    const pinned = this.db.prepare('SELECT rowid, * FROM memories WHERE pinned = 1').get() as Row | undefined
    return {
      pinned: pinned ? record(pinned) : null,
      hits: this.relevant(query, MEMORY_TOOL_SEARCH_LIMIT),
      referenced: refs.map(ref => this.get(ref)).filter((item): item is MemoryRecord => !!item),
      total: includeTotal ? Number(this.db.prepare('SELECT count(*) AS total FROM memories').get()?.total) : undefined
    }
  }

  lastOrganization(): MemoryOrganizationArchive | null {
    const row = this.db.prepare('SELECT archive, completedAt FROM memory_organization WHERE singleton = 1').get()
    return row ? { archive: String(row.archive), completedAt: Number(row.completedAt) } : null
  }

  backupForOrganization(path: string): MemoryOrganizationSnapshot | null {
    if (!this.hasRecords()) return null
    const directory = dirname(path)
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const temporary = mkdtempSync(join(directory, '.snapshot-'))
    try {
      const file = join(temporary, 'memory.sqlite')
      this.db.prepare('VACUUM INTO ?').run(file)
      if (process.platform !== 'win32') chmodSync(file, 0o600)
      const fd = openSync(file, 'r+')
      try { fsyncSync(fd) } finally { closeSync(fd) }
      const copy = new DatabaseSync(file, { readOnly: true, allowExtension: false })
      let snapshot: MemoryOrganizationSnapshot
      try {
        const rows = copy.prepare('SELECT * FROM memories ORDER BY createdAt, id').all() as unknown as Row[]
        const previous = copy.prepare('SELECT archive FROM memory_organization WHERE singleton = 1').get()
        snapshot = { records: rows.map(record), previousArchive: typeof previous?.archive === 'string' ? previous.archive : null }
      } finally { copy.close() }
      if (snapshot.records.length === 0) return null
      // The final name becomes visible at once, and an existing archive wins on collision.
      linkSync(file, path)
      syncArchiveDirectories(directory)
      return snapshot
    } finally { rmSync(temporary, { recursive: true, force: true }) }
  }

  commitOrganization({ archive, previousArchive, expected, plan, logPath }: MemoryOrganizationCommit): MemoryOrganizationCommitResult {
    let ownsLog = false
    try {
      return this.transaction<MemoryOrganizationCommitResult>(() => {
        const rows = this.db.prepare('SELECT rowid, * FROM memories').all() as unknown as Row[]
        const byId = new Map(rows.map(row => [row.id, row]))
        if ((this.lastOrganization()?.archive ?? null) !== previousArchive || rows.length !== expected.length ||
            expected.some(ref => byId.get(ref.id)?.revision !== ref.revision)) return { ok: false, error: 'conflict' }

        const log = plan.log.trim()
        const removed = new Set(plan.merges.map(merge => merge.id))
        if (!log || log.includes('\0') || memoryLength(log) > MEMORY_ORGANIZATION_LOG_LIMIT || removed.size !== plan.merges.length)
          return { ok: false, error: 'invalid' }
        const sources = new Map<string, string>()
        for (const { id, into } of plan.merges) {
          const source = byId.get(id), target = byId.get(into)
          if (!source || source.pinned || !target || removed.has(into)) return { ok: false, error: 'invalid' }
          if (source.source && !target.source && !sources.has(into)) sources.set(into, source.source)
        }

        const updates = new Map<string, NonNullable<ReturnType<typeof prepareMemoryContent>>>()
        for (const update of plan.updates) {
          const content = prepareMemoryContent(update)
          if (!content?.aliases || updates.has(update.id) || !byId.has(update.id) || removed.has(update.id)) return { ok: false, error: 'invalid' }
          updates.set(update.id, content)
        }
        const titles = new Set<string>()
        for (const row of rows) {
          if (removed.has(row.id)) continue
          const title = updates.get(row.id)?.normalizedTitle ?? row.normalizedTitle
          if (titles.has(title)) return { ok: false, error: 'invalid' }
          titles.add(title)
        }

        const updatedAt = Date.now()
        const changed: Row[] = []
        for (const row of rows) {
          if (removed.has(row.id)) { this.deleteRow(row.rowid); continue }
          const update = updates.get(row.id)
          const source = sources.get(row.id) ?? row.source
          const next = update ? { ...row, ...update, aliases: JSON.stringify(update.aliases), normalizedAliases: update.normalizedAliases! } : row
          if (source === row.source && next.title === row.title && next.body === row.body && next.aliases === row.aliases) continue
          this.deleteRow(row.rowid)
          changed.push({ ...next, source, revision: row.revision + 1, updatedAt })
        }
        // Remove all changed rows before inserting replacements so titles can move between records.
        for (const row of changed) this.insertRow(row)

        const directory = dirname(logPath)
        mkdirSync(directory, { recursive: true, mode: 0o700 })
        const temporary = mkdtempSync(join(directory, '.log-'))
        try {
          const file = join(temporary, 'organization.md')
          const fd = openSync(file, 'wx', 0o600)
          try { writeFileSync(fd, `${log}\n`, 'utf8'); fsyncSync(fd) } finally { closeSync(fd) }
          linkSync(file, logPath)
          ownsLog = true
          syncArchiveDirectories(directory)
        } finally { rmSync(temporary, { recursive: true, force: true }) }
        const completedAt = Date.now()
        this.db.prepare(`INSERT INTO memory_organization VALUES (1, ?, ?)
          ON CONFLICT(singleton) DO UPDATE SET archive = excluded.archive, completedAt = excluded.completedAt`).run(archive, completedAt)
        return { ok: true, completedAt }
      })
    } catch (error) {
      if (ownsLog) try { unlinkSync(logPath) } catch { /* Preserve the original failure. */ }
      throw error
    }
  }

  close(): void { this.db.close() }
}
