"use client";

import { BedDouble, DoorOpen, Stethoscope, Wallet } from "lucide-react";
import { useState } from "react";
import { Card } from "@/shared/components/card";
import { CountUp } from "@/shared/components/count-up";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { StatCard } from "@/shared/components/stat-card";
import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useDailySummary } from "../hooks/use-reports";
import { PAYMENT_MODE_LABELS, type CollectionMode } from "../types";
import { ReportFrame, useToday } from "./report-frame";

export function DailySummaryPage() {
  const { hospital } = useSessionInfo();
  const today = useToday();
  const [typed, setTyped] = useState<string | null>(null);
  const date = typed ?? today;
  const report = useDailySummary(date);
  const r = report.data;
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const loading = report.isPending;

  const columns: Column<CollectionMode>[] = [
    { key: "mode", header: "Paid by", sortValue: (m) => m.mode, cell: (m) => PAYMENT_MODE_LABELS[m.mode] ?? m.mode },
    { key: "count", header: "Receipts", numeric: true, sortValue: (m) => m.count, cell: (m) => m.count },
    { key: "received", header: "Received", numeric: true, sortValue: (m) => m.receivedMinor, cell: (m) => <span className="font-mono">{money(m.receivedMinor)}</span> },
    { key: "refunded", header: "Refunded", numeric: true, sortValue: (m) => m.refundedMinor, cell: (m) => <span className="font-mono">{money(m.refundedMinor)}</span> },
    { key: "net", header: "Net", numeric: true, sortValue: (m) => m.netMinor, cell: (m) => <span className="font-mono">{money(m.netMinor)}</span> },
  ];

  return (
    <ReportFrame
      report="daily-summary"
      exportQuery={{ date }}
      error={report.error?.message}
      filters={
        <Field label="Day" htmlFor="report-day">
          <DatePicker id="report-day" value={date} max={today || undefined} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      }
    >
      <section aria-label="The day at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="OPD visits" icon={Stethoscope} loading={loading} value={r ? <CountUp value={r.opdVisits} /> : "—"} meta={r ? `${r.opdCompleted} completed` : undefined} />
        <StatCard label="Admissions" icon={BedDouble} loading={loading} value={r ? <CountUp value={r.admissions} /> : "—"} />
        <StatCard label="Discharges" icon={DoorOpen} loading={loading} value={r ? <CountUp value={r.discharges} /> : "—"} />
        <StatCard label="Collected" icon={Wallet} loading={loading} value={r ? money(r.collections.netMinor) : "—"} meta={r ? `${money(r.collections.refundedMinor)} refunded` : undefined} />
      </section>
      <Card title="Money collected" description="Receipts on the day by how they were paid, less refunds.">
        <DataTable caption="Money collected by mode" columns={columns} rows={r?.collections.byMode} rowKey={(m) => m.mode} loading={loading} busy={report.isPlaceholderData} emptyMessage="No money collected on this day." />
      </Card>
    </ReportFrame>
  );
}
