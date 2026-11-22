import { Type } from 'typebox'
import { getLatestCompactionEntry, type AgentSessionEvent, type InlineExtension, type SessionManager, type ToolDefinition } from '@earendil-works/pi-coding-agent'
import type { TodoSnapshotDTO } from '../../shared/types'
import { identifyTodos, normalizeTodoItems, parseTodoResult, reconstructTodos, retainClearedTodos, TODO_KIND, TODO_MAX_ITEMS, TODO_TOOL_NAME, todoText, unfinishedTodos } from './todo-protocol'

/** Session-owned projection of committed results. No sidecar files or automatic turns. */
export class TodoState {
  snapshot: TodoSnapshotDTO | null = null
  private compaction: { id: string; timestamp: number; note?: string } | null = null

  constructor(private manager: SessionManager) { this.restore() }

  restore(): void {
    const branch = this.manager.getBranch()
    const next = reconstructTodos(branch)
    if (JSON.stringify(next) !== JSON.stringify(this.snapshot)) this.snapshot = next
    const compaction = getLatestCompactionEntry(branch)
    if (compaction?.id === this.compaction?.id) return
    if (!compaction) { this.compaction = null; return }

    // Freeze the note at the compaction boundary. Later results follow it in
    // the transcript, so updating or clearing the list never rewrites the prefix.
    const end = branch.indexOf(compaction)
    const firstKept = branch.findIndex(entry => entry.id === compaction.firstKeptEntryId)
    const kept = firstKept >= 0 ? reconstructTodos(branch.slice(firstKept, end)) : null
    const compacted = kept ? null : reconstructTodos(branch.slice(0, end))
    this.compaction = { id: compaction.id, timestamp: Date.parse(compaction.timestamp),
      ...(compacted && unfinishedTodos(compacted.items) ? {
        note: `Task list at compaction. Later successful todo_write results supersede this snapshot.\n${todoText(compacted.items)}`
      } : {}) }
  }

  observe(event: AgentSessionEvent): void {
    if (event.type === 'agent_start') this.restore() // Includes idle custom-message wakeups.
    if (event.type !== 'message_end') return
    const next = parseTodoResult(event.message)
    if (next) this.snapshot = retainClearedTodos(next, this.snapshot)
  }

  extension(): InlineExtension {
    return { name: 'pi-app-todo-context', hidden: true, factory: (pi) => {
      pi.on('session_start', () => this.restore())
      pi.on('session_tree', () => this.restore())
      pi.on('before_agent_start', () => this.restore()) // Covers the app's manual leaf rewind.
      pi.on('session_compact', () => this.restore())
      pi.on('context_with_system', event => {
        const checkpoint = this.compaction
        if (!checkpoint?.note) return
        const summary = event.messages.find(message => message.role === 'compactionSummary' && message.timestamp === checkpoint.timestamp)
        if (summary?.role !== 'compactionSummary') return
        return { messages: event.messages.map(message => message === summary
          ? { ...summary, summary: `${summary.summary}\n\n${checkpoint.note}` } : message) }
      })
    } }
  }
}

const parameters = Type.Object({ todos: Type.Array(Type.Object({
  id: Type.Optional(Type.String({ minLength: 1, maxLength: 80, description: 'Preserve the ID returned for existing tasks, including when renaming or reordering. Omit for new tasks.' })),
  content: Type.String({ minLength: 1, maxLength: 1000, description: 'Concise, self-contained task description.' }),
  status: Type.Union(['pending', 'in_progress', 'completed', 'cancelled'].map((status) => Type.Literal(status))),
  activeForm: Type.Optional(Type.String({ maxLength: 1000, description: 'Short present-progressive description, e.g. Running tests.' }))
}), { maxItems: TODO_MAX_ITEMS, description: 'The entire updated list; an empty list clears active tracking while the previous list remains available for UI review.' }) })

export function createTodoTool(state: TodoState, canStart: () => boolean): ToolDefinition<typeof parameters> {
  return {
    name: TODO_TOOL_NAME, label: 'Todo', parameters, executionMode: 'sequential',
    description: 'Maintain a structured task list for this conversation. Each call replaces the entire list. Use for complex multi-step work or explicit task tracking; skip trivial tasks. Preserve returned IDs across updates.',
    promptSnippet: 'Track multi-step work with a persistent, structured task list.',
    promptGuidelines: [
      'Use todo_write for 3+ steps or requested tracking. Replace the full list, preserving IDs and completed/cancelled items; update only when scope/status changes, including before the final reply.',
      'Keep at most one item in_progress; complete only after verification, cancel abandoned work, and keep background dependencies unfinished. Task state is already in the UI: do not repeat or acknowledge the list in prose.'
    ],
    async execute(_id, args, signal) {
      if (signal?.aborted || !canStart()) throw new Error('Task update cancelled')
      const input = normalizeTodoItems(args.todos)
      if (!input) throw new Error('Invalid todos: provide at most 100 tasks with non-empty content, valid status, and unique IDs.')
      if (input.filter((item) => item.status === 'in_progress').length > 1) throw new Error('At most one item may be in_progress. Keep other tasks pending, completed or cancelled.')
      const todos = identifyTodos(input, state.snapshot?.items ?? [])
      return { content: [{ type: 'text', text: `Task list replaced. Preserve these IDs in future updates. Mark tasks completed only after verification.\n${todoText(todos)}` }],
        details: { kind: TODO_KIND, version: 1, todos } }
    }
  }
}
