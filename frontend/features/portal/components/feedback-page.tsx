"use client";

import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useFeedbackList } from "../hooks/use-portal-extras";
import { CATEGORY_LABELS, type FeedbackKind, type PortalFeedback } from "../types";

// Staff: what patients sent from the portal, newest first.
export function FeedbackPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { kind: "" } });
  const feedback = useFeedbackList({ kind: (list.filters.kind || undefined) as FeedbackKind | undefined, page: list.page, pageSize: 25 });

  const columns: Column<PortalFeedback>[] = [
    { key: "when", header: "Sent", cell: (f) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(f.createdAt, hospital.timezone)}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (f) => (
        <span>
          {f.patient.fullName} <span className="font-mono text-label text-ink-muted">{f.patient.mrn}</span>
        </span>
      ),
    },
    { key: "kind", header: "Type", cell: (f) => (f.kind === "COMPLAINT" ? <StatusPill tone="warning">Complaint</StatusPill> : <StatusPill tone="neutral">Feedback</StatusPill>) },
    { key: "category", header: "About", cell: (f) => CATEGORY_LABELS[f.category] },
    { key: "rating", header: "Rating", cell: (f) => <span className="font-mono">{f.rating} of 5</span> },
    { key: "comment", header: "Comment", cell: (f) => f.comment ?? <span className="text-ink-muted">—</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Portal feedback" description="Ratings, feedback and complaints patients sent from the portal." />
      <DataTable
        caption="Patient feedback"
        columns={columns}
        rows={feedback.data?.data}
        rowKey={(f) => f.id}
        loading={feedback.isPending}
        busy={feedback.isPlaceholderData}
        error={feedback.error?.message}
        emptyMessage="No feedback yet."
        toolbar={
          <Field label="Type" htmlFor="fb-filter">
            <Select id="fb-filter" value={list.filters.kind} onChange={(e) => list.setFilter("kind", e.target.value)}>
              <option value="">All</option>
              <option value="FEEDBACK">Feedback</option>
              <option value="COMPLAINT">Complaints</option>
            </Select>
          </Field>
        }
        pagination={feedback.data && { ...feedback.data.meta, onPageChange: list.setPage }}
      />
    </div>
  );
}
