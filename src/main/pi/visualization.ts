import { randomUUID } from 'node:crypto'
import { Type } from 'typebox'
import type { AgentSessionEvent, SessionEntry, ToolDefinition } from '@earendil-works/pi-coding-agent'
import type { ChatMessage } from '../../shared/types'
import { VISUALIZE_TOOL, visualizationReference, type VisualizationRef, type VisualizationRequest } from '../../shared/visualization'
import { parseVisualization } from './visualization-document'

const MAX_PER_TURN = 2
const scalar = Type.Union([Type.String({ maxLength: 240 }), Type.Number()])
const parameters = Type.Object({
  version: Type.Literal(1),
  title: Type.String({ maxLength: 140 }),
  summary: Type.String({ maxLength: 800, description: 'A plain-text takeaway that stands on its own.' }),
  html: Type.String({ description: 'Pith component fragment as documented in the skill.' }),
  state: Type.Optional(Type.Record(Type.String(), scalar, {
    description: 'Initial numeric or string values for control bindings and formulas. Omit when unused.'
  })),
  derived: Type.Optional(Type.Record(Type.String(), Type.Object({
    op: Type.Union([Type.Literal('add'), Type.Literal('sub'), Type.Literal('mul'), Type.Literal('div'), Type.Literal('ceil'), Type.Literal('floor'), Type.Literal('round')]),
    args: Type.Array(Type.Union([Type.Number(), Type.Object({ ref: Type.String() }, { additionalProperties: false })]))
  }, { additionalProperties: false }))),
  data: Type.Optional(Type.Record(Type.String(), Type.Array(Type.Record(Type.String(), scalar)), {
    description: 'Named datasets of rows.'
  }))
}, { additionalProperties: false })

function receipt(message: { role: string; toolName?: unknown; isError?: unknown; details?: unknown }): (Omit<VisualizationRef, 'entryId'> & { source: unknown }) | undefined {
  if (message.role !== 'toolResult' || message.toolName !== VISUALIZE_TOOL || message.isError !== false) return
  const detail = (message.details as { pithVisualization?: Record<string, unknown> } | undefined)?.pithVisualization
  if (!detail || typeof detail.id !== 'string' || !/^[a-f0-9-]{36}$/.test(detail.id) ||
      typeof detail.version !== 'number' || typeof detail.title !== 'string' || detail.title.length > 140 ||
      typeof detail.summary !== 'string' || detail.summary.length > 800) return
  return { id: detail.id, version: detail.version, title: detail.title, summary: detail.summary, source: detail.source,
    ...(detail.inline === true ? { inline: true } : {}) }
}

export function createVisualizationTool(options: {
  skillPath?: string
  canStart(): boolean
  branch(): readonly SessionEntry[]
}): ToolDefinition<typeof parameters> {
  const skill = options.skillPath ? JSON.stringify(options.skillPath) : 'the pith-visualize SKILL.md'
  const description = `Embed charts, editable-parameter function plots, coordinate geometry, or other interactive explanations in the Pith reply. Read ${skill} for templates and the supported components. Reuse its guidance if already in context.`
  return { name: VISUALIZE_TOOL, label: 'Visualize', description, parameters,
    promptSnippet: 'Embed charts, diagrams, and interactive explanations in replies',
    promptGuidelines: [
      'Use visualize even when unrequested if a chart reveals a pattern, a diagram makes a mechanism clearer, or changing an input answers a what-if. Skip it for simple facts, routine edits, or when text, an equation, or a table answers just as clearly. Use observed or explicitly illustrative data.'
    ],
    exposure: 'model-only', executionMode: 'sequential', async execute(_id, input, signal) {
      if (!options.canStart()) throw new Error('Visualize is only available in an ordinary interactive turn.')
      signal?.throwIfAborted()
      const branch = options.branch()
      let count = 0
      for (let index = branch.length - 1; index >= 0; index--) {
        const entry = branch[index]
        if (entry.type !== 'message') continue
        if (entry.message.role === 'user') break
        if (receipt(entry.message)) count += 1
      }
      if (count >= MAX_PER_TURN) throw new Error('This turn already has two interactive visualizations.')
      const { source } = parseVisualization(input)
      const { version, title, summary } = source
      const id = randomUUID()
      return {
        content: [{ type: 'text', text: `${title}\n\n${summary}\n\nPlace this on its own line where the view belongs in your final reply. Leave a blank line before and after it, then continue with any related prose.\n\n${visualizationReference(id)}` }],
        details: { pithVisualization: { id, version, title, summary, source, inline: true } }
      }
    } }
}

/** Main alone stamps view references. The original SDK receipt stays intact. */
export function projectVisualization(message: ChatMessage, entryId?: string): ChatMessage {
  if (message.role === 'assistant') {
    if (!message.content.some(part => part.type === 'toolCall' && part.name === VISUALIZE_TOOL)) return message
    return { ...message, content: message.content.map(part => part.type === 'toolCall' && part.name === VISUALIZE_TOOL
      ? { ...part, arguments: visualizationCallLabel(part.arguments) } : part) }
  }
  if (message.role !== 'toolResult' || message.toolName !== VISUALIZE_TOOL) return message
  const stored = receipt(message)
  const { details: _source, visualization: _untrustedReference, ...publicMessage } = message
  // The insertion cue is model-facing. The tool row can still show the
  // title and summary as ordinary text without exposing the private marker.
  if (stored?.inline) publicMessage.content = [{ type: 'text', text: `${stored.title}\n\n${stored.summary}` }]
  if (!entryId || !stored) return publicMessage
  const { source: _document, ...reference } = stored
  return { ...publicMessage, visualization: { entryId, ...reference } }
}

export function visualizationCallLabel(input: unknown): Record<string, string> {
  const title = (input as { title?: unknown } | undefined)?.title
  return typeof title === 'string' ? { title: title.slice(0, 140) } : {}
}

/** Project only the visualization payloads on the IPC copy of SDK events. */
export function projectVisualizationEvent(event: AgentSessionEvent): AgentSessionEvent {
  const project = <T,>(message: T): T => projectVisualization(message as ChatMessage) as T
  switch (event.type) {
    case 'tool_execution_start':
    case 'tool_execution_update':
      if (event.toolName === VISUALIZE_TOOL) return { ...event, args: visualizationCallLabel(event.args) }
      break
    case 'tool_execution_end':
      if (event.toolName === VISUALIZE_TOOL && event.result && typeof event.result === 'object') {
        const { details: _source, ...result } = event.result
        const stored = receipt({ ...event, role: 'toolResult', details: event.result.details })
        return { ...event, result: stored?.inline ? { ...result, content: [{ type: 'text', text: `${stored.title}\n\n${stored.summary}` }] } : result }
      }
      break
    case 'message_update': {
      const update = event.assistantMessageEvent
      if ('partial' in update) {
        const partial = project(update.partial)
        if (partial === update.partial) break
        const block = 'contentIndex' in update ? partial.content[update.contentIndex] : undefined
        if (block?.type === 'toolCall' && block.name === VISUALIZE_TOOL) {
          if (update.type === 'toolcall_delta') return { ...event, assistantMessageEvent: { ...update, partial, delta: '' } }
          if (update.type === 'toolcall_end') return { ...event, assistantMessageEvent: { ...update, partial, toolCall: block } }
        }
        return { ...event, assistantMessageEvent: { ...update, partial } }
      }
      if (update.type === 'done') return { ...event, assistantMessageEvent: { ...update, message: project(update.message) } }
      return { ...event, assistantMessageEvent: { ...update, error: project(update.error) } }
    }
    case 'turn_end': return { ...event, toolResults: event.toolResults.map(project) }
    case 'agent_end': return { ...event, messages: event.messages.map(project) }
    case 'entry_appended':
      if (event.entry.type === 'message') return { ...event, entry: { ...event.entry, message: project(event.entry.message) } }
      break
  }
  return event
}

export function readVisualization(branch: readonly SessionEntry[], request: VisualizationRequest) {
  const entry = branch.find(item => item.id === request.entryId)
  if (entry?.type !== 'message') return
  const stored = receipt(entry.message)
  if (!stored || stored.id !== request.id || stored.version !== 1) return
  try { return parseVisualization(stored.source).document } catch { return undefined }
}
