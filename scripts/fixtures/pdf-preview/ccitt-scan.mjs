// This synthetic 8×8 pattern, expanded to 64×64, is the entire PDF page.
// '#' is black, '.' is white. No source document, fonts, or vector drawing.
export const ccittScanSignature = [
  '........',
  '.###....',
  '.#......',
  '.######.',
  '........',
  '.##..##.',
  '....##..',
  '........'
].join('\n')

export function buildCcittScanPdf() {
  // Raw strip from `magick bitmap.pbm -compress Group4 bitmap.tiff` on the
  // pattern above (each cell is 8×8 pixels; TIFF fill order is MSB first).
  const strip = Buffer.from('26a0786ffffc8aa3fffffff998327ffffffe42c5fffffff8ffff916a20bd5ffffffffffe245abfffffff1fffe0020020', 'hex')
  const paint = 'q 320 0 0 320 0 0 cm /Scan Do Q'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 320] /Resources << /XObject << /Scan 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${paint.length} >>\nstream\n${paint}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 64 /Rows 64 /BlackIs1 true >> /Length ${strip.length} >>\nstream\n${strip.toString('latin1')}\nendstream`
  ]
  let pdf = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'
  const xref = ['0000000000 65535 f \n']
  for (const [i, object] of objects.entries()) {
    xref.push(`${String(pdf.length).padStart(10, '0')} 00000 n \n`)
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`
  }
  return Buffer.from(`${pdf}xref\n0 ${xref.length}\n${xref.join('')}trailer\n<< /Size ${xref.length} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`, 'latin1')
}

// Self-contained so a CDP test can also serialize this function into a page.
export function readCcittScanSignature(canvas) {
  if (!canvas?.width || !canvas.height) return null
  const sample = canvas.ownerDocument.createElement('canvas')
  sample.width = sample.height = 8
  const ctx = sample.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(canvas, 0, 0, 8, 8)
  const pixels = ctx.getImageData(0, 0, 8, 8).data
  const rows = []
  for (let y = 0; y < 8; y++) {
    let row = ''
    for (let x = 0; x < 8; x++) {
      const i = (y * 8 + x) * 4
      const [r, g, b, a] = pixels.subarray(i, i + 4)
      row += a < 224 ? '?' : Math.max(r, g, b) <= 32 ? '#' : Math.min(r, g, b) >= 224 ? '.' : '?'
    }
    rows.push(row)
  }
  return rows.join('\n')
}
