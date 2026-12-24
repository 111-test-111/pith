// local patch (pi-app): keep control labels at regular weight in every state.
// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
"use client";

import {
  AnimatePresence,
  type HTMLMotionProps,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  forwardRef,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useRef,
  useState,
} from "react";
import { EASE_OUT, SPRING_PRESS } from "@/lib/ease";
import { cn } from "@/lib/utils";

export type ButtonVariant = "action" | "primary" | "send" | "secondary" | "ghost" | "outline" | "destructive";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends Omit<
  HTMLMotionProps<"button">,
  "children"
> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Spawn a Material-style ripple from the press point. Off by default. */
  ripple?: boolean;
  children?: ReactNode;
}

export interface ButtonLinkProps extends Omit<
  HTMLMotionProps<"a">,
  "children"
> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children?: ReactNode;
}

type Ripple = { id: number; x: number; y: number; size: number };

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  // local patch (pi-app): keep implicit toolbar actions quiet; only explicit
  // confirmations and the composer get a solid fill.
  action: "bg-transparent text-action-text hover:bg-interactive-hover active:bg-interactive-active",
  primary: "bg-button-primary text-on-button hover:bg-button-hover disabled:opacity-40",
  send: "bg-action-fill text-on-action hover:bg-action-hover disabled:opacity-40",
  secondary: "bg-transparent text-foreground hover:bg-interactive-hover active:bg-interactive-active",
  ghost: "bg-transparent text-muted-foreground hover:bg-interactive-hover active:bg-interactive-active hover:text-foreground",
  outline: "inset-ring-(length:--app-frame-width) inset-ring-border-l3 bg-transparent text-foreground hover:bg-interactive-hover active:bg-interactive-active",
  destructive: "bg-transparent text-destructive hover:bg-interactive-danger hover:text-destructive",
};

// local patch (pi-app): controls share the semantic squircle scale; full-round
// is reserved for actual circles, including the ripple below.
const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-control",
  md: "h-10 px-5 text-sm gap-2 rounded-control",
  lg: "h-12 px-6 text-base gap-2 rounded-control",
  icon: "h-8 w-8 rounded-icon",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "action",
      size = "md",
      ripple = false,
      className,
      children,
      onPointerDown,
      ...rest
    },
    ref,
  ) {
    const reduce = useReducedMotion();
    const [ripples, setRipples] = useState<Ripple[]>([]);
    const nextId = useRef(0);

    const handlePointerDown = useCallback(
      (event: PointerEvent<HTMLButtonElement>) => {
        if (ripple && !reduce) {
          const rect = event.currentTarget.getBoundingClientRect();
          const size = Math.max(rect.width, rect.height) * 2;
          const id = nextId.current++;
          setRipples((prev) => [
            ...prev,
            {
              id,
              x: event.clientX - rect.left,
              y: event.clientY - rect.top,
              size,
            },
          ]);
        }
        onPointerDown?.(event);
      },
      [ripple, reduce, onPointerDown],
    );

    return (
      <motion.button
        ref={ref}
        type="button"
        // local patch (pi-app): no press or hover scale. A control must not
        // change size under the pointer — a full-width menu row grew 2% on
        // hover and bulged past its own panel, and every button dipped inward
        // while pressed. Focus rings, hover colours and the ripple stay.
        transition={SPRING_PRESS}
        onPointerDown={handlePointerDown}
        className={cn(
          "inline-flex items-center justify-center font-normal select-none",
          "transition-colors",
          // local patch (pi-app): keyboard rings follow the same native corners.
          "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "disabled:pointer-events-none disabled:opacity-50",
          ripple && "relative overflow-hidden",
          VARIANT_CLASS[variant],
          SIZE_CLASS[size],
          className,
        )}
        {...rest}
      >
        {ripple && !reduce ? (
          // local patch (pi-app): inherit the corner shape as well as its radius.
          <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-inherit">
            <AnimatePresence>
              {ripples.map((r) => (
                <motion.span
                  key={r.id}
                  className="absolute rounded-full bg-current"
                  style={{
                    left: r.x,
                    top: r.y,
                    width: r.size,
                    height: r.size,
                    x: "-50%",
                    y: "-50%",
                  }}
                  initial={{ scale: 0.05, opacity: 0.3 }}
                  animate={{ scale: 1, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.6, ease: EASE_OUT }}
                  onAnimationComplete={() =>
                    setRipples((prev) => prev.filter((x) => x.id !== r.id))
                  }
                />
              ))}
            </AnimatePresence>
          </span>
        ) : null}
        {children}
      </motion.button>
    );
  },
);

export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(
  function ButtonLink(
    {
      variant = "action",
      size = "md",
      className,
      children,
      ...rest
    },
    ref,
  ) {
    return (
      <motion.a
        ref={ref}
        // local patch (pi-app): no press or hover scale — see `Button` above.
        transition={SPRING_PRESS}
        className={cn(
          "inline-flex items-center justify-center font-normal select-none",
          "transition-colors",
          // local patch (pi-app): links share the button's keyboard focus geometry.
          "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          VARIANT_CLASS[variant],
          SIZE_CLASS[size],
          className,
        )}
        {...rest}
      >
        {children}
      </motion.a>
    );
  },
);
