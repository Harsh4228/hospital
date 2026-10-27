"use client";

import { CircleCheck, Info, X } from "lucide-react";
import { dismissToast, useToasts } from "@/shared/lib/toast";

const TONES = {
  success: { icon: CircleCheck, className: "text-success" },
  info: { icon: Info, className: "text-info" },
} as const;

// Bottom-right stack of toasts. It floats, so it is one of the few places with shadow-overlay.
// Screen readers hear each one through the polite live region.
export function Toaster() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 print:hidden"
    >
      {toasts.map((t) => {
        const { icon: Icon, className } = TONES[t.tone];
        return (
          <div
            key={t.id}
            className="pointer-events-auto grid grid-cols-[4px_auto_1fr_auto] items-start gap-3 overflow-hidden rounded-md border border-border bg-surface py-3 pr-2 text-ink shadow-overlay motion-safe:animate-[toast-in_150ms_ease-out]"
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
          </div>
        );
      })}
    </div>
  );
}
