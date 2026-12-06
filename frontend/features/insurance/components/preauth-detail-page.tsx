"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatMoney, parseMoneyToMinor } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useDecideEnhancement, usePreauth, usePreauthStatus, useRequestEnhancement } from "../hooks/use-insurance";
import { enhancementSchema, preauthDecisionSchema, type PreauthDecisionInput, type PreauthDecisionValues } from "../schemas/insurance-schemas";
import { PREAUTH_STATUS, type InsurancePreauth, type PreauthStatus } from "../types";
import { DocumentsCard } from "./documents-card";

type Move = Exclude<PreauthStatus, "DRAFT">;

const MOVE_LABELS: Record<Move, string> = {
  SUBMITTED: "Submit to payer",
  QUERY: "Record query",
  APPROVED: "Record approval",
  PARTIALLY_APPROVED: "Record partial approval",
  REJECTED: "Record rejection",
};

// What the desk can do next from each status (the API checks the same).
export const NEXT_MOVES: Record<PreauthStatus, Move[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["QUERY", "APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  QUERY: ["SUBMITTED", "APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  APPROVED: [],
  PARTIALLY_APPROVED: [],
  REJECTED: [],
};

export function PreauthStatusDialog({ preauth, status, onClose }: { preauth: InsurancePreauth; status: Move; onClose: () => void }) {
  const move = usePreauthStatus(preauth.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PreauthDecisionInput, unknown, PreauthDecisionValues>({
    resolver: zodResolver(preauthDecisionSchema),
    defaultValues: { status, approved: "", payerReference: preauth.payerReference ?? "", note: "" },
  });
  const askAmount = status === "APPROVED" || status === "PARTIALLY_APPROVED";
  const submit = handleSubmit((v) => {
    setFormError(null);
    move.mutate(
      { version: preauth.version, status, approvedMinor: v.approved, payerReference: v.payerReference, note: v.note },
      {
        onSuccess: (p) => {
          toast(`${p.preauthNumber}: ${PREAUTH_STATUS[p.status].label.toLowerCase()}`);
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["approved", "payerReference", "note"])),
      },
    );
  });
  const title = status === "SUBMITTED" && preauth.status === "QUERY" ? "Answer query and resubmit" : MOVE_LABELS[status];
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={`${preauth.preauthNumber}, asked for ${formatMoney(preauth.requestedMinor)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="pa-status-form" disabled={move.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="pa-status-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        {askAmount && (
          <Field
            label="Amount approved (Rs)"
            htmlFor="pa-approved"
            required={status === "PARTIALLY_APPROVED"}
            error={errors.approved?.message}
            hint={status === "APPROVED" ? "Leave blank to approve the full amount" : undefined}
          >
            <Input id="pa-approved" inputMode="decimal" className="font-mono" invalid={!!errors.approved} {...register("approved")} />
          </Field>
        )}
        <Field label="Payer reference (optional)" htmlFor="pa-ref">
          <Input id="pa-ref" className="font-mono" {...register("payerReference")} />
        </Field>
        <Field label={status === "QUERY" || status === "REJECTED" ? "What the payer said" : "Note (optional)"} htmlFor="pa-note" required={status === "QUERY" || status === "REJECTED"} error={errors.note?.message}>
          <Input id="pa-note" invalid={!!errors.note} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function EnhancementDialog({ preauth, onClose }: { preauth: InsurancePreauth; onClose: () => void }) {
  const ask = useRequestEnhancement(preauth.id);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof enhancementSchema>, unknown, z.output<typeof enhancementSchema>>({ resolver: zodResolver(enhancementSchema), defaultValues: { requested: "", reason: "" } });
  const submit = handleSubmit((v) =>
    ask.mutate(
      { requestedMinor: v.requested, reason: v.reason },
      {
        onSuccess: () => {
          toast("Enhancement asked for");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Ask for an enhancement"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="enh-form" disabled={ask.isPending}>
            Ask payer
          </Button>
        </>
      }
    >
      <form id="enh-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {ask.error && (
          <Alert tone="warning" title="Not saved">
            {ask.error.message}
          </Alert>
        )}
        <Field label="Extra amount (Rs)" htmlFor="enh-amount" required error={errors.requested?.message}>
          <Input id="enh-amount" inputMode="decimal" className="font-mono" invalid={!!errors.requested} {...register("requested")} />
        </Field>
        <Field label="Reason" htmlFor="enh-reason" required error={errors.reason?.message}>
          <Input id="enh-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function DecideEnhancementDialog({ preauth, enhancementId, onClose }: { preauth: InsurancePreauth; enhancementId: string; onClose: () => void }) {
  const decide = useDecideEnhancement(preauth.id);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const send = (approved: boolean) => {
    const minor = amount.trim() === "" ? null : parseMoneyToMinor(amount);
    decide.mutate({ enhancementId, approved, approvedMinor: approved ? minor : null, note: note.trim() || null }, { onSuccess: onClose });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record the payer's decision"
      footer={
        <>
          <Button variant="secondary" onClick={() => send(false)} disabled={decide.isPending}>
            Record rejection
          </Button>
          <Button onClick={() => send(true)} disabled={decide.isPending}>
            Record approval
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {decide.error && (
          <Alert tone="warning" title="Not saved">
            {decide.error.message}
          </Alert>
        )}
        <Field label="Amount approved (Rs)" htmlFor="enh-approved" hint="Leave blank to approve the full amount">
          <Input id="enh-approved" inputMode="decimal" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Note (optional)" htmlFor="enh-note">
          <Input id="enh-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

export function PreauthDetailPage({ preauthId }: { preauthId: string }) {
  const { hospital } = useSessionInfo();
  const query = usePreauth(preauthId);
  const canManage = usePermission("insurance.manage");
  const [moving, setMoving] = useState<Move | null>(null);
  const [enhancing, setEnhancing] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);

  if (query.isPending) return <PageSkeleton variant="patient" />;
  if (query.error) return <Alert tone="critical" title="Pre-authorisation not loaded">{query.error.message}</Alert>;
  const p = query.data;
  const approved = p.status === "APPROVED" || p.status === "PARTIALLY_APPROVED";
  const pending = p.enhancements.some((e) => e.status === "PENDING");

  return (
    <>
      <PatientHeader patientId={p.patient.id} />
      <PageHeader
        title={`Pre-authorisation ${p.preauthNumber}`}
        description={`${p.diagnosis} for ${p.patient.fullName}`}
        actions={
          canManage && (
            <>
              {NEXT_MOVES[p.status].map((m) => (
                <Button key={m} variant={m === "SUBMITTED" ? "primary" : "secondary"} onClick={() => setMoving(m)}>
                  {m === "SUBMITTED" && p.status === "QUERY" ? "Answer query" : MOVE_LABELS[m]}
                </Button>
              ))}
              {approved && !pending && (
                <Button variant="secondary" onClick={() => setEnhancing(true)}>
                  Ask for enhancement
                </Button>
              )}
            </>
          )
        }
      />
      {p.status === "QUERY" && p.queryNote && (
        <Alert tone="warning" title="Payer query">
          {p.queryNote}
        </Alert>
      )}
      <Card title="Pre-authorisation">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={PREAUTH_STATUS[p.status].tone}>{PREAUTH_STATUS[p.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Insurer">{p.policy.insurer?.name ?? "—"}</DetailRow>
          <DetailRow label="TPA">{p.policy.tpa?.name ?? "—"}</DetailRow>
          <DetailRow label="Policy">
            <span className="font-mono">ending {p.policy.policyNumberLast4}</span> (sum insured {formatMoney(p.policy.sumInsuredMinor)})
          </DetailRow>
          <DetailRow label="Admission">
            <span className="font-mono">{p.admissionNumber ?? "—"}</span>
          </DetailRow>
          <DetailRow label="Planned procedure">{p.plannedProcedure ?? "—"}</DetailRow>
          <DetailRow label="Asked for">{formatMoney(p.requestedMinor)}</DetailRow>
          <DetailRow label="Approved">{p.approvedMinor === null ? "—" : formatMoney(p.approvedMinor)}</DetailRow>
          <DetailRow label="Payer reference">
            <span className="font-mono">{p.payerReference ?? "—"}</span>
          </DetailRow>
          <DetailRow label="Submitted">
            <span className="font-mono">{formatDateTime(p.submittedAt, hospital.timezone)}</span>
          </DetailRow>
          {p.decisionNote && <DetailRow label="Payer's note">{p.decisionNote}</DetailRow>}
        </DetailList>
      </Card>
      {p.enhancements.length > 0 && (
        <Card title="Enhancements">
          <ul className="flex flex-col divide-y divide-border">
            {p.enhancements.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {formatMoney(e.requestedMinor)}: {e.reason}
                  {e.approvedMinor !== null && ` (approved ${formatMoney(e.approvedMinor)})`}
                </span>
                <span className="flex items-center gap-2">
                  <StatusPill tone={e.status === "APPROVED" ? "success" : e.status === "REJECTED" ? "critical" : "info"}>
                    {e.status === "PENDING" ? "Waiting" : e.status === "APPROVED" ? "Approved" : "Rejected"}
                  </StatusPill>
                  {canManage && e.status === "PENDING" && (
                    <Button size="sm" variant="secondary" onClick={() => setDeciding(e.id)}>
                      Record decision
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <DocumentsCard documents={p.documents} />
      {moving && <PreauthStatusDialog preauth={p} status={moving} onClose={() => setMoving(null)} />}
      {enhancing && <EnhancementDialog preauth={p} onClose={() => setEnhancing(false)} />}
      {deciding && <DecideEnhancementDialog preauth={p} enhancementId={deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}
