"use client";

import { DataTable } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSales } from "../hooks/use-pharmacy";
import type { PharmacySaleSummary } from "../types";

// A return starts from the sale it is made against: find the sale, then open its return form.
export function ReturnsPage() {
  const { hospital } = useSessionInfo();
  const list = useListState();
  const term = list.debouncedSearch;
  const sales = useSales(list.query);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Medicine returns" description="Find the sale the medicines were bought on, newest first, then choose what comes back." />
      <DataTable<PharmacySaleSummary>
        caption="Sales to return against"
        rows={sales.data?.data}
        rowKey={(r) => r.id}
        loading={sales.isPending}
        busy={sales.isPlaceholderData}
        error={sales.error?.message}
        emptyMessage={term ? "No sale matches. Check the number on the invoice." : "No sales yet."}
        toolbar={<SearchInput label="Find the sale" placeholder="Sale number or patient" value={list.search} onChange={list.setSearch} />}
        rowHref={(r) => `/pharmacy/sales/${r.id}/return`}
        pagination={sales.data && { ...sales.data.meta, onPageChange: list.setPage }}
        columns={[
          { key: "saleNumber", header: "Sale no.", cell: (r) => <span className="font-mono font-medium">{r.saleNumber}</span> },
          { key: "patient", header: "Patient", cell: (r) => r.patientName ?? "Walk-in customer" },
          { key: "date", header: "Date", cell: (r) => <span className="font-mono">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
          { key: "total", header: "Total", numeric: true, cell: (r) => <span className="font-mono">{formatMoney(r.totalMinor, hospital.currency)}</span> },
        ]}
      />
    </div>
  );
}
