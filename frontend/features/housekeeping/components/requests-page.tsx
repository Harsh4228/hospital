"use client";

import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useCleaningRequests } from "../hooks/use-housekeeping";
import { CLEANING_TYPE_LABELS, CLEANING_TYPES, PRIORITY, STATUS, formatMinutes, type CleaningType, type HousekeepingRequest, type HousekeepingStatus } from "../types";

export function CleaningRequestsPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { status: "", cleaningType: "" } });
  const requests = useCleaningRequests({
    ...list.query,
    status: (list.filters.status || undefined) as HousekeepingStatus | undefined,
    cleaningType: (list.filters.cleaningType || undefined) as CleaningType | undefined,
  });
  const columns: Column<HousekeepingRequest>[] = [
    { key: "where", header: "Bed or area", cell: (r) => (r.bed ? <span className="font-mono">{r.bed.code}</span> : r.area) },
    { key: "area", header: "Area", cell: (r) => r.area },
    { key: "type", header: "Type", cell: (r) => CLEANING_TYPE_LABELS[r.cleaningType] },
    { key: "priority", header: "Priority", sortKey: "priority", cell: (r) => <StatusPill tone={PRIORITY[r.priority].tone}>{PRIORITY[r.priority].label}</StatusPill> },
    { key: "status", header: "Status", cell: (r) => <StatusPill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusPill> },
    { key: "staff", header: "Staff", cell: (r) => r.assignedStaff?.name ?? "—" },
    { key: "created", header: "Asked at", sortKey: "createdAt", cell: (r) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
    { key: "verified", header: "Verified at", sortKey: "verifiedAt", cell: (r) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.verifiedAt, hospital.timezone)}</span> },
    { key: "turnaround", header: "Turnaround", numeric: true, cell: (r) => <span className="font-mono">{formatMinutes(r.turnaroundMinutes)}</span> },
  ];
  return (
    <>
      <PageHeader title="Cleaning requests" description="Every request, with who cleaned and how long it took." />
      <DataTable
        caption="Cleaning requests"
        columns={columns}
        rows={requests.data?.data}
        rowKey={(r) => r.id}
        loading={requests.isPending}
        busy={requests.isPlaceholderData}
        error={requests.error?.message}
        emptyMessage="No request matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a request" placeholder="Bed code or area" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="hk-filter-status">
              <Select id="hk-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">Any</option>
                {(Object.keys(STATUS) as HousekeepingStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Type" htmlFor="hk-filter-type">
              <Select id="hk-filter-type" value={list.filters.cleaningType} onChange={(e) => list.setFilter("cleaningType", e.target.value)}>
                <option value="">Any</option>
                {CLEANING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CLEANING_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={requests.data && { ...requests.data.meta, onPageChange: list.setPage }}
      />
    </>
  );
}
