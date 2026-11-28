import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { PiMark } from '@/lib/icons'
import type { SessionSummaryDTO } from '../../../../shared/types'

const SubagentHues = createContext<ReadonlyMap<string, number>>(new Map())
// The golden angle spreads the first few siblings around the hue wheel and
// keeps larger rosters from cycling through a fixed palette.
const HUE_STEP = 137.508

export function SubagentAvatarProvider({ sessions, children }: {
  sessions: readonly SessionSummaryDTO[]
  children: ReactNode
}) {
  const hues = useMemo(() => {
    const byPath = new Map<string, number>()
    for (const { subagents } of sessions) {
      if (!subagents?.length) continue
      // Paths stay fixed when status changes or a child is reused.
      const paths = subagents.map(({ path }) => path).sort()
      paths.forEach((path, index) => byPath.set(path, (248 + index * HUE_STEP) % 360))
    }
    return byPath
  }, [sessions])
  return <SubagentHues.Provider value={hues}>{children}</SubagentHues.Provider>
}

export function SubagentAvatar({ path, className }: { path: string; className?: string }) {
  const hue = useContext(SubagentHues).get(path)
  const color = hue === undefined ? undefined : `light-dark(oklch(0.52 0.16 ${hue}), oklch(0.78 0.14 ${hue}))`
  return <PiMark aria-hidden="true" className={className} style={{ color }} />
}
