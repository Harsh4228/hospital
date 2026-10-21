import type { ReactNode } from "react";

// Same state, same tone, in every module (see docs/design-system StatusPill):
// info = planned, primary = in progress, warning = needs attention, success = done,
// critical = failed or urgent, neutral = not active. The dot keeps it readable in grey print.
export type Tone = "info" | "primary" | "warning" | "success" | "critical" | "neutral";

const tones: Record<Tone, string> = {
  info: "bg-info-soft text-info",
  primary: "bg-primary-soft text-primary",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  critical: "bg-critical-soft text-critical",
  neutral: "bg-surface-sunken text-ink-muted",
};

export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 py-0.5 text-label font-medium ${tones[tone]}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}
