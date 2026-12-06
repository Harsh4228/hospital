"use client";

import { DataTable, toSortParam, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMlcRegister } from "../hooks/use-emergency";
import { MLC_TYPE_LABELS, MLC_TYPES, type Mlc, type MlcType } from "../types";

// The MLC register: every medico-legal case, with whether the police were told and their FIR number.
export function MlcRegisterPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { type: "", from: "", to: "" } });
  const sort = toSortParam(list.sort);
  const query = useMlcRegister({
    page: list.page,
    pageSize: 25,
    search: list.debouncedSearch || undefined,
    type: (list.filters.type || undefined) as MlcType | undefined,
    from: list.filters.from || undefined,
    to: list.filters.to || undefined,
    ...(sort ? { sort } : {}),
  });

  const columns: Column<Mlc>[] = [
    { key: "mlcNumber", header: "MLC no.", sortKey: "mlcNumber", cell: (m) => <span className="font-mono">{m.mlcNumber}</span> },
    { key: "markedAt", header: "Marked", sortKey: "markedAt", cell: (m) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(m.markedAt, hospital.timezone)}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (m) => (
        <span className="flex flex-col">
          <span>{m.patient.fullName}</span>
          <span className="font-mono text-label text-ink-muted">{m.patient.mrn}</span>
        </span>
      ),
    },
    { key: "type", header: "Kind", cell: (m) => MLC_TYPE_LABELS[m.type] },
    {
      key: "police",
      header: "Police",
      cell: (m) => {
        const first = m.intimations[0];
        if (!first) return <StatusPill tone="warning">Not yet told</StatusPill>;
        return (
          <span className="flex flex-col">
            <span>{first.policeStation}</span>
            {first.referenceNumber ? <span className="font-mono text-label">{first.referenceNumber}</span> : <span className="text-label text-ink-muted">No FIR number yet</span>}
          </span>
        );
      },
    },
    { key: "case", header: "ER case", cell: (m) => <span className="font-mono text-label">{m.caseNumber}</span> },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="MLC register" description="Medico-legal cases from the emergency department. Every one must have a police intimation." />
      <DataTable
        caption="Medico-legal cases"
        columns={columns}
        rows={query.data?.data}
        rowKey={(m) => m.id}
        rowHref={(m) => `/emergency/${m.caseId}`}
        loading={query.isPending}
        busy={query.isFetching && !query.isPending}
        error={query.isError ? query.error.message : undefined}
        emptyMessage="No medico-legal cases in this period."
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={query.data && { ...query.data.meta, onPageChange: list.setPage }}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput value={list.search} onChange={list.setSearch} label="Search MLC register" placeholder="MLC no., patient, police station, FIR" />
            <Field label="Kind" htmlFor="mlc-filter-type">
              <Select id="mlc-filter-type" value={list.filters.type} onChange={(e) => list.setFilter("type", e.target.value)}>
                <option value="">All kinds</option>
                {MLC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MLC_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From" htmlFor="mlc-from">
              <DatePicker id="mlc-from" className="font-mono" value={list.filters.from} onChange={(e) => list.setFilter("from", e.target.value)} />
            </Field>
            <Field label="To" htmlFor="mlc-to">
              <DatePicker id="mlc-to" className="font-mono" value={list.filters.to} onChange={(e) => list.setFilter("to", e.target.value)} />
            </Field>
          </div>
        }
      />
    </div>
  );
}
