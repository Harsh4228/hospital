"use client";

import { CircleCheck, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_SOFT } from "@/shared/lib/motion";
import { dismissToast, TOAST_VISIBLE_MS, useToasts } from "@/shared/lib/toast";

const TONES = {
  success: { icon: CircleCheck, className: "text-success" },
  info: { icon: Info, className: "text-info" },
} as const;

// Bottom-right stack of toasts. It floats, so it is one of the few places with shadow-overlay.
// Each one springs in, the others slide to make room, it slides out when it ends, and a thin
// bar shows how long it has left. Screen readers hear each one through the polite live region.
export function Toaster() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 print:hidden"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const { icon: Icon, className } = TONES[t.tone];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 28, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 80, scale: 0.94, transition: { duration: 0.2 } }}
              transition={SPRING_SOFT}
              className="pointer-events-auto relative grid grid-cols-[4px_auto_1fr_auto] items-start gap-3 overflow-hidden rounded-md border border-border bg-surface py-3 pr-2 text-ink shadow-overlay"
            >
              <span aria-hidden className={`-my-3 self-stretch bg-current ${className}`} />
              <Icon size={20} aria-hidden className={`mt-px ${className}`} />
              <p className="font-medium">{t.message}</p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismissToast(t.id)}
                className="rounded-sm p-1 text-ink-muted hover:bg-surface-sunken hover:text-ink"
              >
                <X size={16} aria-hidden />
              </button>
              <motion.span
                aria-hidden
                className={`absolute bottom-0 left-0 h-0.5 w-full origin-left bg-current opacity-40 ${className}`}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: TOAST_VISIBLE_MS / 1000, ease: "linear" }}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
