"use client";

import { useListState } from "@/shared/hooks/use-list-state";
import { useOpdVisits } from "../hooks/use-opd";
import { OpdVisitsTable } from "./opd-visits-table";

export function PatientOpdTab({ patientId }: { patientId: string }) {
  const list = useListState({
    sort: { key: "startedAt", direction: "desc" },
  });

  const visits = useOpdVisits({
    ...list.query,
    patientId,
  });

  return (
    <div className="flex flex-col gap-4">
      <OpdVisitsTable
        visits={visits.data?.data}
        loading={visits.isPending}
        busy={visits.isFetching}
        error={visits.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        showPatient={false}
        emptyMessage="No OPD visits for this patient yet."
        pagination={visits.data && { ...visits.data.meta, onPageChange: list.setPage }}
      />
    </div>
  );
}
