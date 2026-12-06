"use client";

import { FilePlus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatDay, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePurchaseOrders } from "../hooks/use-purchase-orders";
import { PO_STATUS, PO_STATUSES, type PoStatus, type PurchaseOrderSummary } from "../po-types";

export function PurchaseOrdersPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("inventory.po.manage");
  const list = useListState({ filters: { status: "" } });
  const orders = usePurchaseOrders({ ...list.query, status: (list.filters.status as PoStatus) || undefined });

  const columns: Column<PurchaseOrderSummary>[] = [
    {
      key: "number",
      header: "PO",
      sortKey: "poNumber",
      cell: (o) => (
        <Link href={`/inventory/purchase-orders/${o.id}`} className="font-mono font-semibold text-ink hover:text-primary hover:underline">
          {o.poNumber}
        </Link>
      ),
    },
    { key: "supplier", header: "Supplier", cell: (o) => o.supplier.name },
    { key: "created", header: "Raised", sortKey: "createdAt", cell: (o) => <span className="font-mono text-label">{formatDateTime(o.createdAt, hospital.timezone)}</span> },
    { key: "expected", header: "Expected", sortKey: "expectedDate", cell: (o) => (o.expectedDate ? formatDay(o.expectedDate) : <span className="text-ink-muted">—</span>) },
    { key: "lines", header: "Items", numeric: true, cell: (o) => o.lineCount },
    { key: "total", header: "Total", numeric: true, sortKey: "totalMinor", cell: (o) => formatMoney(o.totalMinor, hospital.currency) },
    { key: "status", header: "Status", cell: (o) => <StatusPill tone={PO_STATUS[o.status].tone}>{PO_STATUS[o.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Purchase orders"
        description="Orders to suppliers, their approval and what has arrived"
        actions={
          canManage && (
            <Link href="/inventory/purchase-orders/new" className={buttonClass("primary")}>
              <FilePlus size={18} aria-hidden /> New purchase order
            </Link>
          )
        }
      />
      <DataTable
        caption="Purchase orders"
        columns={columns}
        rows={orders.data?.data}
        rowKey={(o) => o.id}
        rowHref={(o) => `/inventory/purchase-orders/${o.id}`}
        loading={orders.isPending}
        busy={orders.isPlaceholderData}
        error={orders.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={orders.data && { ...orders.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || list.filters.status ? "No purchase orders match these filters." : "No purchase orders yet."}
        toolbar={
          <>
            <SearchInput label="Search purchase orders" placeholder="PO number or supplier" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by status" className="max-w-48" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All statuses</option>
              {PO_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PO_STATUS[s].label}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}
