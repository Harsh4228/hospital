import { StatusPill } from "@/shared/components/status-pill";
import { EMERGENCY_STATUS, type EmergencyCaseSummary } from "../types";

// "45 min" or "2 h 05 min".
export function minutesInWords(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

// How long the patient has waited, flagged in words when past the triage target.
export function CaseWait({ c }: { c: Pick<EmergencyCaseSummary, "waitMinutes" | "overdue" | "overdueText" | "status"> }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="font-mono">{minutesInWords(c.waitMinutes)}</span>
      {c.overdue && <StatusPill tone="critical">{c.overdueText ?? "Past target time"}</StatusPill>}
    </span>
  );
}

export function CaseStatus({ status }: { status: EmergencyCaseSummary["status"] }) {
  return <StatusPill tone={EMERGENCY_STATUS[status].tone}>{EMERGENCY_STATUS[status].label}</StatusPill>;
}
