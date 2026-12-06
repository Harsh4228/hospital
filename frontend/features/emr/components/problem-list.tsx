"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay } from "@/shared/lib/format";
import { useProblems } from "../hooks/use-emr";
import { PROBLEM_STATUS_LABELS, PROBLEM_STATUSES, type EmrProblem, type ProblemStatus } from "../types";
import { MarkProblemErrorDialog, ProblemDialog } from "./problem-dialogs";

type Open = { kind: "add" } | { kind: "edit" | "resolve" | "error"; problem: EmrProblem } | null;

const struck = (p: EmrProblem) => (p.enteredInError ? "text-ink-muted line-through" : "");

export function ProblemList({ patientId }: { patientId: string }) {
  const canManage = usePermission("emr.problems.manage");
  const list = useListState({ filters: { status: "" } });
  const problems = useProblems(patientId, { ...list.query, status: (list.filters.status || undefined) as ProblemStatus | undefined });
  const [open, setOpen] = useState<Open>(null);

  const columns: Column<EmrProblem>[] = [
    {
      key: "title",
      header: "Problem",
      sortKey: "title",
      cell: (p) => (
        <span className="flex flex-col gap-0.5">
          <span className={`font-medium ${struck(p)}`}>{p.title}</span>
          {p.notes && <span className="text-caption text-ink-muted">{p.notes}</span>}
          {p.enteredInError && (
            <span className="flex flex-wrap items-center gap-2">
              <StatusPill tone="neutral">Entered in error</StatusPill>
              <span className="text-caption text-ink-muted">
                {p.errorReason}
                {p.errorByName ? ` (${p.errorByName})` : ""}
              </span>
            </span>
          )}
        </span>
      ),
    },
    { key: "icd", header: "ICD-10", cell: (p) => <span className={`font-mono ${struck(p)}`}>{p.icd10Code ?? "—"}</span> },
    { key: "onset", header: "Onset", sortKey: "onsetDate", cell: (p) => <span className={`font-mono ${struck(p)}`}>{p.onsetDate ? formatDay(p.onsetDate) : "—"}</span> },
    {
      key: "status",
      header: "Status",
      cell: (p) =>
        p.status === "ACTIVE" ? (
          <StatusPill tone="warning">Active</StatusPill>
        ) : (
          <span className="flex flex-col gap-0.5">
            <StatusPill tone="success">Resolved</StatusPill>
            {p.resolvedDate && <span className="font-mono text-caption text-ink-muted">{formatDay(p.resolvedDate)}</span>}
          </span>
        ),
    },
  ];

  return (
    <section aria-label="Problem list" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-title">Problem list</h2>
        {canManage && (
          <Button onClick={() => setOpen({ kind: "add" })}>
            <Plus size={18} aria-hidden /> Add problem
          </Button>
        )}
      </div>
      <DataTable
        caption="Problem list"
        columns={columns}
        rows={problems.data?.data}
        rowKey={(p) => p.id}
        loading={problems.isPending}
        busy={problems.isPlaceholderData}
        error={problems.isError ? problems.error.message : undefined}
        emptyMessage={canManage ? "No problems recorded. Use Add problem for the first." : "No problems recorded."}
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-2">
            <SearchInput label="Search problems" placeholder="Problem or ICD-10 code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All statuses</option>
              {PROBLEM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROBLEM_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </div>
        }
        pagination={problems.data && { ...problems.data.meta, onPageChange: list.setPage }}
        actions={
          canManage
            ? (p) =>
                p.enteredInError ? null : (
                  <span className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "edit", problem: p })}>
                      Edit
                    </Button>
                    {p.status === "ACTIVE" && (
                      <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "resolve", problem: p })}>
                        Resolve
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "error", problem: p })}>
                      Mark in error
                    </Button>
                  </span>
                )
            : undefined
        }
      />
      {open?.kind === "add" && <ProblemDialog patientId={patientId} onClose={() => setOpen(null)} />}
      {(open?.kind === "edit" || open?.kind === "resolve") && (
        <ProblemDialog key={open.problem.id} patientId={patientId} problem={open.problem} resolve={open.kind === "resolve"} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "error" && <MarkProblemErrorDialog key={open.problem.id} patientId={patientId} problem={open.problem} onClose={() => setOpen(null)} />}
    </section>
  );
}
