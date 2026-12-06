"use client";

import Link from "next/link";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useIndents } from "../hooks/use-pharmacy";
import { INDENT_STATUS, type PharmacyIndentStatus, type PharmacyIndentSummary } from "../types";

const STATUSES: readonly PharmacyIndentStatus[] = ["REQUESTED", "DISPENSED", "CANCELLED"];
const isIndentStatus = (v: string): v is PharmacyIndentStatus => STATUSES.some((s) => s === v);

// Medicines the wards have asked for. The pharmacy sees what is waiting first; the ward sees
// what it asked for and whether it was given.
export function IndentsPage() {
  const { hospital } = useSessionInfo();
  const canRaise = usePermission("pharmacy.indents.create");
  const canOpenIpd = usePermission("ipd.read");
  const list = useListState({ filters: { status: "REQUESTED" } });
  const indents = useIndents({ ...list.query, status: isIndentStatus(list.filters.status) ? list.filters.status : undefined });

  const columns: Column<PharmacyIndentSummary>[] = [
    {
      key: "number",
      header: "Indent",
      sortKey: "indentNumber",
      cell: (i) => (
        <Link href={`/pharmacy/indents/${i.id}`} className="font-mono font-semibold text-ink hover:text-primary hover:underline">
          {i.indentNumber}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      cell: (i) => (
        <span>
          <span className="font-medium">{i.patientName}</span>
        </span>
      ),
    },
    {
      key: "ward",
      header: "Ward and bed",
      sortKey: "wardName",
      cell: (i) => (
        <span>
          {i.wardName} <span className="font-mono text-label">{i.bedCode}</span>
        </span>
      ),
    },
    { key: "by", header: "Asked by", cell: (i) => i.requestedByName ?? <span className="text-ink-muted">—</span> },
    { key: "at", header: "Asked", sortKey: "createdAt", cell: (i) => <span className="font-mono text-label">{formatDateTime(i.createdAt, hospital.timezone)}</span> },
    { key: "lines", header: "Medicines", numeric: true, cell: (i) => i.lineCount },
    { key: "status", header: "Status", cell: (i) => <StatusPill tone={INDENT_STATUS[i.status].tone}>{INDENT_STATUS[i.status].label}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ward indents"
        description="Medicines the wards ask for admitted patients. Dispensed medicines go on the patient's running bill."
        actions={
          canRaise &&
          canOpenIpd && (
            <Link href="/ipd" className={buttonClass("secondary")}>
              Find the patient&apos;s admission
            </Link>
          )
        }
      />
      {canRaise && (
        <Alert tone="info" title="To ask for medicines">
          Open the patient&apos;s admission and choose Order medicines.
        </Alert>
      )}
      <DataTable
        caption="Ward indents"
        columns={columns}
        rows={indents.data?.data}
        rowKey={(i) => i.id}
        rowHref={(i) => `/pharmacy/indents/${i.id}`}
        loading={indents.isPending}
        busy={indents.isPlaceholderData}
        error={indents.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={indents.data && { ...indents.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.filters.status === "REQUESTED" && !list.debouncedSearch ? "No indents waiting." : "No indents match these filters."}
        toolbar={
          <>
            <SearchInput label="Search indents" placeholder="Indent, admission or ward" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by status" className="max-w-48" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INDENT_STATUS[s].label}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </div>
  );
}
