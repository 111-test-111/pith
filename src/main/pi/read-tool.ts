import { access, open, stat, type FileHandle } from 'node:fs/promises'
import { constants } from 'node:fs'
import { Type } from 'typebox'
import { createReadToolDefinition, detectSupportedImageMimeTypeFromFile, DEFAULT_MAX_BYTES, type TruncationResult,
  type ToolDefinition } from '@earendil-works/pi-coding-agent'
import { appToolError, appToolOutputSchema, appToolResult, ToolFailure } from './tool-result'
import type { ReadRangeDTO } from '../../shared/types'
import { utf8Page } from './utf8-page'

const dataSchema = Type.Object({
  kind: Type.Union([Type.Literal('text'), Type.Literal('image')]),
  text: Type.Optional(Type.String()), version: Type.String(),
  mode: Type.Union([Type.Literal('lines'), Type.Literal('bytes'), Type.Literal('image')]),
  offset: Type.Optional(Type.Number()), nextOffset: Type.Union([Type.Number(), Type.Null()]),
  byteOffset: Type.Optional(Type.Number()), nextByteOffset: Type.Union([Type.Number(), Type.Null()]),
  totalLines: Type.Optional(Type.Number()), totalBytes: Type.Number(),
  eof: Type.Boolean(), truncated: Type.Boolean()
})

/** Keep SDK path resolution, image decoding and the ordinary text view. Derive
 * completeness from the bytes read, never from the SDK's English notices. */
export function createAppReadTool(cwd: string): ToolDefinition<any, any, any> {
  const base = createReadToolDefinition(cwd)
  const parameters = Type.Object({
    path: base.parameters.properties.path,
    offset: Type.Optional(Type.Integer({ minimum: 1, description: '1-based line offset; mutually exclusive with byteOffset.' })),
    limit: Type.Optional(Type.Integer({ minimum: 1, description: 'Maximum lines in line mode.' })),
    byteOffset: Type.Optional(Type.Integer({ minimum: 0, description: 'UTF-8 byte cursor; use nextByteOffset for long single lines. Mutually exclusive with offset/limit.' })),
    maxBytes: Type.Optional(Type.Integer({ minimum: 4, maximum: DEFAULT_MAX_BYTES, description: 'Byte page size, default 51200; used with byteOffset.' })),
    version: Type.Optional(Type.String({ description: 'Pass the previous page version to reject a file changed during pagination.' }))
  })
  return {
    ...base, renderCall: undefined, renderResult: undefined,
    parameters, outputSchema: appToolOutputSchema(dataSchema),
    description: `${base.description} Scripts receive {ok,isError,data,content}. data.text excludes notices; data.eof and nextOffset/nextByteOffset describe completeness. Oversized single lines use byte pages. Pass data.version on subsequent pages; a changed file returns FILE_CHANGED. Forward image blocks from content with image(block).`,
    async execute(id, args, signal, onUpdate, context) {
      let file: FileHandle | undefined
      try {
        if (args.byteOffset !== undefined && (args.offset !== undefined || args.limit !== undefined)) throw new ToolFailure('INVALID_ARGUMENTS', 'byteOffset cannot be combined with offset/limit')
        if (args.maxBytes !== undefined && args.byteOffset === undefined) throw new ToolFailure('INVALID_ARGUMENTS', 'maxBytes requires byteOffset')
        if ([args.offset, args.limit].some(value => value !== undefined && (!Number.isSafeInteger(value) || value < 1)))
          throw new ToolFailure('INVALID_ARGUMENTS', 'offset and limit must be positive integers')
        if (args.maxBytes !== undefined && (!Number.isSafeInteger(args.maxBytes) || args.maxBytes < 4 || args.maxBytes > DEFAULT_MAX_BYTES))
          throw new ToolFailure('INVALID_ARGUMENTS', 'maxBytes is outside the supported page size')
        let path = '', version = '', totalBytes = 0, totalLines = 0, startByte = 0
        let selection!: TruncationResult, mime: string | null | undefined, bytePage: Buffer | undefined
        const start = (args.offset ?? 1) - 1
        const signature = (s: Awaited<ReturnType<typeof stat>>) => `${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`
        async function readPage(offset: number): Promise<Buffer> {
          if (!Number.isSafeInteger(offset) || offset < 0) throw new ToolFailure('INVALID_BYTE_CURSOR', 'byteOffset is outside the file')
          const limit = args.maxBytes ?? DEFAULT_MAX_BYTES
          // Some regular files (e.g. procfs) report size zero. Count to EOF
          // and retain only this page, without seeking or buffering the file.
          if (totalBytes === 0) {
            const page = Buffer.alloc(limit + 4)
            let position = 0, filled = 0
            for await (const chunk of streamText()) {
              const from = Math.max(0, offset - position)
              if (from < chunk.length && filled < page.length) filled += chunk.copy(page, filled, from)
              position += chunk.length
            }
            if (offset > totalBytes) throw new ToolFailure('INVALID_BYTE_CURSOR', 'byteOffset is outside the file')
            return utf8Page(page.subarray(0, filled), limit)
          }
          if (offset > totalBytes) throw new ToolFailure('INVALID_BYTE_CURSOR', 'byteOffset is outside the file')
          const bytes = Buffer.alloc(Math.min(limit + 4, totalBytes - offset))
          let filled = 0
          while (filled < bytes.length) {
            signal?.throwIfAborted()
            const { bytesRead } = await file!.read(bytes, filled, bytes.length - filled, offset + filled)
            if (!bytesRead) throw new ToolFailure('FILE_CHANGED', 'File changed while reading; retry from the beginning')
            filled += bytesRead
          }
          return utf8Page(bytes, limit)
        }
        // Count only the raw bytes preceding the requested line. Pi owns UTF-8
        // decoding, line selection and truncation, including a trailing empty line.
        async function* streamText(): AsyncGenerator<Buffer> {
          const block = Buffer.allocUnsafe(64 * 1024)
          const size = totalBytes
          let line = 0, position = 0
          while (!size || position < size) {
            signal?.throwIfAborted()
            const length = size ? Math.min(block.length, size - position) : block.length
            const { bytesRead } = await file!.read(block, 0, length, size ? position : null)
            if (!bytesRead) {
              if (size) throw new ToolFailure('FILE_CHANGED', 'File changed while reading; retry from the beginning')
              break
            }
            const chunk = block.subarray(0, bytesRead)
            let index = -1
            while (line < start && (index = chunk.indexOf(10, index + 1)) !== -1) {
              if (++line === start) startByte = position + index + 1
            }
            position += bytesRead
            yield chunk
          }
          totalBytes = position
        }
        const result = await createReadToolDefinition(cwd, { operations: {
          access: async resolved => {
            path = resolved
            await access(path, constants.R_OK)
            signal?.throwIfAborted()
            file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
            if (signal?.aborted) { await file.close(); file = undefined; throw signal.reason }
            const before = await file.stat()
            if (!before.isFile()) throw new ToolFailure('NOT_A_FILE', 'read requires a regular file')
            version = signature(before)
            totalBytes = before.size
            if (args.version !== undefined && args.version !== version) throw new ToolFailure('FILE_CHANGED', 'File changed since the previous page; restart pagination')
          },
          detectImageMimeType: async resolved => {
            mime = await detectSupportedImageMimeTypeFromFile(resolved)
            if (mime && args.byteOffset !== undefined) throw new ToolFailure('INVALID_ARGUMENTS', 'Images do not support byte pagination; omit byteOffset')
            return mime
          },
          readFile: async () => args.byteOffset === undefined ? file!.readFile({ signal }) : (bytePage = await readPage(args.byteOffset)),
          createReadStream: args.byteOffset === undefined ? streamText : undefined,
          onTextSelection: (lines, truncation) => { totalLines = lines; selection = truncation }
        } }).execute(id, { path: args.path, offset: args.offset, limit: args.limit }, signal, onUpdate, context)
        if (!mime && selection.firstLineExceedsLimit && !bytePage) bytePage = await readPage(startByte)
        if (signature(await stat(path)) !== version) throw new ToolFailure('FILE_CHANGED', 'File changed while reading; retry from the beginning')
        if (mime) return appToolResult(result, { kind: 'image', mode: 'image', version, totalBytes, nextOffset: null, nextByteOffset: null, eof: true, truncated: false })
        if (bytePage) {
          const byteOffset = args.byteOffset ?? startByte
          const bytes = bytePage
          const next = byteOffset + bytes.length
          const eof = next === totalBytes
          const text = bytes.toString('utf8')
          const note = eof ? '' : `\n\n[Partial file. Continue with byteOffset=${next} and version=${version}.]`
          return appToolResult({ content: [{ type: 'text', text: text + note }], details: result.details }, {
            kind: 'text', mode: 'bytes', text, version, byteOffset, totalBytes, nextOffset: null,
            nextByteOffset: eof ? null : next, eof, truncated: !eof
          })
        }
        const truncation = selection
        // Pi's outputLines excludes a trailing empty line. A complete selection
        // has consumed that line too, including when it lies at a page boundary.
        const count = truncation.truncated ? truncation.outputLines : Math.min(args.limit ?? totalLines, totalLines - start)
        const next = start + count + 1
        const eof = next > totalLines
        const range: ReadRangeDTO = { offset: start + 1, endLine: Math.min(next - 1, totalLines), totalLines: totalLines }
        return appToolResult({ ...result, details: { ...result.details, piAppRead: range } }, { kind: 'text', mode: 'lines', text: truncation.content, version,
          offset: range.offset, totalLines: range.totalLines, totalBytes, nextOffset: eof ? null : next,
          nextByteOffset: null, eof, truncated: !eof })
      } catch (error) {
        if ((file || args.version !== undefined) && (error as NodeJS.ErrnoException)?.code === 'ENOENT')
          return appToolError(new ToolFailure('FILE_CHANGED', 'File disappeared; retry from the beginning'))
        return appToolError(error)
      }
      finally { await file?.close() }
    }
  } satisfies ToolDefinition<typeof parameters, any>
}
