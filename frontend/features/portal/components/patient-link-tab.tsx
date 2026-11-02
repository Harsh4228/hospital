"use client";

import { Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Input } from "@/shared/components/field";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateLink, usePortalLinks, useRevokeLink } from "../hooks/use-portal";
import type { LinkStatus, PortalLink } from "../types";

const STATUS: Record<LinkStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  REVOKED: { label: "Switched off", tone: "neutral" },
  LOCKED: { label: "Locked: wrong details", tone: "warning" },
};

// Patient record tab: share a read-only link to the patient's own bills, receipts and
// appointments, see whether it was opened, and switch it off.
export function PatientLinkTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("portal.links.manage");
  const links = usePortalLinks(patientId);
  const create = useCreateLink(patientId);
  const revoke = useRevokeLink(patientId);
  const [url, setUrl] = useState<string | null>(null);

  const share = () =>
    create.mutate(undefined, {
      onSuccess: (link) => setUrl(`${window.location.origin}/my/${link.token}`),
    });

  const copy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  };

  const columns: Column<PortalLink>[] = [
    { key: "made", header: "Shared", cell: (l) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(l.createdAt, hospital.timezone)}</span> },
    { key: "by", header: "By", cell: (l) => l.createdBy?.name ?? <span className="text-ink-muted">—</span> },
    { key: "expires", header: "Valid until", cell: (l) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(l.expiresAt, hospital.timezone)}</span> },
    {
      key: "opened",
      header: "Opened",
      cell: (l) => (l.openCount > 0 ? `${l.openCount} time${l.openCount === 1 ? "" : "s"}, last ${formatDateTime(l.lastOpenedAt, hospital.timezone)}` : <span className="text-ink-muted">Not yet</span>),
    },
    { key: "status", header: "Status", cell: (l) => <StatusPill tone={STATUS[l.status].tone}>{STATUS[l.status].label}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-ink-muted">
        The patient sees their bills, receipts, what is due and their appointments, read-only. To open the link they enter their date of birth and the
        last 4 digits of their phone number. Send it only to the patient&apos;s own phone or email.
      </p>
      {canManage && (
        <div>
          <Button onClick={share} disabled={create.isPending}>
            <Link2 size={18} aria-hidden /> Share a link
          </Button>
        </div>
      )}
      {create.error && (
        <Alert tone="critical" title="Not shared">
          {create.error.message}
        </Alert>
      )}
      {url && (
        <Alert tone="info" title="Copy the link now">
          <span className="flex flex-col gap-2">
            It is shown only once. If it is lost, switch it off and share a new one.
            <span className="flex flex-wrap gap-2">
              <Input aria-label="Link for the patient" readOnly value={url} className="max-w-xl font-mono text-label" onFocus={(e) => e.currentTarget.select()} />
              <Button variant="secondary" onClick={copy}>
                <Copy size={18} aria-hidden /> Copy link
              </Button>
            </span>
          </span>
        </Alert>
      )}
      <DataTable
        caption="Links shared with this patient"
        columns={columns}
        rows={links.data}
        rowKey={(l) => l.id}
        loading={links.isPending}
        error={links.error?.message}
        emptyMessage="No link shared yet."
        actions={
          canManage
            ? (l) =>
                l.status === "ACTIVE" ? (
                  <Button variant="ghost" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate(l.id, { onSuccess: () => toast("Link switched off") })}>
                    Switch off
                  </Button>
                ) : null
            : undefined
        }
      />
    </div>
  );
}
