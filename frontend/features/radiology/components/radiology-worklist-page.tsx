"use client";

import { ExternalLink, Plus } from "lucide-react";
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
import { useRadiologyOrders } from "../hooks/use-radiology";
import { MODALITIES, MODALITY_LABELS, ORDER_STATUSES, PRIORITY_INFO, SOURCE_LABELS, STATUS_INFO, type Modality, type RadiologyOrderStatus, type RadiologyOrderSummary } from "../types";

const STATUS_FILTERS: { value: RadiologyOrderStatus | "OPEN" | ""; label: string }[] = [
  { value: "OPEN", label: "On the worklist" },
  ...ORDER_STATUSES.map((s) => ({ value: s, label: STATUS_INFO[s].label })),
  { value: "", label: "All orders" },
];

// The radiology worklist: studies by status, from ordered to released, newest first.
export function RadiologyWorklistPage() {
  const { hospital } = useSessionInfo();
  const canOrder = usePermission("radiology.orders.create");
  const list = useListState({ filters: { status: "OPEN", modality: "" } });
  const orders = useRadiologyOrders({
    ...list.query,
    status: (list.filters.status || undefined) as RadiologyOrderStatus | "OPEN" | undefined,
    modality: (list.filters.modality || undefined) as Modality | undefined,
  });

  const columns: Column<RadiologyOrderSummary>[] = [
    {
      key: "accession",
      header: "Accession",
      sortKey: "accessionNumber",
      cell: (o) => (
        <Link href={`/radiology/orders/${o.id}`} className="font-mono text-label text-primary hover:underline">
          {o.accessionNumber}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      cell: (o) => (
        <span className="flex flex-col">
          <span className="font-medium">{o.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{o.patient.mrn}</span>
        </span>
      ),
    },
    {
      key: "study",
      header: "Study",
      cell: (o) => (
        <span className="flex flex-col">
          <span>{o.studyName}</span>
          <span className="text-caption text-ink-muted">
            {MODALITY_LABELS[o.modality]} · {SOURCE_LABELS[o.source]}
            {o.bodyPart ? ` · ${o.bodyPart}` : ""}
          </span>
        </span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortKey: "priority",
      cell: (o) => <StatusPill tone={PRIORITY_INFO[o.priority].tone}>{PRIORITY_INFO[o.priority].label}</StatusPill>,
    },
    {
      key: "when",
      header: "Scheduled",
      sortKey: "scheduledAt",
      cell: (o) =>
        o.scheduledAt ? (
          <span className="flex flex-col">
            <span className="font-mono text-label whitespace-nowrap">{formatDateTime(o.scheduledAt, hospital.timezone)}</span>
            {o.scheduledRoom && <span className="text-caption text-ink-muted">{o.scheduledRoom}</span>}
          </span>
        ) : (
          <span className="text-ink-muted">Not booked</span>
        ),
    },
    {
      key: "ordered",
      header: "Ordered",
      sortKey: "createdAt",
      cell: (o) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(o.createdAt, hospital.timezone)}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (o) => <StatusPill tone={STATUS_INFO[o.status].tone}>{STATUS_INFO[o.status].label}</StatusPill>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Radiology worklist"
        description="Imaging studies from order to released report"
        actions={
          canOrder && (
            <Link href="/radiology/orders/new" className={buttonClass("primary")}>
              <Plus size={18} aria-hidden /> Order imaging
            </Link>
          )
        }
      />
      <DataTable
        caption="Imaging orders"
        columns={columns}
        rows={orders.data?.data}
        rowKey={(o) => o.id}
        loading={orders.isPending}
        busy={orders.isPlaceholderData}
        error={orders.error?.message}
        emptyMessage={list.filters.status === "OPEN" ? "Nothing on the worklist. New orders from OPD and the wards appear here." : "No imaging order matches."}
        sort={list.sort}
        onSortChange={list.setSort}
        rowHref={(o) => `/radiology/orders/${o.id}`}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Search imaging orders" placeholder="Accession, study, patient name or MRN" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="rad-status">
              <Select id="rad-status" className="max-w-56" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                {STATUS_FILTERS.map((f) => (
                  <option key={f.value || "all"} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Modality" htmlFor="rad-modality">
              <Select id="rad-modality" className="max-w-44" value={list.filters.modality} onChange={(e) => list.setFilter("modality", e.target.value)}>
                <option value="">All</option>
                {MODALITIES.map((m) => (
                  <option key={m} value={m}>
                    {MODALITY_LABELS[m]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        actions={(o) =>
          o.viewerUrl ? (
            <a href={o.viewerUrl} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
              <ExternalLink size={16} aria-hidden /> Open images
            </a>
          ) : null
        }
        pagination={orders.data && { ...orders.data.meta, onPageChange: list.setPage }}
      />
    </>
  );
}
