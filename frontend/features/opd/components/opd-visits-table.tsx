"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DataTable, type Column, type DataTableProps } from "@/shared/components/data-table";
import { Button, buttonClass } from "@/shared/components/button";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { OPD_STATUS, VISIT_TYPE_LABELS, type OpdVisitSummary } from "../types";

export function OpdVisitsTable({
  visits,
  caption = "OPD visits",
  emptyMessage = "No visits found.",
  onMakeBill,
  makingBillId,
  showPatient = true,
  ...table
}: {
  visits: OpdVisitSummary[] | undefined;
  caption?: string;
  emptyMessage?: string;
  onMakeBill?: (visit: OpdVisitSummary) => void;
  makingBillId?: string | null;
  showPatient?: boolean;
  toolbar?: ReactNode;
} & Pick<DataTableProps<OpdVisitSummary>, "loading" | "busy" | "error" | "sort" | "onSortChange" | "pagination">) {
  const { hospital } = useSessionInfo();
  const canRead = usePermission("opd.read");
  const canConsult = usePermission("opd.consult");
  const canBill = usePermission("opd.visits.bill");

  const columns: Column<OpdVisitSummary>[] = [
    {
      key: "number",
      header: "Visit",
      sortKey: "visitNumber",
      cell: (v) =>
        canRead ? (
          <Link href={`/opd/visits/${v.id}`} className="font-mono font-medium text-primary hover:underline">
            {v.visitNumber}
          </Link>
        ) : (
          <span className="font-mono font-medium">{v.visitNumber}</span>
        ),
    },
    {
      key: "startedAt",
      header: "Started",
      sortKey: "startedAt",
      cell: (v) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(v.startedAt, hospital.timezone)}</span>,
    },
    ...(showPatient
      ? [
          {
            key: "patient",
            header: "Patient",
            cell: (v: OpdVisitSummary) => (
              <span className="flex flex-col">
                <Link href={`/patients/${v.patient.id}`} className="font-medium text-primary hover:underline">
                  {v.patient.fullName}
                </Link>
                <span className="font-mono text-caption text-ink-muted">{v.patient.mrn}</span>
              </span>
            ),
          },
        ]
      : []),
    {
      key: "doctor",
      header: "Doctor",
      cell: (v) => v.doctor.name ?? <span className="text-ink-muted">—</span>,
    },
    {
      key: "visitType",
      header: "Type",
      cell: (v) => VISIT_TYPE_LABELS[v.visitType],
    },
    {
      key: "orders",
      header: "Orders",
      numeric: true,
      cell: (v) => v.orderCount,
    },
    {
      key: "status",
      header: "Status",
      cell: (v) => {
        const conf = OPD_STATUS[v.status];
        return <StatusPill tone={conf.tone}>{conf.label}</StatusPill>;
      },
    },
    {
      key: "bill",
      header: "Bill",
      cell: (v) => {
        if (v.billId) {
          return (
            <Link href={`/billing/${v.billId}`} className="font-mono text-label text-primary hover:underline">
              Billed
            </Link>
          );
        }
        if (v.status === "COMPLETED") {
          return <StatusPill tone="warning">Waiting for bill</StatusPill>;
        }
        return <span className="text-ink-muted">—</span>;
      },
    },
    {
      key: "actions",
      header: "",
      cell: (v) => (
        <div className="flex items-center justify-end gap-2">
          {canBill && v.status === "COMPLETED" && !v.billId && onMakeBill && (
            <Button
              size="sm"
              variant="secondary"
              disabled={makingBillId === v.id}
              onClick={() => onMakeBill(v)}
            >
              {makingBillId === v.id ? "Billing…" : "Make bill"}
            </Button>
          )}
          {canConsult && v.status === "IN_PROGRESS" ? (
            <Link href={`/opd/visits/${v.id}`} className={buttonClass("primary", "sm")}>
              Consult
            </Link>
          ) : canRead ? (
            <Link href={`/opd/visits/${v.id}`} className={buttonClass("ghost", "sm")}>
              View
            </Link>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      rows={visits}
      columns={columns}
      rowKey={(v) => v.id}
      caption={caption}
      emptyMessage={emptyMessage}
      {...table}
    />
  );
}
