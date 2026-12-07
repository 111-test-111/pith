import { cp } from 'node:fs/promises'

// Keep PDF.js's packed CMaps and their license together as local renderer assets.
const source = new URL('cmaps/', import.meta.resolve('pdfjs-dist/package.json'))
const destination = new URL('../src/renderer/public/pdfjs-cmaps/', import.meta.url)
await cp(source, destination, { recursive: true })
