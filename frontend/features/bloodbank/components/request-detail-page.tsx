"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useBloodRequest, useCancelBloodRequest, useCrossmatch, useIssueUnit, useRecordReaction, useUnits } from "../hooks/use-bloodbank";
import { crossmatchSchema, reactionSchema, reactionToBody, reasonSchema, type ReactionFormInput, type ReactionFormValues } from "../schemas/bloodbank-schemas";
import { COMPONENT_LABELS, GROUP_LABELS, REQUEST_STATUS, SEVERITY_LABELS, URGENCY, type BloodRequest, type BloodUnit } from "../types";

type Crossmatch = BloodRequest["crossmatches"][number];

// The newest cross-match of each bag decides whether it may be issued.
function latestByUnit(request: BloodRequest) {
  const latest = new Map<string, Crossmatch>();
  for (const c of [...request.crossmatches].sort((a, b) => b.testedAt.localeCompare(a.testedAt))) if (!latest.has(c.unitId)) latest.set(c.unitId, c);
  return latest;
}

export function CrossmatchDialog({ request, unit, onClose }: { request: BloodRequest; unit: BloodUnit; onClose: () => void }) {
  const crossmatch = useCrossmatch(request.id);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof crossmatchSchema>, unknown, z.output<typeof crossmatchSchema>>({
    resolver: zodResolver(crossmatchSchema),
    defaultValues: { result: "" as "COMPATIBLE", note: "" },
  });
  const submit = handleSubmit((values) =>
    crossmatch.mutate(
      { unitId: unit.id, ...values },
      {
        onSuccess: () => {
          toast(`Cross-match of ${unit.bagNumber} recorded`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cross-match bag ${unit.bagNumber}`}
      description={`${GROUP_LABELS[unit.bloodGroup]} ${COMPONENT_LABELS[unit.component]} against ${request.patient.fullName} (${GROUP_LABELS[request.bloodGroup]}). Recorded under your name.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="crossmatch-form" disabled={crossmatch.isPending}>
            Record result
          </Button>
        </>
      }
    >
      <form id="crossmatch-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {crossmatch.error && (
          <Alert tone="critical" title="Not recorded">
            {crossmatch.error.message}
          </Alert>
        )}
        <Field label="Result" htmlFor="xm-result" required error={errors.result?.message}>
          <Select id="xm-result" invalid={!!errors.result} {...register("result")}>
            <option value="">Choose</option>
            <option value="COMPATIBLE">Compatible</option>
            <option value="INCOMPATIBLE">Incompatible</option>
          </Select>
        </Field>
        <Field label="Note (optional)" htmlFor="xm-note">
          <Input id="xm-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function IssueDialog({ request, unitId, bagNumber, onClose }: { request: BloodRequest; unitId: string; bagNumber: string; onClose: () => void }) {
  const issue = useIssueUnit();
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Issue bag ${bagNumber}?`}
      description={`To ${request.patient.fullName} (${request.patient.mrn}). Check the bag label against the patient's wristband at the bedside.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={issue.isPending}
            onClick={() =>
              issue.mutate(
                { request, unitId },
                {
                  onSuccess: () => {
                    toast(`Bag ${bagNumber} issued`);
                    onClose();
                  },
                },
              )
            }
          >
            Issue bag
          </Button>
        </>
      }
    >
      {issue.error && (
        <Alert tone="critical" title="Not issued">
          {issue.error.message}
        </Alert>
      )}
    </Dialog>
  );
}

function ReactionDialog({ request, onClose }: { request: BloodRequest; onClose: () => void }) {
  const record = useRecordReaction(request.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ReactionFormInput, unknown, ReactionFormValues>({
    resolver: zodResolver(reactionSchema),
    defaultValues: { unitId: request.issuedUnits.length === 1 ? request.issuedUnits[0]!.id : "", reaction: "", severity: "MILD", occurredAt: "", note: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    record.mutate(reactionToBody(values), {
      onSuccess: () => {
        toast("Transfusion reaction recorded");
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["unitId", "reaction", "severity", "occurredAt", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record transfusion reaction"
      description="Stop the transfusion first. The record is kept for good."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" form="reaction-form" disabled={record.isPending}>
            Record reaction
          </Button>
        </>
      }
    >
      <form id="reaction-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not recorded">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bag" htmlFor="rx-unit" required error={errors.unitId?.message}>
            <Select id="rx-unit" invalid={!!errors.unitId} {...register("unitId")}>
              <option value="">Choose</option>
              {request.issuedUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.bagNumber}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Severity" htmlFor="rx-severity">
            <Select id="rx-severity" {...register("severity")}>
              {(["MILD", "MODERATE", "SEVERE"] as const).map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Reaction" htmlFor="rx-reaction" required error={errors.reaction?.message} hint="e.g. Fever and chills, Urticaria, Breathlessness">
          <Input id="rx-reaction" invalid={!!errors.reaction} {...register("reaction")} />
        </Field>
        <Field label="When" htmlFor="rx-at" required error={errors.occurredAt?.message}>
          <DateTimePicker id="rx-at" className="font-mono" invalid={!!errors.occurredAt} {...register("occurredAt")} />
        </Field>
        <Field label="Note (optional)" htmlFor="rx-note">
          <Input id="rx-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function CancelRequestDialog({ request, onClose }: { request: BloodRequest; onClose: () => void }) {
  const cancel = useCancelBloodRequest();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof reasonSchema>, unknown, z.output<typeof reasonSchema>>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    cancel.mutate(
      { request, reason },
      {
        onSuccess: () => {
          toast(`Request ${request.requestNumber} cancelled`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Cancel request ${request.requestNumber}?`}
      description="Bags already issued stay issued."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep the request
          </Button>
          <Button variant="danger" type="submit" form="cancel-request-form" disabled={cancel.isPending}>
            Cancel request
          </Button>
        </>
      }
    >
      <form id="cancel-request-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {cancel.error && (
          <Alert tone="critical" title="Not cancelled">
            {cancel.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="cancel-request-reason" required error={errors.reason?.message}>
          <Input id="cancel-request-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Suitable bags in stock (right component, compatible group, in date), first expiry first,
// with what the cross-match found for each.
function CandidateUnits({ request }: { request: BloodRequest }) {
  const { hospital } = useSessionInfo();
  const canCrossmatch = usePermission("bloodbank.crossmatch");
  const canIssue = usePermission("bloodbank.issue");
  const [page, setPage] = useState(1);
  const units = useUnits({ page, pageSize: 10, forRequest: request.id }, request.status === "OPEN");
  const latest = latestByUnit(request);
  const [testing, setTesting] = useState<BloodUnit | null>(null);
  const [issuing, setIssuing] = useState<BloodUnit | null>(null);

  const columns: Column<BloodUnit>[] = [
    { key: "bag", header: "Bag", cell: (u) => <span className="font-mono">{u.bagNumber}</span> },
    { key: "group", header: "Group", cell: (u) => <span className="font-mono font-semibold">{GROUP_LABELS[u.bloodGroup]}</span> },
    {
      key: "expires",
      header: "Expires",
      cell: (u) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="font-mono text-label whitespace-nowrap">{formatDateTime(u.expiresAt, hospital.timezone)}</span>
          {u.nearExpiry && <StatusPill tone="warning">Near expiry</StatusPill>}
        </span>
      ),
    },
    {
      key: "xm",
      header: "Cross-match",
      cell: (u) => {
        const x = latest.get(u.id);
        if (!x) return <StatusPill tone="neutral">Not tested</StatusPill>;
        return (
          <span className="flex flex-col items-start gap-0.5">
            <StatusPill tone={x.result === "COMPATIBLE" ? "success" : "critical"}>{x.result === "COMPATIBLE" ? "Compatible" : "Incompatible"}</StatusPill>
            <span className="text-caption text-ink-muted">{x.testedBy.name ?? "Unknown"}</span>
          </span>
        );
      },
    },
  ];

  return (
    <Card title="Bags to cross-match" description="In-date bags of the right component whose group suits the patient, first expiry first.">
      <DataTable
        caption="Suitable bags"
        columns={columns}
        rows={units.data?.data}
        rowKey={(u) => u.id}
        loading={units.isPending && request.status === "OPEN"}
        busy={units.isPlaceholderData}
        error={units.error?.message}
        emptyMessage="No suitable bag in stock."
        actions={(u) => {
          const x = latest.get(u.id);
          return (
            <span className="flex flex-wrap justify-end gap-1">
              {canCrossmatch && (
                <Button size="sm" variant={x ? "ghost" : "secondary"} onClick={() => setTesting(u)}>
                  {x ? "Cross-match again" : "Cross-match"}
                </Button>
              )}
              {canIssue && x?.result === "COMPATIBLE" && (
                <Button size="sm" onClick={() => setIssuing(u)}>
                  Issue
                </Button>
              )}
            </span>
          );
        }}
        pagination={units.data && { ...units.data.meta, onPageChange: setPage }}
      />
      {testing && <CrossmatchDialog request={request} unit={testing} onClose={() => setTesting(null)} />}
      {issuing && <IssueDialog request={request} unitId={issuing.id} bagNumber={issuing.bagNumber} onClose={() => setIssuing(null)} />}
    </Card>
  );
}

export function BloodRequestDetailPage({ requestId }: { requestId: string }) {
  const { hospital } = useSessionInfo();
  const query = useBloodRequest(requestId);
  const showLoading = useMinimumLoading(query.isPending);
  const canCancel = usePermission("bloodbank.requests.create");
  const canIssue = usePermission("bloodbank.issue");
  const [cancelling, setCancelling] = useState(false);
  const [reporting, setReporting] = useState(false);

  if (showLoading || query.isPending) return <PageSkeleton variant="patient" />;
  if (query.error) return <Alert tone="critical" title="Request not loaded">{query.error.message}</Alert>;
  const r = query.data;

  return (
    <>
      <PatientHeader patientId={r.patient.id} />
      <PageHeader
        title={`Blood request ${r.requestNumber}`}
        description={`${r.unitsRequested} unit(s) of ${GROUP_LABELS[r.bloodGroup]} ${COMPONENT_LABELS[r.component]} for ${r.patient.fullName}`}
        actions={
          <>
            {(canCancel || canIssue) && r.issuedUnits.length > 0 && (
              <Button variant="secondary" onClick={() => setReporting(true)}>
                Record reaction
              </Button>
            )}
            {canCancel && r.status === "OPEN" && (
              <Button variant="ghost" onClick={() => setCancelling(true)}>
                Cancel request
              </Button>
            )}
          </>
        }
      />
      {r.reactions.length > 0 && (
        <Alert tone="critical" title="Transfusion reaction recorded">
          {r.reactions.map((x) => `${x.bagNumber}: ${x.reaction} (${SEVERITY_LABELS[x.severity].toLowerCase()}, ${formatDateTime(x.occurredAt, hospital.timezone)})`).join("; ")}
        </Alert>
      )}
      <Card title="Request">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Urgency">
            <StatusPill tone={URGENCY[r.urgency].tone}>{URGENCY[r.urgency].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Patient's group">
            <span className="font-mono font-semibold">{GROUP_LABELS[r.bloodGroup]}</span>
          </DetailRow>
          <DetailRow label="Issued">
            <span className="font-mono">
              {r.unitsIssued} of {r.unitsRequested}
            </span>
          </DetailRow>
          <DetailRow label="Indication">{r.indication}</DetailRow>
          <DetailRow label="Asked at">
            <span className="font-mono">{formatDateTime(r.createdAt, hospital.timezone)}</span>
          </DetailRow>
          {r.cancelReason && <DetailRow label="Cancelled because">{r.cancelReason}</DetailRow>}
        </DetailList>
      </Card>
      {r.status === "OPEN" && <CandidateUnits request={r} />}
      {r.issuedUnits.length > 0 && (
        <Card title="Bags issued">
          <ul className="flex flex-col divide-y divide-border">
            {r.issuedUnits.map((u) => (
              <li key={u.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <span className="font-mono">{u.bagNumber}</span> {GROUP_LABELS[u.bloodGroup]} {COMPONENT_LABELS[u.component]}
                </span>
                <span className="text-label text-ink-muted">
                  <span className="font-mono">{formatDateTime(u.issuedAt, hospital.timezone)}</span> by {u.issuedByName ?? "Unknown"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {cancelling && <CancelRequestDialog request={r} onClose={() => setCancelling(false)} />}
      {reporting && <ReactionDialog request={r} onClose={() => setReporting(false)} />}
    </>
  );
}
