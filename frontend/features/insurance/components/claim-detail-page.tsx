"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatDay, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useClaim, useClaimStatus, useSettleClaim } from "../hooks/use-insurance";
import { settleSchema, settleToBody, type SettleFormInput, type SettleFormValues } from "../schemas/insurance-schemas";
import { CLAIM_STATUS, type InsuranceClaim } from "../types";

export function SettleClaimDialog({ claim, onClose }: { claim: InsuranceClaim; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const settle = useSettleClaim(claim.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SettleFormInput, unknown, SettleFormValues>({
    resolver: zodResolver(settleSchema),
    defaultValues: { settled: "", tds: "", disallowed: "", disallowanceReason: "", settledOn: todayIn(hospital.timezone), settlementReference: "" },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    settle.mutate(settleToBody(v, claim.version), {
      onSuccess: (c) => {
        toast(`Claim ${c.claimNumber} ${CLAIM_STATUS[c.status].label.toLowerCase()}`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["settledOn", "disallowanceReason", "settlementReference"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Record settlement of ${claim.claimNumber}`}
      description={`Claimed ${formatMoney(claim.claimedMinor)}. Paid, TDS and disallowed cannot add up to more.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="settle-form" disabled={settle.isPending}>
            Record settlement
          </Button>
        </>
      }
    >
      <form id="settle-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not recorded">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Amount paid (Rs)" htmlFor="st-settled" required error={errors.settled?.message}>
            <Input id="st-settled" inputMode="decimal" className="font-mono" invalid={!!errors.settled} {...register("settled")} />
          </Field>
          <Field label="TDS (Rs)" htmlFor="st-tds" error={errors.tds?.message}>
            <Input id="st-tds" inputMode="decimal" className="font-mono" invalid={!!errors.tds} {...register("tds")} />
          </Field>
          <Field label="Disallowed (Rs)" htmlFor="st-disallowed" error={errors.disallowed?.message}>
            <Input id="st-disallowed" inputMode="decimal" className="font-mono" invalid={!!errors.disallowed} {...register("disallowed")} />
          </Field>
        </div>
        <Field label="Reason for disallowance" htmlFor="st-reason" error={errors.disallowanceReason?.message} hint="Needed when an amount is disallowed">
          <Input id="st-reason" invalid={!!errors.disallowanceReason} {...register("disallowanceReason")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Settled on" htmlFor="st-on" required error={errors.settledOn?.message}>
            <DatePicker id="st-on" invalid={!!errors.settledOn} {...register("settledOn")} />
          </Field>
          <Field label="UTR or reference (optional)" htmlFor="st-ref">
            <Input id="st-ref" className="font-mono" {...register("settlementReference")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

function ClaimStatusDialog({ claim, status, onClose }: { claim: InsuranceClaim; status: "SUBMITTED" | "QUERY" | "REJECTED"; onClose: () => void }) {
  const move = useClaimStatus(claim.id);
  const [note, setNote] = useState("");
  const needsNote = status !== "SUBMITTED";
  const title = status === "QUERY" ? "Record payer query" : status === "REJECTED" ? "Record rejection" : "Answer query and resubmit";
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={status === "REJECTED" ? "danger" : "primary"}
            disabled={move.isPending || (needsNote && note.trim() === "")}
            onClick={() => move.mutate({ version: claim.version, status, note: note.trim() || null }, { onSuccess: onClose })}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {move.error && (
          <Alert tone="warning" title="Not saved">
            {move.error.message}
          </Alert>
        )}
        <Field label={needsNote ? "What the payer said" : "Note (optional)"} htmlFor="clm-note" required={needsNote}>
          <Input id="clm-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function ClaimDetailPage({ claimId }: { claimId: string }) {
  const { hospital } = useSessionInfo();
  const query = useClaim(claimId);
  const canManage = usePermission("insurance.manage");
  const [settling, setSettling] = useState(false);
  const [moving, setMoving] = useState<"SUBMITTED" | "QUERY" | "REJECTED" | null>(null);

  if (query.isPending) return <PageSkeleton variant="patient" />;
  if (query.error) return <Alert tone="critical" title="Claim not loaded">{query.error.message}</Alert>;
  const c = query.data;
  const isOpen = c.status === "SUBMITTED" || c.status === "QUERY";

  return (
    <>
      <PatientHeader patientId={c.patient.id} />
      <PageHeader
        title={`Claim ${c.claimNumber}`}
        description={`Bill ${c.billNumber} for ${c.patient.fullName}`}
        actions={
          canManage &&
          isOpen && (
            <>
              <Button onClick={() => setSettling(true)}>Record settlement</Button>
              {c.status === "SUBMITTED" ? (
                <Button variant="secondary" onClick={() => setMoving("QUERY")}>
                  Record query
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setMoving("SUBMITTED")}>
                  Answer query
                </Button>
              )}
              <Button variant="ghost" onClick={() => setMoving("REJECTED")}>
                Record rejection
              </Button>
            </>
          )
        }
      />
      {c.status === "QUERY" && c.queryNote && (
        <Alert tone="warning" title="Payer query">
          {c.queryNote}
        </Alert>
      )}
      {c.status === "REJECTED" && c.rejectionReason && (
        <Alert tone="critical" title="Claim rejected">
          {c.rejectionReason}
        </Alert>
      )}
      <Card title="Claim">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Age">
            <span className="font-mono">{`${c.ageDays} days`}</span>
          </DetailRow>
          <DetailRow label="Insurer">{c.policy.insurer?.name ?? "—"}</DetailRow>
          <DetailRow label="TPA">{c.policy.tpa?.name ?? "—"}</DetailRow>
          <DetailRow label="Policy">
            <span className="font-mono">ending {c.policy.policyNumberLast4}</span>
          </DetailRow>
          <DetailRow label="Pre-authorisation">
            <span className="font-mono">{c.preauth ? `${c.preauth.preauthNumber} (approved ${formatMoney(c.preauth.approvedMinor ?? 0)})` : "—"}</span>
          </DetailRow>
          <DetailRow label="Bill total">{formatMoney(c.billTotalMinor)}</DetailRow>
          <DetailRow label="Claimed">{formatMoney(c.claimedMinor)}</DetailRow>
          <DetailRow label="Submitted">
            <span className="font-mono">{formatDateTime(c.submittedAt, hospital.timezone)}</span>
          </DetailRow>
        </DetailList>
      </Card>
      {c.settledMinor !== null && (
        <Card title="Settlement">
          <DetailList>
            <DetailRow label="Paid">{formatMoney(c.settledMinor)}</DetailRow>
            <DetailRow label="TDS">{formatMoney(c.tdsMinor ?? 0)}</DetailRow>
            <DetailRow label="Disallowed">{formatMoney(c.disallowedMinor ?? 0)}</DetailRow>
            {c.disallowanceReason && <DetailRow label="Disallowance reason">{c.disallowanceReason}</DetailRow>}
            <DetailRow label="Settled on">
              <span className="font-mono">{formatDay(c.settledOn)}</span>
            </DetailRow>
            <DetailRow label="Reference">
              <span className="font-mono">{c.settlementReference ?? "—"}</span>
            </DetailRow>
          </DetailList>
        </Card>
      )}
      {settling && <SettleClaimDialog claim={c} onClose={() => setSettling(false)} />}
      {moving && <ClaimStatusDialog claim={c} status={moving} onClose={() => setMoving(null)} />}
    </>
  );
}
