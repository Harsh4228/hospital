"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DataTable, type Column, type DataTableProps } from "@/shared/components/data-table";
import { StatusPill } from "@/shared/components/status-pill";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { PAYMENT_KIND_LABELS, PAYMENT_MODE_LABELS, type Payment } from "../types";

// Receipts in a table: number, when, payment / deposit / refund (in words), how, and the amount;
// refunds show with a minus. `showBill` and `showPatient` add those columns for wider lists.
export function PaymentsTable({
  payments,
  caption,
  showBill = false,
  showPatient = false,
  emptyMessage = "No money taken yet.",
  ...table
}: {
  payments: Payment[] | undefined;
  caption: string;
  showBill?: boolean;
  showPatient?: boolean;
  emptyMessage?: string;
  toolbar?: ReactNode;
} & Pick<DataTableProps<Payment>, "loading" | "busy" | "error" | "sort" | "onSortChange" | "pagination">) {
  const { hospital } = useSessionInfo();
  const columns: Column<Payment>[] = [
    { key: "receipt", header: "Receipt", cell: (p) => <span className="font-mono">{p.receiptNumber}</span> },
    { key: "at", header: "When", sortKey: "receivedAt", cell: (p) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(p.receivedAt, hospital.timezone)}</span> },
    ...(showPatient
      ? [
          {
            key: "patient",
            header: "Patient",
            cell: (p: Payment) => (
              <Link href={`/patients/${p.patient.id}`} className="text-primary hover:underline">
                {p.patient.fullName} <span className="font-mono text-caption text-ink-muted">{p.patient.mrn}</span>
              </Link>
            ),
          },
        ]
      : []),
    {
      key: "kind",
      header: "Kind",
      cell: (p) => <StatusPill tone={p.kind === "REFUND" ? "warning" : p.kind === "DEPOSIT" ? "info" : "success"}>{PAYMENT_KIND_LABELS[p.kind]}</StatusPill>,
    },
    { key: "mode", header: "Mode", cell: (p) => `${PAYMENT_MODE_LABELS[p.mode]}${p.reference ? ` · ${p.reference}` : ""}` },
    ...(showBill
      ? [
          {
            key: "bill",
            header: "Bill",
            cell: (p: Payment) =>
              p.bill ? (
                <Link href={`/billing/${p.bill.id}`} className="font-mono text-primary hover:underline">
                  {p.bill.billNumber}
                </Link>
              ) : (
                <span className="text-ink-muted">Deposit</span>
              ),
          },
        ]
      : []),
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      sortKey: "amountMinor",
      cell: (p) => (
        <span className="font-mono">
          {p.kind === "REFUND" ? "−" : ""}
          {formatMoney(p.amountMinor, hospital.currency)}
        </span>
      ),
    },
    { key: "by", header: "By", cell: (p) => p.receivedBy?.name ?? <span className="text-ink-muted">—</span> },
    {
      key: "print",
      header: <span className="sr-only">Print</span>,
      cell: (p) => (
        <Link href={`/billing/payments/${p.id}/print`} className="inline-flex items-center gap-1 text-primary hover:underline" aria-label={`Print receipt ${p.receiptNumber}`}>
          <Printer size={16} aria-hidden /> Print
        </Link>
      ),
    },
  ];
  return <DataTable caption={caption} columns={columns} rows={payments} rowKey={(p) => p.id} emptyMessage={emptyMessage} {...table} />;
}
