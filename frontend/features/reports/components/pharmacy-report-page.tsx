"use client";

import { Boxes, ReceiptIndianRupee, Undo2, Wallet } from "lucide-react";
import { Alert } from "@/shared/components/alert";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { StatCard } from "@/shared/components/stat-card";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePharmacyReport } from "../hooks/use-reports";
import type { PharmacyMedicineSales } from "../types";
import { DateRangeFields, ReportFrame, useDateRange } from "./report-frame";

export function PharmacyReportPage() {
  const { hospital } = useSessionInfo();
  const { range, set } = useDateRange();
  const report = usePharmacyReport(range);
  const r = report.data;
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const loading = report.isPending;

  const columns: Column<PharmacyMedicineSales>[] = [
    {
      key: "name",
      header: "Medicine",
      sortValue: (m) => m.name,
      cell: (m) => (
        <span>
          {m.name} <span className="font-mono text-caption text-ink-muted">{m.code}</span>
        </span>
      ),
    },
    { key: "qty", header: "Sold", numeric: true, sortValue: (m) => m.quantity, cell: (m) => m.quantity },
    { key: "total", header: "Sales", numeric: true, sortValue: (m) => m.totalMinor, cell: (m) => <span className="font-mono">{money(m.totalMinor)}</span> },
  ];

  return (
    <ReportFrame report="pharmacy" exportQuery={{ ...range }} error={report.error?.message} filters={<DateRangeFields range={range} onChange={set} />}>
      <section aria-label="Pharmacy at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sales" icon={ReceiptIndianRupee} loading={loading} value={r ? money(r.salesMinor) : "—"} meta={r ? `${r.saleCount} sales, ${money(r.taxMinor)} GST` : undefined} />
        <StatCard label="Returns" icon={Undo2} loading={loading} value={r ? money(r.returnsMinor) : "—"} />
        <StatCard label="Net" icon={Wallet} loading={loading} value={r ? money(r.netMinor) : "—"} meta="Sales less returns" />
        <StatCard label="Stock now" icon={Boxes} loading={loading} value={r ? money(r.stock.costValueMinor) : "—"} meta={r ? `At cost; ${money(r.stock.mrpValueMinor)} at MRP` : undefined} />
      </section>
      {r && r.stock.expiredCostValueMinor > 0 && (
        <Alert tone="critical" title={`${money(r.stock.expiredCostValueMinor)} of expired stock still held`}>
          Expired batches can never be sold. Write them off in Pharmacy.
        </Alert>
      )}
      <Card title="By medicine" description="Completed sales in these days, largest first.">
        <DataTable caption="Pharmacy sales by medicine" columns={columns} rows={r?.byMedicine} rowKey={(m) => m.medicineId} loading={loading} busy={report.isPlaceholderData} emptyMessage="No sales in these days." />
      </Card>
    </ReportFrame>
  );
}
