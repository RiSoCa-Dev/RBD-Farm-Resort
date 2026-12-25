"use client";
import * as React from "react";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet on phones, side panel on larger screens. Swipe down (or use the
 * close button, Escape, or a tap outside) to dismiss.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-[60] bg-midnight/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
            </D.Overlay>
            <D.Content asChild forceMount>
              <motion.div
                className={cn(
                  "fixed inset-x-0 bottom-0 z-[60] flex max-h-[88dvh] flex-col rounded-t-[1.75rem] bg-paper pb-[env(safe-area-inset-bottom)] shadow-lift focus:outline-none sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-4 sm:max-h-none sm:w-[420px] sm:rounded-[1.75rem]",
                  className,
                )}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "105%" }}
                transition={{ type: "spring", stiffness: 380, damping: 38 }}
                drag="y"
                dragDirectionLock
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 110 || info.velocity.y > 700) onOpenChange(false);
                }}
              >
                <div className="shrink-0 cursor-grab px-5 pt-2.5 active:cursor-grabbing">
                  <span className="mx-auto block h-1 w-10 rounded-full bg-slate/30 sm:hidden" aria-hidden="true" />
                  <div className="flex items-start justify-between gap-3 pb-3 pt-3">
                    <div>
                      <D.Title className="text-xl text-forest">{title}</D.Title>
                      <D.Description className={description ? "mt-1 text-sm text-slate" : "sr-only"}>{description ?? title}</D.Description>
                    </div>
                    <D.Close className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-slate hover:bg-mist hover:text-forest" aria-label="Close">
                      <X className="size-5" />
                    </D.Close>
                  </div>
                </div>
                {/* Scrolling content must not start a drag of the sheet. */}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6" onPointerDownCapture={(e) => e.stopPropagation()}>
                  {children}
                </div>
              </motion.div>
            </D.Content>
          </D.Portal>
        ) : null}
      </AnimatePresence>
    </D.Root>
  );
}
