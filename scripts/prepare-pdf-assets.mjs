import { cp } from 'node:fs/promises'

// Stage the support files and their licenses from the same PDF.js distribution
// as the worker. Vite serves these locally in dev and copies them into the app.
const distribution = import.meta.resolve('pdfjs-dist/package.json')
const publicDir = new URL('../src/renderer/public/', import.meta.url)
for (const [source, destination] of [
  ['cmaps', 'pdfjs-cmaps'],
  ['standard_fonts', 'pdfjs-standard-fonts'],
  ['wasm', 'pdfjs-wasm'], // Includes the JS decoder fallbacks.
  ['iccs', 'pdfjs-iccs']
]) {
  await cp(new URL(`${source}/`, distribution), new URL(`${destination}/`, publicDir), { recursive: true })
}
