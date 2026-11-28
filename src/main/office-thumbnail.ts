import { nativeImage } from 'electron'
import { close, constants, open } from 'node:fs'
import { promisify } from 'node:util'
import { crc32 } from 'node:zlib'
import { fromFdPromise, type ZipFile } from 'yauzl'
import { fileExtension } from '../shared/extension'
import { ATTACHMENT_THUMBNAIL_EDGE } from '../shared/preview'
import { imageDimensions } from './pi/image-dimensions'

const openFd = promisify(open)
const closeFd = promisify(close)
const MAX_IMAGE_BYTES = 1024 * 1024
const MAX_PIXELS = 4 * 1024 * 1024

function thumbnailUrl(bytes: Buffer): string | undefined {
  if (bytes.length > MAX_IMAGE_BYTES) return
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return
  const dimensions = imageDimensions(bytes)
  if (!dimensions || dimensions.imageWidth * dimensions.imageHeight > MAX_PIXELS) return
  let image = nativeImage.createFromBuffer(bytes)
  if (image.isEmpty()) return
  const { width, height } = image.getSize()
  const edge = ATTACHMENT_THUMBNAIL_EDGE
  if (Math.max(width, height) > edge) image = image.resize(width >= height ? { width: edge } : { height: edge })
  // Some document generators copy a completely blank thumbnail from their template.
  const bitmap = image.toBitmap()
  if (bitmap.every((value, index) => value === bitmap[index % 4])) return
  return image.toDataURL()
}

/** Only the attachment card requests the raster saved by the document author. */
export async function readOfficeThumbnail(path: string, signal: AbortSignal): Promise<string | undefined> {
  const ext = fileExtension(path)
  if (ext !== '.docx' && ext !== '.pptx' && ext !== '.odt') return
  const fd = await openFd(path, constants.O_RDONLY | constants.O_NONBLOCK)
  let zip: ZipFile | undefined
  try {
    zip = await fromFdPromise(fd, { autoClose: false })
    let directoryBytes = 0
    for await (const entry of zip.eachEntry()) {
      signal.throwIfAborted()
      directoryBytes += 46 + entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength
      if (zip.entriesRead > 2048 || directoryBytes > 1024 * 1024) return
      const isCover = ext === '.odt' ? entry.fileName === 'Thumbnails/thumbnail.png' : /^docProps\/thumbnail\.(?:jpe?g|png)$/i.test(entry.fileName)
      if (!isCover) continue
      if (entry.isEncrypted() || !entry.canDecodeFileData() || entry.uncompressedSize > MAX_IMAGE_BYTES ||
          entry.compressedSize > MAX_IMAGE_BYTES || entry.uncompressedSize < 1 ||
          (entry.externalFileAttributes >>> 16 & 0xf000) === 0xa000) return
      const stream = await zip.openReadStreamPromise(entry)
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of stream) {
        signal.throwIfAborted()
        size += chunk.length
        if (size > entry.uncompressedSize) return
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks, size)
      if (size === entry.uncompressedSize && crc32(bytes) === entry.crc32) return thumbnailUrl(bytes)
      return
    }
  } finally {
    // fromFd transfers descriptor ownership to the zip only on success.
    if (zip) zip.close()
    else await closeFd(fd)
  }
}
