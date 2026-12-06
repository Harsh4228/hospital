"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBackups } from "../hooks/use-sysadmin";
import { BACKUP_STATUS_LABELS, BACKUP_STATUSES, BACKUP_TYPE_LABELS, BACKUP_TYPES, type BackupRun, type BackupStatus, type BackupType } from "../types";
import { BackupDialog } from "./backup-dialog";

export const formatSize = (mb: number | null) => (mb === null ? "—" : mb >= 1024 ? `${(mb / 1024).toLocaleString("en-IN", { maximumFractionDigits: 1 })} GB` : `${mb} MB`);

export function BackupStatusPill({ status }: { status: BackupStatus }) {
  return <StatusPill tone={status === "SUCCESS" ? "success" : "critical"}>{BACKUP_STATUS_LABELS[status]}</StatusPill>;
}

export function BackupsPage() {
  const { hospital } = useSessionInfo();
  const canRecord = usePermission("sysadmin.backups.manage");
  const list = useListState({ filters: { type: "", status: "" } });
  const backups = useBackups({
    ...list.query,
    type: (list.filters.type || undefined) as BackupType | undefined,
    status: (list.filters.status || undefined) as BackupStatus | undefined,
  });
  const [recording, setRecording] = useState(false);

  const columns: Column<BackupRun>[] = [
    { key: "ranAt", header: "Ran at", sortKey: "ranAt", cell: (b) => <span className="font-mono text-label">{formatDateTime(b.ranAt, hospital.timezone)}</span> },
    { key: "type", header: "Type", cell: (b) => BACKUP_TYPE_LABELS[b.type] },
    { key: "status", header: "Result", cell: (b) => <BackupStatusPill status={b.status} /> },
    { key: "size", header: "Size", numeric: true, cell: (b) => <span className="font-mono">{formatSize(b.sizeMb)}</span> },
    {
      key: "location",
      header: "Location",
      cell: (b) => (
        <span className="flex flex-col">
          <span>{b.location ?? "—"}</span>
          {b.note && <span className="text-caption text-ink-muted">{b.note}</span>}
        </span>
      ),
    },
    { key: "by", header: "Recorded by", cell: (b) => b.recordedBy.name ?? "—" },
  ];

  return (
    <>
      <PageHeader
        title="Backups"
        description="Each backup run and restore test, as recorded by IT. System status warns when the last successful backup is more than a day old."
        actions={
          canRecord && (
            <Button onClick={() => setRecording(true)}>
              <Plus size={18} aria-hidden /> Record backup run
            </Button>
          )
        }
      />
      <DataTable
        caption="Backup runs"
        columns={columns}
        rows={backups.data?.data}
        rowKey={(b) => b.id}
        loading={backups.isPending}
        busy={backups.isPlaceholderData}
        error={backups.error?.message}
        emptyMessage="No backup runs recorded yet."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a run" placeholder="Location or note" value={list.search} onChange={list.setSearch} />
            <Field label="Type" htmlFor="bk-filter-type">
              <Select id="bk-filter-type" value={list.filters.type} onChange={(e) => list.setFilter("type", e.target.value)}>
                <option value="">All types</option>
                {BACKUP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {BACKUP_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Result" htmlFor="bk-filter-status">
              <Select id="bk-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">Any result</option>
                {BACKUP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {BACKUP_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={backups.data && { ...backups.data.meta, onPageChange: list.setPage }}
      />
      {recording && <BackupDialog onClose={() => setRecording(false)} />}
    </>
  );
}
