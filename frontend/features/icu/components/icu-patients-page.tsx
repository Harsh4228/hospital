"use client";

import { HeartPulse } from "lucide-react";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useIcuPatients } from "../hooks/use-icu";
import type { IcuPatient } from "../types";

const HOUR = 3_600_000;

// Each ICU patient with their last charted hour. A chart older than two hours says so in words.
export function IcuPatientsPage() {
  const { hospital } = useSessionInfo();
  // "Now" is when the list was last fetched: pure in render, and it moves on with every poll.
  const { data, isPending, error, dataUpdatedAt: now } = useIcuPatients();

  const columns: Column<IcuPatient>[] = [
    { key: "bed", header: "Bed", cell: (r) => <span className="font-mono">{r.bedCode}</span>, sortValue: (r) => r.bedCode },
    {
      key: "patient",
      header: "Patient",
      cell: (r) => (
        <span className="flex flex-col">
          <span className="font-medium">{r.patient.fullName}</span>
          <span className="font-mono text-label text-ink-muted">{r.patient.mrn}</span>
        </span>
      ),
      sortValue: (r) => r.patient.fullName ?? "",
    },
    {
      key: "vitals",
      header: "Last reading",
      cell: (r) => {
        const e = r.lastEntry;
        if (!e) return <span className="text-ink-muted">Nothing charted yet</span>;
        const flagged = Object.keys(e.flags).length;
        return (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-label">
            {e.heartRate !== null && <span>HR {e.heartRate}</span>}
            {e.systolic !== null && e.diastolic !== null && (
              <span>
                BP {e.systolic}/{e.diastolic}
              </span>
            )}
            {e.spo2 !== null && <span>SpO2 {e.spo2}%</span>}
            {e.ventMode && <span>Vent {e.ventMode}</span>}
            {flagged > 0 && <StatusPill tone="warning">{flagged === 1 ? "1 reading out of range" : `${flagged} readings out of range`}</StatusPill>}
          </span>
        );
      },
    },
    {
      key: "charted",
      header: "Charted",
      cell: (r) => {
        if (!r.lastEntry) return <StatusPill tone="warning">Not charted</StatusPill>;
        const late = now - new Date(r.lastEntry.recordedAt).getTime() > 2 * HOUR;
        return (
          <span className="flex items-center gap-2 whitespace-nowrap">
            <span className="font-mono text-label">{formatDateTime(r.lastEntry.recordedAt, hospital.timezone)}</span>
            {late && <StatusPill tone="warning">Over 2 hours ago</StatusPill>}
          </span>
        );
      },
      sortValue: (r) => r.lastEntry?.recordedAt ?? "",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="ICU charts" description="Patients in ICU beds now. Open a patient to chart the hour." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="ICU patients" value={data?.patients.length ?? 0} icon={HeartPulse} loading={isPending} />
        <StatCard label="ICU beds free" value={data ? data.totalBeds - data.patients.length : 0} loading={isPending} meta={data ? `of ${data.totalBeds}` : undefined} />
        <StatCard label="Charts due" value={data ? data.patients.filter((p) => !p.lastEntry || now - new Date(p.lastEntry.recordedAt).getTime() > 2 * HOUR).length : 0} loading={isPending} meta="Not charted in 2 hours" />
      </div>
      <DataTable
        caption="Patients in the ICU"
        columns={columns}
        rows={data?.patients ?? []}
        rowKey={(r) => r.admissionId}
        rowHref={(r) => `/icu/${r.admissionId}`}
        loading={isPending}
        error={error ? "The ICU list could not be loaded. Try again." : undefined}
        emptyMessage="No patients in ICU beds. Admit or transfer a patient to an ICU bed to chart them here."
      />
    </div>
  );
}
