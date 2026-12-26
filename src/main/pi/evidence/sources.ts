import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import type { SessionEntry } from '@earendil-works/pi-coding-agent'
import { hasComposerPredictionProse, userProse } from '../composer-prediction'
import type { BudgetedContext } from '../context-budget'
import type { EvidenceSource } from './index'

const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const sensitive = /(?:-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:password|passwd|api[_-]?key|secret|token|authorization)\s*["']?\s*[:=]|\b(?:sk-|ghp_|github_pat_|xox[baprs]-)[a-z0-9_-]{12,})/i

/** Mint only at the app reader. Neither paths in assistant arguments nor a
 * successful result with the same tool name are sufficient provenance. */
export async function readEvidence(scope: string, cwd: string, path: string, version: string, offset: number, text: string) {
  if (text.length < 2048 || sensitive.test(text)) return
  const source = relative(await realpath(cwd), await realpath(path))
  if (!source || source.length > 180 || isAbsolute(source) || source.startsWith('..') ||
      /(?:^|[/\\])(?:\.|credentials|secrets?\b|id_rsa|id_ed25519)|\.(?:pem|pfx|key|p12|kdbx)$/i.test(source)) return
  return { scope, source, version, offset, length: text.length, hash: digest(text) }
}
type Stamp = Awaited<ReturnType<typeof readEvidence>>

export function automaticQuery(text: string) {
  if (text.length > 2048 || sensitive.test(text) || /\b(?:now|current|currently|latest|today)\b|现在|目前|当前|現在|當前|最新/i.test(text)) return
  const fields = text.match(/\b[a-z][\w.-]*(?:=[\w-]+|[-_]\d+)\b/gi) ?? []
  const symbols = text.match(/\b(?:[a-z][a-z0-9]+(?:[A-Z][a-z0-9]+)+|[a-zA-Z][a-zA-Z0-9]*(?:_[a-zA-Z][a-zA-Z0-9]*)+)\b/g) ?? []
  const explicit = [...text.matchAll(/`(?:\w+\.)*([a-zA-Z_]\w*)`/g)].map(m => m[1])
  const terms = [...new Set(explicit.length ? explicit : fields.length ? fields : symbols)]
  if (terms.length > 3 || terms.some(t => t.length > 96)) return
  if (terms.length) return { terms, exact: true }
  // Broad failure questions can use a small, complete set of explicit
  // diagnostics. Never infer failure from lack of a success line.
  if (/\b(?:fail(?:ed|ures?|ing|s)?|errors?|did(?: not|n't) pass)\b|失败|失敗|未通[过過]|报错|報錯/i.test(text)) {
    return { terms: [], diagnostics: true, exact: true }
  }
}

/** Only entries omitted by a known Pi boundary or by our own budget are
 * candidates. A missing message alone could represent a deliberate edit. */
export function selectEvidence(branch: SessionEntry[], scope: string, original: Pick<BudgetedContext, 'messages'>, base: BudgetedContext, allowProse: boolean) {
  const cut = branch.findLastIndex(e => e.type === 'compaction')
  if (cut < 0 && !base.contextBudget.shortenedToolResultCount) return
  const compaction = branch[cut]
  const boundary = compaction?.type === 'compaction'
    ? (compaction.firstKeptEntryId === null ? cut : branch.findIndex(e => e.id === compaction.firstKeptEntryId)) : -1
  const edits = new Set(branch.flatMap(e => e.type === 'context_edit' ? [e.targetId] : []))
  const calls = new Map<string, string>()
  for (const entry of branch) {
    if (entry.type !== 'message' || entry.message.role !== 'assistant') continue
    for (const block of entry.message.content) if (block.type === 'toolCall' && block.name === 'read') {
      calls.set(block.id, calls.has(block.id) || edits.has(entry.id) ? '' : entry.id)
    }
  }
  const shortened = new Map(original.messages.flatMap((m, i) =>
    m.role === 'toolResult' && m.toolName === 'read' && base.messages[i] !== m ? [[m.toolCallId, m] as const] : []))
  const sources: EvidenceSource[] = []
  let remaining = 256 * 1024
  let limited = false
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i]
    if (entry.type !== 'message' || edits.has(entry.id)) continue
    const { message: m, id } = entry
    let source: EvidenceSource
    if (allowProse && m.role === 'user' && i < boundary && hasComposerPredictionProse(m)) {
      const text = userProse(m)
      if (!text || text.length > 8192 || sensitive.test(text)) continue
      source = { id, source: 'user', offset: 1, text }
    } else if (m.role === 'toolResult' && m.toolName === 'read' && !m.isError && calls.get(m.toolCallId) &&
        m.content.length === 1 && m.content[0].type === 'text') {
      const stamp = (m.details as { pithEvidence?: Stamp } | undefined)?.pithEvidence
      if (!stamp || stamp.scope !== scope || typeof stamp.source !== 'string' || !Number.isSafeInteger(stamp.length) ||
          stamp.length < 2048 || stamp.length > 51200 || !Number.isSafeInteger(stamp.offset)) continue
      const before = shortened.get(m.toolCallId)
      if (i >= boundary && (!before || before.timestamp !== m.timestamp || before.content.length !== 1 ||
          before.content[0].type !== 'text' || before.content[0].text !== m.content[0].text)) continue
      const text = m.content[0].text.slice(0, stamp.length)
      if (digest(text) !== stamp.hash) continue
      source = { id, source: stamp.source, version: stamp.version, offset: stamp.offset, text }
    } else continue
    if (sources.length >= 48 || source.text.length > remaining) { limited = true; break }
    remaining -= source.text.length
    sources.push(source)
  }
  if (!sources.length) return
  const edit = branch.findLast(e => e.type === 'context_edit')
  return { sources, limited, key: JSON.stringify([scope, compaction?.id, edit?.id, sources.map(s => s.id)]) }
}
