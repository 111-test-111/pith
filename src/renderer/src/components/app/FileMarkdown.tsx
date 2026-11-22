import { memo, useRef } from 'react'
import { Markdown } from '@/lib/markdown'
import { splitFileMarkdown } from '@/lib/file-markdown'
import { useMarkdownPreviewSearch, type FileMarkdownFind } from '@/lib/hooks/use-markdown-preview-search'

export type { FileMarkdownFind } from '@/lib/hooks/use-markdown-preview-search'

/** File-only formatting for YAML frontmatter and standalone XML-like blocks. */
const FileMarkdownBody = memo(function FileMarkdownBody({ text }: { text: string }) {
  const { frontmatter, sections } = splitFileMarkdown(text)
  return <>
    {frontmatter !== null ? <pre data-file-frontmatter className="rounded-card bg-muted/60 px-4 py-3 font-mono text-code text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere] [tab-size:2]">{frontmatter}</pre> : null}
    {sections.map((section, index) => section.kind === 'tag-block'
      ? <pre key={index} data-file-tag-block className="font-sans text-content text-foreground whitespace-pre-wrap [overflow-wrap:anywhere] [tab-size:2]">{section.text}</pre>
      : <Markdown key={index} preserveLineBreaks>{section.text}</Markdown>)}
  </>
})

export function FileMarkdown({ text, find }: { text: string; find?: FileMarkdownFind }) {
  const root = useRef<HTMLDivElement>(null)
  useMarkdownPreviewSearch(root, text, find)
  return <div ref={root} data-file-markdown-content className="space-y-4"><FileMarkdownBody text={text} /></div>
}
