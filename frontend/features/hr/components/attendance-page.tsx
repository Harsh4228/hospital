"use client";

import { LogIn, LogOut } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field } from "@/shared/components/field";
import { MonthPicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useMarkAttendance, useMonthAttendance, useSelfAttendance, useSelfMonth } from "../hooks/use-hr";
import { DAY_LABELS, DAY_TONES, type HrMonthAttendance } from "../types";
import { StaffPicker } from "./staff-picker";

type Day = HrMonthAttendance["days"][number];

function MonthTable({ data, loading, error }: { data: HrMonthAttendance | undefined; loading: boolean; error?: string }) {
  const { hospital } = useSessionInfo();
  const columns: Column<Day>[] = [
    { key: "date", header: "Date", cell: (d) => <span className="font-mono">{formatDay(d.date)}</span> },
    { key: "status", header: "Status", cell: (d) => <StatusPill tone={DAY_TONES[d.status]}>{d.leaveType ? `${DAY_LABELS[d.status]}: ${d.leaveType}` : DAY_LABELS[d.status]}</StatusPill> },
    { key: "shifts", header: "Rostered", cell: (d) => d.shifts.join(", ") || "—" },
    { key: "in", header: "In", cell: (d) => <span className="font-mono">{d.attendance ? formatDateTime(d.attendance.checkInAt, hospital.timezone) : "—"}</span> },
    { key: "out", header: "Out", cell: (d) => <span className="font-mono">{d.attendance?.checkOutAt ? formatDateTime(d.attendance.checkOutAt, hospital.timezone) : "—"}</span> },
  ];
  return (
    <>
      {data && (
        <p className="text-label text-ink-muted">
          Present {data.summary.present}, absent {data.summary.absent}, on leave {data.summary.onLeave}, off {data.summary.off}.
        </p>
      )}
      <DataTable caption="Attendance this month" columns={columns} rows={data?.days} rowKey={(d) => d.date} loading={loading} error={error} />
    </>
  );
}

const thisMonth = (tz: string) => todayIn(tz).slice(0, 7);

export function AttendancePage() {
  const { hospital } = useSessionInfo();
  const canMark = usePermission("hr.attendance.manage");
  const [staff, setStaff] = useState({ id: "", name: "" });
  const [month, setMonth] = useState(() => thisMonth(hospital.timezone));
  const data = useMonthAttendance(staff.id, month);
  const mark = useMarkAttendance();
  const [error, setError] = useState<string | null>(null);
  const act = (kind: "in" | "out") => {
    setError(null);
    mark.mutate({ staffId: staff.id, kind }, { onSuccess: () => toast(kind === "in" ? `${staff.name} checked in` : `${staff.name} checked out`), onError: (e) => setError(e.message) });
  };
  return (
    <>
      <PageHeader title="Attendance" description="Mark check-in and check-out, and see a staff member's month." />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Staff member" htmlFor="att-staff">
          <StaffPicker id="att-staff" value={staff.id} selectedLabel={staff.name} onChange={(id, name) => setStaff({ id, name })} />
        </Field>
        <Field label="Month" htmlFor="att-month">
          <MonthPicker id="att-month" className="font-mono" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </Field>
        {canMark && staff.id && (
          <>
            <Button onClick={() => act("in")} disabled={mark.isPending}>
              <LogIn size={18} aria-hidden /> Check in now
            </Button>
            <Button variant="secondary" onClick={() => act("out")} disabled={mark.isPending}>
              <LogOut size={18} aria-hidden /> Check out now
            </Button>
          </>
        )}
      </div>
      {error && (
        <Alert tone="warning" title="Not marked">
          {error}
        </Alert>
      )}
      {staff.id ? (
        <MonthTable data={data.data} loading={data.isPending} error={data.error?.message} />
      ) : (
        <Alert tone="info" title="Choose a staff member">
          Their month shows each day as present, absent (rostered but not checked in), on leave or off.
        </Alert>
      )}
    </>
  );
}

// The logged-in staff member's own attendance; leave is composed in by the page.
export function MyAttendanceCard() {
  const { hospital } = useSessionInfo();
  const [month, setMonth] = useState(() => thisMonth(hospital.timezone));
  const data = useSelfMonth(month);
  const mark = useSelfAttendance();
  const [error, setError] = useState<string | null>(null);
  const act = (kind: "in" | "out") => {
    setError(null);
    mark.mutate(kind, { onSuccess: () => toast(kind === "in" ? "Checked in" : "Checked out"), onError: (e) => setError(e.message) });
  };
  return (
    <Card
      title="My attendance"
      action={
        <div className="flex gap-2">
          <Button onClick={() => act("in")} disabled={mark.isPending}>
            <LogIn size={18} aria-hidden /> Check in
          </Button>
          <Button variant="secondary" onClick={() => act("out")} disabled={mark.isPending}>
            <LogOut size={18} aria-hidden /> Check out
          </Button>
        </div>
      }
    >
      {error && (
        <Alert tone="warning" title="Not marked">
          {error}
        </Alert>
      )}
      <Field label="Month" htmlFor="my-month">
        <MonthPicker id="my-month" className="font-mono" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </Field>
      <MonthTable data={data.data} loading={data.isPending} error={data.error?.message} />
    </Card>
  );
}
