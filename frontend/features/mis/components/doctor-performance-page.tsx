"use client";

import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useDoctorPerformance } from "../hooks/use-mis";
import type { MisDoctorRow } from "../types";
import { MisFrame, NOT_AVAILABLE, useMisRange } from "./mis-frame";

export function DoctorPerformancePage() {
  const { hospital } = useSessionInfo();
  const { range, set } = useMisRange();
  const query = useDoctorPerformance(range);
  const d = query.data;
  const show = (v: number | null, suffix = "") => (v === null ? NOT_AVAILABLE : `${v}${suffix}`);
  const columns: Column<MisDoctorRow>[] = [
    { key: "name", header: "Doctor", sortValue: (r) => r.name, cell: (r) => r.name },
    { key: "visits", header: "Patients seen", numeric: true, sortValue: (r) => r.visits ?? -1, cell: (r) => show(r.visits) },
    { key: "completed", header: "Visits completed", numeric: true, sortValue: (r) => r.completed ?? -1, cell: (r) => show(r.completed) },
    { key: "wait", header: "Average wait", numeric: true, sortValue: (r) => r.averageWaitMinutes ?? -1, cell: (r) => show(r.averageWaitMinutes, " min") },
    { key: "advised", header: "Admissions advised", numeric: true, sortValue: (r) => r.admissionsAdvised ?? -1, cell: (r) => show(r.admissionsAdvised) },
    { key: "revenue", header: "Revenue", numeric: true, sortValue: (r) => r.revenueMinor, cell: (r) => <span className="font-mono">{formatMoney(r.revenueMinor, hospital.currency)}</span> },
  ];
  return (
    <MisFrame
      title="Doctor performance"
      description="Patients seen, wait from check-in to consultation, admissions advised and revenue"
      current="/mis/doctors"
      range={range}
      onRangeChange={set}
      error={query.error?.message}
      unavailable={d?.unavailable}
    >
      <Card title="By doctor">
        <DataTable caption="Doctor performance" columns={columns} rows={d?.doctors} rowKey={(r) => r.doctorId} emptyMessage="No visits or bills in these days." loading={query.isPending} busy={query.isPlaceholderData} />
      </Card>
    </MisFrame>
  );
}
