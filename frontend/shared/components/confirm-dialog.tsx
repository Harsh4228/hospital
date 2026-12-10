"use client";

import type { ReactNode } from "react";
import { Alert } from "./alert";
import { Button } from "./button";
import { Dialog } from "./dialog";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The short explanation of what happens. */
  children?: ReactNode;
  /** Verb plus object, e.g. "Deactivate login". */
  confirmLabel: string;
  /** "danger" for things that cannot be undone or cut access; otherwise "primary". */
  tone?: "primary" | "danger";
  cancelLabel?: string;
  /** Disables the confirm button while the request runs. */
  pending?: boolean;
  /** Message of a failed attempt, shown above the buttons. */
  error?: string | null;
  errorTitle?: string;
  onConfirm: () => void;
}

// The "Are you sure?" dialog: title, a short explanation, Cancel and one confirm button.
// Use it for any yes/no step with no form fields.
//   <ConfirmDialog open={open} onClose={close} title="Remove document?" confirmLabel="Remove document"
//     tone="danger" pending={remove.isPending} onConfirm={run}>It is kept for the record.</ConfirmDialog>
export function ConfirmDialog({
  open,
  onClose,
  title,
  children,
  confirmLabel,
  tone = "primary",
  cancelLabel = "Cancel",
  pending = false,
  error,
  errorTitle = "Not done",
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button variant={tone} disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <Alert tone="critical" title={errorTitle}>
            {error}
          </Alert>
        )}
        {children && <div>{children}</div>}
      </div>
    </Dialog>
  );
}
