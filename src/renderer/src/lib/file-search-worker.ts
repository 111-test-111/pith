import { searchFile, type FileSearchOptions } from './file-search'
self.onmessage = (event: MessageEvent<{ text: string; query: string; options: FileSearchOptions; wildcards?: boolean }>) => {
  const { text, query, options, wildcards } = event.data
  self.postMessage(searchFile(text, query, options, wildcards))
}
