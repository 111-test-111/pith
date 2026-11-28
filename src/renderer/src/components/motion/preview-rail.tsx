// local patch (pi-app): shared scalable typography for UI line metrics.
// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
// local patch (pi-app): a transcript variant inspired by https://ruixen.com/docs/components/chapter-scrubber.
"use client";

import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { DURATION, EASE_OUT, SPRING_GLIDE, SPRING_LAYOUT } from "@/lib/ease";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { useHoverGesture } from "@/lib/hooks/use-hover-gesture";
import { useTapGesture } from "@/lib/hooks/use-tap-gesture";
import { useReduceMotion, useSystemReducedMotion } from "@/lib/reduce-motion";
import { isHoveringPointer } from "@/lib/touch";
import { cn } from "@/lib/utils";

export interface PreviewRailItem {
  id: string;
  label: string;
  ariaLabel?: string;
  description?: ReactNode;
  href?: string;
  target?: "_blank" | "_self" | "_parent" | "_top";
  rel?: string;
}

export interface PreviewRailProps {
  items: PreviewRailItem[];
  label?: string;
  orientation?: "vertical" | "horizontal";
  appearance?: "scrubber";
  activeId?: string;
  defaultActiveId?: string;
  onActiveChange?: (id: string) => void;
  onItemSelect?: (item: PreviewRailItem) => void;
  renderPreview?: (item: PreviewRailItem) => ReactNode;
  showPreview?: boolean;
  previewSide?: "before" | "after";
  highlightActive?: boolean;
  itemSize?: number;
  children?: ReactNode;
  className?: string;
  railClassName?: string;
  previewContainerClassName?: string;
  previewClassName?: string;
}

function DefaultPreview({ item, scrubber }: { item: PreviewRailItem; scrubber?: boolean }) {
  return (
    <div
      data-slot="preview-rail-card"
      className={cn(
        "border border-border",
        scrubber ? "rounded-card bg-popover px-3.5 py-3 text-popover-foreground shadow-overlay" : "rounded-2xl bg-card p-4 shadow-sm",
      )}
    >
      <p
        data-slot="preview-rail-title"
        className={scrubber ? "truncate text-sm font-semibold leading-ui-tight" : "font-medium text-card-foreground"}
      >
        {item.label}
      </p>
      {item.description ? (
        <div
          data-slot="preview-rail-description"
          className={cn("mt-1 text-sm leading-ui-loose text-muted-foreground", scrubber && "line-clamp-3")}
        >
          {item.description}
        </div>
      ) : null}
    </div>
  );
}

const SCRUBBER_STRENGTH = { stiffness: 260, damping: 30, mass: 0.6 };

function ScrubberPreview({ position, rowsHeight, reduce, className, children }: {
  position: MotionValue<number>;
  rowsHeight: number;
  reduce: boolean;
  className?: string;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const height = useMotionValue(0);

  // The scrolling rail and the preview share the same vertical bounds. When
  // the ticks fit, both are centered in those bounds.
  const top = useTransform(() => {
    const offset = position.get() - height.get() / 2;
    return `clamp(0px, calc(max(0px, (100% - ${rowsHeight}px) / 2) + ${offset}px), calc(100% - ${height.get()}px))`;
  });
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const measure = () => height.set(card.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [height]);

  return (
    <motion.div
      ref={cardRef}
      style={{ top }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : DURATION.fast, ease: EASE_OUT }}
      className={cn("absolute w-64 max-w-full", className)}
    >
      {children}
    </motion.div>
  );
}

function revealRailItem(rail: HTMLElement, index: number, itemSize: number) {
  const start = index * itemSize;
  if (start < rail.scrollTop) rail.scrollTop = start;
  else if (start + itemSize > rail.scrollTop + rail.clientHeight) {
    rail.scrollTop = start + itemSize - rail.clientHeight;
  }
}

export function PreviewRail({
  items,
  label = "Section navigation",
  orientation = "vertical",
  appearance,
  activeId,
  defaultActiveId,
  onActiveChange,
  onItemSelect,
  renderPreview,
  showPreview = true,
  previewSide = "after",
  highlightActive = false,
  itemSize = 24,
  children,
  className,
  railClassName,
  previewContainerClassName,
  previewClassName,
}: PreviewRailProps) {
  const uid = useId();
  const appReduce = useReduceMotion();
  const systemReduce = useSystemReducedMotion();
  const reduce = appReduce || systemReduce;
  const rootRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const hoverY = useRef<number | null>(null);
  const rawPointer = useMotionValue(0);
  const rawStrength = useMotionValue(0);
  const springPointer = useSpring(rawPointer, SPRING_GLIDE);
  const springStrength = useSpring(rawStrength, SCRUBBER_STRENGTH);
  const pointer = reduce ? rawPointer : springPointer;
  const strength = reduce ? rawStrength : springStrength;
  const railScroll = useMotionValue(0);
  const previewCenter = useTransform(() => (pointer.get() + 0.5) * itemSize - railScroll.get());
  const [internalActiveId, setInternalActiveId] = useState(
    defaultActiveId ?? items[0]?.id ?? "",
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // A finger cannot hover, so a tap lights the tick instead. Kept apart from
  // the hovered one: they end in different ways, and a stray mouse move must
  // not clear a tick the keyboard or a tap chose.
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // A click carries no pointerType, so the pointerdown before it is what says
  // whether the activation was a tap. Keyboard activation has none at all.
  const tap = useTapGesture<boolean>();
  const hover = useHoverGesture();
  const isHorizontal = orientation === "horizontal";
  const scrubber = appearance === "scrubber" && !isHorizontal;

  const clearPinned = useCallback(() => setPinnedId(null), []);

  // The next tap outside the rail stands in for the pointer leaving it. The
  // card is a preview, so that tap passes through to whatever it landed on.
  useDismiss(pinnedId !== null, clearPinned, scrubber ? railRef : rootRef);

  const requestedActiveId = activeId ?? internalActiveId;
  const selectedIndex = Math.max(0, items.findIndex((item) => item.id === requestedActiveId));
  const selectedId = items[selectedIndex]?.id ?? "";
  const tabbableId = scrubber && items.some((item) => item.id === focusedId) ? focusedId : selectedId;
  const displayedId = hoveredId ?? pinnedId ?? focusedId ?? "";
  const highlightedId = displayedId || (highlightActive ? selectedId : "");
  const displayedIndex = items.findIndex((item) => item.id === (scrubber ? displayedId : highlightedId));
  const previewItem = scrubber ? items[displayedIndex] : undefined;
  const rowTemplate = items.length
    ? `repeat(${items.length}, ${itemSize}px)`
    : undefined;

  useLayoutEffect(() => {
    if (!scrubber) return;
    if (!items.length) {
      hoverY.current = null;
      setHoveredId(null);
      setFocusedId(null);
      setPinnedId(null);
    }
    if (displayedIndex >= 0 && hoverY.current === null) {
      if (!rawStrength.get()) springPointer.jump(displayedIndex);
      rawPointer.set(displayedIndex);
    }
    rawStrength.set(displayedIndex >= 0 ? 1 : 0);
  }, [displayedIndex, hoveredId, items.length, scrubber, rawPointer, rawStrength, springPointer]);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (scrubber && rail && items.length && !rail.matches(":hover, :focus-within")) {
      revealRailItem(rail, selectedIndex, itemSize);
    }
  }, [scrubber, itemSize, items.length, selectedIndex]);

  const updateScrubberHover = (rail: HTMLElement, clientY: number) => {
    const row = (clientY - rail.getBoundingClientRect().top + rail.scrollTop) / itemSize;
    const item = items[Math.floor(row)];
    if (!item) return;
    if (!rawStrength.get()) springPointer.jump(row - 0.5);
    rawPointer.set(row - 0.5);
    setHoveredId(item.id);
  };

  const handleScrubberKey = (event: KeyboardEvent<HTMLElement>) => {
    const rail = event.currentTarget;
    const index = [...rail.children].indexOf(event.target as Element);
    if (index < 0) return;
    const last = items.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight": next = Math.min(last, index + 1); break;
      case "ArrowUp":
      case "ArrowLeft": next = Math.max(0, index - 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    hoverY.current = null;
    setHoveredId(null);
    setPinnedId(null);
    setFocusedId(items[next].id);
    const target = rail.children[next] as HTMLElement | undefined;
    target?.focus({ preventScroll: true });
    revealRailItem(rail, next, itemSize);
    railScroll.set(rail.scrollTop);
  };

  const selectItem = (id: string) => {
    if (activeId === undefined) setInternalActiveId(id);
    onActiveChange?.(id);
  };

  return (
    <motion.div
      layoutRoot
      ref={rootRef}
      onBlur={(event) => {
        // Both tick sources leave with the focus: a tap does not always land
        // focus, but when it does, tabbing away must not strand the card.
        const scope = scrubber ? railRef.current : event.currentTarget;
        if (!scope?.contains(event.relatedTarget)) {
          setFocusedId(null);
          setPinnedId(null);
        }
      }}
      className={cn(
        "isolate relative flex w-full overflow-visible",
        isHorizontal
          ? "min-h-64 flex-col items-center justify-center"
          : "min-h-80",
        className,
      )}
    >
      <motion.nav
        ref={railRef}
        data-slot="preview-rail-nav"
        data-appearance={scrubber ? "scrubber" : undefined}
        aria-label={label}
        onPointerMove={scrubber ? (event) => {
          if (!isHoveringPointer(event)) return;
          hoverY.current = event.clientY;
          updateScrubberHover(event.currentTarget, event.clientY);
        } : undefined}
        onPointerLeave={(event) => {
          // A touch pointer leaves on lift, which would clear the tick the tap
          // just chose — that one is cleared by the outside tap instead.
          if (hover.leave(event)) {
            hoverY.current = null;
            setHoveredId(null);
          }
        }}
        onScroll={scrubber ? (event) => {
          const rail = event.currentTarget;
          railScroll.set(rail.scrollTop);
          if (hoverY.current !== null) updateScrubberHover(rail, hoverY.current);
        } : undefined}
        onKeyDown={scrubber ? handleScrubberKey : undefined}
        style={
          isHorizontal
            ? { gridTemplateColumns: rowTemplate }
            : {
                gridTemplateRows: rowTemplate,
                ...(scrubber && { "--scrubber-pointer": pointer, "--scrubber-strength": strength }),
              }
        }
        className={cn(
          "relative z-10 grid shrink-0",
          isHorizontal
            ? "h-12 w-fit max-w-full self-center justify-center"
            : scrubber ? "w-12 content-start overflow-y-auto overscroll-contain" : "w-12 content-center",
          railClassName,
        )}
      >
        {items.map((item, index) => {
          const selected = item.id === selectedId;
          const highlighted = item.id === highlightedId;
          const distance =
            displayedIndex < 0 ? Number.POSITIVE_INFINITY : Math.abs(index - displayedIndex);
          const scale = highlighted
            ? 1
            : distance === 1
              ? 0.68
              : distance === 2
                ? 0.44
                : 0.25;

          const itemContent = scrubber ? (
            <span data-slot="preview-rail-tick" aria-hidden="true" className="block h-0.5 rounded-capsule bg-current" />
          ) : (
            <>
              <motion.span
                data-slot="preview-rail-tick"
                aria-hidden="true"
                animate={isHorizontal ? { scaleY: scale } : { scaleX: scale }}
                transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                className={cn(
                  "block bg-current",
                  isHorizontal
                    ? "h-12 w-0.5 origin-bottom"
                    : "h-0.5 w-12 origin-left",
                  highlighted ? "text-foreground" : undefined,
                )}
              />
            </>
          );

          const sharedClassName = cn(
            "relative flex text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            isHorizontal
              ? "h-12 w-6 items-end justify-center"
              : "h-6 w-12 items-center",
            scrubber && "w-full rounded-control text-foreground focus-visible:ring-inset focus-visible:ring-offset-0",
          );
          const sharedStyle = scrubber
            ? { height: itemSize, "--scrubber-index": index } as CSSProperties
            : isHorizontal ? { width: itemSize } : { height: itemSize };
          const tabIndex = scrubber ? (tabbableId === item.id ? 0 : -1) : undefined;
          const handlePointerEnter = (event: PointerEvent<HTMLElement>) => {
            if (hover.enter(event)) setHoveredId(item.id);
          };
          const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
            tap.start(event, pinnedId === item.id);
            setFocusedId(null);
          };
          // A gesture the platform takes away sends no click, and a key press
          // starts an activation that never had a pointer behind it: either
          // one leaves a record the next click would read as a tap of its own.
          const dropGesture = () => tap.drop();
          const handleFocus = (currentTarget: HTMLElement) => {
            if (currentTarget.matches(":focus-visible")) {
              if (scrubber) {
                hoverY.current = null;
                setHoveredId(null);
                setPinnedId(null);
              }
              setFocusedId(item.id);
            }
          };
          const handleSelect = (event: MouseEvent<HTMLElement>) => {
            const gesture = tap.take();
            const tapped =
              gesture !== null && gesture.pointerType !== "mouse";

            if (tapped) {
              // A link would otherwise show its preview and leave the page in
              // the same tap, so the card is never read: the first tap lights
              // the tick, the second follows the link.
              if (item.href && !gesture.state) {
                event.preventDefault();
                setPinnedId(item.id);
                return;
              }
              setPinnedId(item.id);
            }

            selectItem(item.id);
            onItemSelect?.(item);
          };

          return item.href ? (
            <a
              key={item.id}
              data-slot="preview-rail-item"
              href={item.href}
              target={item.target}
              rel={
                item.rel ??
                (item.target === "_blank" ? "noreferrer noopener" : undefined)
              }
              aria-label={item.ariaLabel ?? item.label}
              aria-current={selected ? "page" : undefined}
              tabIndex={tabIndex}
              onPointerEnter={scrubber ? undefined : handlePointerEnter}
              onPointerDown={handlePointerDown}
              onPointerCancel={dropGesture}
              onKeyDown={dropGesture}
              onFocus={(event) => handleFocus(event.currentTarget)}
              onClick={handleSelect}
              style={sharedStyle}
              className={sharedClassName}
            >
              {itemContent}
            </a>
          ) : (
            <button
              key={item.id}
              data-slot="preview-rail-item"
              type="button"
              aria-label={item.ariaLabel ?? item.label}
              aria-current={selected ? "location" : undefined}
              tabIndex={tabIndex}
              onPointerEnter={scrubber ? undefined : handlePointerEnter}
              onPointerDown={handlePointerDown}
              onPointerCancel={dropGesture}
              onKeyDown={dropGesture}
              onFocus={(event) => handleFocus(event.currentTarget)}
              onClick={handleSelect}
              style={sharedStyle}
              className={sharedClassName}
            >
              {itemContent}
            </button>
          );
        })}
      </motion.nav>

      {showPreview && scrubber ? (
        <div
          aria-hidden="true"
          data-slot="preview-rail-overlay"
          className={cn("pointer-events-none absolute inset-y-0 right-4 left-16 z-50", previewContainerClassName)}
        >
          <AnimatePresence initial={false}>
            {previewItem ? (
              <ScrubberPreview position={previewCenter} rowsHeight={items.length * itemSize} reduce={reduce} className={previewClassName}>
                {renderPreview ? renderPreview(previewItem) : <DefaultPreview item={previewItem} scrubber />}
              </ScrubberPreview>
            ) : null}
          </AnimatePresence>
        </div>
      ) : showPreview ? (
        <div
          aria-hidden="true"
          style={
            isHorizontal
              ? { gridTemplateColumns: rowTemplate }
              : { gridTemplateRows: rowTemplate }
          }
          className={cn(
            "pointer-events-none absolute z-50 grid",
            isHorizontal
              ? "top-1/2 left-1/2 h-5 w-fit max-w-full -translate-x-1/2 -translate-y-1/2 justify-center"
              : previewSide === "before"
                ? "inset-y-0 right-16 left-4 content-center"
                : "inset-y-0 right-4 left-16 content-center",
            previewContainerClassName,
          )}
        >
          {items.map((item) => (
            <div
              key={item.id}
              style={
                isHorizontal ? { width: itemSize } : { height: itemSize }
              }
              className={cn(
                "relative flex items-center",
                isHorizontal ? "justify-center" : undefined,
              )}
            >
              {item.id === displayedId ? (
                <div
                  className={cn(
                    isHorizontal
                      ? "absolute bottom-12 left-1/2 w-72 -translate-x-1/2"
                      : cn(
                          "w-full max-w-sm",
                          previewSide === "before" && "ml-auto",
                        ),
                    previewClassName,
                  )}
                >
                  <motion.div
                    layoutId={`preview-rail-card-${uid}`}
                    transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={item.id}
                        initial={
                          reduce
                            ? { opacity: 0 }
                            : { opacity: 0, y: 4, filter: "blur(6px)" }
                        }
                        animate={
                          reduce
                            ? { opacity: 1 }
                            : { opacity: 1, y: 0, filter: "blur(0px)" }
                        }
                        exit={
                          reduce
                            ? { opacity: 0 }
                            : {
                                opacity: 0,
                                y: -2,
                                filter: "blur(4px)",
                                transition: {
                                  duration: 0.12,
                                  ease: EASE_OUT,
                                },
                              }
                        }
                        transition={{
                          duration: reduce ? 0 : 0.18,
                          ease: EASE_OUT,
                        }}
                      >
                        {renderPreview ? (
                          renderPreview(item)
                        ) : (
                          <DefaultPreview item={item} />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </motion.div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {children ? (
        <div className="min-h-0 min-w-0 flex-1">{children}</div>
      ) : null}
    </motion.div>
  );
}
