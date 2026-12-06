"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useBreakdowns } from "../hooks/use-assets";
import { BREAKDOWN_STATUS, type Breakdown } from "../types";
import { AssignBreakdownDialog, ReportBreakdownDialog, ResolveBreakdownDialog } from "./dialogs";

export const formatDowntime = (minutes: number | null) => (minutes === null ? "—" : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

export function BreakdownActions({ breakdown, onAssign, onResolve }: { breakdown: Breakdown; onAssign: () => void; onResolve: () => void }) {
  if (breakdown.status === "RESOLVED") return null;
  return (
    <span className="flex gap-2">
      <Button size="sm" variant="secondary" onClick={onAssign}>
        Assign
      </Button>
      <Button size="sm" variant="secondary" onClick={onResolve}>
        Resolve
      </Button>
    </span>
  );
}

export function breakdownColumns(): Column<Breakdown>[] {
  return [
    {
      key: "asset",
      header: "Asset",
      cell: (b) => (
        <span className="flex flex-col">
          <Link href={`/assets/${b.asset.id}`} className="font-medium text-primary hover:underline">
            {b.asset.name}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{b.asset.assetTag}</span>
        </span>
      ),
    },
    {
      key: "fault",
      header: "Fault",
      cell: (b) => (
        <span className="flex flex-col">
          <span>{b.description}</span>
          {b.resolution && <span className="text-caption text-ink-muted">Fixed: {b.resolution}</span>}
        </span>
      ),
    },
    {
      key: "reported",
      header: "Reported",
      sortKey: "reportedAt",
      cell: (b) => (
        <span className="flex flex-col">
          <span className="font-mono text-label">{formatDateTime(b.reportedAt)}</span>
          <span className="text-caption text-ink-muted">{b.reportedBy.name ?? ""}</span>
        </span>
      ),
    },
    { key: "assigned", header: "With", cell: (b) => b.assignedTo ?? "—" },
    { key: "downtime", header: "Downtime", cell: (b) => <span className="font-mono">{formatDowntime(b.downtimeMinutes)}</span> },
    { key: "cost", header: "Cost", cell: (b) => <span className="font-mono">{b.costPaise ? formatMoney(b.costPaise) : "—"}</span> },
    { key: "status", header: "Status", cell: (b) => <StatusPill tone={BREAKDOWN_STATUS[b.status].tone}>{BREAKDOWN_STATUS[b.status].label}</StatusPill> },
  ];
}

export function BreakdownsPage() {
  const canManage = usePermission("assets.manage");
  const canReport = usePermission("assets.report");
  const list = useListState({ filters: { show: "unresolved" } });
  const breakdowns = useBreakdowns({
    ...list.query,
    unresolved: list.filters.show === "unresolved" ? "true" : undefined,
    status: list.filters.show === "RESOLVED" ? "RESOLVED" : undefined,
  });
  const [reporting, setReporting] = useState(false);
  const [assigning, setAssigning] = useState<Breakdown | null>(null);
  const [resolving, setResolving] = useState<Breakdown | null>(null);

  return (
    <>
      <PageHeader
        title="Breakdowns"
        description="Faulty equipment reported by staff, and its repair."
        actions={
          canReport && (
            <Button onClick={() => setReporting(true)}>
              <Plus size={18} aria-hidden /> Report breakdown
            </Button>
          )
        }
      />
      <DataTable
        caption="Breakdowns"
        columns={breakdownColumns()}
        rows={breakdowns.data?.data}
        rowKey={(b) => b.id}
        loading={breakdowns.isPending}
        busy={breakdowns.isPlaceholderData}
        error={breakdowns.error?.message}
        emptyMessage="No breakdowns."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a breakdown" placeholder="Fault, asset tag or name" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="bd-filter">
              <Select id="bd-filter" value={list.filters.show} onChange={(e) => list.setFilter("show", e.target.value)}>
                <option value="unresolved">Open and assigned</option>
                <option value="RESOLVED">Resolved</option>
                <option value="">All</option>
              </Select>
            </Field>
          </div>
        }
        actions={(b) => (canManage ? <BreakdownActions breakdown={b} onAssign={() => setAssigning(b)} onResolve={() => setResolving(b)} /> : null)}
        pagination={breakdowns.data && { ...breakdowns.data.meta, onPageChange: list.setPage }}
      />
      {reporting && <ReportBreakdownDialog onClose={() => setReporting(false)} />}
      {assigning && <AssignBreakdownDialog breakdown={assigning} onClose={() => setAssigning(null)} />}
      {resolving && <ResolveBreakdownDialog breakdown={resolving} onClose={() => setResolving(null)} />}
    </>
  );
}
