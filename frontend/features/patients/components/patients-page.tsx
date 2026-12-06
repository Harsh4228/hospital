"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatAge, formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { Select } from "@/shared/components/field";
import { StatusPill } from "@/shared/components/status-pill";
import { usePatientSearch } from "../hooks/use-patients";
import { CATEGORY_LABELS } from "../labels";
import { PATIENT_CATEGORIES, type PatientCategory, type PatientSummary } from "../types";

const SEX = { MALE: "M", FEMALE: "F", OTHER: "O", UNKNOWN: "Sex unknown" } as const;

export function PatientsPage() {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const canRegister = usePermission("patients.create");
  const list = useListState({ filters: { category: "" } });
  const patients = usePatientSearch({ ...list.query, category: (list.filters.category || undefined) as PatientCategory | undefined });

  const columns: Column<PatientSummary>[] = [
    { key: "mrn", header: "MRN", sortKey: "mrn", cell: (p) => <span className="font-mono">{p.mrn}</span> },
    {
      key: "name",
      header: "Patient",
      sortKey: "fullName",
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
    { key: "category", header: "Category", cell: (p) => (p.category === "GENERAL" ? <span className="text-ink-muted">General</span> : <StatusPill tone="info">{CATEGORY_LABELS[p.category]}</StatusPill>) },
    { key: "city", header: "City", cell: (p) => p.city ?? <span className="text-ink-muted">—</span> },
    {
      key: "registered",
      header: "Registered",
      sortKey: "createdAt",
      cell: (p) => <span className="font-mono text-label">{formatDateTime(p.createdAt, hospital.timezone)}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Patients"
        description={list.debouncedSearch || list.sort ? undefined : "Newest registrations first"}
        actions={
          canRegister && (
            <Link href="/patients/new" className={buttonClass("primary")}>
              <UserPlus size={18} aria-hidden /> Register patient
            </Link>
          )
        }
      />
      <DataTable
        caption="Patients"
        columns={columns}
        rows={patients.data?.data}
        rowKey={(p) => p.id}
        rowHref={(p) => `/patients/${p.id}`}
        loading={patients.isPending}
        busy={patients.isPlaceholderData}
        error={patients.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={patients.data && { ...patients.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "No patient matches. Check the spelling or search by phone number." : "No patients registered yet."}
        toolbar={
          <div className="flex w-full flex-wrap items-end gap-3">
          <form
            role="search"
            className="w-full max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              // Enter on an exact single match opens it straight away.
              const only = patients.data?.data.length === 1 ? patients.data.data[0] : null;
              if (only && list.debouncedSearch) router.push(`/patients/${only.id}`);
            }}
          >
            <SearchInput label="Search patients" placeholder="Name, phone number or MRN" value={list.search} onChange={list.setSearch} />
          </form>
          <Select aria-label="Category" className="max-w-56" value={list.filters.category} onChange={(e) => list.setFilter("category", e.target.value)}>
            <option value="">All categories</option>
            {PATIENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
          </div>
        }
      />
    </>
  );
}
