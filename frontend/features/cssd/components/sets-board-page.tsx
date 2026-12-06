"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDate, formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSets } from "../hooks/use-cssd";
import { SET_STATUS, SET_STATUSES, setState, type CssdSet, type SetStatus } from "../types";
import { IssueReturnDialog } from "./issue-return-dialog";
import { SetDialog } from "./set-dialog";

// The status filter also offers "Expired": sterile sets past their date, to be loaded again.
const EXPIRED = "EXPIRED";

export function SetsBoardPage() {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const canManage = usePermission("cssd.manage");
  const list = useListState({ filters: { status: "" } });
  const filter = list.filters.status;
  const sets = useSets({
    ...list.query,
    status: filter && filter !== EXPIRED ? (filter as SetStatus) : undefined,
    expired: filter === EXPIRED ? "true" : undefined,
  });
  const [editing, setEditing] = useState<CssdSet | null | undefined>(undefined);
  const [moving, setMoving] = useState<CssdSet | null>(null);

  const columns: Column<CssdSet>[] = [
    {
      key: "set",
      header: "Set",
      sortKey: "code",
      cell: (s) => (
        <span className="flex flex-col">
          <span className="font-mono font-semibold">{s.code}</span>
          <span className="text-label">{s.name}</span>
        </span>
      ),
    },
    { key: "department", header: "Department", cell: (s) => s.department?.name ?? <span className="text-ink-muted">—</span> },
    {
      key: "status",
      header: "Status",
      cell: (s) => {
        const state = setState(s);
        return (
          <span className="flex flex-col items-start gap-0.5">
            <StatusPill tone={state.tone}>{state.label}</StatusPill>
            {s.status === "ISSUED" && s.issuedTo && (
              <span className="text-caption text-ink-muted">
                {s.issuedTo.name}, <span className="font-mono">{formatDateTime(s.issuedAt, tz)}</span>
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "sterileUntil",
      header: "Sterile until",
      sortKey: "sterileUntil",
      cell: (s) => <span className={`font-mono text-label ${s.expired ? "text-warning" : ""}`}>{s.status === "AVAILABLE" || s.status === "ISSUED" ? formatDate(s.sterileUntil, tz) : "—"}</span>,
    },
    {
      key: "cycle",
      header: "Last cycle",
      cell: (s) =>
        s.lastCycle ? (
          <Link href={`/cssd/cycles/${s.lastCycle.id}`} className="font-mono text-label text-primary underline-offset-2 hover:underline">
            {s.lastCycle.cycleNumber}
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
  ];

  const action = (s: CssdSet) => {
    if (!canManage) return null;
    const out = s.status === "ISSUED" || (s.status === "NEEDS_REPROCESSING" && s.issuedTo);
    return (
      <span className="flex gap-2">
        {s.status === "AVAILABLE" && !s.expired && (
          <Button size="sm" variant="secondary" onClick={() => setMoving(s)}>
            Issue set
          </Button>
        )}
        {out && (
          <Button size="sm" variant="secondary" onClick={() => setMoving(s)}>
            Take back
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
          Edit
        </Button>
      </span>
    );
  };

  return (
    <>
      <PageHeader
        title="Instrument sets"
        description="Where every set is: sterile on the shelf, out at a department, back dirty, or in a cycle."
        actions={
          <span className="flex gap-2">
            <Link href="/cssd/cycles" className={buttonClass("secondary")}>
              Sterilisation cycles
            </Link>
            {canManage && (
              <Button onClick={() => setEditing(null)}>
                <Plus size={18} aria-hidden /> Add set
              </Button>
            )}
          </span>
        }
      />
      <DataTable
        caption="Instrument sets"
        columns={columns}
        rows={sets.data?.data}
        rowKey={(s) => s.id}
        loading={sets.isPending}
        busy={sets.isPlaceholderData}
        error={sets.error?.message}
        emptyMessage="No set matches. Add a set, or change the filter."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a set" placeholder="Code or name" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="cssd-filter-status">
              <Select id="cssd-filter-status" value={filter} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">All sets</option>
                {SET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {SET_STATUS[s].label}
                  </option>
                ))}
                <option value={EXPIRED}>Expired</option>
              </Select>
            </Field>
          </div>
        }
        actions={action}
        pagination={sets.data && { ...sets.data.meta, onPageChange: list.setPage }}
      />
      {editing !== undefined && <SetDialog set={editing} onClose={() => setEditing(undefined)} />}
      {moving && <IssueReturnDialog set={moving} onClose={() => setMoving(null)} />}
    </>
  );
}
