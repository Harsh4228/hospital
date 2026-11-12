"use client";

import { useState, type ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useNurseTasks } from "../hooks/use-emergency";
import { TASK_STATE, type NurseShift, type NurseTaskPatient, type NurseTasksQuery, type NurseTaskState } from "../types";

const clock = (iso: string, timeZone: string) => formatDateTime(iso, timeZone).slice(-5);

function Task({ time, state, children }: { time: string; state: NurseTaskState; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="font-mono">{time}</span>
      <span>{children}</span>
      <StatusPill tone={TASK_STATE[state].tone}>{TASK_STATE[state].label}</StatusPill>
    </li>
  );
}

// Doses and vitals due on one shift, by ward. Derived from IPD medication orders and the last
// vitals reading; nothing is typed in here.
export function NurseTasksPage() {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const [query, setQuery] = useState<NurseTasksQuery>({});
  const tasks = useNurseTasks(query);
  const t = tasks.data;
  const set = (patch: NurseTasksQuery) => setQuery((q) => ({ ...q, ...patch }));

  const columns: Column<NurseTaskPatient>[] = [
    { key: "bed", header: "Bed", cell: (p) => <span className="font-mono">{p.bedCode}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (p) => (
        <span>
          {p.patientName} <span className="block font-mono text-caption text-ink-muted">{p.mrn}</span>
        </span>
      ),
    },
    {
      key: "doses",
      header: "Doses",
      cell: (p) =>
        p.doses.length === 0 && p.unscheduled.length === 0 ? (
          <span className="text-ink-muted">None this shift</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {p.doses.map((d) => (
              <Task key={`${d.orderId}-${d.dueTime}`} time={clock(d.dueTime, tz)} state={d.state}>
                {d.medicine} {d.dose} · {d.route}
              </Task>
            ))}
            {p.unscheduled.map((u) => (
              <li key={u.orderId} className="text-label text-ink-muted">
                {u.medicine} {u.dose}, {u.frequency}: {u.reason}
              </li>
            ))}
          </ul>
        ),
    },
    {
      key: "vitals",
      header: "Vitals",
      cell: (p) => (
        <div className="flex flex-col gap-1">
          <span className="text-caption text-ink-muted">
            Every {p.vitals.intervalHours} h · last {p.vitals.lastRecordedAt ? <span className="font-mono">{formatDateTime(p.vitals.lastRecordedAt, tz)}</span> : "never recorded"}
          </span>
          <ul className="flex flex-col gap-1">
            {p.vitals.due.map((v) => (
              <Task key={v.dueTime} time={clock(v.dueTime, tz)} state={v.state}>
                Vitals
              </Task>
            ))}
          </ul>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Nurse tasks" description={t ? `${t.shiftLabel} shift, ${formatDay(t.date)}` : "Doses and vitals due this shift"} />
      <div className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-3">
        <Field label="Shift" htmlFor="nt-shift">
          <Select id="nt-shift" value={query.shift ?? ""} onChange={(e) => set({ shift: (e.target.value || undefined) as NurseShift | undefined })}>
            <option value="">Now</option>
            <option value="MORNING">Morning 08:00–14:00</option>
            <option value="EVENING">Evening 14:00–20:00</option>
            <option value="NIGHT">Night 20:00–08:00</option>
          </Select>
        </Field>
        <Field label="Day" htmlFor="nt-date">
          <Input id="nt-date" type="date" value={query.date ?? ""} onChange={(e) => set({ date: e.target.value || undefined })} />
        </Field>
        <Field label="Ward" htmlFor="nt-ward">
          <Select id="nt-ward" value={query.wardId ?? ""} onChange={(e) => set({ wardId: e.target.value || undefined })}>
            <option value="">All wards</option>
            {t?.wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {tasks.isError && (
        <Alert tone="critical" title="Tasks could not load">
          {tasks.error.message}
        </Alert>
      )}
      {tasks.isPending ? (
        <ContentSkeleton />
      ) : t && t.groups.length === 0 ? (
        <p className="text-ink-muted">No admitted patients on this ward.</p>
      ) : (
        t?.groups.map((g) => (
          <Card key={g.wardId ?? "none"} title={g.wardName}>
            <DataTable caption={`Tasks on ${g.wardName}`} columns={columns} rows={g.patients} rowKey={(p) => p.admissionId} busy={tasks.isPlaceholderData} emptyMessage="No patients." />
          </Card>
        ))
      )}
    </>
  );
}
