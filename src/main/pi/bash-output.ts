import type { BashTaskDTO, BashTaskOutputDTO } from '../../shared/types'

/** Serialize the model-facing view once, as the managed tool issues a receipt.
 * Keep full metadata in details and typed data, and logs with the task owner. */
export function commandStatus(task: BashTaskDTO) {
  const { id, status, background, reason, exitCode, signal, error, denied, sandboxMode, outputChars, logTruncated } = task
  return { id, status, background, reason, exitCode, signal: signal ?? undefined, error, denied, sandboxMode,
    outputChars, logTruncated }
}

export function commandPreview(command: string) {
  if (command.length <= 96) return { command }
  const end = /[\uD800-\uDBFF]/.test(command[95]) ? 95 : 96
  return { command: command.slice(0, end), commandTruncated: true }
}

export function commandListItem(task: BashTaskDTO) {
  const { id, command, status, background, exitCode } = task
  return { id, ...commandPreview(command), status, background, exitCode }
}

export const logHint = 'Use bash_task action=log with this taskId and byteOffset=0 for the retained prefix.'

/** Only trim a tail. Preserve the end cursor and every explicit page. */
export function receiptTail(page: BashTaskOutputDTO, limit: number): BashTaskOutputDTO {
  let cut = page.output.length - limit
  if (cut <= 0) return page
  if (/[\uDC00-\uDFFF]/.test(page.output[cut])) cut++
  return { ...page, output: page.output.slice(cut), startCursor: page.startCursor + cut, truncated: true, complete: false }
}

export function canPreviewCompletion(page: BashTaskOutputDTO) {
  return page.task.status === 'succeeded' && !page.task.logTruncated && page.output.length > 4096
}
