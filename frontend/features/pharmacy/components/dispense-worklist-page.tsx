"use client";

import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePrescriptions } from "../hooks/use-pharmacy";
import { PRESCRIPTION_STATUS_INFO, type PharmacyPrescriptionSummary } from "../types";
import { DispenseFormDialog } from "./dispense-form-dialog";

// Prescriptions from completed OPD visits, waiting at the pharmacy counter.
export function DispenseWorklistPage() {
  const { hospital } = useSessionInfo();
  const list = useListState();
  const prescriptions = usePrescriptions(list.query);
  const [visitId, setVisitId] = useState<string | null>(null);

  const columns: Column<PharmacyPrescriptionSummary>[] = [
    { key: "visit", header: "Visit", cell: (p) => <span className="font-mono">{p.visitNumber}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (p) => (
        <span>
          {p.patientName} <span className="font-mono text-caption text-ink-muted">{p.uhid}</span>
        </span>
      ),
    },
    { key: "doctor", header: "Doctor", cell: (p) => p.doctorName },
    { key: "at", header: "Seen", cell: (p) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(p.completedAt, hospital.timezone)}</span> },
    { key: "items", header: "Medicines", numeric: true, cell: (p) => p.itemCount },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusPill tone={PRESCRIPTION_STATUS_INFO[p.status].tone}>{PRESCRIPTION_STATUS_INFO[p.status].label}</StatusPill>,
    },
  ];

  return (
    <>
      <PageHeader title="Dispense" description="Prescriptions from completed OPD visits, waiting for medicines" />
      <DataTable
        caption="Prescriptions to dispense"
        columns={columns}
        rows={prescriptions.data?.data}
        rowKey={(p) => p.visitId}
        loading={prescriptions.isPending}
        busy={prescriptions.isPlaceholderData}
        error={prescriptions.error?.message}
        pagination={prescriptions.data && { ...prescriptions.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "No prescription matches." : "No prescriptions waiting."}
        toolbar={<SearchInput label="Search prescriptions" placeholder="Patient, MRN or visit number" value={list.search} onChange={list.setSearch} />}
        actions={(p) => (
          <Button size="sm" variant={p.status === "DISPENSED" ? "ghost" : "secondary"} onClick={() => setVisitId(p.visitId)}>
            {p.status === "DISPENSED" ? "View medicines" : "Dispense medicines"}
          </Button>
        )}
      />
      <DispenseFormDialog visitId={visitId} onClose={() => setVisitId(null)} />
    </>
  );
}
