import { createInterface } from 'node:readline'
import { createReadStream } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getAgentDir } from '@earendil-works/pi-coding-agent'
import type { SessionManager } from '@earendil-works/pi-coding-agent'
import type { SessionSidebarSubagentDTO, SubagentRunStatus } from '../../shared/types'
import { contentPassages } from './session-search-passages'
import {
  parseSubagentResultIdentity,
  parseSubagentRunStart,
  SUBAGENT_DISPATCH_TYPE,
  SUBAGENT_RESULT_TYPE,
  SUBAGENT_RUN_TYPE
} from './subagents/protocol'

/**
 * Session sidebar listing index.
 *
 * The sidebar needs a row for EVERY session file in the store — the SDK's
 * `SessionManager.listAll()` re-reads and JSON-parses every byte of every file
 * (and joins every message's text into `allMessagesText`, which nothing here
 * consumes) on EVERY call, and `PiManager.listSessions` is called at boot and
 * again on every turn boundary (`agent_start`/`agent_end`/user `message_end`).
 * With a store of a few hundred files that is hundreds of MiB of parsing per
 * refresh on the Electron main thread — the sidebar lagged far behind the
 * transcript at every launch and re-settled repeatedly during runs.
 *
 * This module keeps the same rows keyed by file path and re-reads a file only
 * when its (mtime, size) changed, or when it is new. The row derivation
 * follows the SDK's `buildSessionInfo` (see RowBuilder). The first user text
 * supplies a title without attachment bodies or the SDK's empty sentinel. The
 * app-side facts are folded into the same single pass instead of the
 * extra per-file head/tail reads the old path performed:
 * - `subagentChild`: the persisted `pith_subagent_run` marker (the same test
 *   `isSubagentSessionFile` makes on a bounded head — the marker is always
 *   written before the child's first prompt).
 * - `branchHasMessages`: the newest-message-vs-rewind-selection decision of
 *   `selectedBranchHasMessages` (session-branch.ts), answered exactly by
 *   tracking the LAST relevant entry during the forward pass.
 * - Child run identity/status and selected-branch dispatch ownership, joined
 *   across indexed rows without opening or re-scanning child files.
 *
 * Rows survive restarts through a small JSON cache in userData. Startup may
 * paint these before the stat pass; live rows are always verified from disk
 * or the current SDK rather than trusted as persisted branch state.
 */

/** Fields the sidebar reads from the cached session index. */
export interface SessionRow {
  path: string
  id: string | undefined
  cwd: string
  name: string | undefined
  parentSessionPath: unknown
  /** Epoch ms from the header; file mtime only backs malformed/missing time. */
  created: number
  /** Epoch ms — last message activity, else header time, else file mtime. */
  modified: number
  /** Counts every `message` entry in the file, all branches included. */
  messageCount: number
  /** First user message text available for the title. */
  firstMessage: string | null
  subagentChild: boolean
  /** Persisted `pith_scheduled_task` marker: the file belongs to a scheduled
   * run and is reachable only from the scheduled tasks view. */
  scheduledTask: boolean
  branchHasMessages: boolean
  latestSubagentRun?: IndexedSubagentRun
  selectedDispatches?: DispatchEvidence[]
}

type IndexedSubagentRun = Omit<SessionSidebarSubagentDTO, 'path'> & {
  runId: string
  parentSessionId: string
  parentToolCallId: string
  parentDispatch?: true
}

type DispatchEvidence = { runId: string; sessionPath: string } | { toolCallId: string }
type DispatchLink = { evidence: DispatchEvidence; previous?: DispatchLink }

interface FileStamp {
  mtimeMs: number
  size: number
}

interface CachedRow extends SessionRow {
  stamp: FileStamp
  /** A live leaf can differ from the last persisted leaf at the same stamp. */
  live?: true
}

/** Same shape check as the SDK's isMessageWithContent — throws on a missing message, like the SDK's call sites do. */
function isMessageWithContent(message: unknown): message is { role: string; content?: unknown; timestamp?: unknown } {
  return typeof (message as { role?: unknown }).role === 'string' && 'content' in (message as object)
}

/** Mirrors the SDK's extractTextContent (throws on null content, which excludes the file there too). */
function extractTextContent(message: { content?: unknown }): string {
  const content = message.content
  if (typeof content === 'string') return content
  return (content as { type?: string; text?: string }[])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join(' ')
}

/**
 * Accumulates one file's row across its entries, in order. Both the disk
 * reader (raw JSONL lines) and the live-session derivation (parsed entries)
 * feed the same builder, so the two paths cannot drift.
 */
class RowBuilder {
  private header: { id: string | undefined; cwd: unknown; parentSession: unknown; timestamp: unknown } | null = null
  private invalid = false
  /** True once the file is known to be unlistable (no session header first). */
  get excluded(): boolean {
    return this.invalid
  }
  private name: string | undefined
  private messageCount = 0
  private lastActivity: number | undefined
  private firstUserText = ''
  private subagentStart = false
  private scheduledStart = false
  private branchDecision: boolean | undefined
  private readonly runIds = new Set<string>()
  private latestRun: IndexedSubagentRun | undefined
  // Each node inherits the most recent dispatch link from its parent. Most
  // nodes share a link (or none); keep only the evidence on the selected leaf
  // when finishing the row. No messages or full ancestry enter the cache.
  private readonly dispatchByEntry = new Map<string, DispatchLink>()
  private lastEntryId: string | null = null

  /** One parsed entry; malformed lines are skipped before reaching here. */
  entry(raw: unknown): void {
    const entry = raw as {
      type?: unknown
      id?: unknown
      parentId?: unknown
      name?: unknown
      customType?: unknown
      data?: { empty?: unknown; target?: unknown; runId?: unknown; sessionPath?: unknown } | null
      message?: unknown
      timestamp?: unknown
    }
    if (this.header === null) {
      // The first parsed entry must be the session header (SDK: return null).
      if (entry?.type !== 'session') {
        this.invalid = true
        return
      }
      this.header = {
        id: (entry as { id?: unknown }).id as string | undefined,
        cwd: (entry as { cwd?: unknown }).cwd,
        parentSession: (entry as { parentSession?: unknown }).parentSession,
        timestamp: (entry as { timestamp?: unknown }).timestamp
      }
      return
    }
    if (typeof entry?.id === 'string') {
      this.lastEntryId = entry.id
      const inherited = typeof entry.parentId === 'string' ? this.dispatchByEntry.get(entry.parentId) : undefined
      const data = entry.data
      const message = entry.type === 'message' ? entry.message as { role?: unknown; toolCallId?: unknown } | undefined : undefined
      let evidence: DispatchEvidence | undefined
      if (entry.type === 'custom' && entry.customType === SUBAGENT_DISPATCH_TYPE &&
        typeof data?.runId === 'string' && typeof data.sessionPath === 'string') {
        evidence = { runId: data.runId, sessionPath: data.sessionPath }
      } else if (message?.role === 'toolResult' && typeof message.toolCallId === 'string') {
        // Older runs prove dispatch through the parent branch's tool result,
        // with the same toolCallId test as SubagentRuntime.resume.
        evidence = { toolCallId: message.toolCallId }
      }
      const link = evidence ? { evidence, previous: inherited } : inherited
      if (link) this.dispatchByEntry.set(entry.id, link)
    }
    if (entry?.type === 'session_info') {
      // Latest wins, explicit clears included (SDK: name?.trim() || undefined).
      this.name = ((entry as { name?: string }).name?.trim() || undefined) as string | undefined
      return
    }
    if (entry?.type === 'custom') {
      if (entry.customType === SUBAGENT_RUN_TYPE) {
        this.subagentStart = true
        const start = parseSubagentRunStart(entry.data)
        if (start && !this.runIds.has(start.runId)) {
          this.runIds.add(start.runId)
          // A fork may inherit a marker, but its header points at the source
          // session, not at the original run's parent.
          this.latestRun = start.parentSessionPath === this.header.parentSession ? {
            runId: start.runId,
            parentSessionId: start.parentSessionId,
            parentToolCallId: start.parentToolCallId,
            parentDispatch: start.parentDispatch,
            status: 'interrupted',
            description: start.description,
            createdAt: start.createdAt
          } : undefined
        }
      } else if (entry.customType === SUBAGENT_RESULT_TYPE && this.latestRun?.status === 'interrupted') {
        const result = parseSubagentResultIdentity(entry.data)
        if (result?.runId === this.latestRun.runId) this.latestRun.status = result.status
      } else if (entry.customType === 'pith_scheduled_task') this.scheduledStart = true
    }
    if (entry?.type === 'message') {
      this.messageCount++
      const message = entry.message as { role?: unknown; timestamp?: unknown } | undefined
      // Match selectedBranchHasMessages: system prompt patches can precede the
      // first user message, and do not make an empty conversation visible.
      if (message?.role !== 'system') this.branchDecision = true
      if (!isMessageWithContent(message)) return
      const role = message.role
      if (role !== 'user' && role !== 'assistant') return
      const messageTimestamp = message.timestamp
      const activity =
        typeof messageTimestamp === 'number'
          ? messageTimestamp
          : new Date((entry.timestamp ?? Number.NaN) as string | number).getTime()
      if (!Number.isNaN(activity)) this.lastActivity = Math.max(this.lastActivity ?? 0, activity)
      const textContent = extractTextContent(message as { content?: unknown })
      if (!this.firstUserText && role === 'user' && textContent) {
        this.firstUserText = contentPassages(textContent, 'user')
          .filter((passage) => passage.source === 'user').map((passage) => passage.text).join('').trim().slice(0, 200)
      }
      return
    }
    // The rewind selection decides only while no later message exists; the
    // forward pass keeps the LAST decision, which is the first one scanning
    // backward from the file's end (decisionOf in session-branch.ts).
    if (entry?.type === 'custom' && entry.customType === 'pith_rewind_selection') {
      const data = entry.data
      if (data?.empty === true) this.branchDecision = false
      else this.branchDecision = !(data?.empty === undefined && data?.target === null)
    }
  }

  /** Finish; `mtimeMs` backs `modified` when the file holds no timestamps. */
  finish(path: string, mtimeMs: number, leafId = this.lastEntryId): SessionRow | null {
    const header = this.header
    if (this.invalid || !header) return null
    const headerTime = typeof header.timestamp === 'string' ? new Date(header.timestamp).getTime() : Number.NaN
    const modified =
      this.lastActivity !== undefined && this.lastActivity > 0
        ? this.lastActivity
        : !Number.isNaN(headerTime)
          ? headerTime
          : mtimeMs
    const selectedDispatches: DispatchEvidence[] = []
    let link = leafId === null ? undefined : this.dispatchByEntry.get(leafId)
    while (link) {
      selectedDispatches.push(link.evidence)
      link = link.previous
    }
    return {
      path,
      id: header.id,
      cwd: typeof header.cwd === 'string' ? header.cwd : '',
      name: this.name,
      parentSessionPath: header.parentSession,
      created: Number.isFinite(headerTime) ? headerTime : mtimeMs,
      modified,
      messageCount: this.messageCount,
      firstMessage: this.firstUserText || null,
      subagentChild: this.subagentStart,
      scheduledTask: this.scheduledStart,
      ...(this.latestRun && !this.scheduledStart ? { latestSubagentRun: this.latestRun } : {}),
      ...(selectedDispatches.length ? { selectedDispatches } : {}),
      // "The whole file holds no message entry and no selection: nothing to show."
      branchHasMessages: this.branchDecision ?? false
    }
  }
}

/**
 * Derive a row from a LIVE session's already-parsed entries. Open sessions
 * (the active chat plus background runs) are the hottest files in the store —
 * they change on every turn — so their rows come from memory instead of a
 * full disk re-parse. Use the live leaf for dispatch ownership, since SDK
 * navigation can change it without appending to disk.
 */
export function rowFromSessionManager(manager: SessionManager): SessionRow | null {
  const path = manager.getSessionFile()
  if (!path) return null
  const builder = new RowBuilder()
  // getEntries() excludes the session header — feed it separately so the
  // builder sees the same entry sequence the file holds.
  const header = manager.getHeader()
  if (header) builder.entry(header)
  for (const entry of manager.getEntries() as unknown[]) builder.entry(entry)
  // Live entries are the freshest truth; mtime only seeds the fallback.
  return builder.finish(path, Date.now(), manager.getLeafId())
}

/**
 * Read one session file in a single forward pass, mirroring the SDK's
 * `buildSessionInfo` (including its per-file catch → the file is excluded,
 * never fatal for the listing). Returns null for files without a session
 * header.
 */
export async function readSessionRow(path: string, stamp: FileStamp): Promise<SessionRow | null> {
  try {
    const builder = new RowBuilder()
    const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })
    for await (const line of lines) {
      const text = line.trim()
      if (!text) continue
      let entry: unknown
      try {
        entry = JSON.parse(text)
      } catch {
        continue
      }
      builder.entry(entry)
      if (builder.excluded) return null
    }
    return builder.finish(path, stamp.mtimeMs)
  } catch {
    return null
  }
}

/** Join each child to a direct parent by header and start identity, then
 * require selected-branch dispatch evidence for that child's latest run. */
export function sidebarSubagents(
  rows: readonly SessionRow[],
  liveStatus: (parentPath: string, childPath: string, childId: string, runId: string) => SubagentRunStatus | undefined
): Map<string, SessionSidebarSubagentDTO[]> {
  const byPath = new Map(rows.map((row) => [row.path, row]))
  const ownership = new Map<string, { modern: Map<string, Set<string>>; legacy: Set<string> }>()
  const summaries = new Map<string, SessionSidebarSubagentDTO[]>()
  for (const child of rows) {
    const run = child.latestSubagentRun
    if (!run || !child.id || typeof child.parentSessionPath !== 'string') continue
    const parent = byPath.get(child.parentSessionPath)
    if (parent?.id !== run.parentSessionId || !parent.selectedDispatches) continue
    let selected = ownership.get(parent.path)
    if (!selected) {
      selected = { modern: new Map(), legacy: new Set() }
      for (const evidence of parent.selectedDispatches) {
        if ('toolCallId' in evidence) selected.legacy.add(evidence.toolCallId)
        else {
          const runs = selected.modern.get(evidence.sessionPath) ?? new Set<string>()
          runs.add(evidence.runId)
          selected.modern.set(evidence.sessionPath, runs)
        }
      }
      ownership.set(parent.path, selected)
    }
    const owned = run.parentDispatch
      ? selected.modern.get(child.path)?.has(run.runId)
      : selected.legacy.has(run.parentToolCallId)
    if (!owned) continue
    const list = summaries.get(parent.path) ?? []
    list.push({
      path: child.path,
      description: run.description,
      status: run.status === 'interrupted' ? liveStatus(parent.path, child.path, child.id, run.runId) ?? run.status : run.status,
      createdAt: run.createdAt
    })
    summaries.set(parent.path, list)
  }
  for (const list of summaries.values()) {
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.path.localeCompare(b.path))
  }
  return summaries
}

const CACHE_VERSION = 4
/** Session-file reads run concurrently, bounded like the SDK's own list scan. */
const MAX_CONCURRENT_READS = 10

async function forEachBounded<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < items.length) await visit(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_READS, items.length) }, worker))
}

export class SessionListIndex {
  private rows = new Map<string, CachedRow>()
  private readonly loaded: Promise<void>
  private lastPersisted = ''

  constructor(private readonly cacheFile?: string) {
    this.loaded = this.load()
  }

  private async load(): Promise<void> {
    if (!this.cacheFile) return
    try {
      const parsed = JSON.parse(await readFile(this.cacheFile, 'utf8')) as {
        version?: number
        rows?: CachedRow[]
      }
      if (parsed.version !== CACHE_VERSION || !Array.isArray(parsed.rows)) return
      // The Electron profile can outlive a change of Pi agent directory. Do
      // not expose a different profile's cached titles before the first scan.
      const root = join(getAgentDir(), 'sessions')
      for (const row of parsed.rows) {
        if (typeof row?.path !== 'string' || !row.path.endsWith('.jsonl') || dirname(dirname(row.path)) !== root ||
            typeof row.cwd !== 'string' || typeof row.stamp?.mtimeMs !== 'number' ||
            !Number.isFinite(row.created) || !Number.isFinite(row.modified)) continue
        this.rows.set(row.path, row)
      }
      this.lastPersisted = JSON.stringify(parsed)
    } catch {
      // Missing/corrupt cache: the first refresh re-reads everything once.
    }
  }

  list(): SessionRow[] {
    return [...this.rows.values()]
  }

  /**
   * Bring the index up to date: stat every session file, keep rows whose
   * (mtime, size) is unchanged, drop deleted files, re-read the rest, and
   * always re-derive live sessions from memory (their leaf pointer can move
   * without a file write, and they are the files that change per turn).
   */
  async refresh(liveDerive?: (path: string) => SessionRow | undefined): Promise<void> {
    await this.loaded
    const root = join(getAgentDir(), 'sessions')
    const present = new Map<string, FileStamp>()
    try {
      const rootEntries = await readdir(root, { withFileTypes: true })
      const dirs = rootEntries
        .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
        .map((entry) => join(root, entry.name))
      const paths: string[] = []
      await forEachBounded(dirs, async dir => {
        try {
          for (const name of await readdir(dir)) {
            if (name.endsWith('.jsonl')) paths.push(join(dir, name))
          }
        } catch { /* unreadable directory */ }
      })
      await forEachBounded(paths, async path => {
        try {
          const stats = await stat(path)
          present.set(path, { mtimeMs: stats.mtimeMs, size: stats.size })
        } catch { /* vanished between readdir and stat */ }
      })
    } catch {
      // Sessions root missing/unreadable: nothing to list.
    }
    for (const path of this.rows.keys()) {
      if (!present.has(path)) this.rows.delete(path)
    }
    const stale: Array<{ path: string; stamp: FileStamp }> = []
    for (const [path, stamp] of present) {
      const cached = this.rows.get(path)
      if (!cached || cached.live || cached.stamp.mtimeMs !== stamp.mtimeMs || cached.stamp.size !== stamp.size) {
        stale.push({ path, stamp })
      }
    }
    const stalePaths = new Set(stale.map((item) => item.path))
    await forEachBounded(stale, async ({ path, stamp }) => {
      const live = liveDerive?.(path)
      const row = live ?? (await readSessionRow(path, stamp))
      if (row) this.rows.set(path, { ...row, stamp, ...(live ? { live: true as const } : {}) })
      else this.rows.delete(path)
    })
    // Live sessions that were NOT stale still get refreshed from memory: an
    // open session's state can move (leaf navigation) without a disk write.
    for (const [path, stamp] of present) {
      if (stalePaths.has(path)) continue
      const live = liveDerive?.(path)
      if (live) this.rows.set(path, { ...live, stamp, live: true })
    }
    void this.persist()
  }

  /** Keep live rows for first paint only. Their live flag forces refresh()
   * to re-derive them even if the file's fingerprint has not changed. */
  private async persist(): Promise<void> {
    if (!this.cacheFile) return
    try {
      const payload = JSON.stringify({
        version: CACHE_VERSION,
        rows: [...this.rows.values()]
      })
      if (payload === this.lastPersisted) return
      this.lastPersisted = payload
      await writeFile(this.cacheFile, payload, 'utf8')
    } catch {
      // Cache write failures are non-fatal; the next refresh re-derives.
    }
  }
}
