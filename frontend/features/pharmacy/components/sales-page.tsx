"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClass } from "@/shared/components/button";
import { DataTable } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSales } from "../hooks/use-pharmacy";
import type { PharmacySaleSummary } from "../types";

export function SalesPage() {
  const { hospital } = useSessionInfo();
  const canSell = usePermission("pharmacy.dispense");
  const list = useListState();
  const sales = useSales(list.query);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Counter sales"
        description="Medicine sales at the counter and against prescriptions, with their GST invoices."
        actions={
          canSell && (
            <Link href="/pharmacy/sales/new" className={buttonClass("primary")}>
              <Plus size={16} aria-hidden /> New counter sale
            </Link>
          )
        }
      />

      <DataTable<PharmacySaleSummary>
        caption="Pharmacy sales"
        rows={sales.data?.data}
        rowKey={(r) => r.id}
        loading={sales.isPending}
        busy={sales.isPlaceholderData}
        error={sales.error?.message}
        emptyMessage="No sales recorded yet."
        toolbar={<SearchInput label="Search sales" placeholder="Sale number or patient" value={list.search} onChange={list.setSearch} />}
        rowHref={(r) => `/pharmacy/sales/${r.id}`}
        pagination={sales.data && { ...sales.data.meta, onPageChange: list.setPage }}
        columns={[
          { key: "saleNumber", header: "Sale no.", cell: (row) => <span className="font-mono font-medium">{row.saleNumber}</span> },
          {
            key: "customer",
            header: "Patient",
            cell: (row) => (
              <span>
                <span className="font-medium">{row.patientName ?? "Walk-in customer"}</span>
                {row.uhid && <span className="ml-2 font-mono text-label text-ink-muted">{row.uhid}</span>}
              </span>
            ),
          },
          { key: "date", header: "Date", cell: (row) => <span className="font-mono">{formatDateTime(row.createdAt, hospital.timezone)}</span> },
          { key: "items", header: "Items", numeric: true, cell: (row) => row.itemCount },
          { key: "total", header: "Total", numeric: true, cell: (row) => <span className="font-mono">{formatMoney(row.totalMinor, hospital.currency)}</span> },
          {
            key: "status",
            header: "Status",
            cell: (row) => <StatusPill tone={row.status === "COMPLETED" ? "success" : "neutral"}>{row.status === "COMPLETED" ? "Completed" : row.status}</StatusPill>,
          },
        ]}
      />
    </div>
  );
}
