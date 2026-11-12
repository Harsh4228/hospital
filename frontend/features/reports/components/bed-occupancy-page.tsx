"use client";

import { BedDouble, BedSingle, Percent, Sparkles } from "lucide-react";
import { Card } from "@/shared/components/card";
import { CountUp } from "@/shared/components/count-up";
import { DataTable, type Column } from "@/shared/components/data-table";
import { StatCard } from "@/shared/components/stat-card";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBedOccupancy } from "../hooks/use-reports";
import type { WardOccupancy } from "../types";
import { ReportFrame } from "./report-frame";

// Occupancy bar: one series, one hue, the figure beside it in ink.
function OccupancyBar({ percent }: { percent: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-24 rounded-r-[4px] bg-surface-sunken" aria-hidden>
        <span className="block h-full rounded-r-[4px] bg-primary" style={{ width: `${Math.min(percent, 100)}%` }} />
      </span>
      <span className="font-mono">{percent}%</span>
    </span>
  );
}

export function BedOccupancyPage() {
  const { hospital } = useSessionInfo();
  const report = useBedOccupancy();
  const r = report.data;
  const loading = report.isPending;

  const columns: Column<WardOccupancy>[] = [
    { key: "ward", header: "Ward", sortValue: (w) => w.wardName, cell: (w) => w.wardName },
    { key: "total", header: "Beds", numeric: true, sortValue: (w) => w.totalBeds, cell: (w) => w.totalBeds },
    { key: "occupied", header: "Occupied", numeric: true, sortValue: (w) => w.occupiedBeds, cell: (w) => w.occupiedBeds },
    { key: "free", header: "Free", numeric: true, sortValue: (w) => w.freeBeds, cell: (w) => w.freeBeds },
    { key: "reserved", header: "Reserved", numeric: true, sortValue: (w) => w.reservedBeds, cell: (w) => w.reservedBeds },
    { key: "cleaning", header: "Cleaning", numeric: true, sortValue: (w) => w.cleaningBeds, cell: (w) => w.cleaningBeds },
    { key: "pct", header: "Occupancy", sortValue: (w) => w.occupancyPercent, cell: (w) => <OccupancyBar percent={w.occupancyPercent} /> },
  ];

  return (
    <ReportFrame report="bed-occupancy" error={report.error?.message}>
      {r && <p className="text-label text-ink-muted">As at <span className="font-mono">{formatDateTime(r.at, hospital.timezone)}</span></p>}
      <section aria-label="Beds at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Occupancy" icon={Percent} loading={loading} value={r ? `${r.occupancyPercent}%` : "—"} meta={r ? `${r.occupiedBeds} of ${r.totalBeds} beds` : undefined} />
        <StatCard label="Free" icon={BedSingle} loading={loading} value={r ? <CountUp value={r.freeBeds} /> : "—"} />
        <StatCard label="Reserved" icon={BedDouble} loading={loading} value={r ? <CountUp value={r.reservedBeds} /> : "—"} />
        <StatCard label="Cleaning" icon={Sparkles} loading={loading} value={r ? <CountUp value={r.cleaningBeds} /> : "—"} />
      </section>
      <Card title="By ward">
        <DataTable caption="Bed occupancy by ward" columns={columns} rows={r?.byWard} rowKey={(w) => w.wardId} loading={loading} emptyMessage="No active beds yet." />
      </Card>
    </ReportFrame>
  );
}
