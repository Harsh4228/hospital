"use client";

import { CheckCircle2, LogIn, LogOut } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Field } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useMarkAttendance, useMonthAttendance, useSelfAttendance, useSelfMonth } from "../hooks/use-hr";
import type { HrAttendance, HrMonthAttendance } from "../types";
import { AttendanceCalendar } from "./attendance-calendar";
import { StaffPicker } from "./staff-picker";

const thisMonth = (tz: string) => todayIn(tz).slice(0, 7);

const clock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));

// "8 h 24 min" between check-in and check-out.
export function workedLabel(checkInAt: string, checkOutAt: string) {
  const minutes = Math.max(0, Math.round((new Date(checkOutAt).getTime() - new Date(checkInAt).getTime()) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

// "Checked in at 09:41" / "Checked out at 18:05, 8 h 24 min".
export function attendanceToast(a: HrAttendance, kind: "in" | "out", timeZone: string, who?: string) {
  const verb = who ? `${who} checked` : "Checked";
  if (kind === "in" || !a.checkOutAt) return `${verb} in at ${clock(a.checkInAt, timeZone)}`;
  return `${verb} out at ${clock(a.checkOutAt, timeZone)}, ${workedLabel(a.checkInAt, a.checkOutAt)}`;
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "The server could not be reached. Try again.");

export type AttendanceState = { state: "none" } | { state: "open"; record: HrAttendance } | { state: "done"; record: HrAttendance };

// Where today stands: an open check-in (today's, or last night's shift still open), done, or not yet in.
export function attendanceState(data: HrMonthAttendance | undefined, today: string, now = Date.now()): AttendanceState {
  const days = data?.days ?? [];
  const todays = days.find((d) => d.date === today)?.attendance ?? null;
  if (todays) return todays.checkOutAt ? { state: "done", record: todays } : { state: "open", record: todays };
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const last = days.find((d) => d.date === yesterday.toISOString().slice(0, 10))?.attendance ?? null;
  // Last night's shift still open, within the 26 hours the server will close.
  if (last && !last.checkOutAt && now - new Date(last.checkInAt).getTime() <= 26 * 3_600_000) return { state: "open", record: last };
  return { state: "none" };
}

function StateButtons({ state, pending, timeZone, onAct, inLabel, outLabel }: { state: AttendanceState; pending: boolean; timeZone: string; onAct: (kind: "in" | "out") => void; inLabel: string; outLabel: string }) {
  if (state.state === "done") {
    return (
      <span className="inline-flex items-center gap-2 text-label text-success">
        <CheckCircle2 size={18} aria-hidden /> Done for today: {clock(state.record.checkInAt, timeZone)}–{clock(state.record.checkOutAt!, timeZone)}
      </span>
    );
  }
  if (state.state === "open") {
    return (
      <div className="flex items-center gap-3">
        <span className="text-label text-ink-muted">
          In since <span className="font-mono">{clock(state.record.checkInAt, timeZone)}</span>
        </span>
        <Button variant="secondary" onClick={() => onAct("out")} disabled={pending}>
          <LogOut size={18} aria-hidden /> {outLabel}
        </Button>
      </div>
    );
  }
  return (
    <Button onClick={() => onAct("in")} disabled={pending}>
      <LogIn size={18} aria-hidden /> {inLabel}
    </Button>
  );
}

export function AttendancePage() {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const canMark = usePermission("hr.attendance.manage");
  const [staff, setStaff] = useState({ id: "", name: "" });
  const [month, setMonth] = useState(() => thisMonth(tz));
  const data = useMonthAttendance(staff.id, month);
  // Today's state comes from the current month, whatever month is on screen.
  const current = useMonthAttendance(staff.id, thisMonth(tz));
  const mark = useMarkAttendance();
  const [error, setError] = useState<string | null>(null);
  const state = attendanceState(current.data, todayIn(tz));
  const act = (kind: "in" | "out") => {
    setError(null);
    mark.mutate({ staffId: staff.id, kind }, { onSuccess: (a) => toast(attendanceToast(a, kind, tz, staff.name)), onError: (e) => setError(errorText(e)) });
  };
  const pick = (id: string, name: string) => {
    setError(null);
    setStaff({ id, name });
  };
  return (
    <>
      <PageHeader title="Attendance" description="Mark check-in and check-out, and see a staff member's month." />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Staff member" htmlFor="att-staff">
          <StaffPicker id="att-staff" value={staff.id} selectedLabel={staff.name} onChange={pick} />
        </Field>
        {canMark && staff.id && current.data && (
          <StateButtons state={state} pending={mark.isPending} timeZone={tz} onAct={act} inLabel="Check in now" outLabel="Check out now" />
        )}
      </div>
      {error && (
        <Alert tone="warning" title="Not marked">
          {error}
        </Alert>
      )}
      {staff.id ? (
        <AttendanceCalendar
          month={month}
          onMonthChange={setMonth}
          today={todayIn(tz)}
          timeZone={tz}
          data={data.data}
          loading={data.isPending}
          error={data.error ? errorText(data.error) : undefined}
        />
      ) : (
        <Alert tone="info" title="Choose a staff member">
          Their month shows each day as present, half day, absent (rostered but not checked in), on leave or off.
        </Alert>
      )}
    </>
  );
}

// The logged-in staff member's own attendance; leave is composed in by the page.
export function MyAttendanceCard() {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const [month, setMonth] = useState(() => thisMonth(tz));
  const data = useSelfMonth(month);
  const current = useSelfMonth(thisMonth(tz));
  const mark = useSelfAttendance();
  const [error, setError] = useState<string | null>(null);
  const state = attendanceState(current.data, todayIn(tz));
  const act = (kind: "in" | "out") => {
    setError(null);
    mark.mutate(kind, { onSuccess: (a) => toast(attendanceToast(a, kind, tz)), onError: (e) => setError(errorText(e)) });
  };
  const noProfile = [current.error, data.error].some((e) => e instanceof ApiError && e.code === "NO_STAFF_PROFILE");
  if (noProfile) {
    return (
      <Card title="My attendance">
        <Alert tone="info" title="No staff profile linked">
          Your login is not linked to a staff profile, so you cannot check in here. Ask HR to link your login to your staff profile.
        </Alert>
      </Card>
    );
  }
  return (
    <Card
      title="My attendance"
      action={current.data ? <StateButtons state={state} pending={mark.isPending} timeZone={tz} onAct={act} inLabel="Check in" outLabel="Check out" /> : null}
    >
      {error && (
        <Alert tone="warning" title="Not marked">
          {error}
        </Alert>
      )}
      <AttendanceCalendar
        month={month}
        onMonthChange={setMonth}
        today={todayIn(tz)}
        timeZone={tz}
        data={data.data}
        loading={data.isPending}
        error={data.error ? errorText(data.error) : undefined}
      />
    </Card>
  );
}
