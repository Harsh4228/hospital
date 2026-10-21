import type { ReactNode } from "react";

// One number a role checks many times a day, with one line of context under it.
export function StatCard({ label, value, meta }: { label: string; value: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-surface p-4">
      <span className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">{label}</span>
      <span className="font-mono text-[28px] leading-[34px] font-medium">{value}</span>
      {meta && <span className="text-caption text-ink-muted">{meta}</span>}
    </div>
  );
}
