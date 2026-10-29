import { StatusPill } from "@/shared/components/status-pill";
import { formatDay } from "@/shared/lib/format";

const DAY_MS = 86_400_000;
// Batches expiring within this many days are flagged (the API uses the same window).
export const EXPIRY_WARNING_DAYS = 30;

export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
}

// An expiry date with its state in words, so the warning never rests on colour: expired is
// critical (it must not reach a patient), within 30 days is warning.
export function Expiry({ date, today }: { date: string | null; today: string }) {
  if (!date) return <span className="text-ink-muted">No expiry</span>;
  const days = daysUntil(date, today);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono">{formatDay(date)}</span>
      {days < 0 ? (
        <StatusPill tone="critical">Expired</StatusPill>
      ) : days <= EXPIRY_WARNING_DAYS ? (
        <StatusPill tone="warning">{days === 0 ? "Expires today" : `${days} days left`}</StatusPill>
      ) : null}
    </span>
  );
}
