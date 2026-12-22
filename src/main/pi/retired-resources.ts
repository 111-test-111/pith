import type { AgentSession, InlineExtension, ResourceLoader } from '@earendil-works/pi-coding-agent'

// An older app installation could add a bridge to the shared Pi skill.
// Leave upstream and user-authored skills, including unmodified TypeSafe, alone.
export function filterRetiredSkills(base: ReturnType<ResourceLoader['getSkills']>) {
  return { ...base, skills: base.skills.filter(skill =>
    skill.name !== 'typesafe-ai' || !skill.description.includes('jev_decide')
  ) }
}

const RETIRED = new Set(['pith_jev_workflow_step', 'pith_jev_access', 'pith_search_access', 'pith_finish_action'])

/** Strip obsolete steering on SDK request copies, including both halves of
 * split-turn compaction. Never remove entries from the durable branch. */
export function retiredMessageFilter(): InlineExtension {
  const keep = (m: AgentSession['agent']['state']['messages'][number]) => m.role !== 'custom' || !RETIRED.has(m.customType)
  return { name: 'pi-app-retired-messages', hidden: true, factory(pi) {
    pi.on('context', event => {
      if (event.messages.some(m => !keep(m))) return { messages: event.messages.filter(keep) }
    })
    pi.on('session_before_tree', ({ preparation }) => {
      // The SDK summarizer retains this exact temporary array by reference.
      const entries = preparation.entriesToSummarize
      for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i]
        if (entry.type === 'custom_message' && RETIRED.has(entry.customType)) entries.splice(i, 1)
      }
    })
    pi.on('session_before_compact', ({ preparation }) => {
      preparation.messagesToSummarize = preparation.messagesToSummarize.filter(keep)
      preparation.turnPrefixMessages = preparation.turnPrefixMessages.filter(keep)
    })
  } }
}
