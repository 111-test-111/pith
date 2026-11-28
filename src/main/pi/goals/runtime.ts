import { WAIT_TOOL, waitReceipt } from '../../../shared/wait.ts'
import { createHash, randomUUID } from 'node:crypto'
import type { AgentSession, AgentSessionEvent } from '@earendil-works/pi-coding-agent'
import type { GoalCriterionInput, GoalInput, GoalLimits, GoalRecord, GoalReason, GoalSnapshotDTO, GoalPendingInputDTO, GoalBillingOwner } from '../../../shared/goal'
import { statsFromEntries } from '../context-detail'
import { jevExcerpt } from '../jev/evidence'
import { BASH_COMPLETION_TYPE } from '../task-notifications'
import { SUBAGENT_COMPLETION_TYPE } from '../subagents/protocol'
import { ASK_USER_ANSWER_TYPE } from '../../../shared/ask-user'
import type { PlanStorage } from '../plan-storage'
import { GOAL_ENTRY, GOAL_EVIDENCE, GOAL_GET, GOAL_UPDATE, applyGoalReceipt, parseGoalReceipt, goalFromBranch, goalLive, type GoalReceipt, type GoalUpdateInput } from './protocol'
import { GoalEvidenceIndex, currentGoalSource, goalChecksBoundToFiles, goalEvidenceView, makeGoalStamps, type GoalEvidenceState } from './evidence'
import { GoalStorage, type GoalLedger } from './storage'
import { GoalInputStorage } from './input'
import { GoalAccounting, GoalAccountingError } from './accounting'

interface Host {
  session: AgentSession
  storage: PlanStorage
  userData: string
  cwd: string
  nextSeq(): number
  changed(goal: GoalSnapshotDTO | null, seq: number): void
  accountingChanged?(goalId: string): void
  accounting?: GoalAccounting
  /** Checked before reservation AND again immediately before dispatch. */
  available(ownStartingPrompt?: boolean): boolean
  pending(): boolean
  unfinishedTodos(): boolean
  completedTodos(): string[]
  review(): 'ready' | 'waiting' | 'paused'
  reserve(): () => void
  stop(reason: GoalReason): void
  run(content: string, initial: boolean, dispatchId: string, signal: AbortSignal, accepted: (ownStartingPrompt?: boolean) => boolean, input?: GoalInput & { fileBlocks?: string }): Promise<void>
}

const FILE_INSPECTIONS = new Set(['read', 'grep', 'find', 'ls'])
const GOAL_BOOKKEEPING = new Set([GOAL_GET, GOAL_UPDATE, 'todo_write'])
const EVIDENCE_NOTICES = new Set([BASH_COMPLETION_TYPE, SUBAGENT_COMPLETION_TYPE, ASK_USER_ANSWER_TYPE])

/** Session-owned wake owner. Neither model tools nor restored entries can resume it. */
export class GoalRuntime {
  private goal: GoalRecord | null = null
  private ledger: GoalLedger | null = null
  private store: GoalStorage
  private inputs: GoalInputStorage
  private accounting: GoalAccounting
  private evidenceIndex: GoalEvidenceIndex
  private inputController: AbortController | null = null
  private inputPromise: Promise<boolean> | null = null
  private pendingInput: GoalPendingInputDTO | null = null
  private job: AbortController | null = null
  private jobPromise: Promise<void> | null = null
  private checkoutHolds = 0
  private manualWakes = false
  private generation = 0
  private disposed = false
  private failed = false
  private evaluate = false
  private scheduled = false
  private previous = ''
  private initialInput: (GoalInput & { fileBlocks?: string }) | null = null
  private countInitial = false
  private resumeAfterCheckout = false
  private disposeStream: (() => void) | null = null
  private proofState: GoalEvidenceState | null = null
  private proofEpoch = 0
  private observedProofEpoch = 0
  private workflowObservation: ReturnType<GoalRuntime['reviewContext']> = null
  private beforeVersions = new Map<string, Record<string, string>>()
  private disposeProofGuard: (() => void) | null = null
  private disposeFinishGuard: (() => void) | null = null
  seq = 0
  constructor(private host: Host) {
    this.store = new GoalStorage(host.userData, host.session.sessionId)
    this.inputs = new GoalInputStorage(host.userData, host.session.sessionId)
    this.accounting = host.accounting ?? new GoalAccounting(host.userData)
    this.evidenceIndex = new GoalEvidenceIndex(host.session.sessionManager, host.cwd)
    this.restore('interrupted')
  }
  get preparing(): boolean { return !!this.job || !!this.inputController }
  get continuesAtSettled(): boolean {
    return this.live && !this.quota() && this.host.review() !== 'paused' &&
      (this.goal?.status !== 'verifying' || this.host.pending() || this.host.unfinishedTodos() || this.host.review() !== 'ready' ||
        this.snapshot?.criteria.some(c => c.state !== 'verified') || !!this.snapshot?.evidenceBlocked)
  }
  get live(): boolean { return !this.failed && goalLive(this.goal) }
  get stopsWakes(): boolean { return !this.manualWakes && !!this.goal && !this.live && this.goal.status !== 'completed' }
  async idle(): Promise<void> { await Promise.allSettled([this.inputPromise, this.jobPromise]) }
  quiesce(): Promise<void> { this.invalidate(); return this.idle() }
  /** A reviewed checkout owns the exact SDK leaf until it commits or releases. */
  holdCheckout(): () => void {
    this.checkoutHolds++
    return () => { this.checkoutHolds-- }
  }
  get snapshot(): GoalSnapshotDTO | null { return this.snapshotWithProof(this.proofState) }
  private snapshotWithProof(proofState: GoalEvidenceState | null): GoalSnapshotDTO | null {
    const record = this.goal && structuredClone(this.goal)
    const view = record && proofState && goalEvidenceView(proofState, record)
    return record ? { ...record, criteria: view?.criteria ?? record.criteria.map(c => ({ ...c, state: c.proof ? 'stale' as const : 'pending' as const })),
      evidenceResults: view?.results ?? [], evidenceOmitted: proofState?.evidence.omitted ?? 0, evidenceBlocked: view?.blocked ?? false,
      seq: this.seq, autoRuns: this.ledger?.autoRuns ?? 0,
      tokens: this.ledger?.tokens ?? 0, accountingAvailable: !this.failed && !!this.ledger && !this.ledger.independent?.unresolved.length,
      ...(this.ledger ? { billing: { parentTokens: this.ledger.tokens - (this.ledger.independent?.subagentTokens ?? 0) - (this.ledger.independent?.jevTokens ?? 0),
        subagentTokens: this.ledger.independent?.subagentTokens ?? 0, jevTokens: this.ledger.independent?.jevTokens ?? 0, unresolved: this.ledger.independent?.unresolved.length ?? 0 } } : {}),
      executing: !this.host.session.isIdle || this.preparing, waiting: this.live && this.host.pending(),
      ...(this.pendingInput ? { pendingInput: structuredClone(this.pendingInput) } : {}) } : null
  }
  private publish(force = false): void {
    const snapshot = this.snapshot
    const key = JSON.stringify(snapshot && { ...snapshot, seq: 0 })
    if (!force && key === this.previous) return
    this.previous = key
    this.seq = this.host.nextSeq()
    this.host.changed(snapshot && { ...snapshot, seq: this.seq }, this.seq)
  }
  private fault(): void {
    this.failed = true
    this.invalidate()
    if (this.goal && !['completed', 'cancelled'].includes(this.goal.status)) this.goal = { ...this.goal, status: 'paused', reason: 'storage' }
    this.publish()
    this.host.stop('storage')
  }
  private save(patch: Partial<GoalRecord>): void {
    if (!this.goal || this.failed) return
    const next = { ...this.goal, ...patch, updatedAt: Date.now() }
    // Publish only after the session entry and fsync both succeed.
    try { this.host.storage.append(GOAL_ENTRY, next) }
    catch { this.fault(); return }
    this.goal = next
    this.publish()
  }
  private updateLedger(change: (ledger: GoalLedger) => void): boolean {
    if (!this.goal || this.failed) return false
    try { this.ledger = this.store.update(this.goal.id, change); this.host.accountingChanged?.(this.goal.id); return true }
    catch { this.fault(); return false }
  }
  private invalidate(): void {
    this.generation++
    this.job?.abort()
    this.inputController?.abort()
    this.scheduled = false
    this.beforeVersions.clear()
    this.workflowObservation = null
  }
  private inputAcceptedAnywhere(id: string): boolean {
    const owners = new Map<string, string | null>()
    for (const entry of this.host.session.sessionManager.getEntries()) {
      const definition = entry.type === 'custom' && entry.customType === GOAL_ENTRY ? goalFromBranch([entry]) : null
      const owner = definition?.id ?? (entry.parentId ? owners.get(entry.parentId) ?? null : null)
      owners.set(entry.id, owner)
      if (owner === id && entry.type === 'message' && entry.message.role === 'user') return true
    }
    return false
  }
  restore(reason: 'interrupted' | 'rewound'): void {
    this.invalidate()
    this.initialInput = null
    this.pendingInput = null
    this.countInitial = false
    this.resumeAfterCheckout = false
    this.proofState = null
    this.proofEpoch++
    // Finish billing the outgoing goal before selecting another branch's fact.
    this.bill()
    if (this.ledger?.run) this.updateLedger(l => { l.run = null })
    const branch = this.host.session.sessionManager.getBranch()
    this.goal = goalFromBranch(branch)
    this.ledger = null
    this.failed = false
    if (this.goal) {
      try {
        this.ledger = this.store.read(this.goal.id, true)
        this.accounting.recover(this.billingOwner()!)
        this.ledger = this.store.read(this.goal.id, true)
      }
      catch { this.fault(); return }
      // Reconcile a persisted run after a hard crash. A claim is never replayed.
      this.bill()
      if (this.ledger.run) this.updateLedger(l => { l.run = null })
      const first = branch.findIndex(e => e.type === 'custom' && e.customType === GOAL_ENTRY && (e.data as { id?: string } | undefined)?.id === this.goal!.id)
      if (!['completed', 'cancelled'].includes(this.goal.status) && first >= 0 &&
        !branch.slice(first + 1).some(e => e.type === 'message' && e.message.role === 'user')) {
        // No input was accepted. Explicit Resume must establish a normal
        // first-user checkpoint, rather than run writes without one.
        this.initialInput = {}
        this.countInitial = true
        if (this.goal.inputReceipt) {
          // Selected-branch Rewind cannot erase the global fact that the old
          // input was accepted, including a crash/failure before its tombstone.
          const accepted = this.inputAcceptedAnywhere(this.goal.id)
          if (accepted) try { this.inputs.consume(this.goal.id, 'accepted') } catch { /* accepted input remains forbidden even if the tombstone cannot be written */ }
          const pending = this.inputs.inspect(this.goal.id)
          if (this.inputs.acceptedWithoutAttachments(this.goal.id, this.host.cwd) || accepted && pending.cwd === this.host.cwd && !pending.files.length && !pending.imageCount) {
            // An explicit Resume can establish a fresh checkpoint command on
            // this checkout. Never replay the consumed original user payload.
            this.resumeAfterCheckout = true
            this.initialInput = { fileBlocks: '' }
          } else this.pendingInput = { ...pending, available: !accepted && pending.available }
        }
      } else if (this.goal.inputReceipt) {
        // A durable user entry wins over a crash before the receipt tombstone.
        try { this.inputs.consume(this.goal.id, 'accepted') } catch { /* committed context needs no pending input */ }
      }
      // Restoring must preserve the reviewed SDK leaf and Rewind's journal
      // endpoints. Recovery grants no execution; explicit Resume persists the
      // next transition. Reopening this active branch will pause it again.
      if (goalLive(this.goal) || reason === 'rewound' && this.goal.status === 'completed' && !this.goal.dismissed) this.goal = { ...this.goal, status: 'paused', reason, evidence: null }
      if (this.ledger.independent?.unresolved.length && !['completed', 'cancelled'].includes(this.goal.status)) this.goal = { ...this.goal, status: 'paused', reason: 'accounting' }
    }
    this.evaluate = false
    this.publish(true)
    void this.inspect()
  }
  create(objective: string, acceptance: string, limits: GoalLimits, input: GoalInput = {}): Promise<boolean> {
    this.invalidate()
    const id = randomUUID()
    const controller = this.inputController = new AbortController(), generation = this.generation
    const promise = this.inputPromise = (async () => {
      let retained = false
      try {
        const prepared = await this.inputs.capture(id, this.host.cwd, input, controller.signal)
        if (controller.signal.aborted || generation !== this.generation || this.disposed) return false
        const next: GoalRecord = { version: 2, id, objective, acceptance, criteriaRevision: 1,
          criteria: [{ id: randomUUID(), text: acceptance, revision: 1, proof: null }], limits: structuredClone(limits),
          status: 'active', reason: null, evidence: null, createdAt: Date.now(), updatedAt: Date.now(), inputReceipt: true }
        const ledger = this.store.update(id, () => {}, true)
        try { this.host.storage.append(GOAL_ENTRY, next) }
        catch (error) {
          // An append may have reached the SDK file before its durability check
          // failed. Retain its dependencies so recovery can read that fact.
          retained = this.host.session.sessionManager.getEntries().some(entry => entry.type === 'custom' &&
            entry.customType === GOAL_ENTRY && (entry.data as { id?: string } | undefined)?.id === id)
          throw error
        }
        retained = true
        this.proofState = null
        this.proofEpoch++
        this.goal = next
        this.ledger = ledger
        this.failed = false
        this.initialInput = prepared
        this.pendingInput = this.inputs.inspect(id)
        this.countInitial = false
        this.resumeAfterCheckout = false
        this.publish()
        return this.live
      } catch (error) {
        if (controller.signal.aborted || generation !== this.generation) return false
        throw error
      } finally {
        if (!retained) {
          this.store.discardUnpublished(id)
          await this.inputs.discard(id).catch(() => {})
        }
        if (this.inputController === controller) this.inputController = null
        this.inputPromise = null
        this.flush()
      }
    })()
    return promise
  }
  limits(limits: GoalLimits): void { this.save({ limits: structuredClone(limits) }) }
  criteria(input: GoalCriterionInput[], objective = this.goal?.objective): void {
    if (!this.goal) return
    this.invalidate()
    const changedObjective = objective !== this.goal.objective
    const criteria = input.map(item => {
      const old = this.goal!.criteria.find(c => c.id === item.id)
      return old && old.text === item.text.trim() && !changedObjective ? old : { id: old?.id ?? randomUUID(), text: item.text.trim(), revision: (old?.revision ?? 0) + 1, proof: null }
    })
    this.save({ objective, criteria, acceptance: criteria.map(c => c.text).join('\n'), criteriaRevision: this.goal.criteriaRevision + 1,
      status: 'paused', reason: 'criteria', evidence: null })
  }
  private observesCurrentGoal(goal: GoalRecord, generation: number, leafId: string | null): boolean {
    return generation === this.generation && goal.id === this.goal?.id && goal.criteriaRevision === this.goal.criteriaRevision &&
      leafId === this.host.session.sessionManager.getLeafId()
  }
  private publishObservation(state: GoalEvidenceState | null, epoch: number): void {
    if (epoch <= this.observedProofEpoch) return
    this.observedProofEpoch = epoch
    this.proofState = state
    const goal = this.goal
    if (goal?.status === 'completed' && !goal.dismissed) {
      const view = state && goalEvidenceView(state, goal)
      if (!view || view.blocked || view.criteria.some(criterion => criterion.state !== 'verified')) {
        // Preserve exact checkout/recovery endpoints; no private entry on read.
        this.goal = { ...goal, status: 'paused', reason: 'evidence', evidence: null }
      }
    }
    this.publish()
  }
  private async refreshEvidence(): Promise<GoalEvidenceState | null> {
    const goal = this.goal, generation = this.generation, epoch = ++this.proofEpoch
    if (!goal) return null
    const leafId = this.host.session.sessionManager.getLeafId()
    let state: GoalEvidenceState | null = null
    try { state = await this.evidenceIndex.collect(goal) } catch { /* Unavailable observations cannot verify a proof. */ }
    if (!this.observesCurrentGoal(goal, generation, state?.leafId ?? leafId)) return null
    this.publishObservation(state, epoch)
    return state
  }
  /** Inspectors receive their own observation even when a newer read owns publication. */
  async inspect(): Promise<GoalSnapshotDTO | null> {
    return this.snapshotWithProof(await this.refreshEvidence())
  }
  private reviewContext(state = this.proofState) {
    const goal = this.snapshotWithProof(state)
    if (!goal || !goalLive(goal)) return null
    const context = { id: goal.id, criteriaRevision: goal.criteriaRevision, objective: goal.objective, evidenceBlocked: goal.evidenceBlocked,
      criteria: goal.criteria.map(c => ({ id: c.id, revision: c.revision, text: c.text, state: c.state,
        ...(c.proof ? { summary: c.proof.summary, evidenceIds: c.proof.sources.map(s => s.id) } : {}) })) }
    return { ...context, key: createHash('sha256').update(JSON.stringify({ context, revision: state?.evidence.revision,
      results: state?.evidence.items.map(i => [i.id, i.status]) })).digest('hex') }
  }
  reviewKey(): string | null { return this.reviewContext()?.key ?? null }
  workflowReviewContext() { return this.live ? this.workflowObservation : null }
  async workflowEvidence() {
    this.workflowObservation = null
    if (!this.live) return undefined
    const state = await this.refreshEvidence()
    if (!state || !this.live) return undefined
    // Jev's request and review key use the same observation. A concurrent
    // panel inspection can publish newer UI metadata without changing either.
    this.workflowObservation = this.reviewContext(state)
    const items = new Map([...(state.evidence.references ?? []), ...state.evidence.items].map(item => {
      const stamp = state.stamps.get(item.id)
      return [item.id, { ...item, current: !!stamp && currentGoalSource(state, { id: item.id, stampId: stamp.stampId, hash: stamp.hash }, false) }] as const
    }))
    return { ...state.evidence, items: [...items.values()] }
  }
  async receipt(input: GoalUpdateInput, signal?: AbortSignal): Promise<GoalReceipt> {
    const goal = this.goal, generation = this.generation, epoch = ++this.proofEpoch
    if (!goal || !this.live || goal.id !== input.goalId || goal.criteriaRevision !== input.criteriaRevision) throw new Error('Goal or acceptance criteria changed. Read get_goal again.')
    const state = await this.evidenceIndex.collect(goal, { preferredIds: input.claims?.flatMap(c => c.evidenceIds) })
    if (signal?.aborted || !this.live || !this.observesCurrentGoal(goal, generation, state.leafId)) throw new Error('Goal verification cancelled')
    const claims = (input.claims ?? []).map(claim => {
      const criterion = goal.criteria.find(c => c.id === claim.criterionId)
      if (!criterion || !claim.evidence.trim() || claim.evidence.length > 1000 || !claim.evidenceIds.length || claim.evidenceIds.length > 8 || new Set(claim.evidenceIds).size !== claim.evidenceIds.length) throw new Error('Invalid criterion proof')
      const sources = claim.evidenceIds.map(id => {
        const stamp = state.stamps.get(id)
        const ref = { id, stampId: stamp?.stampId ?? '', hash: stamp?.hash ?? '' }
        if (!currentGoalSource(state, ref)) throw new Error(`Evidence ${id} is missing, failed, pending or stale. Obtain a fresh committed result.`)
        return ref
      })
      if (!goalChecksBoundToFiles(state, sources)) throw new Error('Command checks need a current file inspection or change from the same observed version. Inspect the deliverable and rerun the check.')
      return { criterionId: criterion.id, revision: criterion.revision, summary: jevExcerpt(claim.evidence.trim(), 1000), sources }
    })
    if (new Set(claims.map(c => c.criterionId)).size !== claims.length) throw new Error('Duplicate criterion proof')
    const view = goalEvidenceView(state, goal)
    if (input.status === 'complete' && (view.blocked || view.criteria.some(c => !claims.some(claim => claim.criterionId === c.id) && c.state !== 'verified'))) throw new Error('Every criterion needs current committed evidence and all checks must succeed.')
    this.publishObservation(state, epoch)
    return { kind: 'pith-goal-result-v2', goalId: goal.id, criteriaRevision: goal.criteriaRevision, status: input.status, evidence: jevExcerpt(input.evidence.trim(), 8000), claims }
  }
  quota(): GoalReason | null {
    if (!this.goal || !this.ledger) return null
    if (!this.syncAccounting()) return 'storage'
    if (this.ledger.independent?.unresolved.length) return 'accounting'
    if (this.goal.limits.tokenBudget !== null && this.ledger.tokens >= this.goal.limits.tokenBudget) return 'tokens'
    if (this.ledger.autoRuns >= this.goal.limits.maxAutoRuns) return 'runs'
    return null
  }
  syncAccounting(): boolean {
    if (!this.goal || !this.ledger || this.failed) return false
    try {
      this.ledger = this.store.read(this.goal.id, true)
      if (this.ledger.independent?.unresolved.length && this.live) {
        this.invalidate()
        this.goal = { ...this.goal, status: 'paused', reason: 'accounting' }
        this.host.stop('accounting')
      }
      this.publish(); return true
    }
    catch { this.fault(); return false }
  }
  checkpointAccounting(): void {
    if (!this.goal || this.failed) return
    try { this.host.storage.sync(); this.bill() } catch { this.fault() }
  }
  /** An independently owned run retains this attribution through Stop/Rewind. */
  billingOwner(ownedOnly = false): GoalBillingOwner | null {
    if (!this.goal || !this.ledger || this.failed || ownedOnly && !this.ledger.run) return null
    return { goalId: this.goal.id, ownerSessionId: this.store.owner(this.goal.id), parentSessionId: this.host.session.sessionId,
      parentRunId: this.ledger.run?.id ?? 'recovery', tokenBudget: this.goal.limits.tokenBudget }
  }
  resume(): void {
    if (!this.goal || this.failed || this.quota()) return
    if (this.pendingInput && !this.pendingInput.available) return
    this.invalidate()
    if (this.initialInput !== null) this.countInitial = true
    this.manualWakes = false
    this.evaluate = false
    this.updateLedger(l => { l.noProgress = 0; l.fingerprint = null })
    this.save({ status: 'active', reason: null, evidence: null })
    this.start()
  }
  pause(reason: GoalReason, persist = true): void {
    this.manualWakes = false
    this.invalidate()
    if (goalLive(this.goal) || reason === 'rewound' && this.goal?.status === 'completed' && !this.goal.dismissed) {
      if (persist && !this.checkoutHolds) this.save({ status: 'paused', reason })
      else { this.goal = { ...this.goal!, status: 'paused', reason }; this.publish() }
    }
  }
  cancel(): void {
    this.invalidate()
    this.initialInput = null
    this.pendingInput = null
    if (!this.goal) return
    if (this.goal.inputReceipt) try { this.inputs.consume(this.goal.id, 'superseded') } catch { /* cancellation never replays input */ }
    if (!this.failed) { this.save({ status: 'cancelled', reason: 'user' }); return }
    // Cancellation can still be persisted when only the independent ledger
    // is corrupt. Preserve that ledger; a new goal needs a new explicit ID.
    const next: GoalRecord = { ...this.goal, status: 'cancelled', reason: 'user', updatedAt: Date.now() }
    try { this.host.storage.append(GOAL_ENTRY, next); this.goal = next; this.publish() }
    catch { this.fault() }
  }
  /** Ending a completed mode retains its outcome, proofs and spent allowance. */
  dismiss(): void {
    if (!this.goal || !['completed', 'cancelled'].includes(this.goal.status)) return
    const next: GoalRecord = { ...this.goal, dismissed: true, updatedAt: Date.now() }
    try { this.host.storage.append(GOAL_ENTRY, next); this.goal = next; this.publish() }
    catch { this.fault() }
  }
  /** An explicit turn owns its ordinary wakes. Supersession only applies before SDK admission. */
  userPrompt(supersedePreparation = false): void {
    if (supersedePreparation) this.invalidate()
    this.manualWakes = true
  }
  private bill(): void {
    if (!this.goal || !this.ledger || this.failed || !this.syncAccounting() || !this.ledger.run) return
    const before = new Set(this.ledger.run.before)
    const billed = new Set(this.ledger.billed)
    const owner = this.billingOwner(true)!
    const entries = this.host.session.sessionManager.getEntries().filter(e => !before.has(e.id) && !billed.has(e.id) &&
      !this.accounting.coversEntry(owner, this.host.session.sessionId, owner.parentRunId, e))
    const charges = entries.map(e => ({ id: e.id, tokens: statsFromEntries([e]).tokens.total })).filter(e => e.tokens > 0)
    if (!charges.length) return
    if (!charges.every(e => Number.isSafeInteger(e.tokens))) { this.fault(); return }
    this.updateLedger(l => {
      const seen = new Set(l.billed)
      for (const charge of charges) if (!seen.has(charge.id)) { l.tokens += charge.tokens; l.billed.push(charge.id) }
    })
    this.publish()
  }
  /** Called after the SDK's awaited persistence subscriber, never its early public event. */
  async committed(event: AgentSessionEvent, persistedEntryId?: string): Promise<void> {
    if (event.type !== 'message_end') return
    if (this.ledger?.run) {
      try { this.host.storage.sync() } catch { this.fault(); return }
    }
    this.bill()
    const message = event.message
    if (message.role === 'user') {
      const pending = this.pendingInput !== null
      this.initialInput = null
      this.pendingInput = null
      if (pending && this.goal?.inputReceipt) try { this.host.storage.sync(); this.inputs.consume(this.goal.id, 'accepted') } catch { this.fault(); return }
      if (pending) this.publish()
    }
    // A queued prompt can be recalled before it commits. Only the persisted
    // user instruction, mutation, failure or late outcome invalidates a candidate.
    const notice = message.role === 'custom' && EVIDENCE_NOTICES.has(message.customType)
    if (this.goal?.status === 'verifying' && (
      message.role === 'user' || notice || message.role === 'toolResult' && message.toolName !== GOAL_UPDATE &&
        (message.isError || !FILE_INSPECTIONS.has(message.toolName) && !GOAL_BOOKKEEPING.has(message.toolName)))) {
      this.save({ status: 'active', reason: null, evidence: null })
    }
    const goal = this.goal
    if (!goal) return
    if (message.role === 'toolResult' && message.toolName === GOAL_UPDATE && !message.isError && this.live && persistedEntryId) {
      const receipt = parseGoalReceipt(message.details)
      const next = receipt && applyGoalReceipt(goal, receipt, persistedEntryId, message.timestamp)
      if (next) {
        this.save(next)
        await this.inspect()
      }
      return
    }
    if (!notice && (message.role !== 'toolResult' || GOAL_BOOKKEEPING.has(message.toolName))) return
    if (!this.live) { await this.inspect(); return }
    const manager = this.host.session.sessionManager
    let sourceId = persistedEntryId
    if (notice) {
      const content = JSON.stringify(message.content)
      for (let entry = manager.getLeafEntry(); entry; entry = entry.parentId ? manager.getEntry(entry.parentId) : undefined) {
        if (entry.type === 'custom_message' && entry.customType === message.customType && JSON.stringify(entry.content) === content) {
          sourceId = entry.id
          break
        }
      }
    }
    if (!sourceId) return
    const before = message.role === 'toolResult' ? this.beforeVersions.get(message.toolCallId) : undefined
    if (message.role === 'toolResult') this.beforeVersions.delete(message.toolCallId)
    const generation = this.generation, epoch = ++this.proofEpoch
    // Captured-source dependencies are always freshly read by the index.
    // Unrelated display observations can reuse an unchanged file's bytes.
    const capture = { captureSourceId: sourceId, freshFiles: false }
    let state = await this.evidenceIndex.collect(goal, capture)
    // SDK persistence is awaited. An unrelated private entry may be added by
    // the host during file I/O, so a changed leaf warrants one new observation.
    if (generation === this.generation && state.leafId !== manager.getLeafId()) state = await this.evidenceIndex.collect(goal, capture)
    if (!this.live || !this.observesCurrentGoal(goal, generation, state.leafId)) return
    const items = makeGoalStamps(state, sourceId)
    const bashSources = new Map<string, string>()
    if (message.role === 'toolResult' && message.toolName === WAIT_TOOL) {
      for (const result of waitReceipt(message.details)?.results ?? []) {
        if (result.kind === 'bash') bashSources.set(`${sourceId}:bash:${result.output.task.id}`, result.output.task.id)
      }
    } else if (message.role === 'custom' && message.customType === BASH_COMPLETION_TYPE || message.role === 'toolResult' && message.toolName === 'bash_task') {
      const details = message.details as { taskId?: string; bashTask?: { id?: string } } | undefined
      const taskId = details?.bashTask?.id ?? details?.taskId
      if (taskId) bashSources.set(sourceId, taskId)
    }
    // A delayed check describes the files observed when its command ran.
    for (const item of items) {
      const taskId = bashSources.get(item.id)
      if (!taskId) continue
      const origin = state.bashOrigin(taskId)
      const original = origin ? state.stamps.get(origin) : undefined
      if (item.key !== original?.key || original.unstable || original.generation !== item.generation ||
        Object.entries(original.versions).some(([path, version]) => item.versions[path] !== version)) item.unstable = true
      if (original) item.versions = original.versions
    }
    for (const item of items) {
      const observed = state.item(item.id)
      // A successful write binds its new content. Reads/checks must observe a
      // stable version between execution and durable result publication.
      if (observed?.kind !== 'change' && (item.scope === 'file' && observed?.path
        ? before?.[observed.path] !== item.versions[observed.path]
        : before && Object.entries(before).some(([path, version]) => item.versions[path] !== version))) item.unstable = true
    }
    if (!items.length) {
      this.publishObservation(state, epoch)
      return
    }
    let stampId: string
    try { stampId = this.host.storage.append(GOAL_EVIDENCE, { version: 1, goalId: goal.id, items }) }
    catch { this.fault(); return }
    const stamped = this.evidenceIndex.withStamps(state, stampId)
    if (!stamped) { await this.inspect(); return }
    this.publishObservation(stamped, ++this.proofEpoch)
  }
  observe(event: AgentSessionEvent | { type: 'pi_error' }): void {
    if (this.disposed) return
    if (event.type === 'agent_start' && this.live && !this.ledger?.run) {
      this.updateLedger(l => { l.run = { id: randomUUID(), state: 'started', before: this.host.session.sessionManager.getEntries().map(e => e.id) } })
    }
    if (event.type !== 'agent_settled' && event.type !== 'pi_error') return
    this.bill()
    if (this.ledger?.run) this.updateLedger(l => { l.run = null })
    if (event.type === 'pi_error') this.pause('error')
    const manager = this.host.session.sessionManager
    let last = manager.getLeafEntry()
    while (last && (last.type !== 'message' || last.message.role !== 'assistant')) last = last.parentId ? manager.getEntry(last.parentId) : undefined
    if (last?.type === 'message' && last.message.role === 'assistant' && ['error', 'aborted', 'length'].includes(last.message.stopReason)) this.pause('error')
    this.evaluate = true
    this.flush()
  }
  flush(): void {
    this.publish()
    if (!this.live || this.disposed || this.job || this.scheduled) return
    this.scheduled = true
    const generation = this.generation
    queueMicrotask(() => {
      this.scheduled = false
      if (generation === this.generation) this.start()
    })
  }
  private content(initial: boolean): string {
    const g = this.goal!
    return initial && !this.resumeAfterCheckout ? g.objective :
      `Continue the current goal from the committed results; preserve completed work and use the existing Todo list. Read get_goal for criterion IDs, current revisions and committed evidence IDs. Goal and acceptance criteria (quoted JSON): ${JSON.stringify({ id: g.id, objective: g.objective, criteriaRevision: g.criteriaRevision, criteria: g.criteria.map(c => ({ id: c.id, revision: c.revision, text: c.text })) })}. Verify remaining criteria. Use update_goal with evidence IDs, never prose alone; report a concrete external blocker if necessary. Respect user instructions and permissions.`
  }
  private start(): void {
    const initial = this.initialInput !== null
    if (!this.live || this.disposed || this.job || !this.host.available() || this.host.pending()) return
    const review = this.host.review()
    if (review === 'paused') { this.pause('review'); return }
    const quota = this.quota()
    // Final validation spends no new dispatch. Exhausted allowance may still
    // settle a fully proven candidate, but cannot admit another model request.
    if (quota && this.goal?.status !== 'verifying') { this.pause(quota); return }
    let release: () => void
    try { release = this.host.reserve() } catch { return }
    const controller = this.job = new AbortController()
    let input = this.initialInput ?? undefined
    const counted = !initial || this.countInitial
    const generation = this.generation
    const accepted = (ownStartingPrompt = false) => generation === this.generation && !controller.signal.aborted && this.live && !this.disposed && this.host.available(ownStartingPrompt) && !this.host.pending()
    this.jobPromise = (async () => {
      try {
        if (initial && this.goal?.inputReceipt && !this.resumeAfterCheckout) {
          try { input = await this.inputs.load(this.goal.id, this.host.cwd, controller.signal) }
          catch { if (!controller.signal.aborted) { this.pendingInput = { ...this.inputs.inspect(this.goal.id), available: false }; this.pause('input') }; return }
        }
        const inspected = await this.inspect()
        if (!accepted()) return
        if (this.goal?.status === 'verifying') {
          if (inspected?.id === this.goal.id && inspected.criteriaRevision === this.goal.criteriaRevision &&
            !inspected.evidenceBlocked && inspected.criteria.every(c => c.state === 'verified')) {
            if (!this.host.unfinishedTodos() && this.host.review() === 'ready') { this.save({ status: 'completed', reason: null }); return }
          } else this.save({ status: 'active', reason: null, evidence: null })
        }
        const quota = this.quota()
        if (quota) { this.pause(quota); return }
        if (!initial && this.evaluate) {
          const evidence = this.proofState?.evidence
          const verified = this.snapshot?.criteria.filter(criterion => criterion.state === 'verified').map(({ id, revision }) => [id, revision]).sort()
          const fingerprint = createHash('sha256').update(JSON.stringify({
            versions: Object.entries(evidence?.versions ?? {}).filter(([, hash]) => /^[a-f0-9]{64}$/.test(hash)).sort(),
            todos: this.host.completedTodos().sort(), verified,
            checks: evidence?.items.filter(item => item.goalCheck).map(item => [item.goalCheck, item.status, item.exitCode]).sort()
          })).digest('hex')
          if (!this.updateLedger(l => { l.noProgress = l.fingerprint === fingerprint ? l.noProgress + 1 : 0; l.fingerprint = fingerprint })) return
          this.evaluate = false
          if (this.ledger!.noProgress >= 2) { this.pause('no_progress'); return }
        }
        if (!accepted()) return
        const dispatchId = randomUUID()
        let denied: GoalReason | null = null
        // The durable claim is charged once, before dispatch; crash recovery never replays it.
        if (!this.updateLedger(l => {
          // Forks can race for the final slot. Test and charge under the pool's lock.
          if (l.tokens >= (this.goal!.limits.tokenBudget ?? Infinity)) { denied = 'tokens'; return }
          if (l.autoRuns >= this.goal!.limits.maxAutoRuns) { denied = 'runs'; return }
          if (counted) l.autoRuns++
          l.run = { id: dispatchId, state: 'claimed', before: this.host.session.sessionManager.getEntries().map(e => e.id) }
        })) return
        if (denied) { this.pause(denied); return }
        this.publish()
        await this.host.run(this.content(initial), initial, dispatchId, controller.signal, accepted, input)
      } catch {
        if (!controller.signal.aborted) this.pause('error')
      } finally {
        this.bill()
        if (this.ledger?.run && this.host.session.isIdle) this.updateLedger(l => { l.run = null })
        if (this.job === controller) this.job = null
        this.jobPromise = null
        release()
        this.flush()
      }
    })()
  }
  started(dispatchId: string): void {
    if (this.ledger?.run?.id === dispatchId) {
      this.initialInput = null
      this.pendingInput = null
      this.updateLedger(l => { if (l.run?.id === dispatchId) l.run.state = 'started' })
    }
  }
  /** Auxiliary visual requests spend the same session allowance as primary requests. */
  admitModelRequest(signal?: AbortSignal): boolean {
    this.bill()
    const owned = this.live || !this.manualWakes || (!this.failed && !!this.ledger?.run)
    if (signal?.aborted) return false
    if (owned && (this.failed || this.ledger?.independent?.unresolved.length || this.ledger?.run && this.goal?.limits.tokenBudget !== null && this.ledger.tokens >= (this.goal?.limits.tokenBudget ?? Infinity))) {
      if (!this.failed) this.pause(this.ledger?.independent?.unresolved.length ? 'accounting' : 'tokens')
      return false
    }
    return true
  }
  openProviderRequest(kind: 'primary' | 'vision', signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (!this.admitModelRequest(signal)) throw new GoalAccountingError(this.goal?.reason === 'tokens' ? 'quota' : 'unavailable')
    const goalId = this.goal?.id
    const write = <T>(change: () => T): T => {
      try { return change() }
      catch (error) {
        if (goalId && this.goal?.id === goalId) {
          if (error instanceof GoalAccountingError && error.code === 'quota') this.pause('tokens')
          else this.fault()
        }
        throw error
      }
    }
    const ticket = write(() => {
      const owner = this.billingOwner(true)
      return owner && this.accounting.providerRequest(owner, this.host.session.sessionId, kind)
    })
    if (ticket) return { ...ticket, record: (message: Parameters<typeof ticket.record>[0]) => write(() => ticket.record(message)),
      uncertain: () => write(ticket.uncertain) }
  }
  get tokenCapReached(): boolean {
    return this.live && !!this.ledger?.run && this.goal?.limits.tokenBudget !== null && this.quota() === 'tokens'
  }
  /** Install below policy and Vision wrappers so their local exits do not claim a provider request. */
  installPrimaryBilling(): () => void {
    const { agent } = this.host.session
    const previous = agent.streamFunction
    const stream: typeof previous = async (model, context, options) => {
      // SDK compaction may aggregate multiple outputs into one summary entry.
      // Its usage stays on that separately billed, committed summary.
      const ticket = !this.host.session.isCompacting ? this.openProviderRequest('primary', options?.signal) : undefined
      let result: Awaited<ReturnType<typeof previous>>
      try { result = await previous(model, context, options) }
      catch (error) { ticket?.uncertain(); throw error }
      if (!ticket) return result
      return new Proxy(result, {
        get(target, key) {
          if (key === Symbol.asyncIterator) return async function* () {
            try {
              for await (const event of target) {
                if (event.type === 'done') ticket.record(event.message)
                else if (event.type === 'error') ticket.record(event.error)
                yield event
              }
            } finally { ticket.uncertain() }
          }
          if (key === 'result') return async () => {
            try { const message = await target.result(); ticket.record(message); return message }
            finally { ticket.uncertain() }
          }
          const value = Reflect.get(target, key, target)
          return typeof value === 'function' ? value.bind(target) : value
        }
      })
    }
    agent.streamFunction = stream
    return () => { if (agent.streamFunction === stream) agent.streamFunction = previous }
  }
  /** Bound every primary model request, including SDK/Jev continuations within a run. */
  installStreamGuard(): void {
    const agent = this.host.session.agent
    const previousFinish = agent.finishTurn
    const finish: typeof previousFinish = async (turn, signal) => {
      const prior = (await previousFinish?.(turn, signal)) || undefined
      if (prior?.action === 'end' || signal?.aborted || !turn.toolResults.length || turn.message.stopReason === 'length' || this.goal?.status !== 'verifying') return prior
      const snapshot = this.snapshot!
      // The completion receipt and its tool results are already committed.
      // Settle normally and let the idle Goal owner recheck files from disk.
      if (!snapshot.evidenceBlocked && snapshot.criteria.every(criterion => criterion.state === 'verified') &&
        !this.host.pending() && !this.host.unfinishedTodos() && this.host.review() === 'ready' && this.tokenCapReached) return { action: 'end' }
      return prior
    }
    agent.finishTurn = finish
    this.disposeFinishGuard = () => { if (agent.finishTurn === finish) agent.finishTurn = previousFinish }
    const previousBefore = agent.beforeToolCall
    const before: typeof previousBefore = async (context, signal) => {
      const prior = await previousBefore?.(context, signal)
      const { name } = context.toolCall
      if (prior?.block || !this.live || GOAL_BOOKKEEPING.has(name) || name === 'write' || name === 'edit') return prior
      const generation = this.generation
      const args = context.args as { path?: unknown }
      const path = typeof args?.path === 'string' ? [args.path] : []
      const paths = path.length && FILE_INSPECTIONS.has(name) ? path : [...path, ...Object.keys(this.proofState?.evidence.versions ?? {})]
      const versions = await this.evidenceIndex.versions(paths)
      if (signal?.aborted || generation !== this.generation || !this.live) return { block: true, terminate: true, reason: 'Goal execution cancelled.' }
      if (this.beforeVersions.size >= 256) this.beforeVersions.clear()
      this.beforeVersions.set(context.toolCall.id, versions)
      return prior
    }
    agent.beforeToolCall = before
    this.disposeProofGuard = () => { if (agent.beforeToolCall === before) agent.beforeToolCall = previousBefore }
    const previous = agent.streamFunction
    const stream: typeof previous = async (model, context, options) => {
      const cancelled = !!options?.signal?.aborted
      if (!this.admitModelRequest(options?.signal)) {
        const message = { role: 'assistant' as const, content: [], api: model.api, provider: model.provider, model: model.id,
          stopReason: 'aborted' as const, errorMessage: cancelled ? 'GOAL_CANCELLED' : 'GOAL_TOKEN_BUDGET', timestamp: Date.now(),
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }
        return { async *[Symbol.asyncIterator]() { yield { type: 'error' as const, reason: 'aborted' as const, error: message } }, result: async () => message } as unknown as Awaited<ReturnType<typeof stream>>
      }
      return previous(model, context, options)
    }
    agent.streamFunction = stream
    this.disposeStream = () => { if (agent.streamFunction === stream) agent.streamFunction = previous }
  }
  dispose(): void {
    this.pause('interrupted')
    this.initialInput = null
    this.disposed = true
    this.disposeStream?.()
    this.disposeProofGuard?.()
    this.disposeFinishGuard?.()
    // The manager still observes committed abort results before removing subscribers.
  }
}
