"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { formatAge, formatPhone } from "@/shared/lib/format";
import { useDuplicatePairs } from "../hooks/use-patients";
import type { DuplicatePair, PatientSummary } from "../types";

function Person({ p }: { p: PatientSummary }) {
  return (
    <div className="flex flex-col">
      <Link href={`/patients/${p.id}`} className="font-medium text-primary hover:underline">
        {p.fullName}
      </Link>
      <span className="font-mono text-label text-ink-muted">
        {p.mrn} · {formatAge(p.dateOfBirth)} · {formatPhone(p.phone)}
      </span>
    </div>
  );
}

// Records that may be the same person, for whoever cleans up the register (MRD).
export function DuplicatesPage() {
  const [page, setPage] = useState(1);
  const pairs = useDuplicatePairs({ page, pageSize: 25 });

  const columns: Column<DuplicatePair>[] = [
    { key: "a", header: "Record", cell: (row) => <Person p={row.a} /> },
    { key: "b", header: "Possible duplicate", cell: (row) => <Person p={row.b} /> },
    {
      key: "reasons",
      header: "Why they match",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.reasons.map((r) => (
            <StatusPill key={r} tone={r === "Same ID proof" || r === "Same ABHA number" ? "warning" : "neutral"}>
              {r}
            </StatusPill>
          ))}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Possible duplicate patients" description="Same ID proof, ABHA, phone and first name, or name and similar age" />
      <Alert tone="info" title="Check before merging">
        Two family members can share a phone number. Open both records and confirm it is the same person before merging.
      </Alert>
      <DataTable
        caption="Possible duplicate patients"
        columns={columns}
        rows={pairs.data?.data}
        rowKey={(row) => `${row.a.id}-${row.b.id}`}
        loading={pairs.isPending}
        busy={pairs.isPlaceholderData}
        error={pairs.isError ? pairs.error.message : undefined}
        emptyMessage="No possible duplicates found."
        actions={(row) => (
          <Link href={`/patients/merge?keep=${row.a.id}&merge=${row.b.id}`} className={buttonClass("secondary", "sm")}>
            Compare and merge
          </Link>
        )}
        pagination={pairs.data ? { ...pairs.data.meta, onPageChange: setPage } : undefined}
      />
    </>
  );
}
