"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { formatDay } from "@/shared/lib/format";
import { DAY_LABELS, type DayStatus, type HrMonthAttendance } from "../types";

type Day = HrMonthAttendance["days"][number];

// A wall-calendar month, Sunday first. Cells stay white; each worked or missed day carries one
// event bar (like a calendar entry) in its status colour with the status word, so a month with a
// few absences reads calm, and the colour is never the only signal. Clicking a day opens its
// details under the grid.
const BAR: Record<DayStatus, string> = {
  PRESENT: "bg-success-soft text-success border-l-success",
  HALF_DAY: "bg-warning-soft text-warning border-l-warning",
  ABSENT: "bg-critical-soft text-critical border-l-critical",
  LEAVE: "bg-info-soft text-info border-l-info",
  OFF: "bg-surface-sunken text-ink-muted border-l-border-strong",
};
const SWATCH: Record<DayStatus, string> = {
  PRESENT: "bg-success",
  HALF_DAY: "bg-warning",
  ABSENT: "bg-critical",
  LEAVE: "bg-info",
  OFF: "bg-border-strong",
};
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER: DayStatus[] = ["PRESENT", "HALF_DAY", "ABSENT", "LEAVE", "OFF"];

// "YYYY-MM" plus n months.
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const monthTitle = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

const clock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));

// Minutes between check-in and check-out; null while still checked in.
const workedMinutes = (d: Day) =>
  d.attendance?.checkOutAt ? Math.round((new Date(d.attendance.checkOutAt).getTime() - new Date(d.attendance.checkInAt).getTime()) / 60_000) : null;

export const formatHours = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;

// Weeks of 7 cells; null = a day outside this month.
export function monthWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y!, m! - 1, 1));
  const count = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Whether a day gets an event bar: anything but a plain day off with no duty.
const hasBar = (d: Day | undefined) => !!d && (d.status !== "OFF" || d.shifts.length > 0);

interface Props {
  month: string;
  onMonthChange: (month: string) => void;
  today: string;
  timeZone: string;
  data: HrMonthAttendance | undefined;
  loading: boolean;
  error?: string;
}

export function AttendanceCalendar({ month, onMonthChange, today, timeZone, data, loading, error }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const byDate = new Map<string, Day>((data?.days ?? []).map((d) => [d.date, d]));
  const counts: Record<DayStatus, number> = data
    ? { PRESENT: data.summary.present, HALF_DAY: data.summary.halfDay ?? 0, ABSENT: data.summary.absent, LEAVE: data.summary.onLeave, OFF: data.summary.off }
    : { PRESENT: 0, HALF_DAY: 0, ABSENT: 0, LEAVE: 0, OFF: 0 };
  const totalMinutes = (data?.days ?? []).reduce((sum, d) => sum + (workedMinutes(d) ?? 0), 0);
  const thisMonth = today.slice(0, 7);
  const selected = picked?.startsWith(month) ? byDate.get(picked) : undefined;
  const go = (next: string) => {
    setPicked(null);
    onMonthChange(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="sm" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}>
              <ChevronLeft size={18} aria-hidden />
            </Button>
            <Button variant="secondary" size="sm" aria-label="Next month" onClick={() => go(shiftMonth(month, 1))}>
              <ChevronRight size={18} aria-hidden />
            </Button>
          </div>
          <h3 className="text-section-title" aria-live="polite">
            {monthTitle(month)}
          </h3>
        </div>
        <Button variant="ghost" size="sm" disabled={month === thisMonth} onClick={() => go(thisMonth)}>
          Go to this month
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-border py-2">
        <ul aria-label="Month summary" className="flex flex-wrap gap-x-5 gap-y-1.5 text-label text-ink">
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-2">
              <span aria-hidden className={`h-3 w-1 rounded-sm ${SWATCH[s]}`} />
              {DAY_LABELS[s]} <span className="font-mono font-semibold">{counts[s]}</span>
            </li>
          ))}
        </ul>
        {totalMinutes > 0 && (
          <p className="text-label text-ink-muted">
            Worked <span className="font-mono font-semibold text-ink">{formatHours(totalMinutes)}</span>
          </p>
        )}
      </div>

      {error && (
        <Alert tone="critical" title="Attendance could not load">
          {error}
        </Alert>
      )}

      {loading ? (
        <ContentSkeleton />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[600px] table-fixed border-collapse">
            <caption className="sr-only">Attendance for {monthTitle(month)}. Choose a day to see its details.</caption>
            <thead>
              <tr>
                {WEEKDAYS.map((w, i) => (
                  <th key={w} scope="col" className={`border-b border-border py-2 text-label font-medium text-ink-muted ${i === 0 || i === 6 ? "bg-surface-sunken" : "bg-surface"}`}>
                    <abbr title={w} className="no-underline">
                      <span className="hidden lg:inline">{w}</span>
                      <span className="lg:hidden">{w.slice(0, 3)}</span>
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month).map((week, i) => (
                <tr key={i}>
                  {week.map((date, j) => {
                    const weekend = j === 0 || j === 6;
                    if (!date) return <td key={j} className="h-24 border border-border bg-surface-sunken" />;
                    const day = byDate.get(date);
                    const status = day?.status ?? "OFF";
                    const isToday = date === today;
                    const future = date > today;
                    const isPicked = picked === date;
                    const a = day?.attendance;
                    const mins = day ? workedMinutes(day) : null;
                    return (
                      <td
                        key={date}
                        className={`h-24 border border-border p-0 align-top ${weekend ? "bg-surface-sunken/60" : "bg-surface"} ${isToday ? "relative z-10 outline-2 -outline-offset-2 outline-primary" : ""}`}
                      >
                        <button
                          type="button"
                          aria-pressed={isPicked}
                          aria-label={`${formatDay(date)}, ${hasBar(day) ? DAY_LABELS[status] : "No duty"}${isToday ? ", today" : ""}`}
                          onClick={() => setPicked(isPicked ? null : date)}
                          className={`flex h-full w-full flex-col gap-1 p-1.5 text-left hover:bg-primary-soft/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${isPicked ? "bg-primary-soft/60" : ""}`}
                        >
                          <span
                            className={`inline-flex size-6 items-center justify-center self-start rounded-full font-mono text-label ${isToday ? "bg-primary font-semibold text-on-primary" : future ? "text-ink-muted" : "text-ink"}`}
                          >
                            {Number(date.slice(8))}
                          </span>
                          {hasBar(day) && (
                            <span className={`flex min-w-0 flex-col rounded-sm border-l-[3px] px-1.5 py-0.5 ${BAR[status]} ${future ? "opacity-70" : ""}`}>
                              <span className="truncate text-caption font-semibold">{day!.leaveType ?? DAY_LABELS[status]}</span>
                              {a ? (
                                <span className="truncate font-mono text-caption text-ink-muted">
                                  {clock(a.checkInAt, timeZone)}–{a.checkOutAt ? clock(a.checkOutAt, timeZone) : "now"}
                                </span>
                              ) : (
                                day!.shifts.length > 0 && <span className="truncate text-caption text-ink-muted">{day!.shifts.join(", ")}</span>
                              )}
                            </span>
                          )}
                          {mins !== null && <span className="sr-only">{formatHours(mins)} worked</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <section aria-label={`Details for ${formatDay(selected.date)}`} className="flex flex-wrap items-start gap-x-8 gap-y-3 rounded-md border border-border bg-surface p-4">
          <div className="flex min-w-40 flex-col gap-1">
            <span className="text-label text-ink-muted">{formatDay(selected.date)}</span>
            <span className={`inline-flex items-center gap-2 font-semibold ${BAR[selected.status].split(" ").find((c) => c.startsWith("text-"))}`}>
              <span aria-hidden className={`h-4 w-1 rounded-sm ${SWATCH[selected.status]}`} />
              {DAY_LABELS[selected.status]}
              {selected.leaveType ? `: ${selected.leaveType}` : ""}
            </span>
          </div>
          <Detail label="Rostered">{selected.shifts.join(", ") || "No duty"}</Detail>
          <Detail label="Checked in" mono>
            {selected.attendance ? clock(selected.attendance.checkInAt, timeZone) : "—"}
          </Detail>
          <Detail label="Checked out" mono>
            {selected.attendance?.checkOutAt ? clock(selected.attendance.checkOutAt, timeZone) : selected.attendance ? "Still checked in" : "—"}
          </Detail>
          <Detail label="Worked" mono>
            {workedMinutes(selected) !== null ? formatHours(workedMinutes(selected)!) : "—"}
          </Detail>
          {selected.attendance?.source === "HR" && <Detail label="Marked by">HR</Detail>}
        </section>
      )}
    </div>
  );
}

function Detail({ label, mono = false, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-label text-ink-muted">{label}</span>
      <span className={mono ? "font-mono" : ""}>{children}</span>
    </div>
  );
}
