"use client";

import { Pencil, Plus, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAnnouncements, useDeleteAnnouncement, useEndAnnouncement } from "../hooks/use-sysadmin";
import { ANNOUNCEMENT_KINDS, KIND_LABELS, SEVERITY_LABELS, STATE_LABELS, type Announcement, type AnnouncementKind, type AnnouncementState, type Severity } from "../types";
import { AnnouncementDialog } from "./announcement-dialog";

export const SEVERITY_TONE: Record<Severity, Tone> = { INFO: "info", WARNING: "warning", CRITICAL: "critical" };
const STATE_TONE: Record<AnnouncementState, Tone> = { SCHEDULED: "info", ACTIVE: "primary", ENDED: "neutral" };

export function AnnouncementsPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { kind: "", state: "" } });
  const announcements = useAnnouncements({
    ...list.query,
    kind: (list.filters.kind || undefined) as AnnouncementKind | undefined,
    state: (list.filters.state || undefined) as AnnouncementState | undefined,
  });
  const end = useEndAnnouncement();
  const remove = useDeleteAnnouncement();
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);

  const onEnd = (a: Announcement) =>
    end.mutate({ id: a.id, version: a.version }, { onSuccess: () => toast(`Ended "${a.title}"`), onError: (e) => toast(e.message) });
  const onDelete = (a: Announcement) => {
    if (!window.confirm(`Delete "${a.title}"? It stops showing at once.`)) return;
    remove.mutate({ id: a.id, version: a.version }, { onSuccess: () => toast("Announcement deleted"), onError: (e) => toast(e.message) });
  };

  const columns: Column<Announcement>[] = [
    {
      key: "title",
      header: "Announcement",
      cell: (a) => (
        <span className="flex flex-col">
          <span className="font-medium">{a.title}</span>
          <span className="line-clamp-1 text-caption text-ink-muted">{a.message}</span>
        </span>
      ),
    },
    { key: "kind", header: "Kind", cell: (a) => KIND_LABELS[a.kind] },
    { key: "severity", header: "Severity", cell: (a) => <StatusPill tone={SEVERITY_TONE[a.severity]}>{SEVERITY_LABELS[a.severity]}</StatusPill> },
    {
      key: "when",
      header: "When",
      sortKey: "startsAt",
      cell: (a) => (
        <span className="flex flex-col font-mono text-label">
          <span>{formatDateTime(a.startsAt, hospital.timezone)}</span>
          <span className="text-ink-muted">{a.endsAt ? `to ${formatDateTime(a.endsAt, hospital.timezone)}` : "until ended"}</span>
        </span>
      ),
    },
    { key: "audience", header: "For", cell: (a) => (a.audienceRoleKeys.length ? <span className="font-mono text-label">{a.audienceRoleKeys.join(", ")}</span> : "Everyone") },
    { key: "state", header: "Status", cell: (a) => <StatusPill tone={STATE_TONE[a.state]}>{STATE_LABELS[a.state]}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Announcements"
        description="Banners shown to logged-in staff, including planned-maintenance notices. Limit one to roles, or leave it for everyone."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus size={18} aria-hidden /> Post announcement
          </Button>
        }
      />
      <DataTable
        caption="Announcements"
        columns={columns}
        rows={announcements.data?.data}
        rowKey={(a) => a.id}
        loading={announcements.isPending}
        busy={announcements.isPlaceholderData}
        error={announcements.error?.message}
        emptyMessage="No announcements. Post one to show a banner to staff."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find an announcement" placeholder="Title or message" value={list.search} onChange={list.setSearch} />
            <Field label="Kind" htmlFor="ann-filter-kind">
              <Select id="ann-filter-kind" value={list.filters.kind} onChange={(e) => list.setFilter("kind", e.target.value)}>
                <option value="">All kinds</option>
                {ANNOUNCEMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status" htmlFor="ann-filter-state">
              <Select id="ann-filter-state" value={list.filters.state} onChange={(e) => list.setFilter("state", e.target.value)}>
                <option value="">Any status</option>
                <option value="ACTIVE">Live</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="ENDED">Ended</option>
              </Select>
            </Field>
          </div>
        }
        actions={(a) => (
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditing(a)} aria-label={`Edit ${a.title}`}>
              <Pencil size={16} aria-hidden /> Edit
            </Button>
            {a.state !== "ENDED" && (
              <Button size="sm" variant="secondary" onClick={() => onEnd(a)} disabled={end.isPending} aria-label={`End ${a.title}`}>
                <Square size={16} aria-hidden /> End now
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => onDelete(a)} disabled={remove.isPending} aria-label={`Delete ${a.title}`}>
              <Trash2 size={16} aria-hidden /> Delete
            </Button>
          </span>
        )}
        pagination={announcements.data && { ...announcements.data.meta, onPageChange: list.setPage }}
      />
      {editing && <AnnouncementDialog announcement={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
