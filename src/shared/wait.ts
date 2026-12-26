import type { BashTaskOutputDTO, SubagentRunDTO } from './types'

export const WAIT_TOOL = 'wait'
export type WaitTarget = { kind: 'bash'; taskId: string } | { kind: 'subagent'; runId: string }
export type WaitMode = 'any' | 'all'
export type WaitResult =
  | { kind: 'bash'; output: BashTaskOutputDTO; sandbox?: string; preview?: 'tail-v1' }
  | { kind: 'subagent'; subagent: SubagentRunDTO }

/** Collected work and durable evidence. Delivery is confirmed against the final tool content. */
export interface WaitReceipt {
  kind: 'pi-app-wait'
  mode: WaitMode
  outcome: 'ready' | 'interrupted'
  results: WaitResult[]
  pending: WaitTarget[]
  delivered: { target: WaitTarget; via: 'history' | 'notification' }[]
}

export function waitKey(target: WaitTarget): string {
  return target.kind === 'bash' ? `bash:${target.taskId}` : `subagent:${target.runId}`
}

export function resultTarget(result: WaitResult): WaitTarget {
  return result.kind === 'bash' ? { kind: 'bash', taskId: result.output.task.id } : { kind: 'subagent', runId: result.subagent.runId }
}

function isTarget(target: WaitTarget | undefined): boolean {
  return target?.kind === 'bash' ? typeof target.taskId === 'string' :
    target?.kind === 'subagent' && typeof target.runId === 'string'
}

export function waitReceipt(details: unknown): WaitReceipt | undefined {
  const value = details as WaitReceipt | undefined
  if (value?.kind !== 'pi-app-wait' || !['any', 'all'].includes(value.mode) || !['ready', 'interrupted'].includes(value.outcome) ||
      !Array.isArray(value.results) || !Array.isArray(value.pending) || !Array.isArray(value.delivered)) return
  if (!value.pending.every(isTarget) || !value.delivered.every(item => isTarget(item?.target) && ['history', 'notification'].includes(item.via))) return
  if (value.results.every(item => item?.kind === 'bash'
    ? typeof item.output?.task?.id === 'string' && typeof item.output.output === 'string' &&
      ['succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted'].includes(item.output.task.status)
    : item?.kind === 'subagent' && typeof item.subagent?.runId === 'string' &&
      ['completed', 'failed', 'aborted', 'interrupted'].includes(item.subagent.status) &&
      (item.subagent.result === undefined || typeof item.subagent.result === 'string') &&
      (item.subagent.writtenFiles === undefined || Array.isArray(item.subagent.writtenFiles) &&
        item.subagent.writtenFiles.every(file => typeof file?.displayPath === 'string')))) return value
}
