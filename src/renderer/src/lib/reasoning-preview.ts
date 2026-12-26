import type { ThinkingContent } from '../../../shared/types'

// A mixed line shares one budget of 40 wide or 80 narrow characters, including
// the ellipsis. The transcript can still clip it earlier in a narrow window.
const MAX_WIDTH = 80
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// ASCII punctuation also appears inside filenames, URLs and operators.
// Keep closing quotes and brackets with the sentence they enclose.
const END = /(?:[。！？…．]+|\.{3,}|[.!?]+(?=\s|$|[\p{Script=Han}\p{Pe}\p{Pf}"']))[\p{Pe}\p{Pf}"']*/gu
const ABBREVIATION = /(?:\b(?:mr|mrs|ms|dr|prof|vs|(?:[a-z]\.)+[a-z])|^\d+)$/i

function firstSentence(line: string): string {
  for (const match of line.matchAll(END)) {
    if (match[0] === '.' && ABBREVIATION.test(line.slice(0, match.index))) continue
    return line.slice(0, match.index + match[0].length)
  }
  return line
}

function limitWidth(sentence: string): string {
  let width = 0
  let cut = 0
  for (const { segment, index } of graphemes.segment(sentence)) {
    width += segment.codePointAt(0)! >= 0x2e80 ? 2 : 1
    if (width > MAX_WIDTH) {
      // Prefer a whole English word when one straddles the cut.
      let prefix = sentence.slice(0, cut)
      if (/\w/.test(sentence[cut])) prefix = prefix.replace(/\s+[\w'’-]+$/, '')
      return prefix.trimEnd() + '…'
    }
    if (width < MAX_WIDTH) cut = index + segment.length
  }
  return sentence
}

/** Adjacent parts share a row but have separate bodies. Only read the start
 * of the first visible one, even as the rest of the block keeps streaming. */
export function reasoningPreview(parts: readonly ThinkingContent[]): string {
  for (const part of parts) {
    if (part.redacted || !part.thinking) continue
    const start = part.thinking.search(/[^\s\u200b-\u200d]/u)
    if (start < 0) continue
    // Leave room for multi-code-unit graphemes and the body's **topic** markers.
    const line = part.thinking.slice(start, start + 1024)
      .split(/[\r\n\u2028\u2029]/, 1)[0]
      .replaceAll('**', '')
      .replace(/\s+/g, ' ')
      .trim()
    if (line) return limitWidth(firstSentence(line))
  }
  return ''
}
