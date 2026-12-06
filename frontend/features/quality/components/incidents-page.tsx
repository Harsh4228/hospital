"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useIncidents } from "../hooks/use-quality";
import { INCIDENT_STATUS, INCIDENT_STATUSES, SEVERITIES, SEVERITY, TYPE_LABELS, type Incident, type IncidentSeverity, type IncidentStatus } from "../types";

export function IncidentsPage() {
  const { hospital } = useSessionInfo();
  const canReport = usePermission("quality.incidents.report");
  const list = useListState({ filters: { status: "open", severity: "" } });
  const status = list.filters.status;
  const incidents = useIncidents({
    ...list.query,
    open: status === "open" ? "true" : undefined,
    status: status && status !== "open" ? (status as IncidentStatus) : undefined,
    severity: (list.filters.severity || undefined) as IncidentSeverity | undefined,
  });

  const columns: Column<Incident>[] = [
    { key: "number", header: "Incident", sortKey: "incidentNumber", cell: (r) => <span className="font-mono">{r.incidentNumber}</span> },
    { key: "type", header: "Type", cell: (r) => TYPE_LABELS[r.type] },
    { key: "severity", header: "Harm", sortKey: "severity", cell: (r) => <StatusPill tone={SEVERITY[r.severity].tone}>{SEVERITY[r.severity].label}</StatusPill> },
    { key: "when", header: "When", sortKey: "occurredAt", cell: (r) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.occurredAt, hospital.timezone)}</span> },
    { key: "where", header: "Where", cell: (r) => r.location },
    { key: "capa", header: "Actions open", numeric: true, cell: (r) => r.capas.filter((c) => !c.done).length },
    { key: "status", header: "Status", cell: (r) => <StatusPill tone={INCIDENT_STATUS[r.status].tone}>{INCIDENT_STATUS[r.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Review reported incidents: root cause analysis and corrective actions."
        actions={
          canReport && (
            <Link href="/quality/incidents/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> Report incident
            </Link>
          )
        }
      />
      <DataTable
        caption="Incidents"
        columns={columns}
        rows={incidents.data?.data}
        rowKey={(r) => r.id}
        rowHref={(r) => `/quality/incidents/${r.id}`}
        loading={incidents.isPending}
        busy={incidents.isPlaceholderData}
        error={incidents.error?.message}
        emptyMessage="No incident matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find an incident" placeholder="Incident number or place" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="inc-filter-status">
              <Select id="inc-filter-status" value={status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="open">Open</option>
                {INCIDENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {INCIDENT_STATUS[s].label}
                  </option>
                ))}
                <option value="">All incidents</option>
              </Select>
            </Field>
            <Field label="Harm" htmlFor="inc-filter-severity">
              <Select id="inc-filter-severity" value={list.filters.severity} onChange={(e) => list.setFilter("severity", e.target.value)}>
                <option value="">Any</option>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY[s].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={incidents.data && { ...incidents.data.meta, onPageChange: list.setPage }}
      />
    </>
  );
}
