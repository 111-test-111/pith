// Neutral artwork can follow the surrounding app appearance without downloading
// or rasterizing another image. Keep the original if even a small detail has hue.
function makeMask({ data, width, height }: ImageData): boolean {
  const row = width * 4
  let min = 255, max = 0
  let edgeWeight = 0, edgeLight = 0
  let border = 0, whiteBorder = 0
  for (let i = 0; i < data.length; i += 4) {
    const boundary = i < row || i >= data.length - row || i % row === 0 || i % row === row - 4
    if (boundary) border++
    const alpha = data[i + 3]
    if (alpha <= 12) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    // Unpremultiplication magnifies channel rounding on antialiased edges.
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    if (chroma * alpha > 25 * alpha + (255 - alpha)) return false
    const light = (r + g + b) / 3
    min = Math.min(min, light)
    max = Math.max(max, light)
    if (boundary && alpha > 200 && light >= 236) whiteBorder++
    if (boundary || data[i - 1] <= 12 || data[i + 7] <= 12 || data[i - row + 3] <= 12 || data[i + row + 3] <= 12) {
      edgeLight += light * alpha
      edgeWeight += alpha
    }
  }
  if (!edgeWeight) return false

  // A solid white plate is background, not the mark. Otherwise let the outer
  // stroke decide polarity so even a thin outline keeps its interior cutouts.
  const plate = whiteBorder * 2 > border && min < 200
  const dark = plate || edgeLight / edgeWeight < 128
  const background = plate ? max : dark ? 255 : 0
  const range = dark ? background - min : max
  if (range <= 0) return false
  for (let i = 0; i < width * height * 4; i += 4) {
    const light = (data[i] + data[i + 1] + data[i + 2]) / 3
    const coverage = dark ? background - light : light
    data[i + 3] *= Math.max(0, Math.min(1, coverage / range))
    data[i] = data[i + 1] = data[i + 2] = 0
  }
  return true
}

export function websiteFaviconMask(image: HTMLImageElement): string | null {
  const { naturalWidth: width, naturalHeight: height } = image
  if (!width || !height) return null
  const scale = Math.min(1, 64 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  if (!makeMask(pixels)) return null
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}
