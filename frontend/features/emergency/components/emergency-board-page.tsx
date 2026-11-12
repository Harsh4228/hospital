"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { TRIAGE_LEVELS, TriageChip } from "@/shared/components/triage-chip";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useEmergencyCases } from "../hooks/use-emergency";
import { EMERGENCY_STATUS, EMERGENCY_STATUSES, type CasesQuery, type EmergencyCaseSummary } from "../types";
import { CaseStatus, CaseWait } from "./case-status";

// The live emergency board: open cases by triage level, then the longest wait. Patients past
// their target time are flagged in words.
export function EmergencyBoardPage() {
  const { hospital } = useSessionInfo();
  const canRegister = usePermission("emergency.register");
  const list = useListState({ filters: { status: "OPEN", level: "" } });
  const cases = useEmergencyCases({
    ...list.query,
    status: list.filters.status as CasesQuery["status"],
    triageLevel: list.filters.level ? Number(list.filters.level) : undefined,
  });
  const overdue = cases.data?.data.filter((c) => c.overdue).length ?? 0;

  const columns: Column<EmergencyCaseSummary>[] = [
    { key: "triage", header: "Triage", sortKey: "triageLevel", cell: (c) => <TriageChip level={c.triageLevel} /> },
    {
      key: "patient",
      header: "Patient",
      cell: (c) => (
        <div className="flex flex-col items-start gap-1">
          <span>
            {c.patientName} <span className="font-mono text-caption text-ink-muted">{c.mrn}</span>
          </span>
          {c.detailsIncomplete && <StatusPill tone="warning">Details to complete</StatusPill>}
        </div>
      ),
    },
    { key: "complaint", header: "Came with", cell: (c) => c.chiefComplaint },
    {
      key: "arrived",
      header: "Arrived",
      sortKey: "arrivalTime",
      cell: (c) => (
        <span className="font-mono text-label whitespace-nowrap">
          {formatDateTime(c.arrivalTime, hospital.timezone)}
          <span className="block text-ink-muted">{c.caseNumber}</span>
        </span>
      ),
    },
    { key: "wait", header: "Wait", cell: (c) => <CaseWait c={c} /> },
    { key: "status", header: "Status", cell: (c) => <CaseStatus status={c.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Emergency"
        description={overdue > 0 ? `${overdue} patient${overdue === 1 ? "" : "s"} past their target time` : "Open cases, most urgent first"}
        actions={
          canRegister && (
            <Link href="/emergency/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> Register patient
            </Link>
          )
        }
      />
      <DataTable
        caption="Emergency cases"
        columns={columns}
        rows={cases.data?.data}
        rowKey={(c) => c.id}
        rowHref={(c) => `/emergency/${c.id}`}
        loading={cases.isPending}
        busy={cases.isPlaceholderData}
        error={cases.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={cases.data && { ...cases.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || list.filters.level || list.filters.status !== "OPEN" ? "No case matches." : "No one is waiting or in treatment."}
        toolbar={
          <>
            <SearchInput label="Search cases" placeholder="Name, MRN, case number or complaint" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Which cases" className="max-w-48" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="OPEN">Open cases</option>
              {EMERGENCY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EMERGENCY_STATUS[s].label}
                </option>
              ))}
              <option value="ALL">All cases</option>
            </Select>
            <Select aria-label="Triage level" className="max-w-48" value={list.filters.level} onChange={(e) => list.setFilter("level", e.target.value)}>
              <option value="">All levels</option>
              {TRIAGE_LEVELS.map((t) => (
                <option key={t.level} value={t.level}>
                  {t.level} {t.name}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}
