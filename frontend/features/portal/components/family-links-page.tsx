"use client";

import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useDecideFamilyLink, useFamilyLinks } from "../hooks/use-portal-extras";
import type { FamilyLinkStatus, PortalFamilyLink } from "../types";

const STATUS: Record<FamilyLinkStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Waiting", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Turned down", tone: "neutral" },
  REVOKED: { label: "Switched off", tone: "neutral" },
};

// Front desk: approve a portal user seeing a family member's records. Check the relation with
// the patient (or their ID) before approving.
export function FamilyLinksPage() {
  const { hospital } = useSessionInfo();
  const list = useListState({ filters: { status: "REQUESTED" } });
  const links = useFamilyLinks({ status: (list.filters.status || undefined) as FamilyLinkStatus | undefined, page: list.page, pageSize: 25 });
  const decide = useDecideFamilyLink();
  const act = (l: PortalFamilyLink, decision: "approve" | "reject" | "revoke", done: string) =>
    decide.mutate({ id: l.id, decision, version: l.version }, { onSuccess: () => toast(done) });

  const columns: Column<PortalFamilyLink>[] = [
    { key: "asked", header: "Asked", cell: (l) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(l.requestedAt, hospital.timezone)}</span> },
    {
      key: "account",
      header: "Portal user",
      cell: (l) => (
        <span>
          {l.account.fullName} <span className="font-mono text-label text-ink-muted">{l.account.mrn}</span>
        </span>
      ),
    },
    {
      key: "member",
      header: "Wants to see",
      cell: (l) => (
        <span>
          {l.member.fullName} <span className="font-mono text-label text-ink-muted">{l.member.mrn}</span>
        </span>
      ),
    },
    { key: "relation", header: "Relation", cell: (l) => l.relation },
    { key: "status", header: "Status", cell: (l) => <StatusPill tone={STATUS[l.status].tone}>{STATUS[l.status].label}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Family links" description="Portal users asking to see a family member's records. Check the relation before approving." />
      {decide.error && (
        <Alert tone="critical" title="Not saved">
          {decide.error.message}
        </Alert>
      )}
      <DataTable
        caption="Family link requests"
        columns={columns}
        rows={links.data?.data}
        rowKey={(l) => l.id}
        loading={links.isPending}
        busy={links.isPlaceholderData}
        error={links.error?.message}
        emptyMessage="No requests."
        toolbar={
          <Field label="Status" htmlFor="fl-status">
            <Select id="fl-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="">All</option>
              <option value="REQUESTED">Waiting</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Turned down</option>
              <option value="REVOKED">Switched off</option>
            </Select>
          </Field>
        }
        pagination={links.data && { ...links.data.meta, onPageChange: list.setPage }}
        actions={(l) =>
          l.status === "REQUESTED" ? (
            <span className="flex gap-2">
              <Button size="sm" disabled={decide.isPending} onClick={() => act(l, "approve", "Link approved")}>
                Approve
              </Button>
              <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => act(l, "reject", "Request turned down")}>
                Turn down
              </Button>
            </span>
          ) : l.status === "APPROVED" ? (
            <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => act(l, "revoke", "Link switched off")}>
              Switch off
            </Button>
          ) : null
        }
      />
    </div>
  );
}
