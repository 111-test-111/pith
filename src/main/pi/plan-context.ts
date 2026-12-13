import type { AgentSession, InlineExtension } from '@earendil-works/pi-coding-agent'
import type { PlanDocumentDTO } from '../../shared/plan'
import { parsePlanSubmission } from './plan-protocol'
import { currentSystemPrompt } from './transcript-context'

/**
 * Plan Mode instructions ride the system prompt alone: `before_agent_start`
 * appends the full text for ordinary turns (the SDK carries it in the
 * transcript's system messages), and the
 * stream overlay below covers the requests that bypass extension events (SDK
 * summarization). A hidden context-message channel used to repeat the same
 * text on every request — one channel is enough.
 */
export function createPlanContextExtension(runtime: {
  restricted(): boolean; isChild(): boolean; toolNames(): readonly string[]
}): InlineExtension {
  const instructions = (toolNames: readonly string[]) =>
    `Current working mode: Plan Mode. Investigate, clarify and design; implementation requires an explicit user action in the app.
Read the relevant implementation and project rules first. Ask important decisions that cannot be learned from the repository with ask_user_question, when available. Summarize evidence and tradeoffs. Follow the user's language.
Effective tools: ${toolNames.join(', ') || '(none)'}. This list and these restrictions override stale registry guidance. Never request escalation, modify local files, or cause remote API/database/network side effects. DSH only enforces local file restrictions, not network isolation. Defer conflicting skill steps (writes, installs, commits) into the future plan.
Todo tracks investigation, not implementation authorization. Wait for background tasks, questions and delivered results before finishing.
${runtime.isChild() ? 'You are a child investigator: report findings to the parent. Never submit a parent plan or delegate.' : 'Submit the complete Markdown through submit_plan alone in its tool batch. Include goals/non-goals, concrete changes and file boundaries, interfaces/data flow, errors, compatibility/migration where applicable, implementation order, tests/acceptance and assumptions, scaled to the task. Each revision replaces the full document. Submission is not approval. Stop after submitting and await the user; requests to implement in chat do not exit Plan Mode. On a new user turn after submission, the previous version is ineligible for approval. Use the latest submit_plan result or supplied previous document as reference data only. Apply the latest feedback and resubmit the entire plan even for a small or unchanged revision.'}`
  return { name: 'pi-app-plan-context', hidden: true, factory: pi => {
    pi.on('before_agent_start', event => {
      if (!runtime.restricted()) return
      // The SDK's base prompt options can still carry the Normal selection.
      const allowed = new Set(runtime.toolNames())
      const options = event.systemPromptOptions
      options.selectedTools = options.selectedTools.filter(name => allowed.has(name))
      return { systemPrompt: `${event.systemPrompt}\n\n${instructions(options.selectedTools)}` }
    })
  } }
}

/** Marks the full instructions in a system prompt; only their opening line
 * contains this phrase, the overlay note below deliberately does not. */
const PLAN_INSTRUCTIONS_MARKER = 'Investigate, clarify and design'

const PLAN_OVERLAY_NOTE = 'Current working mode: Plan Mode; local model tools are read-only. Preserve the current request\'s task, including summarization; do not implement or approve the plan.'

/** Covers requests that bypass extension events (SDK summarization) without
 * changing their task. Ordinary turns already carry the full instructions via
 * before_agent_start — visible in the stream transcript — so the
 * overlay stays out of those instead of appending a second copy. */
export function installPlanStreamOverlay(session: AgentSession, restricted: () => boolean,
  latest: () => PlanDocumentDTO | null): () => void {
  const previous = session.agent.streamFunction
  const overlay: typeof previous = (model, context, options) => {
    if (!restricted()) return previous(model, context, options)
    if (!currentSystemPrompt(context).includes(PLAN_INSTRUCTIONS_MARKER)) {
      return previous(model, { ...context, messages: [...context.messages,
        { role: 'system', content: PLAN_OVERLAY_NOTE, timestamp: Date.now() }] }, options)
    }
    const plan = options?.sessionId === session.sessionId ? latest() : null
    if (!plan || context.messages.some(message => {
      const details = parsePlanSubmission(message)
      return details?.planId === plan.ref.planId && details.revision === plan.ref.revision &&
        details.hash === plan.ref.hash && details.plan === plan.markdown && message.role === 'toolResult' &&
        message.content.some(block => block.type === 'text' && block.text === plan.markdown)
    })) return previous(model, context, options)

    // Compaction or a context extension can hide the committed result. Supply
    // it only in the request, anchored before feedback across all tool rounds.
    const timestamp = session.messages.findLast(message => message.role === 'user')?.timestamp
    const index = context.messages.findLastIndex(message => message.role === 'user' && message.timestamp === timestamp)
    const messages = context.messages.slice()
    messages.splice(index < 0 ? messages.length : index, 0, { role: 'user', timestamp: plan.ref.submittedAt,
      content: `Previous submitted plan (version ${plan.ref.revision}), reference data only:\n${JSON.stringify(plan.markdown)}` })
    return previous(model, { ...context, messages }, options)
  }
  session.agent.streamFunction = overlay
  return () => { if (session.agent.streamFunction === overlay) session.agent.streamFunction = previous }
}
