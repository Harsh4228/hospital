"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBatches, useLocationChoices } from "../hooks/use-inventory";
import { CATEGORY_LABELS, INVENTORY_CATEGORIES, type BatchesQuery, type InventoryCategory, type StoreBatch } from "../types";
import { Expiry, EXPIRY_WARNING_DAYS } from "./expiry";

// Every batch in stock across the store, earliest expiry first by default: where it is kept,
// how much is left and what it is worth.
export function BatchesPage() {
  const { hospital } = useSessionInfo();
  const locations = useLocationChoices();
  const list = useListState({ filters: { category: "", locationId: "", expiry: "" }, sort: { key: "expiryDate", direction: "asc" } });
  const { category, locationId, expiry } = list.filters;
  const batches = useBatches({
    ...list.query,
    category: (category || undefined) as InventoryCategory | undefined,
    locationId: locationId || undefined,
    expiry: (expiry || undefined) as BatchesQuery["expiry"],
  });
  const today = todayIn(hospital.timezone);

  const columns: Column<StoreBatch>[] = [
    {
      key: "item",
      header: "Item",
      sortKey: "itemName",
      cell: (b) => (
        <div>
          <Link href={`/inventory/items/${b.item.id}`} className="font-semibold text-primary hover:underline">
            {b.item.name}
          </Link>
          <div className="text-caption text-ink-muted">
            <span className="font-mono">{b.item.code}</span> · {CATEGORY_LABELS[b.item.category]}
          </div>
        </div>
      ),
    },
    { key: "batch", header: "Batch", cell: (b) => (b.batchNumber ? <span className="font-mono">{b.batchNumber}</span> : <span className="text-ink-muted">—</span>) },
    { key: "expiry", header: "Expiry", sortKey: "expiryDate", cell: (b) => <Expiry date={b.expiryDate} today={today} /> },
    { key: "location", header: "Kept in", cell: (b) => b.location?.name ?? <span className="text-ink-muted">No set place</span> },
    {
      key: "qty",
      header: "Quantity",
      numeric: true,
      sortKey: "quantity",
      cell: (b) => (
        <span className="font-mono">
          {b.quantity.toLocaleString("en-IN")} <span className="font-sans text-caption text-ink-muted">{b.item.unit}</span>
        </span>
      ),
    },
    { key: "value", header: "Value", numeric: true, cell: (b) => <span className="font-mono">{formatMoney(b.valueMinor, hospital.currency)}</span> },
    { key: "received", header: "Received", sortKey: "receivedAt", cell: (b) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(b.receivedAt, hospital.timezone)}</span> },
  ];

  return (
    <>
      <PageHeader title="Batches" description="Every batch in stock, where it is kept and when it expires" />
      <DataTable
        caption="Batches in stock"
        columns={columns}
        rows={batches.data?.data}
        rowKey={(b) => b.id}
        loading={batches.isPending}
        busy={batches.isPlaceholderData}
        error={batches.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={batches.data && { ...batches.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || category || locationId || expiry ? "No batch matches." : "Nothing in stock yet. Record goods received to add batches."}
        toolbar={
          <>
            <SearchInput label="Search batches" placeholder="Item name, code or batch number" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by expiry" className="max-w-52" value={expiry} onChange={(e) => list.setFilter("expiry", e.target.value)}>
              <option value="">Any expiry</option>
              <option value="expired">Expired</option>
              <option value="soon">Expiring within {EXPIRY_WARNING_DAYS} days</option>
              <option value="ok">Not expiring soon</option>
            </Select>
            <Select aria-label="Filter by category" className="max-w-52" value={category} onChange={(e) => list.setFilter("category", e.target.value)}>
              <option value="">All categories</option>
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by location" className="max-w-52" value={locationId} onChange={(e) => list.setFilter("locationId", e.target.value)}>
              <option value="">All locations</option>
              {locations.data?.data.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}
