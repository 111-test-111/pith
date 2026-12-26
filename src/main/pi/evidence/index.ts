import { DatabaseSync } from 'node:sqlite'

export interface EvidenceSource {
  id: string
  source: string
  version?: string
  offset: number
  text: string
}
export interface EvidenceQuery {
  terms: string[]
  exact?: boolean
  diagnostics?: boolean
  source?: string
  offset?: number
}
export interface EvidenceMatch {
  source: string
  entry: string
  line: number
  version?: string
  text: string
}
export interface EvidenceResult {
  matches: EvidenceMatch[]
  incomplete: boolean
  invalidSource?: boolean
  nextOffset: number | null
}

// Only explicit status fields or log severity markers qualify. A mention
// of "error" inside arbitrary prose or code is not a failure report.
const failure = /(?:\b(?:state|status|outcome|result|level)["']?\s*[:=]\s*["']?|^\s*\[?)(?:fail(?:ed|ure)?|error|fatal)\b|(?:状态|狀態|结果|結果)\s*[:：=]\s*(?:失败|失敗|错误|錯誤)/i

// Keep the whole worker disposable. No profile database, disk temp files or
// query language. The caller supplies at most 256 Ki UTF-16 units per branch.
export class EvidenceIndex {
  private db = new DatabaseSync(':memory:')
  private incomplete = false
  private sources: EvidenceSource[]
  constructor(sources: EvidenceSource[]) {
    this.sources = sources
    // SQLite lower() only handles ASCII. Short literals bypass the trigram tokenizer.
    this.db.function('unicode_lower', value => String(value).toLowerCase())
    this.db.exec("PRAGMA temp_store=MEMORY; CREATE VIRTUAL TABLE evidence USING fts5(body, src UNINDEXED, line UNINDEXED, failed UNINDEXED, tokenize='trigram')")
    const insert = this.db.prepare('INSERT INTO evidence VALUES (?,?,?,?)')
    this.db.exec('BEGIN')
    let count = 0
    sources.forEach(({ text, offset }, i) => {
      let n = offset
      for (const line of text.split('\n')) {
        const ordinal = n++
        if (!line.trim()) continue
        if (count >= 6000 || line.length > 600 || line.includes('\0')) { this.incomplete = true; continue }
        insert.run(line, i, ordinal, Number(failure.test(line)))
        count++
      }
    })
    this.db.exec('COMMIT')
  }

  query({ terms, exact, diagnostics, source, offset = 0 }: EvidenceQuery): EvidenceResult {
    const unique = new Map<string, EvidenceMatch>()
    const limit = exact ? 1200 : 2400
    let incomplete = this.incomplete
    let size = 0
    const partial = (nextOffset: number | null): EvidenceResult => ({
      matches: exact ? [] : [...unique.values()], incomplete: true, nextOffset
    })
    const src = source === undefined ? null : this.sources.findIndex(s => s.id === source)
    if (src === -1) return { ...partial(null), invalidSource: true }
    if (exact && this.incomplete) return partial(null)
    for (const term of diagnostics ? [''] : terms) {
      if (!diagnostics && (!term.trim() || term.length > 96 || term.includes('\0'))) throw new Error('Invalid literal')
      const trigram = [...term].length >= 3
      const condition = diagnostics ? 'failed = ?' : trigram ? 'body MATCH ?' : 'instr(unicode_lower(body), ?) > 0'
      // Exact queries have to reject substring collisions BEFORE counting
      // hits. The whole index is bounded at 6,000 lines. Stream candidates.
      const needle = term.toLowerCase()
      const symbol = /^[a-z_]\w*$/i.test(term)
      const rows = this.db.prepare(`SELECT body,src,line FROM evidence WHERE ${condition}
        AND (? IS NULL OR src = ?) ORDER BY src ASC,line ASC LIMIT ? OFFSET ?`)
      const literal = diagnostics ? 1 : trigram ? '"' + term.replaceAll('"', '""') + '"' : needle
      let scanned = 0
      for (const row of rows.iterate(literal, src, src, exact ? -1 : 13, offset)) {
        if (!exact && scanned === 12) return partial(offset + scanned)
        const text = String(row.body)
        const { id, source: label, version } = this.sources[Number(row.src)]
        const line = Number(row.line)
        // Overlapping pages can name the same immutable file line.
        // Keep separate user entries and different file versions distinct.
        const key = version ? JSON.stringify([label, version, line, text]) : id + '/' + line
        const match = { source: label, entry: id, line, version, text }
        if (exact && !diagnostics && !text.toLowerCase().split(symbol ? /[^a-z0-9_$]+/ : /[^a-z0-9_.=-]+/)
          .some(field => field.replace(/\.+$/, '') === needle)) continue
        if (!unique.has(key)) {
          if (exact && unique.size >= 12) return partial(null)
          const cost = JSON.stringify(match).length + 1
          if (!exact && cost > limit) {
            // Escaping control characters can make a single line exceed
            // an entire page. Count it so later matches remain reachable.
            incomplete = true
          } else {
            if (size + cost > limit) return partial(exact ? null : offset + scanned)
            unique.set(key, match)
            size += cost
          }
        }
        scanned++
      }
    }
    return { matches: [...unique.values()], incomplete, nextOffset: null }
  }

  close(): void { this.db.close() }
}
