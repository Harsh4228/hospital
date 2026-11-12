"use client";

import { DataTable, type Column } from "@/shared/components/data-table";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSales } from "../hooks/use-pharmacy";
import type { PharmacySaleSummary } from "../types";

// Patient record tab: medicines dispensed or sold to the patient, newest first. Rows open the invoice.
export function PatientPharmacyTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const list = useListState({ pageSize: 10 });
  const sales = useSales({ page: list.page, pageSize: 10, patientId });

  const columns: Column<PharmacySaleSummary>[] = [
    { key: "number", header: "Sale", cell: (s) => <span className="font-mono">{s.saleNumber}</span> },
    { key: "at", header: "When", cell: (s) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(s.createdAt, hospital.timezone)}</span> },
    { key: "kind", header: "Kind", cell: (s) => (s.prescriptionId ? "Prescription" : "Counter sale") },
    { key: "items", header: "Medicines", numeric: true, cell: (s) => s.itemCount },
    { key: "total", header: "Total", numeric: true, cell: (s) => <span className="font-mono">{formatMoney(s.totalMinor, hospital.currency)}</span> },
  ];

  return (
    <DataTable
      caption="Medicines from pharmacy"
      columns={columns}
      rows={sales.data?.data}
      rowKey={(s) => s.id}
      rowHref={(s) => `/pharmacy/sales/${s.id}`}
      loading={sales.isPending}
      busy={sales.isPlaceholderData}
      error={sales.error?.message}
      pagination={sales.data && { ...sales.data.meta, onPageChange: list.setPage }}
      emptyMessage="No medicines from pharmacy yet."
    />
  );
}
