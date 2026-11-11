"use client";

import { useListState } from "@/shared/hooks/use-list-state";
import { useLabOrders } from "../hooks/use-lab";
import { LabOrdersTable } from "./lab-orders-table";

export function PatientLabTab({ patientId }: { patientId: string }) {
  const list = useListState({
    sort: { key: "createdAt", direction: "desc" },
  });

  const orders = useLabOrders({
    ...list.query,
    patientId,
  });

  return (
    <div className="flex flex-col gap-4">
      <LabOrdersTable
        orders={orders.data?.data}
        loading={orders.isPending}
        busy={orders.isFetching}
        error={orders.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        showPatient={false}
        emptyMessage="No laboratory orders for this patient yet."
        pagination={orders.data && { ...orders.data.meta, onPageChange: list.setPage }}
      />
    </div>
  );
}

