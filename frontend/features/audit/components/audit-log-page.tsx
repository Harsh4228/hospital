"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useAuditLogs } from "../hooks/use-audit-logs";
import { AUDIT_ACTIONS, type AuditAction, type AuditLog } from "../types";

const ACTION_LABELS: Record<AuditAction, string> = {
  read: "Viewed",
  create: "Created",
  update: "Changed",
  delete: "Deleted",
  deactivate: "Deactivated",
  reactivate: "Reactivated",
  login: "Logged in",
  login_failed: "Login failed",
  logout: "Logged out",
  password_change: "Password changed",
  password_reset: "Password reset",
  permissions_change: "Permissions changed",
};

const ACTION_TONES: Partial<Record<AuditAction, Tone>> = {
  login_failed: "critical",
  deactivate: "warning",
  delete: "warning",
  password_reset: "warning",
  permissions_change: "warning",
  create: "success",
  read: "info",
};

function show(value: unknown) {
  if (value === null || value === undefined || value === "") return "empty";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function Changes({ changes }: { changes: AuditLog["changes"] }) {
  if (!changes) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-caption text-primary">Show changes</summary>
      <dl className="mt-1 grid gap-1 text-caption">
        {Object.entries(changes).map(([field, { from, to }]) => (
          <div key={field}>
            <dt className="font-medium">{field}</dt>
            <dd className="font-mono break-all text-ink-muted">
              {show(from)} → {show(to)}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// From the start of the "from" day to the end of the "to" day, in the browser's time zone.
function dayStart(date: string) {
  return date ? new Date(`${date}T00:00:00`).toISOString() : undefined;
}
function dayAfter(date: string) {
  if (!date) return undefined;
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export function AuditLogPage() {
  const { hospital } = useSessionInfo();
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<AuditAction | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const logs = useAuditLogs({
    page,
    pageSize: 50,
    search: debouncedSearch || undefined,
    action: action || undefined,
    from: dayStart(from),
    to: dayAfter(to),
  });

  const filter =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const columns: Column<AuditLog>[] = [
    { key: "when", header: "When", cell: (l) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(l.occurredAt, hospital.timezone)}</span> },
    { key: "who", header: "Who", cell: (l) => l.userName ?? <span className="text-ink-muted">Unknown</span> },
    { key: "action", header: "Action", cell: (l) => <StatusPill tone={ACTION_TONES[l.action] ?? "neutral"}>{ACTION_LABELS[l.action] ?? l.action}</StatusPill> },
    {
      key: "what",
      header: "What",
      cell: (l) => (
        <div className="min-w-60">
          <div>{l.summary ?? `${l.entity} ${l.entityId ?? ""}`}</div>
          <Changes changes={l.changes} />
        </div>
      ),
    },
    { key: "from", header: "From", cell: (l) => <span className="font-mono text-caption text-ink-muted">{l.ip ?? "—"}</span> },
  ];

  return (
    <>
      <PageHeader title="Audit log" description="Who viewed or changed what, and when. Entries cannot be edited or deleted." />
      <div className="flex flex-wrap items-end gap-3">
        <SearchInput label="Search the audit log" placeholder="Search by person or description" value={search} onChange={filter(setSearch)} />
        <Select aria-label="Filter by action" className="max-w-52" value={action} onChange={(e) => filter(setAction)(e.target.value as AuditAction | "")}>
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABELS[a]}
            </option>
          ))}
        </Select>
        <Field label="From" htmlFor="audit-from">
          <Input id="audit-from" type="date" className="w-44" value={from} onChange={(e) => filter(setFrom)(e.target.value)} />
        </Field>
        <Field label="To" htmlFor="audit-to">
          <Input id="audit-to" type="date" className="w-44" value={to} onChange={(e) => filter(setTo)(e.target.value)} />
        </Field>
      </div>
      {logs.isError && <Alert tone="critical" title="Audit log could not load">{logs.error.message}</Alert>}
      <DataTable caption="Audit log" columns={columns} rows={logs.data?.data} rowKey={(l) => l.id} loading={logs.isPending} emptyMessage="No entries match these filters." />
      {logs.data && <Pagination {...logs.data.meta} onPageChange={setPage} />}
    </>
  );
}
