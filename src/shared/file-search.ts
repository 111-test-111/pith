export interface FileSearchOptions { matchCase: boolean; wholeWord: boolean; regex: boolean }
export type FileSearchError = 'invalidRegex' | 'timeout' | 'unavailable'
export interface FileSearchRange { start: number; end: number }

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function fileSearchExpression(query: string, options: FileSearchOptions): RegExp {
  const pattern = options.regex ? query : escapeRegex(query)
  return new RegExp(pattern, `gmu${options.matchCase ? '' : 'i'}`)
}

const wordCharacters = '[\\p{L}\\p{N}\\p{M}_]'
const word = new RegExp(wordCharacters, 'u')
const charBefore = (text: string, start: number) => Array.from(text.slice(Math.max(0, start - 2), start)).at(-1) ?? ''
const charAfter = (text: string, end: number) => String.fromCodePoint(text.codePointAt(end) ?? 0)

export function hasWholeWordBoundaries(text: string, start: number, end: number): boolean {
  return !word.test(charBefore(text, start)) && !word.test(charAfter(text, end))
}

export function escapeFileWildcards(text: string): string {
  return text.replace(/[*?]/g, '\\$&')
}

export function unescapeFileWildcards(query: string): string {
  return query.replace(/\\([*?])/g, '$1')
}

function wildcardPieces(query: string, singleCharacter: string) {
  const pieces = ['']
  let hasWildcard = false
  for (const [token, escaped, operator] of query.matchAll(/\\([*?])|([*?])|[^\\*?]+|\\/g)) {
    if (operator === '*') pieces.push('')
    else pieces[pieces.length - 1] += operator === '?' ? singleCharacter : escapeRegex(escaped ?? token)
    if (operator) hasWildcard = true
  }
  return { hasWildcard, pieces, leadingStar: pieces[0] === '', trailingStar: pieces.at(-1) === '' }
}

/** A star bridges two fixed pieces. The first occurrence of an intermediate
 * piece leaves the most input for the rest, so there is no need to backtrack. */
function compilePieces(pieces: string[], matchCase: boolean, start: string, end: string): RegExp[] {
  const fixed = pieces.filter(Boolean)
  return fixed.map((piece, index) => new RegExp(
    (index === 0 ? start : '') + piece + (index === fixed.length - 1 ? end : ''),
    `gu${matchCase ? '' : 'i'}`
  ))
}

function matchPieces(text: string, pieces: readonly RegExp[], from: number): FileSearchRange | undefined {
  let start: number | undefined
  let end = from
  for (const piece of pieces) {
    piece.lastIndex = end
    const match = piece.exec(text)
    if (!match) return
    start ??= match.index
    end = piece.lastIndex
  }
  return { start: start ?? from, end }
}

const recursive = Symbol('recursive wildcard')

/** A basename pattern applies at every depth. Slash-delimited patterns match
 * the relative path, with a complete ** segment spanning zero or more levels. */
export function pathWildcardMatcher(query: string, matchCase: boolean): ((path: string) => boolean) | undefined {
  if (!/[*?]/.test(query)) return
  const relativePath = query.includes('/')
  const parts = query.replace(/^(?:\.\/)+/, '').split('/')
  const parsed = parts.map(part => wildcardPieces(part, '[\\s\\S]'))
  if (!parsed.some(part => part.hasWildcard)) return
  if (parts.includes('')) return () => false
  const patterns = parsed.map(({ pieces, leadingStar, trailingStar }, index) =>
    parts[index] === '**' ? recursive : compilePieces(pieces, matchCase, leadingStar ? '' : '^', trailingStar ? '' : '(?![\\s\\S])'))
  return path => {
    const names = relativePath ? path.split('/') : [path.slice(path.lastIndexOf('/') + 1)]
    let patternIndex = 0, nameIndex = 0
    let recursiveIndex = -1, retryAt = 0
    while (nameIndex < names.length) {
      const pattern = patterns[patternIndex]
      if (pattern === recursive) {
        recursiveIndex = patternIndex++
        retryAt = nameIndex
      } else if (pattern && matchPieces(names[nameIndex], pattern, 0)) {
        patternIndex++
        nameIndex++
      } else if (recursiveIndex >= 0) {
        patternIndex = recursiveIndex + 1
        nameIndex = ++retryAt
      } else return false
    }
    while (patterns[patternIndex] === recursive) patternIndex++
    return patternIndex === patterns.length
  }
}

export function textWildcardMatcher(query: string, { matchCase, wholeWord }: Pick<FileSearchOptions, 'matchCase' | 'wholeWord'>): ((text: string) => IterableIterator<FileSearchRange>) | undefined {
  if (!/[*?]/.test(query)) return
  const { hasWildcard, pieces, leadingStar, trailingStar } = wildcardPieces(query, '.')
  if (!hasWildcard) return
  const fixed = compilePieces(pieces, matchCase, wholeWord && !leadingStar ? `(?<!${wordCharacters})` : '',
    wholeWord && !trailingStar ? `(?!${wordCharacters})` : '')
  return function* (text) {
    for (const { 0: line, index: offset } of text.matchAll(/[^\r\n\u2028\u2029]+/g)) {
      if (!fixed.length) { yield { start: offset, end: offset + line.length }; continue }
      let cursor = 0
      while (cursor < line.length) {
        if (leadingStar && wholeWord && word.test(charBefore(line, cursor))) cursor += charAfter(line, cursor).length
        const match = matchPieces(line, fixed, cursor)
        if (!match) break
        let end = match.end
        if (trailingStar && wholeWord) {
          while (word.test(charAfter(line, end))) end += charAfter(line, end).length
        }
        yield { start: offset + (leadingStar ? cursor : match.start), end: offset + end }
        cursor = end
      }
    }
  }
}
