import { Type } from 'typebox'
import type { WaitTarget } from '../../shared/wait.ts'

const id = Type.String({ minLength: 1, maxLength: 256 })
export const bashWaitTargetSchema = Type.Object({ kind: Type.Literal('bash'), taskId: id }, { additionalProperties: false })
export const waitTargetSchema = Type.Union([
  bashWaitTargetSchema,
  Type.Object({ kind: Type.Literal('subagent'), runId: id }, { additionalProperties: false })
])

export function pendingWaitHint<T extends WaitTarget>(target: T, waitDeclared: boolean) {
  return waitDeclared ? { waitTarget: target } : { guidance: 'The final result will arrive automatically.' }
}
