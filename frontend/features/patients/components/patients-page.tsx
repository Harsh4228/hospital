"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatAge, formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePatientSearch } from "../hooks/use-patients";
import type { PatientSummary } from "../types";

const SEX = { MALE: "M", FEMALE: "F", OTHER: "O", UNKNOWN: "Sex unknown" } as const;

export function PatientsPage() {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const canRegister = usePermission("patients.create");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebouncedValue(search.trim());
  const patients = usePatientSearch({ page, pageSize: 25, search: debounced || undefined });

  const columns: Column<PatientSummary>[] = [
    { key: "mrn", header: "MRN", cell: (p) => <span className="font-mono">{p.mrn}</span> },
    {
      key: "name",
      header: "Patient",
      cell: (p) => (
        <Link href={`/patients/${p.id}`} className="font-semibold text-ink hover:text-primary hover:underline">
          {p.fullName}
        </Link>
      ),
    },
    {
      key: "sexAge",
      header: "Sex · Age",
      cell: (p) => (
        <span className="text-ink-muted">
          {SEX[p.gender]} · {formatAge(p.dateOfBirth)}
          {p.dobIsEstimated && " (est.)"}
        </span>
      ),
    },
    { key: "phone", header: "Phone", cell: (p) => <span className="font-mono">{formatPhone(p.phone)}</span> },
    { key: "city", header: "City", cell: (p) => p.city ?? <span className="text-ink-muted">—</span> },
    { key: "registered", header: "Registered", cell: (p) => <span className="font-mono text-label">{formatDateTime(p.createdAt, hospital.timezone)}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Patients"
        description={debounced ? undefined : "Newest registrations first"}
        actions={
          canRegister && (
            <Link href="/patients/new" className={buttonClass("primary")}>
              <UserPlus size={18} aria-hidden /> Register patient
            </Link>
          )
        }
      />
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          // Enter on an exact single match opens it straight away.
          const only = patients.data?.data.length === 1 ? patients.data.data[0] : null;
          if (only && debounced) router.push(`/patients/${only.id}`);
        }}
      >
        <SearchInput
          label="Search patients"
          placeholder="Name, phone number or MRN"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </form>
      {patients.isError && <Alert tone="critical" title="Patients could not load">{patients.error.message}</Alert>}
      <DataTable
        caption="Patients"
        columns={columns}
        rows={patients.data?.data}
        rowKey={(p) => p.id}
        loading={patients.isPending}
        emptyMessage={debounced ? "No patient matches. Check the spelling or search by phone number." : "No patients registered yet."}
      />
      {patients.data && <Pagination {...patients.data.meta} onPageChange={setPage} />}
    </>
  );
}
