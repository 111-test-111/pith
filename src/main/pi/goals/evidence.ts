import { createHash } from 'node:crypto'
import { isUtf8 } from 'node:buffer'
import { constants, type BigIntStats } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { AgentSession } from '@earendil-works/pi-coding-agent'
import type { GoalCriterion, GoalCriterionDTO, GoalEvidenceDTO, GoalEvidenceRef, GoalRecord } from '../../../shared/goal'
import { createEvidenceIndex, evidenceContext, jevExcerpt, textOf, type EvidenceItem, type WorkflowEvidence } from '../jev/evidence'
import { GOAL_ENTRY, GOAL_EVIDENCE, GOAL_GET, GOAL_UPDATE, parseGoalReceipt, type GoalBranch } from './protocol'

export const goalHash = (value: string | Uint8Array): string => createHash('sha256').update(value).digest('hex')
export interface GoalEvidenceStamp {
  id: string
  hash: string
  key: string
  generation: number
  /** File results survive changes to unrelated files; checks cover the observed workspace. */
  scope: 'file' | 'workspace'
  versions: Record<string, string>
  unstable?: boolean
}
type Entry = GoalBranch[number]
type IndexedEntry = { entry: Entry; index: number }
type IndexedStamp = GoalEvidenceStamp & { stampId: string; index: number }
type SessionBranch = Pick<AgentSession['sessionManager'], 'getLeafId' | 'getEntry' | 'getBranch'>
export interface GoalEvidenceState {
  evidence: WorkflowEvidence
  stamps: Pick<ReadonlyMap<string, IndexedStamp>, 'get' | 'has'>
  goalId: string
  leafId: string | null
  entry(id: string): IndexedEntry | undefined
  bashOrigin(taskId: string): string | undefined
  item(id: string): EvidenceItem | undefined
  itemHash(item: EvidenceItem): string
}
interface EvidenceCursor {
  goalId: string
  leafId: string | null
  entries: Map<string, IndexedEntry>
  stamps: Map<string, IndexedStamp>
  bash: Map<string, string>
  prior: GoalBranch
  defined: boolean
  evidence?: ReturnType<typeof createEvidenceIndex>
}

const readable = (hash: string | undefined) => !!hash && /^[a-f0-9]{64}$/.test(hash)
const FILE_LIMIT = 2 * 1024 * 1024
type FileObservation = { fingerprint: string; hash: string; currentSource?: string | null }
const fingerprint = (info: BigIntStats) => [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs, info.mode].join(':')
const openFlags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NONBLOCK)

function indexStamps(cursor: EvidenceCursor, e: Entry, index: number): void {
  if (e.type !== 'custom' || e.customType !== GOAL_EVIDENCE) return
  const data = e.data as { version?: number; goalId?: string; items?: GoalEvidenceStamp[] }
  if (data?.version !== 1 || data.goalId !== cursor.goalId || !Array.isArray(data.items) || data.items.length > 48) return
  for (const s of data.items) {
    if (!s || typeof s.id !== 'string' || s.id.length > 160 || typeof s.key !== 'string' || s.key.length > 4200 || !readable(s.hash) ||
      !Number.isSafeInteger(s.generation) || s.generation < 0 || !['file', 'workspace'].includes(s.scope) || (s.unstable !== undefined && typeof s.unstable !== 'boolean') ||
      !s.versions || typeof s.versions !== 'object' || Array.isArray(s.versions) || Object.keys(s.versions).length > 64 ||
      Object.entries(s.versions).some(([path, hash]) => !path || path.length > 4096 || typeof hash !== 'string' || hash.length > 100)) continue
    // A later observation cannot repair the original version binding.
    if (!cursor.stamps.has(s.id)) cursor.stamps.set(s.id, { ...s, stampId: e.id, index })
  }
}

/** Session-local index of the exact selected branch and bounded file observations. */
export class GoalEvidenceIndex {
  private cursor?: EvidenceCursor
  private files = new Map<string, FileObservation>()

  constructor(private manager: SessionBranch, private cwd: string) {}

  private append(cursor: EvidenceCursor, entry: Entry): void {
    const index = cursor.entries.size
    cursor.entries.set(entry.id, { entry, index })
    cursor.leafId = entry.id
    if (entry.type === 'custom' && entry.customType === GOAL_ENTRY &&
      (entry.data as { id?: string })?.id === cursor.goalId) cursor.defined = true
    if (cursor.defined) indexStamps(cursor, entry, index)
    if (!cursor.evidence && entry.type === 'message') {
      if (entry.message.role === 'user' && cursor.defined) {
        cursor.evidence = this.createIndex([...cursor.prior, entry], cursor.prior.length)
        cursor.prior = []
      } else if ((entry.message.role === 'assistant' || entry.message.role === 'user') && textOf(entry.message).trim()) {
        cursor.prior.push(entry)
        if (cursor.prior.length > 2) cursor.prior.shift()
      }
    }
    cursor.evidence?.append(entry, index)
    if (entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolName !== 'bash_task') {
      const taskId = (entry.message.details as { bashTask?: { id?: string } } | undefined)?.bashTask?.id
      if (taskId) cursor.bash.set(taskId, entry.id)
    }
  }

  private createIndex(context: GoalBranch, start: number) {
    return createEvidenceIndex(this.cwd, evidenceContext(context, start), {
      canonicalPaths: true, fileHash: goalHash, excludedTools: [GOAL_GET, GOAL_UPDATE], retainReferences: true, goal: {}
    })
  }

  private advance(goalId: string): EvidenceCursor {
    const leafId = this.manager.getLeafId()
    const cached = this.cursor
    if (cached?.goalId === goalId && cached.leafId && this.manager.getEntry(cached.leafId) === cached.entries.get(cached.leafId)?.entry) {
      const appended: Entry[] = []
      let next = leafId
      while (next && !cached.entries.has(next)) {
        const entry = this.manager.getEntry(next)
        if (!entry) break
        appended.push(entry)
        next = entry.parentId
      }
      if (next === cached.leafId) {
        for (const entry of appended.reverse()) this.append(cached, entry)
        return cached
      }
    }
    const cursor: EvidenceCursor = { goalId, leafId: null, defined: false, prior: [], entries: new Map(), stamps: new Map(), bash: new Map() }
    for (const entry of this.manager.getBranch()) this.append(cursor, entry)
    this.cursor = cursor
    return cursor
  }

  private async observeFile(path: string, includeSource: boolean, fresh: boolean): Promise<{ hash: string; currentSource?: string }> {
    try {
      const info = await stat(path, { bigint: true })
      if (!info.isFile() || info.size > BigInt(FILE_LIMIT)) return { hash: 'unavailable' }
      const identity = fingerprint(info)
      const known = this.files.get(path)
      if (!fresh && known?.fingerprint === identity && (!includeSource || known.currentSource !== undefined)) {
        this.files.delete(path); this.files.set(path, known)
        return { hash: known.hash, currentSource: known.currentSource ?? undefined }
      }

      const file = await open(path, openFlags)
      try {
        const before = await file.stat({ bigint: true })
        if (!before.isFile() || fingerprint(before) !== identity) return { hash: 'unavailable' }
        const buffer = Buffer.alloc(Number(before.size) + 1)
        let offset = 0
        while (offset < buffer.length) {
          const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset)
          if (!bytesRead) break
          offset += bytesRead
        }
        if (offset !== Number(before.size) || fingerprint(await file.stat({ bigint: true })) !== identity ||
          fingerprint(await stat(path, { bigint: true })) !== identity) return { hash: 'unavailable' }
        const bytes = buffer.subarray(0, offset)
        const hash = goalHash(bytes)
        const currentSource = includeSource
          ? !bytes.includes(0) && isUtf8(bytes) ? jevExcerpt(bytes.toString('utf8'), 1600) : null
          : undefined
        this.files.delete(path)
        this.files.set(path, { fingerprint: identity, hash, currentSource })
        if (this.files.size > 128) this.files.delete(this.files.keys().next().value!)
        return { hash, currentSource: currentSource ?? undefined }
      } finally { await file.close() }
    } catch { return { hash: 'unavailable' } }
  }

  async versions(paths: string[], freshFiles = true): Promise<Record<string, string>> {
    const versions = await Promise.all([...new Set(paths.map(path => resolve(this.cwd, path)))].slice(0, 64).map(async path =>
      [path, (await this.observeFile(path, false, freshFiles)).hash] as const))
    return Object.fromEntries(versions)
  }

  async collect(goal: GoalRecord, { preferredIds = [], captureSourceId, freshFiles = true }: {
    preferredIds?: string[]; captureSourceId?: string; freshFiles?: boolean
  } = {}): Promise<GoalEvidenceState> {
    const cursor = this.advance(goal.id)
    const leafId = cursor.leafId
    const index = cursor.evidence ?? this.createIndex(cursor.prior, cursor.prior.length)
    const evidence = await index.observe({ preferredIds: [...preferredIds, ...goal.criteria.flatMap(c => c.proof?.sources.map(s => s.id) ?? [])],
      captureSourceId, readFile: (path, includeSource, stampDependency) => this.observeFile(path, includeSource, freshFiles || stampDependency) })
    return this.state(cursor, leafId, evidence)
  }

  withStamps(state: GoalEvidenceState, stampEntryId: string): GoalEvidenceState | null {
    if (this.manager.getLeafId() !== stampEntryId || this.manager.getEntry(stampEntryId)?.parentId !== state.leafId) return null
    return this.state(this.advance(state.goalId), stampEntryId, state.evidence)
  }

  private state(cursor: EvidenceCursor, leafId: string | null, evidence: WorkflowEvidence): GoalEvidenceState {
    const last = leafId ? cursor.entries.get(leafId)?.index ?? -1 : -1
    const entry = (id: string) => {
      const found = cursor.entries.get(id)
      return found && found.index <= last ? found : undefined
    }
    const get = (id: string) => {
      const stamp = cursor.stamps.get(id)
      return stamp && stamp.index <= last ? stamp : undefined
    }
    const items = new Map([...(evidence.references ?? []), ...evidence.items].map(item => [item.id, item]))
    const hashes = new Map<string, string>()
    return { evidence, goalId: cursor.goalId, leafId, entry, stamps: { get, has: id => !!get(id) },
      bashOrigin: taskId => {
        const id = cursor.bash.get(taskId)
        return id && entry(id) ? id : undefined
      },
      item: id => items.get(id),
      itemHash: item => {
        let hash = hashes.get(item.id)
        if (!hash) {
          const source = entry(item.id) ?? entry(item.id.split(':', 1)[0])
          hash = goalHash(JSON.stringify({ source: source?.entry,
            identity: [item.id, item.key, item.kind, item.tool, item.path, item.command, item.status, item.generation] }))
          hashes.set(item.id, hash)
        }
        return hash
      }
    }
  }
}
export function makeGoalStamps(state: GoalEvidenceState, sourceId: string): GoalEvidenceStamp[] {
  return (state.evidence.references ?? []).filter(item => (item.id === sourceId || item.id.startsWith(`${sourceId}:`)) && !state.stamps.has(item.id)).slice(0, 48).map(item => {
    const scope = item.path && ['change', 'inspection'].includes(item.kind) ? 'file' : 'workspace'
    const versions = scope === 'file' ? { [item.path!]: state.evidence.versions[item.path!] ?? 'unavailable' } : { ...state.evidence.versions }
    return { id: item.id, hash: state.itemHash(item), key: item.key, generation: item.generation, scope, versions }
  })
}
export function currentGoalSource(state: GoalEvidenceState, ref: GoalEvidenceRef, successfulOnly = true): boolean {
  const item = state.item(ref.id)
  const stamp = state.stamps.get(ref.id)
  if (!item || !stamp || stamp.unstable || state.evidence.supersededIds?.includes(ref.id) || successfulOnly && item.status !== 'success' || stamp.stampId !== ref.stampId || stamp.hash !== ref.hash || state.itemHash(item) !== ref.hash) return false
  const sourceIndex = (state.entry(item.id) ?? state.entry(item.id.split(':', 1)[0]))?.index ?? -1
  if (sourceIndex < 0 || sourceIndex >= stamp.index) return false
  if (stamp.scope === 'workspace' && stamp.generation !== state.evidence.generation) return false
  if (item.kind === 'change' && item.path && state.evidence.externalChanges.includes(item.path)) return false
  return Object.entries(stamp.versions).every(([path, hash]) => readable(hash) && state.evidence.versions[path] === hash)
}
/** A shell command has no trustworthy dependency list of its own. A claim
 * citing a check must also cite a direct file observation at the same version. */
export function goalChecksBoundToFiles(state: GoalEvidenceState, sources: GoalEvidenceRef[]): boolean {
  const items = sources.map(({ id }) => state.item(id))
  const fileVersions = items.flatMap(item => {
    if (!item?.path) return []
    const stamp = state.stamps.get(item.id)
    const version = stamp?.versions[item.path]
    return stamp?.scope === 'file' && readable(version) ? [[item.path, version] as const] : []
  })
  return items.every(item => item?.kind !== 'check' || fileVersions.some(([path, version]) => state.stamps.get(item.id)?.versions[path] === version))
}
export function currentGoalCriterion(state: GoalEvidenceState, criterion: GoalCriterion): boolean {
  const proof = criterion.proof
  if (!proof || proof.revision !== criterion.revision) return false
  const indexed = state.entry(proof.receiptId)
  const entry = indexed?.entry
  if (entry?.type !== 'message' || entry.message.role !== 'toolResult' || entry.message.toolName !== GOAL_UPDATE || entry.message.isError) return false
  const receipt = parseGoalReceipt(entry.message.details)
  const claim = receipt?.claims.find(c => c.criterionId === criterion.id && c.revision === criterion.revision)
  if (!receipt || receipt.goalId !== state.goalId || !claim || claim.summary !== proof.summary || JSON.stringify(claim.sources) !== JSON.stringify(proof.sources)) return false
  return proof.sources.every(ref => (state.stamps.get(ref.id)?.index ?? Infinity) < indexed!.index && currentGoalSource(state, ref)) &&
    goalChecksBoundToFiles(state, proof.sources)
}
export function goalEvidenceView(state: GoalEvidenceState, goal: GoalRecord): { criteria: GoalCriterionDTO[]; results: GoalEvidenceDTO[]; blocked: boolean } {
  return { criteria: goal.criteria.map(c => ({ ...c, state: !c.proof ? 'pending' : currentGoalCriterion(state, c) ? 'verified' : 'stale',
    ...(c.proof ? { files: Object.assign({}, ...c.proof.sources.map(s => state.stamps.get(s.id)?.versions ?? {})) } : {}) })),
    results: state.evidence.items.map(item => {
      const stamp = state.stamps.get(item.id)
      return { id: item.id, tool: item.tool, kind: item.kind, status: item.status !== 'success' ? item.status :
        stamp && currentGoalSource(state, { id: item.id, stampId: stamp.stampId, hash: stamp.hash }) ? 'success' : 'stale',
        excerpt: item.excerpt, ...(item.kind === 'check' ? { needsFileEvidence: true as const } : {}), ...(item.goalCheck ? { goalCheck: item.goalCheck } : {}),
        ...(item.path ? { path: item.path } : {}), ...(item.command ? { command: item.command } : {}) }
    }), blocked: (state.evidence.unresolvedChecks ?? 0) > 0 }
}
