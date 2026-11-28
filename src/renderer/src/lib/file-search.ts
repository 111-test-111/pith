import { fileSearchExpression, hasWholeWordBoundaries, textWildcardMatcher, unescapeFileWildcards, type FileSearchError, type FileSearchOptions, type FileSearchRange } from '../../../shared/file-search'

export type { FileSearchOptions } from '../../../shared/file-search'
export interface FileMatch extends FileSearchRange { line: number; column: number }
export interface FileSearchResult { matches: FileMatch[]; limited: boolean; error?: FileSearchError }
export const EMPTY_FILE_SEARCH: FileSearchResult = { matches: [], limited: false }
export const MAX_FILE_MATCHES = 10_000

function* expressionMatches(text: string, expression: RegExp, wholeWord: boolean): IterableIterator<FileSearchRange> {
  let match: RegExpExecArray | null
  while ((match = expression.exec(text))) {
    const start = match.index, end = start + match[0].length
    // Empty matches have no text to highlight; advance by a whole code point.
    if (start === end) { expression.lastIndex += (text.codePointAt(end) ?? 0) > 0xffff ? 2 : 1; continue }
    if (!wholeWord || hasWholeWordBoundaries(text, start, end)) yield { start, end }
  }
}

/** Runs in a disposable worker: even a pathological user regex cannot block
 * typing, pane resizing or navigation. Offsets are UTF-16, like DOM Ranges. */
export function searchFile(text: string, query: string, options: FileSearchOptions, wildcards = false): FileSearchResult {
  if (!query) return EMPTY_FILE_SEARCH
  let ranges: Iterable<FileSearchRange>
  try {
    const auto = wildcards && !options.regex
    const wildcard = auto && textWildcardMatcher(query, options)
    ranges = wildcard ? wildcard(text) : expressionMatches(text,
      fileSearchExpression(auto ? unescapeFileWildcards(query) : query, options), options.wholeWord)
  } catch { return { ...EMPTY_FILE_SEARCH, error: 'invalidRegex' } }
  const matches: FileMatch[] = []
  let line = 1, lineStart = 0, nextLine = text.indexOf('\n')
  for (const { start, end } of ranges) {
    if (matches.length === MAX_FILE_MATCHES) return { matches, limited: true }
    while (nextLine !== -1 && nextLine < start) { line++; lineStart = nextLine + 1; nextLine = text.indexOf('\n', lineStart) }
    matches.push({ start, end, line, column: start - lineStart })
  }
  return { matches, limited: false }
}
