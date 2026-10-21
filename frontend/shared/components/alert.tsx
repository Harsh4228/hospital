import type { ReactNode } from "react";

type AlertTone = "critical" | "warning" | "info" | "success";

const tones: Record<AlertTone, string> = {
  critical: "bg-critical-soft text-critical",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
};

// A bold one-line title and a sentence that says what to do next. Text stays ink; only the
// title and the stripe take the tone.
export function Alert({ tone, title, children }: { tone: AlertTone; title: string; children?: ReactNode }) {
  return (
    <div role={tone === "critical" ? "alert" : "status"} className={`grid grid-cols-[4px_1fr] gap-3 rounded-sm py-3 pr-4 ${tones[tone]}`}>
      <span aria-hidden className="rounded-l-sm bg-current" />
      <div>
        <strong className="block font-semibold">{title}</strong>
        {children && <div className="text-ink">{children}</div>}
      </div>
    </div>
  );
}
