"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, type Column } from "@/shared/components/data-table";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDate, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePendingDues } from "../hooks/use-reports";
import type { DateRange, PendingDue } from "../types";
import { DateRangeFields, ReportFrame } from "./report-frame";

// The only report with patient names: each patient shown is written to the audit log. Balances
// come from billing's own bills.
export function PendingDuesPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ sort: { key: "dueMinor", direction: "desc" } });
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const dues = usePendingDues({ ...list.query, from: range.from || undefined, to: range.to || undefined });
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const summary = dues.data?.summary;

  const columns: Column<PendingDue>[] = [
    {
      key: "bill",
      header: "Bill",
      sortKey: "billNumber",
      cell: (d) => (
        <Link href={`/billing/${d.billId}`} className="font-mono text-primary hover:underline">
          {d.billNumber}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      cell: (d) => (
        <span>
          {d.patient.fullName} <span className="font-mono text-caption text-ink-muted">{d.patient.mrn}</span>
        </span>
      ),
    },
    { key: "at", header: "Finalised", sortKey: "finalisedAt", cell: (d) => <span className="font-mono whitespace-nowrap">{formatDate(d.finalisedAt, hospital.timezone)}</span> },
    { key: "total", header: "Total", numeric: true, cell: (d) => <span className="font-mono">{money(d.totalMinor)}</span> },
    { key: "paid", header: "Paid", numeric: true, cell: (d) => <span className="font-mono">{money(d.paidMinor)}</span> },
    { key: "due", header: "Due", numeric: true, sortKey: "dueMinor", cell: (d) => <span className="font-mono font-semibold">{money(d.dueMinor)}</span> },
    {
      key: "age",
      header: "Outstanding",
      cell: (d) => <StatusPill tone={d.daysOutstanding > 30 ? "critical" : d.daysOutstanding > 7 ? "warning" : "neutral"}>{d.daysOutstanding} day{d.daysOutstanding === 1 ? "" : "s"}</StatusPill>,
    },
  ];

  return (
    <ReportFrame
      report="pending-dues"
      exportQuery={{ search: list.debouncedSearch || undefined, from: range.from || undefined, to: range.to || undefined }}
      filters={<DateRangeFields range={range} onChange={(patch) => { setRange((r) => ({ ...r, ...patch })); list.setPage(1); }} />}
    >
      {summary && (
        <p className="text-body">
          <span className="font-mono text-section-title">{money(summary.dueMinor)}</span> due on {summary.billCount} bill{summary.billCount === 1 ? "" : "s"}
        </p>
      )}
      <DataTable
        caption="Pending dues"
        columns={columns}
        rows={dues.data?.data}
        rowKey={(d) => d.billId}
        loading={dues.isPending}
        busy={dues.isPlaceholderData}
        error={dues.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={dues.data && { ...dues.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || range.from || range.to ? "No bill matches." : "Nothing is due. Every final bill is paid."}
        toolbar={<SearchInput label="Search dues" placeholder="Bill number" value={list.search} onChange={list.setSearch} />}
      />
    </ReportFrame>
  );
}
