"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddCapa, useIncident, useSetCapaDone, useUpdateIncident } from "../hooks/use-quality";
import { capaSchema, capaToBody } from "../schemas/quality-schemas";
import { INCIDENT_STATUS, INCIDENT_STATUSES, SEVERITY, TYPE_LABELS, type Incident, type IncidentCapa, type IncidentStatus } from "../types";

const NEXT_ACTION: Partial<Record<IncidentStatus, string>> = { UNDER_REVIEW: "Start review", RCA: "Start root cause analysis", CLOSED: "Close incident" };

function ReviewCard({ incident }: { incident: Incident }) {
  const update = useUpdateIncident(incident.id);
  const [rca, setRca] = useState(incident.rcaNotes ?? "");
  const next = INCIDENT_STATUSES[INCIDENT_STATUSES.indexOf(incident.status) + 1];
  const save = (status?: IncidentStatus) =>
    update.mutate(
      { version: incident.version, status, rcaNotes: rca.trim() || null },
      { onSuccess: (i) => toast(status ? `Incident moved to ${INCIDENT_STATUS[i.status].label.toLowerCase()}` : "RCA notes saved") },
    );
  return (
    <Card title="Review">
      <div className="flex flex-col gap-3">
        {update.error && (
          <Alert tone="warning" title="Not saved">
            {update.error.message}
          </Alert>
        )}
        <Field label="Root cause analysis" htmlFor="inc-rca" hint="Causes found and contributing factors. Needed before closing.">
          <Textarea id="inc-rca" rows={6} value={rca} onChange={(e) => setRca(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => save()} disabled={update.isPending}>
            Save notes
          </Button>
          {next && (
            <Button onClick={() => save(next)} disabled={update.isPending}>
              {NEXT_ACTION[next]}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function CapaCard({ incident, canManage }: { incident: Incident; canManage: boolean }) {
  const add = useAddCapa(incident.id);
  const setDone = useSetCapaDone(incident.id);
  const open = canManage && incident.status !== "CLOSED";
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.input<typeof capaSchema>, unknown, z.output<typeof capaSchema>>({ resolver: zodResolver(capaSchema), defaultValues: { action: "", owner: "", dueOn: "" } });
  const submit = handleSubmit((v) =>
    add.mutate(capaToBody(v), {
      onSuccess: () => {
        reset();
        toast("Corrective action added");
      },
    }),
  );
  const columns: Column<IncidentCapa>[] = [
    { key: "action", header: "Action", cell: (c) => c.action },
    { key: "owner", header: "Owner", cell: (c) => c.owner },
    { key: "due", header: "Due", cell: (c) => <span className="font-mono text-label">{formatDay(c.dueOn)}</span> },
    {
      key: "state",
      header: "Status",
      cell: (c) => (c.done ? <StatusPill tone="success">Done</StatusPill> : c.overdue ? <StatusPill tone="warning">Overdue</StatusPill> : <StatusPill tone="info">Open</StatusPill>),
    },
  ];
  return (
    <Card title="Corrective and preventive actions">
      <div className="flex flex-col gap-4">
        {(add.error || setDone.error) && (
          <Alert tone="warning" title="Not saved">
            {(add.error ?? setDone.error)?.message}
          </Alert>
        )}
        <DataTable
          caption="Corrective actions"
          columns={columns}
          rows={incident.capas}
          rowKey={(c) => c.id}
          emptyMessage="No actions yet."
          actions={
            open
              ? (c) => (
                  <Button variant="ghost" size="sm" disabled={setDone.isPending} onClick={() => setDone.mutate({ capaId: c.id, version: c.version, done: !c.done })}>
                    {c.done ? "Reopen" : "Mark done"}
                  </Button>
                )
              : undefined
          }
        />
        {open && (
          <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <Field label="Action" htmlFor="capa-action" required error={errors.action?.message}>
              <Input id="capa-action" invalid={!!errors.action} {...register("action")} />
            </Field>
            <Field label="Owner" htmlFor="capa-owner" required error={errors.owner?.message}>
              <Input id="capa-owner" invalid={!!errors.owner} {...register("owner")} />
            </Field>
            <Field label="Due on" htmlFor="capa-due" required error={errors.dueOn?.message}>
              <DatePicker id="capa-due" invalid={!!errors.dueOn} {...register("dueOn")} />
            </Field>
            <Button type="submit" disabled={add.isPending}>
              Add action
            </Button>
          </form>
        )}
      </div>
    </Card>
  );
}

export function IncidentDetailPage({ incidentId }: { incidentId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("quality.manage");
  const incident = useIncident(incidentId);
  if (incident.isPending) return <PageSkeleton />;
  if (incident.error) return <Alert tone="critical" title="Incident not loaded">{incident.error.message}</Alert>;
  const i = incident.data;
  return (
    <>
      <PageHeader title={`Incident ${i.incidentNumber}`} description={`${TYPE_LABELS[i.type]} at ${i.location}`} />
      <div className="flex flex-col gap-4">
        <Card title="Report">
          <DetailList>
            <DetailRow label="Status">
              <StatusPill tone={INCIDENT_STATUS[i.status].tone}>{INCIDENT_STATUS[i.status].label}</StatusPill>
            </DetailRow>
            <DetailRow label="Harm">
              <StatusPill tone={SEVERITY[i.severity].tone}>{SEVERITY[i.severity].label}</StatusPill>
            </DetailRow>
            <DetailRow label="When">
              <span className="font-mono">{formatDateTime(i.occurredAt, hospital.timezone)}</span>
            </DetailRow>
            <DetailRow label="Where">{i.location}</DetailRow>
            <DetailRow label="Patient">
              {i.patient && (
                <span>
                  {i.patient.fullName} <span className="font-mono text-label text-ink-muted">{i.patient.mrn}</span>
                </span>
              )}
            </DetailRow>
            <DetailRow label="Reported by">{i.anonymous ? "Anonymous" : i.reportedByName}</DetailRow>
            <DetailRow label="Description">
              <span className="whitespace-pre-wrap">{i.description}</span>
            </DetailRow>
            {i.status === "CLOSED" && <DetailRow label="Closed">{formatDateTime(i.closedAt, hospital.timezone)}</DetailRow>}
          </DetailList>
        </Card>
        {canManage && i.status !== "CLOSED" ? (
          <ReviewCard key={i.version} incident={i} />
        ) : (
          i.rcaNotes && (
            <Card title="Root cause analysis">
              <p className="whitespace-pre-wrap">{i.rcaNotes}</p>
            </Card>
          )
        )}
        <CapaCard incident={i} canManage={canManage} />
      </div>
    </>
  );
}
