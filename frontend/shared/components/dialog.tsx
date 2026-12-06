"use client";

import { X } from "lucide-react";
import { animate } from "motion";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { prefersReducedMotion, SPRING_SOFT } from "@/shared/lib/motion";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

// A modal built on the native <dialog>: focus trapping, Escape to close and the backdrop come
// from the browser. Closes itself when its route is hidden (Cache Components keep routes mounted).
export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // Unique per dialog: a page can hold several (edit details and edit history on one tab).
  const titleId = useId();
  // Set when the cleanup below closes the dialog. That close is never the user's: the page is
  // closing or unmounting it, or React is re-running the effect (twice on mount in development).
  // Passing its "close" event on as onClose would shut a dialog that has only just opened.
  const closedByCleanup = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Pops open with a small spring; the backdrop fades in (globals.css).
      // The leftover transform is cleared afterwards: a transformed dialog would trap fixed
      // dropdown lists (Select, Combobox) inside its own box, where they get clipped.
      if (!prefersReducedMotion())
        animate(dialog, { opacity: [0, 1], scale: [0.94, 1], y: [14, 0] }, SPRING_SOFT).then(() => {
          dialog.style.transform = "";
        });
    }
    if (!open && dialog.open) dialog.close();
    return () => {
      if (dialog.open) {
        closedByCleanup.current = true;
        dialog.close();
      }
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (closedByCleanup.current) {
          closedByCleanup.current = false;
          return;
        }
        onClose();
      }}
      aria-labelledby={titleId}
      className="m-auto w-[min(560px,calc(100vw-32px))] rounded-md border border-border bg-surface p-0 text-ink shadow-overlay backdrop:bg-ink/40"
    >
      {open && (
        <div className="flex max-h-[calc(100vh-64px)] flex-col">
          <header className="flex items-start gap-4 border-b border-border px-6 py-4">
            <div className="flex-1">
              <h2 id={titleId} className="text-section-title">
                {title}
              </h2>
              {description && <p className="text-label text-ink-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-sm p-1 text-ink-muted hover:bg-surface-sunken">
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="overflow-y-auto px-6 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-4">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
