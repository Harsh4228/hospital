"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDay } from "@/shared/lib/format";
import { useMaintenanceDue } from "../hooks/use-assets";
import type { PmSchedule } from "../types";
import { RecordVisitDialog } from "./dialogs";
import { useToday } from "./use-today";

export function DueLabel({ schedule }: { schedule: PmSchedule }) {
  if (!schedule.isActive) return <StatusPill tone="neutral">Switched off</StatusPill>;
  if (schedule.overdue) return <StatusPill tone="warning">{`Overdue ${-schedule.daysUntilDue} d`}</StatusPill>;
  if (schedule.daysUntilDue === 0) return <StatusPill tone="info">Due today</StatusPill>;
  return <StatusPill tone="neutral">{`In ${schedule.daysUntilDue} d`}</StatusPill>;
}

export function MaintenanceDuePage() {
  const canManage = usePermission("assets.manage");
  const today = useToday();
  const list = useListState({ filters: { withinDays: "7" } });
  const due = useMaintenanceDue({ page: list.page, pageSize: 25, search: list.debouncedSearch || undefined, withinDays: Number(list.filters.withinDays) });
  const [visiting, setVisiting] = useState<PmSchedule | null>(null);

  const columns: Column<PmSchedule>[] = [
    {
      key: "asset",
      header: "Asset",
      cell: (s) => (
        <span className="flex flex-col">
          <Link href={`/assets/${s.asset.id}`} className="font-medium text-primary hover:underline">
            {s.asset.name}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{s.asset.assetTag}</span>
        </span>
      ),
    },
    { key: "title", header: "Maintenance", cell: (s) => `${s.title} (every ${s.frequencyDays} d)` },
    { key: "due", header: "Due", cell: (s) => <span className="font-mono text-label">{formatDay(s.nextDueOn)}</span> },
    { key: "state", header: "", cell: (s) => <DueLabel schedule={s} /> },
    { key: "last", header: "Last done", cell: (s) => <span className="font-mono text-label">{formatDay(s.lastDoneOn)}</span> },
  ];

  return (
    <>
      <PageHeader title="Maintenance due" description="Preventive maintenance overdue or due soon, most overdue first." />
      <DataTable
        caption="Maintenance due"
        columns={columns}
        rows={due.data?.data}
        rowKey={(s) => s.id}
        loading={due.isPending}
        busy={due.isPlaceholderData}
        error={due.error?.message}
        emptyMessage="Nothing is due."
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find an asset" placeholder="Tag or name" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="due-window">
              <Select id="due-window" value={list.filters.withinDays} onChange={(e) => list.setFilter("withinDays", e.target.value)}>
                <option value="0">Overdue and today</option>
                <option value="7">Due within 7 days</option>
                <option value="30">Due within 30 days</option>
              </Select>
            </Field>
          </div>
        }
        actions={(s) =>
          canManage ? (
            <Button size="sm" variant="secondary" onClick={() => setVisiting(s)}>
              Record visit
            </Button>
          ) : null
        }
        pagination={due.data && { ...due.data.meta, onPageChange: list.setPage }}
      />
      {visiting && today && <RecordVisitDialog schedule={visiting} today={today} onClose={() => setVisiting(null)} />}
    </>
  );
}
