// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { EASE_OUT, SPRING_PRESS } from "@/lib/ease";
import { cn } from "@/lib/utils";

// local patch (pi-app): animate shared UI artwork through the SVG adapter.
import { AnimatedIcon } from "@/lib/animated-icons";
import { iconFamily } from "@/lib/icons";
import { UI_ICON_STROKE } from "@/lib/icon-metrics";

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  indeterminate?: boolean;
  label?: string;
  className?: string;
  id?: string;
  "aria-label"?: string;
  /** Associates an external message (e.g. a form error) with the control. */
  "aria-describedby"?: string;
  // local patch (pi-app): `square` is the standalone on/off control with a
  // stronger check. Grouped choices use the standard check.
  mark?: "check" | "square";
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled,
  indeterminate,
  label,
  className,
  id: idProp,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  mark = "check",
}: CheckboxProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const reduce = useReducedMotion();
  const showMark = checked || indeterminate;
  const emphasizedCheck = mark === "square" && !indeterminate;
  // Filled Remix artwork gains weight through size instead of stroke width.
  const markSize = emphasizedCheck && iconFamily === "remix" ? 10 : 9;

  return (
    <label
      htmlFor={id}
      className={cn(
        "inline-flex items-center gap-3",
        disabled ? "cursor-not-allowed" : "cursor-pointer",
        className,
      )}
    >
      <motion.button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? "mixed" : checked}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        onClick={() => !disabled && onCheckedChange(!checked)}
        // local patch (pi-app): no press scale — a control must not dip inward
        // while pressed (see `button/base`).
        transition={SPRING_PRESS}
        data-state={
          checked ? "checked" : indeterminate ? "indeterminate" : "unchecked"
        }
        className={cn(
          // local patch (pi-app): the text-sized frame takes the control
          // radius. `corner-round` keeps the frame circular.
          "inline-flex size-3.5 shrink-0 items-center justify-center rounded-control corner-round border outline-none transition-colors duration-200",
          "focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "disabled:cursor-not-allowed disabled:opacity-50",
          // local patch (pi-app): selection keeps a visible frame at rest;
          // hover changes its fill without changing the border colour.
          showMark
            ? "border-button-primary bg-button-primary text-on-button hover:bg-button-hover"
            : "border-border-l4 bg-surface-layer-1 hover:bg-interactive-hover",
        )}
      >
        <AnimatePresence initial={false}>
          {showMark && (
            <AnimatedIcon
              icon={indeterminate ? "minus" : "check"}
              key={indeterminate ? "indeterminate" : "checked"}
              data-checkbox-mark
              width={markSize}
              height={markSize}
              strokeWidth={emphasizedCheck ? 2 : UI_ICON_STROKE}
              initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={
                reduce
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.5, filter: "blur(4px)" }
              }
              transition={
                reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }
              }
              draw={{
                initial: reduce ? { pathLength: 1 } : { pathLength: 0 },
                animate: { pathLength: 1 },
                transition: reduce
                  ? { duration: 0 }
                  : { duration: indeterminate ? 0.2 : 0.3, ease: EASE_OUT, delay: 0.04 },
              }}
              aria-hidden
            >
              <title>{indeterminate ? "Partially selected" : "Selected"}</title>
            </AnimatedIcon>
          )}
        </AnimatePresence>
      </motion.button>
      {label ? (
        <span className={cn("select-none text-sm text-foreground", disabled && "opacity-60")}>
          {label}
        </span>
      ) : null}
    </label>
  );
}
