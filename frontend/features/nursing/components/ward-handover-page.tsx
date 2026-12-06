"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAcknowledgeHandover, usePendingHandovers, useWardHandovers } from "../hooks/use-nursing";
import { HANDOVER_STATUS, SHIFT_LABELS, type PendingHandover, type WardHandoverPatient } from "../types";

// Handovers given to the current user that they have not acknowledged yet.
function WaitingForMe() {
  const { hospital } = useSessionInfo();
  const pending = usePendingHandovers();
  const ack = useAcknowledgeHandover();
  if (!pending.data || pending.data.length === 0) return null;

  const columns: Column<PendingHandover>[] = [
    { key: "bed", header: "Bed", cell: (h) => <span className="font-mono">{h.bedCode}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (h) => (
        <span className="flex flex-col">
          <span className="font-medium">{h.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{h.patient.mrn}</span>
        </span>
      ),
    },
    {
      key: "shift",
      header: "Shift",
      cell: (h) => (
        <span className="flex flex-col">
          <span>{SHIFT_LABELS[h.shift]}</span>
          <span className="font-mono text-caption text-ink-muted">{formatDay(h.shiftDate)}</span>
        </span>
      ),
    },
    { key: "from", header: "Handed by", cell: (h) => h.handedBy.name },
    { key: "at", header: "Written", cell: (h) => <span className="font-mono text-label">{formatDateTime(h.createdAt, hospital.timezone)}</span> },
  ];

  return (
    <Card title="Waiting for your acknowledgement" description="Read each handover with the patient, then acknowledge it.">
      {ack.error && (
        <Alert tone="warning" title="Not acknowledged">
          {ack.error.message}
        </Alert>
      )}
      <DataTable
        caption="Handovers waiting for your acknowledgement"
        columns={columns}
        rows={pending.data}
        rowKey={(h) => h.id}
        actions={(h) => (
          <span className="flex justify-end gap-1">
            <Link href={`/nursing/handover/${h.admissionId}`} className={buttonClass("ghost", "sm")}>
              Read handover
            </Link>
            <Button size="sm" variant="secondary" disabled={ack.isPending} onClick={() => ack.mutate(h, { onSuccess: () => toast("Handover acknowledged") })}>
              Acknowledge
            </Button>
          </span>
        )}
      />
    </Card>
  );
}

// The ward handover list: every patient lying in one ward now, with the last handover for each
// and whether this shift's handover is written. `mode` chooses where a row opens.
export function WardHandoverPage({ mode = "handover" }: { mode?: "handover" | "intake-output" }) {
  const { hospital } = useSessionInfo();
  const [wardId, setWardId] = useState("");
  const ward = useWardHandovers(wardId);
  const canHandover = usePermission("nursing.handover.manage");
  const d = ward.data;

  const columns: Column<WardHandoverPatient>[] = [
    { key: "bed", header: "Bed", cell: (p) => <span className="font-mono">{p.bedCode}</span>, sortValue: (p) => p.bedCode },
    {
      key: "patient",
      header: "Patient",
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-medium">{p.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{p.patient.mrn}</span>
        </span>
      ),
      sortValue: (p) => p.patient.fullName,
    },
    {
      key: "last",
      header: "Last handover",
      cell: (p) => {
        const h = p.lastHandover;
        if (!h) return <span className="text-ink-muted">None yet</span>;
        return (
          <span className="flex flex-col gap-0.5">
            <span>
              {SHIFT_LABELS[h.shift]} · <span className="font-mono">{formatDay(h.shiftDate)}</span>
            </span>
            <span className="text-caption text-ink-muted">
              {h.handedBy.name} to {h.receivedBy.name}
            </span>
            <span className="line-clamp-2 text-label text-ink-muted">{h.situation}</span>
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => (
        <span className="flex flex-col items-start gap-1">
          {p.lastHandover ? (
            <StatusPill tone={HANDOVER_STATUS[p.lastHandover.status].tone}>{HANDOVER_STATUS[p.lastHandover.status].label}</StatusPill>
          ) : null}
          {p.handedOverThisShift ? <StatusPill tone="success">Written this shift</StatusPill> : <StatusPill tone="neutral">Not written this shift</StatusPill>}
        </span>
      ),
    },
  ];

  const title = mode === "handover" ? "Shift handover" : "Intake and output";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        description={d ? `${d.shiftLabel} shift, ${formatDay(d.shiftDate)}` : mode === "handover" ? "SBAR handover for each patient on the ward" : "Fluid balance chart for each patient on the ward"}
      />
      {mode === "handover" && canHandover && <WaitingForMe />}
      {ward.isError && (
        <Alert tone="critical" title="The ward list could not load">
          {ward.error.message}
        </Alert>
      )}
      <DataTable
        caption={d?.ward ? `Patients on ${d.ward.name}` : "Patients on the ward"}
        columns={mode === "handover" ? columns : columns.filter((c) => c.key === "bed" || c.key === "patient")}
        rows={d?.patients}
        rowKey={(p) => p.admissionId}
        loading={ward.isPending}
        busy={ward.isPlaceholderData}
        emptyMessage={d && !d.ward ? "No wards are set up yet." : "No admitted patients on this ward."}
        rowHref={(p) => `/nursing/${mode}/${p.admissionId}`}
        toolbar={
          <Field label="Ward" htmlFor="handover-ward">
            <Select id="handover-ward" className="max-w-64" value={wardId || d?.ward?.id || ""} onChange={(e) => setWardId(e.target.value)}>
              {d?.wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
        }
        actions={(p) => (
          <Link href={`/nursing/${mode}/${p.admissionId}`} className={buttonClass("ghost", "sm")}>
            {mode === "handover" ? "Open handover" : "Open chart"}
          </Link>
        )}
      />
      {d && <p className="text-caption text-ink-muted">Times are hospital time ({hospital.timezone}).</p>}
    </div>
  );
}
