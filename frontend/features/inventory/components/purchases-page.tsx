"use client";

import { PackagePlus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePurchases } from "../hooks/use-inventory";
import type { PurchaseSummary } from "../types";

// Goods received notes: every delivery taken into store stock, newest first.
export function PurchasesPage() {
  const { hospital } = useSessionInfo();
  const canReceive = usePermission("inventory.purchases.create");
  const list = useListState();
  const purchases = usePurchases(list.query);

  const columns: Column<PurchaseSummary>[] = [
    {
      key: "number",
      header: "GRN",
      sortKey: "purchaseNumber",
      cell: (p) => (
        <Link href={`/inventory/purchases/${p.id}`} className="font-mono font-semibold text-ink hover:text-primary hover:underline">
          {p.purchaseNumber}
        </Link>
      ),
    },
    { key: "supplier", header: "Supplier", cell: (p) => p.supplier.name },
    { key: "invoice", header: "Supplier invoice", cell: (p) => (p.supplierInvoiceNumber ? <span className="font-mono">{p.supplierInvoiceNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "received", header: "Received", sortKey: "receivedAt", cell: (p) => <span className="font-mono text-label">{formatDateTime(p.receivedAt, hospital.timezone)}</span> },
    { key: "lines", header: "Lines", numeric: true, cell: (p) => p.lineCount },
    { key: "total", header: "Total", numeric: true, cell: (p) => formatMoney(p.totalMinor, hospital.currency) },
  ];

  return (
    <>
      <PageHeader
        title="Goods received"
        description="Deliveries taken into store stock"
        actions={
          canReceive && (
            <Link href="/inventory/purchases/new" className={buttonClass("primary")}>
              <PackagePlus size={18} aria-hidden /> Receive goods
            </Link>
          )
        }
      />
      <DataTable
        caption="Goods received"
        columns={columns}
        rows={purchases.data?.data}
        rowKey={(p) => p.id}
        rowHref={(p) => `/inventory/purchases/${p.id}`}
        loading={purchases.isPending}
        busy={purchases.isPlaceholderData}
        error={purchases.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={purchases.data && { ...purchases.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "Nothing matches. Search by GRN, invoice number or supplier." : "Nothing received yet."}
        toolbar={<SearchInput label="Search goods received" placeholder="GRN, invoice number or supplier" value={list.search} onChange={list.setSearch} />}
      />
    </>
  );
}
