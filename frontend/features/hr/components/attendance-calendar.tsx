"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/shared/components/button";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { Alert } from "@/shared/components/alert";
import { DAY_LABELS, type DayStatus, type HrMonthAttendance } from "../types";

type Day = HrMonthAttendance["days"][number];

// Month grid, Sunday first, like a wall calendar. Each day is filled with its status colour
// and also carries the status word, so it reads without colour too.
const CELL: Record<DayStatus, string> = {
  PRESENT: "bg-success-soft border-l-4 border-l-success",
  HALF_DAY: "bg-warning-soft border-l-4 border-l-warning",
  ABSENT: "bg-critical-soft border-l-4 border-l-critical",
  LEAVE: "bg-info-soft border-l-4 border-l-info",
  OFF: "bg-surface",
};
const WORD: Record<DayStatus, string> = {
  PRESENT: "text-success",
  HALF_DAY: "text-warning",
  ABSENT: "text-critical",
  LEAVE: "text-info",
  OFF: "text-ink-muted",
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
  const byDate = new Map<string, Day>((data?.days ?? []).map((d) => [d.date, d]));
  const counts: Record<DayStatus, number> = data
    ? { PRESENT: data.summary.present, HALF_DAY: data.summary.halfDay ?? 0, ABSENT: data.summary.absent, LEAVE: data.summary.onLeave, OFF: data.summary.off }
    : { PRESENT: 0, HALF_DAY: 0, ABSENT: 0, LEAVE: 0, OFF: 0 };
  const thisMonth = today.slice(0, 7);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" aria-label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}>
            <ChevronLeft size={18} aria-hidden />
          </Button>
          <Button variant="secondary" size="sm" disabled={month === thisMonth} onClick={() => onMonthChange(thisMonth)}>
            Today
          </Button>
          <Button variant="secondary" size="sm" aria-label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}>
            <ChevronRight size={18} aria-hidden />
          </Button>
        </div>
        <h3 className="text-section-title" aria-live="polite">
          {monthTitle(month)}
        </h3>
      </div>

      <ul aria-label="Month summary" className="flex flex-wrap gap-x-5 gap-y-2 text-label">
        {ORDER.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <span aria-hidden className={`size-3 rounded-sm ${SWATCH[s]}`} />
            {DAY_LABELS[s]} <span className="font-mono font-semibold">{counts[s]}</span>
          </li>
        ))}
      </ul>

      {error && (
        <Alert tone="critical" title="Attendance could not load">
          {error}
        </Alert>
      )}

      {loading ? (
        <ContentSkeleton />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[640px] table-fixed border-collapse">
            <caption className="sr-only">Attendance for {monthTitle(month)}</caption>
            <thead>
              <tr>
                {WEEKDAYS.map((w) => (
                  <th key={w} scope="col" className="border-b border-border bg-surface-sunken py-2 text-label font-semibold text-ink">
                    <span className="hidden md:inline">{w}</span>
                    <span className="md:hidden">{w.slice(0, 3)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month).map((week, i) => (
                <tr key={i}>
                  {week.map((date, j) => {
                    if (!date) return <td key={j} className="h-24 border border-border bg-surface-sunken/50" />;
                    const day = byDate.get(date);
                    const status = day?.status ?? "OFF";
                    const isToday = date === today;
                    const a = day?.attendance;
                    return (
                      <td key={date} className={`h-24 border border-border p-1.5 align-top ${CELL[status]}`}>
                        <div className="flex h-full flex-col gap-0.5">
                          <span className="flex justify-end">
                            <span
                              className={`inline-flex size-7 items-center justify-center rounded-full font-mono text-label ${isToday ? "bg-primary font-semibold text-on-primary" : "text-ink"}`}
                              aria-current={isToday ? "date" : undefined}
                            >
                              {Number(date.slice(8))}
                            </span>
                          </span>
                          {day && (status !== "OFF" || day.shifts.length > 0) && (
                            <span className={`text-caption font-semibold ${WORD[status]}`}>{DAY_LABELS[status]}</span>
                          )}
                          {day?.leaveType && <span className="truncate text-caption text-ink-muted">{day.leaveType}</span>}
                          {a && (
                            <span className="font-mono text-caption text-ink-muted">
                              {clock(a.checkInAt, timeZone)}–{a.checkOutAt ? clock(a.checkOutAt, timeZone) : "…"}
                            </span>
                          )}
                          {!a && day && day.shifts.length > 0 && <span className="truncate text-caption text-ink-muted">{day.shifts.join(", ")}</span>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
