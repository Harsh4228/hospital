"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useVendorReturns } from "../hooks/use-purchase-orders";
import { RETURN_REASON_LABELS, type VendorReturnSummary } from "../po-types";

export function VendorReturnsPage() {
  const { hospital } = useSessionInfo();
  const canReturn = usePermission("inventory.returns.manage");
  const list = useListState();
  const returns = useVendorReturns(list.query);

  const columns: Column<VendorReturnSummary>[] = [
    { key: "number", header: "Return", sortKey: "returnNumber", cell: (r) => <span className="font-mono font-semibold">{r.returnNumber}</span> },
    { key: "supplier", header: "Supplier", cell: (r) => r.supplier.name },
    { key: "reason", header: "Reason", cell: (r) => RETURN_REASON_LABELS[r.reason] },
    { key: "at", header: "Returned", sortKey: "returnedAt", cell: (r) => <span className="font-mono text-label">{formatDateTime(r.returnedAt, hospital.timezone)}</span> },
    { key: "lines", header: "Batches", numeric: true, cell: (r) => r.lineCount },
    { key: "total", header: "Value", numeric: true, cell: (r) => formatMoney(r.totalMinor, hospital.currency) },
  ];

  return (
    <>
      <PageHeader
        title="Vendor returns"
        description="Stock sent back to suppliers"
        actions={
          canReturn && (
            <Link href="/inventory/vendor-returns/new" className={buttonClass("primary")}>
              <Undo2 size={18} aria-hidden /> Return stock
            </Link>
          )
        }
      />
      <DataTable
        caption="Vendor returns"
        columns={columns}
        rows={returns.data?.data}
        rowKey={(r) => r.id}
        loading={returns.isPending}
        busy={returns.isPlaceholderData}
        error={returns.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={returns.data && { ...returns.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "Nothing matches. Search by return number or supplier." : "Nothing returned yet."}
        toolbar={<SearchInput label="Search vendor returns" placeholder="Return number or supplier" value={list.search} onChange={list.setSearch} />}
      />
    </>
  );
}
