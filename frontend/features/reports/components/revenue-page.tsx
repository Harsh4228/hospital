"use client";

import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { formatDay, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useRevenueReport } from "../hooks/use-reports";
import { SERVICE_CATEGORY_LABELS, type RevenueGroup, type RevenueService } from "../types";
import { DateRangeFields, ReportFrame, useDateRange } from "./report-frame";

export function RevenuePage() {
  const { hospital } = useSessionInfo();
  const { range, set } = useDateRange();
  const report = useRevenueReport(range);
  const r = report.data;
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const table = { loading: report.isPending, busy: report.isPlaceholderData };

  const groupColumns = (header: string): Column<RevenueGroup>[] => [
    { key: "name", header, sortValue: (g) => g.name, cell: (g) => g.name },
    { key: "bills", header: "Bills", numeric: true, sortValue: (g) => g.billCount, cell: (g) => g.billCount },
    { key: "total", header: "Revenue", numeric: true, sortValue: (g) => g.totalMinor, cell: (g) => <span className="font-mono">{money(g.totalMinor)}</span> },
  ];
  const serviceColumns: Column<RevenueService>[] = [
    {
      key: "name",
      header: "Service",
      sortValue: (s) => s.name,
      cell: (s) => (
        <span>
          {s.name} <span className="font-mono text-caption text-ink-muted">{s.code}</span>
        </span>
      ),
    },
    { key: "category", header: "Kind", sortValue: (s) => s.category, cell: (s) => SERVICE_CATEGORY_LABELS[s.category] ?? s.category },
    { key: "qty", header: "Quantity", numeric: true, sortValue: (s) => s.quantity, cell: (s) => s.quantity },
    { key: "total", header: "Revenue", numeric: true, sortValue: (s) => s.totalMinor, cell: (s) => <span className="font-mono">{money(s.totalMinor)}</span> },
  ];

  return (
    <ReportFrame report="revenue" exportQuery={{ ...range }} error={report.error?.message} filters={<DateRangeFields range={range} onChange={set} />}>
      {r && (
        <p className="text-body">
          <span className="font-mono text-section-title">{money(r.totalMinor)}</span> from {r.billCount} final bill{r.billCount === 1 ? "" : "s"}, {formatDay(r.from)} to {formatDay(r.to)}
        </p>
      )}
      <Card title="By department">
        <DataTable caption="Revenue by department" columns={groupColumns("Department")} rows={r?.byDepartment} rowKey={(g) => g.id ?? "none"} emptyMessage="No final bills in these days." {...table} />
      </Card>
      <Card title="By doctor">
        <DataTable caption="Revenue by doctor" columns={groupColumns("Doctor")} rows={r?.byDoctor} rowKey={(g) => g.id ?? "none"} emptyMessage="No final bills in these days." {...table} />
      </Card>
      <Card title="By service">
        <DataTable caption="Revenue by service" columns={serviceColumns} rows={r?.byService} rowKey={(s) => s.serviceId ?? s.code} emptyMessage="No final bills in these days." {...table} />
      </Card>
    </ReportFrame>
  );
}
