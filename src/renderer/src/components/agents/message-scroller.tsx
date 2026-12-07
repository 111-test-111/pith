// local patch (pi-app): shared scalable typography for UI line metrics.
// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
"use client";
// beui.dev/components/agents/chat-app

import {
  type ComponentPropsWithRef,
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  PreviewRail,
  type PreviewRailItem,
} from "@/components/motion/preview-rail";
import { useReduceMotion, useSystemReducedMotion } from "@/lib/reduce-motion";
import { cn } from "@/lib/utils";

const PREVIEW_TITLE_LENGTH = 56;
const PREVIEW_DESCRIPTION_LENGTH = 88;

function scrollEnd(viewport: HTMLElement) {
  return viewport.scrollHeight - viewport.clientHeight;
}

function truncateMessageText(text: string, limit: number) {
  if (text.length <= limit) return text;
  const excerpt = text.slice(0, limit);
  const boundary = excerpt.lastIndexOf(" ");
  return `${excerpt.slice(0, boundary > limit * 0.65 ? boundary : limit).trim()}…`;
}

function getMessageText(message: HTMLElement) {
  const surface =
    message.querySelector<HTMLElement>('[data-slot="message-bubble-content"]') ??
    message.querySelector<HTMLElement>('[data-slot="message-content"]') ??
    message;
  return (surface.textContent ?? "").replace(/\s+/g, " ").trim();
}

function getMessagePreview(
  message: HTMLElement,
  assistantResponse?: HTMLElement,
) {
  const text = getMessageText(message);
  if (!text) {
    return { label: "Message", description: undefined };
  }

  if (text.length <= PREVIEW_TITLE_LENGTH) {
    const responseText = assistantResponse
      ? getMessageText(assistantResponse)
      : "";
    return {
      label: text,
      description: responseText
        ? truncateMessageText(responseText, PREVIEW_DESCRIPTION_LENGTH)
        : undefined,
    };
  }

  const titleExcerpt = text.slice(0, PREVIEW_TITLE_LENGTH);
  const titleBoundary = titleExcerpt.lastIndexOf(" ");
  const titleEnd =
    titleBoundary > PREVIEW_TITLE_LENGTH * 0.65
      ? titleBoundary
      : PREVIEW_TITLE_LENGTH;
  const label = `${text.slice(0, titleEnd).trim()}…`;
  const responseText = assistantResponse
    ? getMessageText(assistantResponse)
    : text.slice(titleEnd).trim();
  return {
    label,
    description: responseText
      ? truncateMessageText(responseText, PREVIEW_DESCRIPTION_LENGTH)
      : undefined,
  };
}

export interface MessageScrollerProps extends ComponentPropsWithRef<"div"> {
  /** Keep streamed output pinned while the reader remains near the end. */
  followOutput?: boolean;
  /** Distance from the end that still counts as following the output. */
  followThreshold?: number;
  /** Smoothly follow growing content. */
  smooth?: boolean;
  /** Reports when the reader leaves or returns to the live edge. */
  onFollowChange?: (following: boolean) => void;
  /** Accessible label for the scrollable transcript. */
  label?: string;
  /** Marks the transcript as waiting for more streamed content. */
  busy?: boolean;
  /** Adds a navigation rail. Local patch (pi-app): the scrubber uses the chat column's gutter. */
  navigation?: "rail" | "scrubber";
  /** Accessible label for the optional message navigation rail. */
  navigationLabel?: string;
  /**
   * Local extension (pi-app): drive the navigation rail from app data instead
   * of DOM text. Each item is located in the transcript by a
   * `[data-rail-id="<id>"]` attribute on the Message row it navigates to, so
   * the caller controls exactly what a tick is and what its hover preview
   * says (e.g. one tick per user turn, previewed from the message data).
   * Without it, the rail falls back to the stock per-row behavior.
   */
  railItems?: PreviewRailItem[];
  /** local patch (pi-app): an external action can reveal a specific user row. */
  revealItem?: Pick<PreviewRailItem, "id">;
  onRevealItemHandled?: () => void;
  /** local patch (pi-app): changing this resets the viewport to the live edge
   * synchronously before the newly selected transcript is painted. */
  initialScrollKey?: string | null;
  viewportClassName?: string;
  contentClassName?: string;
  railClassName?: string;
  viewportRef?: Ref<HTMLElement>;
  viewportProps?: Omit<
    ComponentPropsWithRef<"section">,
    "children" | "className" | "ref"
  >;
  contentProps?: Omit<
    ComponentPropsWithRef<"div">,
    "children" | "className" | "ref"
  >;
}

export function MessageScroller({
  followOutput = true,
  followThreshold = 56,
  smooth = true,
  onFollowChange,
  label = "Conversation",
  busy,
  navigation,
  navigationLabel = "Message navigation",
  railItems,
  revealItem,
  onRevealItemHandled,
  initialScrollKey,
  viewportClassName,
  contentClassName,
  railClassName,
  viewportRef: externalViewportRef,
  viewportProps,
  contentProps,
  className,
  children,
  ...props
}: MessageScrollerProps) {
  const appReduce = useReduceMotion();
  const systemReduce = useSystemReducedMotion();
  const reduce = appReduce || systemReduce;
  const scrubber = navigation === "scrubber";
  const railEnabled = !!navigation && (!railItems || railItems.length > 1);
  const viewportRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(followOutput);
  const programmaticScrollRef = useRef(false);
  // local patch (pi-app): a rail click owns the current tick through its scroll.
  const railSelectionRef = useRef<{ id: string; settledTop: number | null } | null>(null);
  // local patch (pi-app): native clamping scrolls can precede resize delivery.
  const scrollEndRef = useRef<number | undefined>(undefined);
  const scrollTimerRef = useRef<number | undefined>(undefined);
  const positionFrameRef = useRef<number | undefined>(undefined);
  const railFrameRef = useRef<number | undefined>(undefined);
  const railIdRef = useRef(new WeakMap<HTMLElement, string>());
  const railIdCounterRef = useRef(0);
  const railTargetsRef = useRef(new Map<string, HTMLElement>());
  const [internalRailItems, setRailItems] = useState<PreviewRailItem[]>([]);
  const [positionedScrollKey, setPositionedScrollKey] = useState(initialScrollKey);
  const [activeRailId, setActiveRailId] = useState("");
  const [railOverflowing, setRailOverflowing] = useState(false);
  const showRail = railEnabled && railOverflowing;
  const showScrubber = scrubber && showRail;
  const {
    onScroll: onViewportScroll,
    onScrollEnd: onViewportScrollEnd,
    onWheel: onViewportWheel,
    onTouchStart: onViewportTouchStart,
    onKeyDown: onViewportKeyDown,
    ...restViewportProps
  } = viewportProps ?? {};

  const setViewportRef = useCallback(
    (node: HTMLElement | null) => {
      viewportRef.current = node;
      scrollEndRef.current = node ? scrollEnd(node) : undefined;
      if (typeof externalViewportRef === "function") {
        externalViewportRef(node);
      } else if (externalViewportRef) {
        externalViewportRef.current = node;
      }
    },
    [externalViewportRef],
  );

  const setFollowing = useCallback(
    (next: boolean) => {
      if (followingRef.current === next) return;
      followingRef.current = next;
      onFollowChange?.(next);
    },
    [onFollowChange],
  );

  const updateActiveRailItem = useCallback(() => {
    if (!railEnabled) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const targets = [...railTargetsRef.current.entries()];
    const selection = railSelectionRef.current;
    if (selection && railTargetsRef.current.has(selection.id)) {
      const { settledTop } = selection;
      // Keep the clicked tick at the landing point too. At a clamped edge,
      // the viewport heuristic can favor another tick at that same position.
      if (settledTop === null || (
        Math.abs(viewport.scrollTop - settledTop) <= 1 &&
        (!followingRef.current || selection.id === targets.at(-1)?.[0])
      )) return;
    }
    railSelectionRef.current = null;
    if (targets.length === 0) return;

    const viewportRect = viewport.getBoundingClientRect();
    if (viewport.scrollTop <= followThreshold) {
      const firstId = targets[0]?.[0] ?? "";
      setActiveRailId((current) => (current === firstId ? current : firstId));
      return;
    }

    const distanceFromEnd =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    if (distanceFromEnd <= followThreshold) {
      const lastId = targets.at(-1)?.[0] ?? "";
      setActiveRailId((current) => (current === lastId ? current : lastId));
      return;
    }

    const viewportCenter = viewportRect.top + viewportRect.height / 2;
    let nearestId = targets[0]?.[0] ?? "";
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const [id, element] of targets) {
      const rect = element.getBoundingClientRect();
      const messageCenter = rect.top + rect.height / 2;
      const distance = Math.abs(messageCenter - viewportCenter);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestId = id;
      }
    }

    setActiveRailId((current) =>
      current === nearestId ? current : nearestId,
    );
  }, [followThreshold, railEnabled]);

  const updateRailOverflow = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    setRailOverflowing(
      railTargetsRef.current.size > 1 && viewport.scrollHeight > viewport.clientHeight + 1,
    );
  }, []);

  const syncRailItems = useCallback(() => {
    if (!railEnabled) return;
    const content = contentRef.current;
    const viewport = viewportRef.current;
    if (!content || !viewport) return;

    // local patch (pi-app): app-driven rail — items arrive as data, rows are
    // located by the caller's data-rail-id instead of derived from DOM text.
    if (railItems) {
      const targets = new Map<string, HTMLElement>();
      const nextItems: PreviewRailItem[] = [];
      // One pass over the rows: a per-item querySelector rescans the whole
      // transcript for every tick, which is quadratic on a long session and
      // runs on every message change.
      const located = new Map<string, HTMLElement>();
      for (const element of content.querySelectorAll<HTMLElement>(
        "[data-rail-id]",
      )) {
        const id = element.dataset.railId;
        // First match wins, like a single querySelector("[data-rail-id=...]")
        if (id && !located.has(id)) located.set(id, element);
      }
      for (const item of railItems) {
        const element = located.get(item.id);
        if (!element) continue;
        targets.set(item.id, element);
        nextItems.push(item);
      }

      railTargetsRef.current = targets;
      setRailItems((current) => {
        const unchanged =
          current.length === nextItems.length &&
          current.every(
            (item, index) =>
              item.id === nextItems[index]?.id &&
              item.label === nextItems[index]?.label &&
              item.description === nextItems[index]?.description &&
              item.ariaLabel === nextItems[index]?.ariaLabel,
          );
        return unchanged ? current : nextItems;
      });
      updateRailOverflow();
      return;
    }

    // Stock rail: message rows come from the DOM, so the query runs only on
    // this path (the app-driven branch above never needs it).
    const messages = Array.from(
      content.querySelectorAll<HTMLElement>('[data-slot="message"]'),
    );
    const targets = new Map<string, HTMLElement>();
    const nextItems = messages.map((message, index) => {
      let id = railIdRef.current.get(message);
      if (!id) {
        railIdCounterRef.current += 1;
        id = `message-rail-${railIdCounterRef.current}`;
        railIdRef.current.set(message, id);
      }
      targets.set(id, message);
      const sender = message.dataset.from ?? "conversation";
      const assistantResponse =
        sender === "user"
          ? messages
              .slice(index + 1)
              .find((candidate) => candidate.dataset.from === "assistant")
          : undefined;
      const preview = getMessagePreview(message, assistantResponse);

      return {
        id,
        label: preview.label,
        description: preview.description,
        ariaLabel: `Go to ${sender} message ${index + 1} of ${messages.length}`,
      };
    });

    railTargetsRef.current = targets;
    setRailItems((current) => {
      const unchanged =
        current.length === nextItems.length &&
        current.every(
          (item, index) =>
            item.id === nextItems[index]?.id &&
            item.label === nextItems[index]?.label &&
            item.description === nextItems[index]?.description &&
            item.ariaLabel === nextItems[index]?.ariaLabel,
        );
      return unchanged ? current : nextItems;
    });
    updateRailOverflow();
  }, [railEnabled, railItems, updateRailOverflow]);

  const scheduleRailSync = useCallback(() => {
    if (!railEnabled) return;
    if (railFrameRef.current) cancelAnimationFrame(railFrameRef.current);
    railFrameRef.current = requestAnimationFrame(() => {
      syncRailItems();
      updateActiveRailItem();
    });
  }, [railEnabled, syncRailItems, updateActiveRailItem]);

  const scrollToEnd = useCallback((behavior: ScrollBehavior) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    programmaticScrollRef.current = true;
    if (typeof viewport.scrollTo === "function") {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior });
    } else {
      viewport.scrollTop = viewport.scrollHeight;
    }
    // local patch (pi-app): release the programmatic flag from handleScroll once
    // the scroll settles at the bottom (or from leaveLiveEdge on a user
    // gesture). The old 0ms timeout could fire before the scroll event; a
    // growing stream then read as a user scroll, switched following off and
    // left the transcript short of the bottom. The timer below is only a
    // safety net for a programmatic scroll that produces no event at all.
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, behavior === "smooth" ? 400 : 250);
  }, []);

  const handleScroll = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const end = scrollEnd(viewport);
    const distance = end - viewport.scrollTop;
    const resized = scrollEndRef.current !== end;
    scrollEndRef.current = end;

    // local patch (pi-app): replacing a Mermaid preview with source can clamp
    // scrollTop while the old body is gone, before the replacement lays out.
    // The native scroll event can arrive before ResizeObserver, with a gap
    // below the reader. A moved live edge is layout, not a request to unfollow.
    // Real scroll gestures refresh this snapshot in leaveLiveEdge below.
    if (resized && followingRef.current) {
      if (distance > 1) scrollToEnd("auto");
      updateActiveRailItem();
      return;
    }

    // local patch (pi-app): while a programmatic scroll is settling, keep the
    // following state untouched instead of re-deriving it from the distance.
    // Streamed growth moves the bottom between the scroll and its scroll event,
    // so deriving it here misread every follow-up scroll as the user leaving
    // the live edge — following went off and follow-scrolling stopped for good.
    updateActiveRailItem();
    if (programmaticScrollRef.current || railSelectionRef.current) {
      if (distance <= 1) programmaticScrollRef.current = false;
      return;
    }

    setFollowing(distance <= followThreshold);
  }, [followThreshold, scrollToEnd, setFollowing, updateActiveRailItem]);

  const leaveLiveEdge = useCallback(() => {
    railSelectionRef.current = null;
    programmaticScrollRef.current = false;
    const viewport = viewportRef.current;
    scrollEndRef.current = viewport ? scrollEnd(viewport) : undefined;
  }, []);

  useLayoutEffect(() => {
    railSelectionRef.current = null;
    followingRef.current = followOutput;
    if (followOutput) scrollToEnd("auto");
    // local patch (pi-app): a newly selected transcript remains visibility-
    // hidden through one positioning frame. The second instant scroll catches
    // layout completed later in the commit without exposing any travel.
    if (positionFrameRef.current) cancelAnimationFrame(positionFrameRef.current);
    // local patch (pi-app): mark the key positioned synchronously instead of
    // only in the rAF below. The rAF still re-scrolls after late layout, but if
    // it gets cancelled (a rapid second key change / remount) the old code left
    // `positionedScrollKey` stale and the whole transcript stayed `invisible`.
    setPositionedScrollKey(initialScrollKey);
    positionFrameRef.current = requestAnimationFrame(() => {
      if (followOutput) scrollToEnd("auto");
    });
    return () => {
      if (positionFrameRef.current) cancelAnimationFrame(positionFrameRef.current);
    };
  }, [followOutput, initialScrollKey, scrollToEnd]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      // local patch (pi-app): app-driven rail targets are user rows and its
      // labels come from data, so streamed assistant resizes do not require a
      // full transcript query/measurement on every chunk.
      if (!railItems) scheduleRailSync();
      else if (scrubber && railEnabled) updateRailOverflow();
      const viewport = viewportRef.current;
      if (!viewport) return;
      const end = scrollEnd(viewport);
      scrollEndRef.current = end;
      // Follow layout changes instantly, and avoid re-arming the programmatic
      // scroll timer when nothing has moved the reader away from the end.
      if (followOutput && followingRef.current && end - viewport.scrollTop > 1) {
        scrollToEnd("auto");
      }
    });
    observer.observe(content);

    return () => observer.disconnect();
  }, [followOutput, scheduleRailSync, scrollToEnd, railItems, scrubber, railEnabled, updateRailOverflow]);

  // local patch (pi-app): the viewport's own size moves the live edge just
  // like content growth does — the composer below grows/shrinks with pasted
  // or removed attachments (and panels resize), cutting lines off at the
  // bottom without firing any scroll event. A reader at the live edge stays
  // pinned, instantly (ResizeObserver runs before paint); a reader who
  // scrolled away keeps their position untouched.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const end = scrollEnd(viewport);
      scrollEndRef.current = end;
      if (followOutput && followingRef.current && end - viewport.scrollTop > 1) {
        scrollToEnd("auto");
      }
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [followOutput, scrollToEnd]);

  useEffect(() => {
    if (!railEnabled) {
      railSelectionRef.current = null;
      railTargetsRef.current.clear();
      setRailItems((current) => current.length ? [] : current);
      setRailOverflowing(false);
      return;
    }

    const content = contentRef.current;
    const viewport = viewportRef.current;
    if (!content || !viewport) return;

    scheduleRailSync();
    // local patch (pi-app): when railItems are app-driven, streamed text and
    // assistant child mutations cannot add/remove navigation targets. Avoid a
    // subtree MutationObserver and content ResizeObserver in that mode; the
    // railItems dependency schedules the required sync after user rows change.
    const mutationObserver =
      railItems || typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(scheduleRailSync);
    mutationObserver?.observe(content, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(scheduleRailSync);
    if (!railItems) resizeObserver?.observe(content);
    resizeObserver?.observe(viewport);

    return () => {
      if (railFrameRef.current) cancelAnimationFrame(railFrameRef.current);
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [railEnabled, railItems, scheduleRailSync]);

  useEffect(
    () => () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      if (positionFrameRef.current) cancelAnimationFrame(positionFrameRef.current);
      if (railFrameRef.current) cancelAnimationFrame(railFrameRef.current);
    },
    [],
  );

  const scrollToRailItem = useCallback(
    (item: Pick<PreviewRailItem, "id">, reveal = false) => {
      const viewport = viewportRef.current;
      const target = reveal
        ? contentRef.current?.querySelector<HTMLElement>(`[data-rail-id="${CSS.escape(item.id)}"]`)
        : railTargetsRef.current.get(item.id);
      if (!viewport || !target) return;

      const lastItem = !reveal && internalRailItems.at(-1)?.id === item.id;
      const behavior = reveal || reduce || !smooth ? "auto" : "smooth";
      if (reveal) {
        if (positionFrameRef.current) cancelAnimationFrame(positionFrameRef.current);
        target.focus({ preventScroll: true });
      }
      let top: number;
      if (lastItem) {
        top = viewport.scrollHeight;
      } else {
        const viewportRect = viewport.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        top = viewport.scrollTop + targetRect.top - viewportRect.top -
          (viewport.clientHeight - targetRect.height) / 2;
      }
      const scrollTop = viewport.scrollTop;
      const destination = Math.max(0, Math.min(top, viewport.scrollHeight - viewport.clientHeight));
      railSelectionRef.current = {
        id: item.id,
        settledTop: Math.abs(destination - scrollTop) <= 1 ? scrollTop : null,
      };
      setActiveRailId(item.id);
      setFollowing(lastItem);
      if (lastItem) {
        scrollToEnd(behavior);
        return;
      }

      programmaticScrollRef.current = true;

      if (typeof viewport.scrollTo === "function") {
        viewport.scrollTo({ top, behavior });
      } else {
        viewport.scrollTop = top;
      }
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, behavior === "smooth" ? 320 : 0);
    },
    [internalRailItems, reduce, scrollToEnd, setFollowing, smooth],
  );

  useLayoutEffect(() => {
    if (!revealItem) return;
    scrollToRailItem(revealItem, true);
    onRevealItemHandled?.();
  }, [revealItem, onRevealItemHandled, scrollToRailItem]);

  const viewport = (
    <section
      ref={setViewportRef}
      aria-label={label}
      {...restViewportProps}
      data-turn-navigation={showScrubber ? "" : undefined}
      onScroll={(event) => {
        handleScroll();
        onViewportScroll?.(event);
      }}
      onScrollEnd={(event) => {
        const selection = railSelectionRef.current;
        if (event.target === event.currentTarget && selection?.settledTop === null) {
          selection.settledTop = event.currentTarget.scrollTop;
          updateActiveRailItem();
        }
        onViewportScrollEnd?.(event);
      }}
      onWheel={(event) => {
        leaveLiveEdge();
        onViewportWheel?.(event);
      }}
      onTouchStart={(event) => {
        leaveLiveEdge();
        onViewportTouchStart?.(event);
      }}
      onKeyDown={(event) => {
        if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
          leaveLiveEdge();
        }
        onViewportKeyDown?.(event);
      }}
      className={cn(
        "h-full overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
        navigation
          ? "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          : "[scrollbar-gutter:stable]",
        viewportClassName,
        positionedScrollKey !== initialScrollKey && "invisible",
        navigation === "rail" && showRail && "pr-10",
      )}
    >
      <div
        ref={contentRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-busy={busy}
        className={contentClassName}
        {...contentProps}
      >
        {children}
      </div>
    </section>
  );

  return (
    <div
      data-slot="message-scroller"
      className={cn("min-h-0", className)}
      {...props}
    >
      {navigation ? (
        <PreviewRail
          items={showRail ? internalRailItems : []}
          label={navigationLabel}
          appearance={scrubber ? "scrubber" : undefined}
          activeId={activeRailId}
          onItemSelect={scrollToRailItem}
          showPreview={showRail}
          previewSide="before"
          highlightActive
          itemSize={scrubber ? 12 : 14}
          className={cn("h-full min-h-0 overflow-hidden", showScrubber && "chat-turn-navigation")}
          previewContainerClassName={scrubber ? undefined : "right-8 left-3"}
          previewClassName={scrubber ? undefined : "mr-1 w-64 max-w-full [&_[data-slot=preview-rail-card]]:h-20 [&_[data-slot=preview-rail-card]]:overflow-hidden [&_[data-slot=preview-rail-card]]:p-3 [&_[data-slot=preview-rail-title]]:line-clamp-1 [&_[data-slot=preview-rail-title]]:text-xs [&_[data-slot=preview-rail-title]]:leading-ui-tight [&_[data-slot=preview-rail-description]]:line-clamp-2 [&_[data-slot=preview-rail-description]]:text-xs [&_[data-slot=preview-rail-description]]:leading-ui-tight"}
          railClassName={scrubber ? cn(!showRail && "hidden", railClassName) : cn(
            "absolute inset-y-3 right-1 w-7 content-center py-1 [&_[data-slot=preview-rail-item]]:w-7 [&_[data-slot=preview-rail-item]]:justify-end [&_[data-slot=preview-rail-tick]]:h-px [&_[data-slot=preview-rail-tick]]:w-4 [&_[data-slot=preview-rail-tick]]:origin-right",
            showRail
              ? "pointer-events-auto opacity-100"
              : "pointer-events-none opacity-0",
            railClassName,
          )}
        >
          {viewport}
        </PreviewRail>
      ) : (
        viewport
      )}
    </div>
  );
}
