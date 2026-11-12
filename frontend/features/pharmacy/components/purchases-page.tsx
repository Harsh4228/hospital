"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDate, formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePurchases } from "../hooks/use-pharmacy";
import type { PharmacyPurchaseSummary } from "../types";

export function PurchasesPage() {
  const { hospital } = useSessionInfo();
  const canReceive = usePermission("pharmacy.purchases.create");
  const list = useListState();
  const purchases = usePurchases(list.query);

  const columns: Column<PharmacyPurchaseSummary>[] = [
    { key: "grn", header: "GRN", cell: (p) => <span className="font-mono">{p.purchaseNumber}</span> },
    { key: "at", header: "Received", cell: (p) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(p.receivedAt, hospital.timezone)}</span> },
    { key: "supplier", header: "Supplier", cell: (p) => p.supplierName },
    {
      key: "invoice",
      header: "Supplier invoice",
      cell: (p) =>
        p.supplierInvoiceNumber ? (
          <span>
            <span className="font-mono">{p.supplierInvoiceNumber}</span>
            {p.invoiceDate && <span className="text-caption text-ink-muted"> · {formatDate(p.invoiceDate, "UTC")}</span>}
          </span>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    { key: "lines", header: "Lines", numeric: true, cell: (p) => p.lineCount },
    { key: "total", header: "Cost", numeric: true, cell: (p) => <span className="font-mono">{formatMoney(p.totalMinor, hospital.currency)}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Medicines received from suppliers, newest first"
        actions={
          canReceive && (
            <Link href="/pharmacy/purchases/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> Receive medicines
            </Link>
          )
        }
      />
      <DataTable
        caption="Purchases"
        columns={columns}
        rows={purchases.data?.data}
        rowKey={(p) => p.id}
        loading={purchases.isPending}
        busy={purchases.isPlaceholderData}
        error={purchases.error?.message}
        pagination={purchases.data && { ...purchases.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "No purchase matches." : "No purchases yet. Receive medicines from a supplier to add stock."}
        toolbar={<SearchInput label="Search purchases" placeholder="GRN or supplier invoice" value={list.search} onChange={list.setSearch} />}
      />
    </>
  );
}
