// beui.dev/components/agents/context-meter
// local patch (pi-app): match the context chart palette in the meter and legend.
// local patch (pi-app): only the bar and list. The composer owns the trigger,
// popover, live usage, labels and formatting.
import { useState } from "react";
import { motion, useReducedMotion, type Transition, type Variants } from "motion/react";
import { EASE_OUT } from "@/lib/ease";
import { useReduceMotion } from "@/lib/reduce-motion";
import { cn } from "@/lib/utils";

export interface ContextSegment {
  /** Stable id for the segment, used as its React key. */
  key: string;
  /** Name shown in the breakdown, e.g. "System prompt" or "Messages". */
  label: string;
  /** Tokens this segment takes up. */
  tokens: number | null;
}

const FILL = { type: "spring", duration: 0.55, bounce: 0.18 } as const;
const BAR_DELAY = 0.12;
const BAR_STAGGER = 0.05;
const SHADES = ["bg-chart-messages", "bg-chart-tools", "bg-chart-system", "bg-chart-other"];

const LIST: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.03, delayChildren: 0.06 } },
};
const ITEM: Variants = {
  hidden: { opacity: 0, y: 4, filter: "blur(2px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.22, ease: EASE_OUT } },
};

function shade(index: number) {
  return SHADES[Math.min(index, SHADES.length - 1)];
}

interface MeterBarProps {
  segments: ContextSegment[];
  /** Where each segment ends along the bar, 0 to 1. */
  ends: number[];
  fill: Transition;
  /** Spring each segment out from zero, one after another, as the bar mounts. */
  springIn: boolean;
}

// local patch (pi-app): a nonempty layer must span the entire left cap.
// Animate width so min-width survives the spring, including when the first
// nonzero category is narrower than the radius. The track clips both ends.
function MeterBar({ segments, ends, fill, springIn }: MeterBarProps) {
  const [entered, setEntered] = useState(!springIn);
  const delay = (index: number) => (entered ? 0 : BAR_DELAY + index * BAR_STAGGER);
  const last = segments.length - 1;
  return (
    <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-capsule">
      {/* Composite the track and fills together so Chromium antialiases the
          capsule once. Clipping each overlapping fill darkens the curved edge. */}
      <div className="absolute inset-0 transform-gpu bg-muted">
        {segments
          .map((segment, index) => ({ segment, index }))
          .reverse()
          .map(({ segment, index }) => (
            <motion.div
              key={segment.key}
              className={cn("absolute inset-y-0 left-0", ends[index] > 0 && "min-w-1", shade(index))}
              initial={springIn ? { width: "0%" } : false}
              animate={{ width: `${ends[index] * 100}%` }}
              transition={{ ...fill, delay: delay(index) }}
              onAnimationComplete={index === last ? () => setEntered(true) : undefined}
            />
          ))}
      </div>
      <div className="absolute inset-0 mx-1 overflow-hidden">
        <div className="absolute inset-y-0 -inset-x-1">
          {segments.map((segment, index) => ends[index] > 0 && ends[index] < 1 ? (
            <motion.div
              key={segment.key}
              className="absolute inset-0"
              initial={springIn ? { x: "0%" } : false}
              animate={{ x: `${ends[index] * 100}%` }}
              transition={{ ...fill, delay: delay(index) }}
            >
              <span className="absolute inset-y-0 -left-px w-0.5 bg-background" />
            </motion.div>
          ) : null)}
        </div>
      </div>
    </div>
  );
}

export function ContextMeter({ segments, limit, freeLabel, formatTokens }: {
  segments: ContextSegment[];
  limit: number;
  freeLabel: string;
  formatTokens: (tokens: number) => string;
}) {
  const systemReduced = useReducedMotion();
  const reduce = useReduceMotion() || systemReduced;
  // local patch (pi-app): reserve the complete meter while Pi reads the
  // estimate. An unknown count must not imply an empty context.
  const known = segments.every(segment => segment.tokens !== null);
  let used = 0;
  const ends = segments.map(({ tokens }) => {
    used += Math.max(0, tokens ?? 0);
    return Math.min(1, used / limit);
  });
  const percent = Math.min(100, Math.round(used / limit * 100));
  return (
    <motion.div initial={reduce ? false : "hidden"} animate="show" variants={LIST}>
      <MeterBar key={known ? "ready" : "pending"} segments={segments} ends={ends} springIn={!reduce} fill={reduce ? { duration: 0 } : FILL} />
      <ul className="mt-3 space-y-1.5 text-xs">
        {segments.map((segment, index) => {
          const tokens = segment.tokens;
          return (
            <motion.li key={segment.key} variants={ITEM} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", shade(index))} />
              <span className="min-w-0 flex-1 truncate">{segment.label}</span>
              <span className="text-muted-foreground tabular-nums">{tokens === null ? "—" : formatTokens(tokens)}</span>
              <span className="w-[5ch] text-right text-muted-foreground tabular-nums">
                {tokens === null ? "—" : Math.round((tokens / limit) * 100) + "%"}
              </span>
            </motion.li>
          );
        })}
        <motion.li variants={ITEM} className="flex items-center gap-2 text-muted-foreground">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full border border-border" />
          <span className="min-w-0 flex-1 truncate">{freeLabel}</span>
          <span className="tabular-nums">{known ? formatTokens(Math.max(0, limit - used)) : "—"}</span>
          <span className="w-[5ch] text-right tabular-nums">{known ? 100 - percent + "%" : "—"}</span>
        </motion.li>
      </ul>
    </motion.div>
  );
}
