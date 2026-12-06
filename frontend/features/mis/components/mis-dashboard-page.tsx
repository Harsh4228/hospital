"use client";

import { Activity, BedDouble, IndianRupee, Stethoscope } from "lucide-react";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { StatCard } from "@/shared/components/stat-card";
import { TriageChip } from "@/shared/components/triage-chip";
import { formatDay, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMisDashboard } from "../hooks/use-mis";
import { MODALITY_LABELS, SERVICE_TYPE_LABELS, type MisCount, type MisMetric, type MisRevenueGroup, type MisServiceTypeRevenue } from "../types";
import { BarChart } from "./bar-chart";
import { MisFrame, NOT_AVAILABLE, useMisRange } from "./mis-frame";

// "Up 12% on the previous period" in words, so the change never relies on colour.
export function change(m: MisMetric) {
  if (m.current === null || m.previous === null) return "No comparison";
  if (m.previous === 0) return m.current === 0 ? "Same as the previous period" : "None in the previous period";
  const pct = Math.round(((m.current - m.previous) / m.previous) * 1000) / 10;
  if (pct === 0) return "Same as the previous period";
  return `${pct > 0 ? "Up" : "Down"} ${Math.abs(pct)}% on the previous period`;
}

const shortDay = (day: string) => formatDay(day).replace(/ \d{4}$/, "");

export function MisDashboardPage() {
  const { hospital } = useSessionInfo();
  const { range, set } = useMisRange();
  const query = useMisDashboard(range);
  const d = query.data;
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const count = (n: number) => n.toLocaleString("en-IN");
  const show = (v: number | null | undefined, f: (n: number) => string = count) => (v === null || v === undefined ? NOT_AVAILABLE : f(v));
  const loading = query.isPending;
  const table = { loading, busy: query.isPlaceholderData };
  const m = d?.metrics;

  const rows: { label: string; metric?: MisMetric; format: (n: number) => string }[] = [
    { label: "OPD visits", metric: m?.opdVisits, format: count },
    { label: "Admissions", metric: m?.admissions, format: count },
    { label: "Discharges", metric: m?.discharges, format: count },
    { label: "Average length of stay", metric: m?.alosDays, format: (n) => `${n} days` },
    { label: "Revenue billed", metric: m?.revenueMinor, format: money },
    { label: "Collected (net of refunds)", metric: m?.collectedMinor, format: money },
    { label: "Pharmacy sales (net of returns)", metric: m?.pharmacySalesMinor, format: money },
    { label: "Lab tests", metric: m?.labTests, format: count },
    { label: "Imaging studies", metric: m?.imagingStudies, format: count },
    { label: "Emergency cases", metric: m?.erCases, format: count },
  ];
  type Row = (typeof rows)[number];
  const kpiColumns: Column<Row>[] = [
    { key: "label", header: "Measure", cell: (r) => r.label },
    { key: "current", header: "This period", numeric: true, cell: (r) => <span className="font-mono">{show(r.metric?.current, r.format)}</span> },
    { key: "previous", header: "Previous period", numeric: true, cell: (r) => <span className="font-mono">{show(r.metric?.previous, r.format)}</span> },
    { key: "change", header: "Change", cell: (r) => (r.metric ? change(r.metric) : "") },
  ];
  const deptColumns: Column<MisRevenueGroup>[] = [
    { key: "name", header: "Department", sortValue: (g) => g.name, cell: (g) => g.name },
    { key: "bills", header: "Bills", numeric: true, sortValue: (g) => g.billCount, cell: (g) => g.billCount },
    { key: "total", header: "Revenue", numeric: true, sortValue: (g) => g.totalMinor, cell: (g) => <span className="font-mono">{money(g.totalMinor)}</span> },
  ];
  const typeColumns: Column<MisServiceTypeRevenue>[] = [
    { key: "category", header: "Service type", sortValue: (s) => s.category, cell: (s) => SERVICE_TYPE_LABELS[s.category] ?? s.category },
    { key: "qty", header: "Quantity", numeric: true, sortValue: (s) => s.quantity, cell: (s) => s.quantity },
    { key: "total", header: "Revenue", numeric: true, sortValue: (s) => s.totalMinor, cell: (s) => <span className="font-mono">{money(s.totalMinor)}</span> },
  ];
  const triageColumns: Column<MisCount>[] = [
    { key: "level", header: "Triage", cell: (c) => <TriageChip level={Number(c.key)} /> },
    { key: "count", header: "Cases", numeric: true, cell: (c) => c.count },
  ];
  const modalityColumns: Column<MisCount>[] = [
    { key: "modality", header: "Modality", cell: (c) => MODALITY_LABELS[c.key] ?? c.key },
    { key: "count", header: "Studies", numeric: true, cell: (c) => c.count },
  ];

  const trend = d?.trend ?? [];
  const sum = (values: (number | null)[]) => (values.some((v) => v === null) ? null : values.reduce<number>((a, v) => a + (v ?? 0), 0));
  const revenueTotal = sum(trend.map((t) => t.revenueMinor));
  const visitTotal = sum(trend.map((t) => t.opdVisits));
  const peak = (key: "revenueMinor" | "opdVisits") => trend.reduce<(typeof trend)[number] | null>((best, t) => ((t[key] ?? -1) > ((best?.[key] ?? -1)) ? t : best), null);

  return (
    <MisFrame
      title="MIS dashboard"
      description={d ? `${formatDay(d.from)} to ${formatDay(d.to)}, compared with ${formatDay(d.previousFrom)} to ${formatDay(d.previousTo)}` : "Hospital figures for a range, against the previous period"}
      current="/mis"
      range={range}
      onRangeChange={set}
      error={query.error?.message}
      unavailable={d?.unavailable}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="OPD visits" icon={Stethoscope} loading={loading} value={show(m?.opdVisits.current)} meta={m ? change(m.opdVisits) : undefined} />
        <StatCard label="Admissions" icon={Activity} loading={loading} value={show(m?.admissions.current)} meta={m ? `${show(m.discharges.current)} discharges, ALOS ${show(m.alosDays.current, (n) => `${n} days`)}` : undefined} />
        <StatCard label="Revenue billed" icon={IndianRupee} loading={loading} value={show(m?.revenueMinor.current, money)} meta={m ? `Collected ${show(m.collectedMinor.current, money)}` : undefined} />
        <StatCard
          label="Bed occupancy now"
          icon={BedDouble}
          loading={loading}
          value={d ? `${d.bedOccupancy.occupancyPercent}%` : ""}
          meta={d ? `${d.bedOccupancy.occupiedBeds} of ${d.bedOccupancy.totalBeds} beds occupied` : undefined}
        />
      </div>

      <Card title="This period against the previous one">
        <DataTable caption="Key figures against the previous period" columns={kpiColumns} rows={d ? rows : undefined} rowKey={(r) => r.label} emptyMessage="No figures." {...table} />
      </Card>

      {d && (
        <Card title="Daily trend">
          <div className="grid gap-6 lg:grid-cols-2">
            <BarChart
              title="Revenue billed per day"
              data={trend.map((t) => ({ label: shortDay(t.day), value: t.revenueMinor === null ? null : t.revenueMinor }))}
              format={money}
              summary={revenueTotal === null ? "Not available." : `${money(revenueTotal)} over ${trend.length} days; highest on ${peak("revenueMinor") ? formatDay(peak("revenueMinor")!.day) : "no day"}.`}
            />
            <BarChart
              title="OPD visits per day"
              data={trend.map((t) => ({ label: shortDay(t.day), value: t.opdVisits }))}
              format={count}
              summary={visitTotal === null ? "Not available." : `${count(visitTotal)} visits over ${trend.length} days; busiest on ${peak("opdVisits") ? formatDay(peak("opdVisits")!.day) : "no day"}.`}
            />
          </div>
        </Card>
      )}

      <Card title="Revenue by department">
        <DataTable caption="Revenue by department" columns={deptColumns} rows={d?.revenueByDepartment} rowKey={(g) => g.id ?? "none"} emptyMessage="No final bills in these days." {...table} />
      </Card>
      <Card title="Revenue by service type">
        <DataTable caption="Revenue by service type" columns={typeColumns} rows={d?.revenueByServiceType} rowKey={(s) => s.category} emptyMessage="No final bills in these days." {...table} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Emergency cases by triage">
          {d && d.erByTriage === null ? (
            <p className="text-body text-ink-muted">{NOT_AVAILABLE}</p>
          ) : (
            <DataTable caption="Emergency cases by triage" columns={triageColumns} rows={d?.erByTriage ?? undefined} rowKey={(c) => c.key} emptyMessage="No emergency cases." {...table} />
          )}
        </Card>
        <Card title="Imaging by modality">
          {d && d.imagingByModality === null ? (
            <p className="text-body text-ink-muted">{NOT_AVAILABLE}</p>
          ) : (
            <DataTable caption="Imaging by modality" columns={modalityColumns} rows={d?.imagingByModality ?? undefined} rowKey={(c) => c.key} emptyMessage="No imaging studies." {...table} />
          )}
        </Card>
      </div>
    </MisFrame>
  );
}
