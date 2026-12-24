"use client";
// beui.dev/components/motion/morphing-modal

import {
  AnimatePresence,
  motion,
} from "motion/react";
import { type ReactNode } from "react";
// local patch (pi-app): nested modal cleanup must not unlock an open parent or
// leave scrolling locked when both surfaces unmount in the same commit.
import { useModalScrollLock } from "@/lib/hooks/use-modal-scroll-lock";
// local patch (pi-app): all dialogs and their backdrops share overlay motion.
import { useOverlayMotion } from "@/lib/overlay-motion";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";

export interface MorphingModalProps {
  /** Which view is currently shown. `null` closes the modal. */
  viewId: string | null;
  onClose: () => void;
  children: ReactNode;
  /** "bottom" anchors to the viewport bottom (mobile-like). "center" centers vertically. */
  placement?: "bottom" | "center";
  // local patch (pi-app): a self-framed surface can supply all visible chrome.
  bare?: boolean;
  className?: string;
}

export function MorphingModal({
  viewId,
  onClose,
  children,
  placement = "bottom",
  bare = false,
  className,
}: MorphingModalProps) {
  const open = viewId !== null;
  const overlay = useOverlayMotion();
  const backdrop = useOverlayMotion("backdrop");

  useModalScrollLock(open);

  // Mounted only while open, and while open the chrome is two fixed siblings
  // rather than one wrapper: the backdrop spans the viewport edges but carries
  // the scrim colour, and the layer positioning the panel sits inset off every
  // edge (`inset-4`, with the bottom placement's `pb-4` on top of it). Both hang
  // off `PresenceGate`, so interaction releases in the same commit that starts
  // the exit rather than when it ends — `open` is already false for those
  // frames. See tests/fixed-overlay-edge-sampling.test.tsx.
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <PresenceGate key="backdrop">
          {({ gate }) => (
            <motion.button
              type="button"
              aria-label="Close modal"
              {...backdrop}
              {...gate}
              onClick={onClose}
              // local patch (pi-app): dim the page without filtering it.
              className="pointer-events-auto fixed inset-0 z-[80] bg-modal-scrim"
            />
          )}
        </PresenceGate>
      ) : null}

      {open ? (
        <PresenceGate key="panel-layer">
          {({ isPresent, gate }) => (
            // The layer itself never takes pointer events, so it carries
            // `inert` alone rather than the gate's pointer-events value.
            <div
              inert={!isPresent}
              className={cn(
                "pointer-events-none fixed inset-4 z-[80] flex justify-center",
                placement === "bottom" ? "items-end pb-4" : "items-center",
              )}
            >
              <motion.div
                key="panel"
                layout
                {...overlay}
                {...gate}
                className={cn(
                  // local patch (pi-app): borderless dialogs keep their radius and themed elevation.
                  "pointer-events-auto relative w-full max-w-sm will-change-transform",
                  !bare && "overflow-hidden rounded-window bg-surface-layer-2 text-text-primary shadow-overlay",
                  className,
                )}
              >
                <motion.div layout="position" className={bare ? undefined : "p-5"}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={viewId}
                      {...backdrop}
                    >
                      {children}
                    </motion.div>
                  </AnimatePresence>
                </motion.div>
              </motion.div>
            </div>
          )}
        </PresenceGate>
      ) : null}
    </AnimatePresence>
  );
}
