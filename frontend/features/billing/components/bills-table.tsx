"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DataTable, type Column, type DataTableProps } from "@/shared/components/data-table";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { BILL_STATUS, PAYER_KIND_LABELS, type BillSummary } from "../types";

// Bills in a table: number (or "Draft"), when, total, paid, what is due, and the state in words.
// Rows open the bill. `showPatient` adds the patient for lists across patients.
export function BillsTable({
  bills,
  caption,
  showPatient = false,
  emptyMessage = "No bills yet.",
  ...table
}: {
  bills: BillSummary[] | undefined;
  caption: string;
  showPatient?: boolean;
  emptyMessage?: string;
  toolbar?: ReactNode;
} & Pick<DataTableProps<BillSummary>, "loading" | "busy" | "error" | "sort" | "onSortChange" | "pagination">) {
  const { hospital } = useSessionInfo();
  const columns: Column<BillSummary>[] = [
    {
      key: "number",
      header: "Bill",
      sortKey: "billNumber",
      cell: (b) => (
        <Link href={`/billing/${b.id}`} className="font-mono text-primary hover:underline">
          {b.billNumber ?? "Draft"}
        </Link>
      ),
    },
    { key: "at", header: "Started", sortKey: "createdAt", cell: (b) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(b.createdAt, hospital.timezone)}</span> },
    ...(showPatient
      ? [
          {
            key: "patient",
            header: "Patient",
            cell: (b: BillSummary) => (
              <span>
                {b.patient.fullName}
              </span>
            ),
          },
        ]
      : []),
    { key: "items", header: "Services", numeric: true, cell: (b) => b.itemCount },
    {
      key: "total",
      header: "Total",
      numeric: true,
      sortKey: "totalMinor",
      cell: (b) => (
        <span className="flex flex-col items-end">
          <span className="font-mono">{formatMoney(b.totalMinor, hospital.currency)}</span>
          {b.payer.kind !== "SELF" && b.payer.shareMinor > 0 && (
            <span className="text-caption text-ink-muted">
              {b.payer.name ?? PAYER_KIND_LABELS[b.payer.kind]} {formatMoney(b.payer.shareMinor, hospital.currency)}
            </span>
          )}
        </span>
      ),
    },
    { key: "paid", header: "Paid", numeric: true, cell: (b) => <span className="font-mono">{formatMoney(b.paidMinor, hospital.currency)}</span> },
    {
      key: "status",
      header: "Status",
      cell: (b) =>
        b.status === "FINAL" && b.dueMinor > 0 ? (
          <StatusPill tone="warning">{formatMoney(b.dueMinor, hospital.currency)} due</StatusPill>
        ) : b.status === "FINAL" ? (
          <StatusPill tone="success">Paid</StatusPill>
        ) : (
          <StatusPill tone={BILL_STATUS[b.status].tone}>{BILL_STATUS[b.status].label}</StatusPill>
        ),
    },
  ];
  return <DataTable caption={caption} columns={columns} rows={bills} rowKey={(b) => b.id} rowHref={(b) => `/billing/${b.id}`} emptyMessage={emptyMessage} {...table} />;
}
