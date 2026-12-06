"use client";

import { Megaphone, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useActiveAnnouncements } from "../hooks/use-sysadmin";
import { KIND_LABELS, SEVERITY_LABELS, type ActiveAnnouncement, type Severity } from "../types";

const TONE: Record<Severity, string> = {
  INFO: "bg-info-soft text-info",
  WARNING: "bg-warning-soft text-warning",
  CRITICAL: "bg-critical-soft text-critical",
};

const STORAGE_KEY = "sysadmin.dismissed-announcements";

function readDismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

// The banner at the top of every staff page: announcements live now for the user's roles.
// INFO and WARNING can be hidden for this browser session; CRITICAL stays.
export function ActiveAnnouncements() {
  const { hospital } = useSessionInfo();
  const active = useActiveAnnouncements();
  const [dismissed, setDismissed] = useState<string[]>([]);

  // sessionStorage is client-only, so read it after mounting (Cache Components).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of browser storage after mount
    setDismissed(readDismissed());
  }, []);

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked: hidden until the page reloads.
    }
  };

  const shown = (active.data ?? []).filter((a) => a.severity === "CRITICAL" || !dismissed.includes(a.id));
  if (shown.length === 0) return null;

  return (
    <section aria-label="Announcements" className="flex flex-col gap-2 print:hidden">
      {shown.map((a) => (
        <Banner key={a.id} announcement={a} timezone={hospital.timezone} onDismiss={a.severity === "CRITICAL" ? undefined : () => dismiss(a.id)} />
      ))}
    </section>
  );
}

function Banner({ announcement: a, timezone, onDismiss }: { announcement: ActiveAnnouncement; timezone: string; onDismiss?: () => void }) {
  const Icon = a.kind === "MAINTENANCE" ? Wrench : Megaphone;
  return (
    <div role={a.severity === "CRITICAL" ? "alert" : "status"} className={`flex items-start gap-3 rounded-sm px-4 py-3 ${TONE[a.severity]}`}>
      <Icon size={20} aria-hidden className="mt-0.5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-ink">
        <p className="font-semibold">
          <span className="sr-only">
            {SEVERITY_LABELS[a.severity]} {KIND_LABELS[a.kind].toLowerCase()}:{" "}
          </span>
          {a.kind === "MAINTENANCE" && <span aria-hidden>Maintenance: </span>}
          {a.title}
        </p>
        <p className="text-label">{a.message}</p>
        {a.endsAt && <p className="font-mono text-caption text-ink-muted">Until {formatDateTime(a.endsAt, timezone)}</p>}
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="rounded-sm p-1 text-ink-muted hover:text-ink" aria-label={`Hide ${a.title}`}>
          <X size={18} aria-hidden />
        </button>
      )}
    </div>
  );
}
