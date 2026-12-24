import type { AgentCodeLanguage, AgentCodeTokenLines } from '@/components/agents/agent-code'
import type { CodeThemes } from './code-themes'

/** Align fetches with grammar checkpoints for incremental scrolling. */
export const HIGHLIGHT_PAGE_LINES = 64

export interface FileHighlightSource {
  code: string
  language: AgentCodeLanguage
  themes: CodeThemes
  lineCount: number
}

/** Zero-based line window with an exclusive end. The first request loads the source. */
export interface FileHighlightRequest {
  id: number
  start: number
  end: number
  source?: FileHighlightSource
}

export interface FileHighlightWindow {
  start: number
  lines: AgentCodeTokenLines
}

export type FileHighlightResponse = (FileHighlightWindow & { id: number }) | null
