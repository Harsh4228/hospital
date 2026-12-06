"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Gavel, Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PanelLoader } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddIntimation, useCaseMlc, useMarkMlc, useMarkMlcError, useSetIntimationReference } from "../hooks/use-emergency";
import {
  intimationSchema,
  localNow,
  mlcErrorSchema,
  mlcSchema,
  referenceSchema,
  type IntimationFormInput,
  type IntimationFormValues,
  type MlcFormInput,
  type MlcFormValues,
} from "../schemas/mlc-schemas";
import { INTIMATION_MODE_LABELS, INTIMATION_MODES, MLC_TYPE_LABELS, MLC_TYPES, type Mlc, type PoliceIntimation } from "../types";

function MarkMlcDialog({ caseId, open, onClose }: { caseId: string; open: boolean; onClose: () => void }) {
  const mark = useMarkMlc(caseId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MlcFormInput, unknown, MlcFormValues>({
    resolver: zodResolver(mlcSchema),
    defaultValues: { type: undefined, reason: "", injuryDescription: "", broughtByName: "", broughtByRelation: "", broughtByPhone: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    mark.mutate(values, {
      onSuccess: () => {
        toast("Marked as a medico-legal case");
        onClose();
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["type", "reason", "injuryDescription", "broughtByName", "broughtByRelation", "broughtByPhone"])),
    });
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mark as medico-legal case"
      description="This cannot be undone. A mistake can only be marked in error, with a reason. Tell the police and record it here."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="mlc-form" disabled={mark.isPending}>
            Mark as MLC
          </Button>
        </>
      }
    >
      <form id="mlc-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not marked">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind of case" htmlFor="mlc-type" required error={errors.type?.message}>
            <Select id="mlc-type" invalid={!!errors.type} defaultValue="" {...register("type")}>
              <option value="" disabled>
                Choose
              </option>
              {MLC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {MLC_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Why it is medico-legal" htmlFor="mlc-reason" required error={errors.reason?.message}>
            <Input id="mlc-reason" invalid={!!errors.reason} {...register("reason")} />
          </Field>
        </div>
        <Field label="Injuries seen" htmlFor="mlc-injury" hint="Site, size and kind of each injury, as examined" error={errors.injuryDescription?.message}>
          <Textarea id="mlc-injury" rows={4} {...register("injuryDescription")} />
        </Field>
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-label font-semibold">Brought by</legend>
          <Field label="Name" htmlFor="mlc-by-name">
            <Input id="mlc-by-name" autoComplete="off" {...register("broughtByName")} />
          </Field>
          <Field label="Relation" htmlFor="mlc-by-rel" hint="e.g. Brother, Passer-by, Police">
            <Input id="mlc-by-rel" {...register("broughtByRelation")} />
          </Field>
          <Field label="Phone" htmlFor="mlc-by-phone" error={errors.broughtByPhone?.message}>
            <Input id="mlc-by-phone" inputMode="tel" className="font-mono" invalid={!!errors.broughtByPhone} {...register("broughtByPhone")} />
          </Field>
        </fieldset>
      </form>
    </Dialog>
  );
}

function IntimationDialog({ caseId, open, onClose }: { caseId: string; open: boolean; onClose: () => void }) {
  const add = useAddIntimation(caseId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<IntimationFormInput, unknown, IntimationFormValues>({
    resolver: zodResolver(intimationSchema),
    defaultValues: { policeStation: "", officerName: "", officerBadge: "", intimatedAt: localNow(), mode: "PHONE", referenceNumber: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    add.mutate(values, {
      onSuccess: () => {
        toast("Police intimation recorded");
        onClose();
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["policeStation", "officerName", "officerBadge", "intimatedAt", "mode", "referenceNumber"])),
    });
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record police intimation"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="intimation-form" disabled={add.isPending}>
            Save intimation
          </Button>
        </>
      }
    >
      <form id="intimation-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <Field label="Police station" htmlFor="int-station" required error={errors.policeStation?.message}>
          <Input id="int-station" invalid={!!errors.policeStation} {...register("policeStation")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Told at" htmlFor="int-at" required error={errors.intimatedAt?.message}>
            <DateTimePicker id="int-at" className="font-mono" invalid={!!errors.intimatedAt} {...register("intimatedAt")} />
          </Field>
          <Field label="How" htmlFor="int-mode">
            <Select id="int-mode" {...register("mode")}>
              {INTIMATION_MODES.map((m) => (
                <option key={m} value={m}>
                  {INTIMATION_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Officer's name" htmlFor="int-officer">
            <Input id="int-officer" {...register("officerName")} />
          </Field>
          <Field label="Badge or buckle number" htmlFor="int-badge">
            <Input id="int-badge" className="font-mono" {...register("officerBadge")} />
          </Field>
        </div>
        <Field label="FIR or diary number" htmlFor="int-ref" hint="Can be added later">
          <Input id="int-ref" className="font-mono" {...register("referenceNumber")} />
        </Field>
      </form>
    </Dialog>
  );
}

function ReferenceDialog({ caseId, intimation, onClose }: { caseId: string; intimation: PoliceIntimation | null; onClose: () => void }) {
  const save = useSetIntimationReference(caseId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ referenceNumber: string }>({ resolver: zodResolver(referenceSchema), values: { referenceNumber: intimation?.referenceNumber ?? "" } });
  const submit = handleSubmit(({ referenceNumber }) => {
    if (!intimation) return;
    save.mutate(
      { intimationId: intimation.id, version: intimation.version, referenceNumber },
      {
        onSuccess: () => {
          toast("Reference saved");
          onClose();
        },
      },
    );
  });
  return (
    <Dialog
      open={intimation !== null}
      onClose={onClose}
      title="Add FIR or diary number"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="ref-form" disabled={save.isPending}>
            Save number
          </Button>
        </>
      }
    >
      <form id="ref-form" onSubmit={submit} noValidate>
        {save.error && (
          <Alert tone="warning" title="Not saved">
            {save.error.message}
          </Alert>
        )}
        <Field label="FIR or diary number" htmlFor="ref-number" required error={errors.referenceNumber?.message}>
          <Input id="ref-number" className="font-mono" invalid={!!errors.referenceNumber} {...register("referenceNumber")} />
        </Field>
      </form>
    </Dialog>
  );
}

function MlcErrorDialog({ caseId, mlc, open, onClose }: { caseId: string; mlc: Mlc; open: boolean; onClose: () => void }) {
  const mark = useMarkMlcError(caseId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(mlcErrorSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    mark.mutate(
      { version: mlc.version, reason },
      {
        onSuccess: () => {
          toast("MLC marked in error");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Mark ${mlc.mlcNumber} in error`}
      description="The record is kept with your reason and leaves the MLC register. Use this only when the case was marked by mistake."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" type="submit" form="mlc-error-form" disabled={mark.isPending}>
            Mark in error
          </Button>
        </>
      }
    >
      <form id="mlc-error-form" onSubmit={submit} noValidate>
        {mark.error && (
          <Alert tone="warning" title="Not marked">
            {mark.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="mlc-error-reason" required error={errors.reason?.message}>
          <Input id="mlc-error-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// The case page's medico-legal card: mark the case, tell the police, print the intimation.
export function MlcCard({ caseId }: { caseId: string }) {
  const { hospital } = useSessionInfo();
  const canRead = usePermission("emergency.mlc.read");
  const canManage = usePermission("emergency.mlc.manage");
  const query = useCaseMlc(caseId, canRead);
  const [dialog, setDialog] = useState<"mark" | "intimation" | "error" | null>(null);
  const [reference, setReference] = useState<PoliceIntimation | null>(null);

  if (!canRead) return null;
  if (query.isPending) return <PanelLoader label="Loading medico-legal details" />;
  if (query.isError)
    return (
      <Alert tone="warning" title="Medico-legal details could not load">
        {query.error.message}
      </Alert>
    );

  const mlc = query.data;
  if (!mlc) {
    return (
      <Card
        title="Medico-legal case"
        description="Injuries from accidents, assault, burns, poisoning or any case the police must know about."
        action={
          canManage && (
            <Button variant="secondary" onClick={() => setDialog("mark")}>
              <Gavel size={18} aria-hidden /> Mark as MLC
            </Button>
          )
        }
      >
        <p className="text-ink-muted">Not a medico-legal case.</p>
        <MarkMlcDialog caseId={caseId} open={dialog === "mark"} onClose={() => setDialog(null)} />
      </Card>
    );
  }

  return (
    <Card
      title={`Medico-legal case ${mlc.mlcNumber}`}
      action={
        <div className="flex flex-wrap gap-2">
          {!mlc.enteredInError && (
            <Link href={`/emergency/${caseId}/mlc/print`} className={buttonClass("secondary", "sm")}>
              <Printer size={16} aria-hidden /> Print intimation
            </Link>
          )}
          {canManage && !mlc.enteredInError && (
            <Button size="sm" onClick={() => setDialog("intimation")}>
              Record police intimation
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {mlc.enteredInError ? (
            <StatusPill tone="neutral">Marked in error</StatusPill>
          ) : (
            <StatusPill tone="warning">Medico-legal</StatusPill>
          )}
          {!mlc.enteredInError &&
            (mlc.policeIntimated ? <StatusPill tone="success">Police told</StatusPill> : <StatusPill tone="warning">Police not yet told</StatusPill>)}
        </div>
        {mlc.enteredInError && mlc.errorReason && <p className="text-ink-muted">Reason: {mlc.errorReason}</p>}
        <DetailList>
          <DetailRow label="Kind">{MLC_TYPE_LABELS[mlc.type]}</DetailRow>
          <DetailRow label="Why">{mlc.reason}</DetailRow>
          <DetailRow label="Marked">
            <span className="font-mono">{formatDateTime(mlc.markedAt, hospital.timezone)}</span>
            {mlc.markedByName && ` by ${mlc.markedByName}`}
          </DetailRow>
          {mlc.injuryDescription && (
            <DetailRow label="Injuries">
              <span className="whitespace-pre-line">{mlc.injuryDescription}</span>
            </DetailRow>
          )}
          {mlc.broughtByName && (
            <DetailRow label="Brought by">
              {mlc.broughtByName}
              {mlc.broughtByRelation && ` (${mlc.broughtByRelation})`}
              {mlc.broughtByPhone && <span className="font-mono"> {formatPhone(mlc.broughtByPhone)}</span>}
            </DetailRow>
          )}
        </DetailList>
        {mlc.intimations.length > 0 && (
          <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
            {mlc.intimations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="font-medium">{i.policeStation}</span>
                  <span className="text-ink-muted">
                    {" "}
                    {INTIMATION_MODE_LABELS[i.mode].toLowerCase()}, <span className="font-mono">{formatDateTime(i.intimatedAt, hospital.timezone)}</span>
                    {i.officerName && `, ${i.officerName}`}
                    {i.officerBadge && <span className="font-mono"> ({i.officerBadge})</span>}
                  </span>
                </span>
                {i.referenceNumber ? (
                  <span className="font-mono text-label">{i.referenceNumber}</span>
                ) : (
                  canManage &&
                  !mlc.enteredInError && (
                    <Button variant="ghost" size="sm" onClick={() => setReference(i)}>
                      Add FIR number
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && !mlc.enteredInError && (
          <div>
            <Button variant="ghost" size="sm" onClick={() => setDialog("error")}>
              Mark this MLC in error
            </Button>
          </div>
        )}
      </div>
      {/* Mounted only while open: each intimation starts empty, "Told at" set to the moment it is opened. */}
      {dialog === "intimation" && <IntimationDialog caseId={caseId} open onClose={() => setDialog(null)} />}
      <MlcErrorDialog caseId={caseId} mlc={mlc} open={dialog === "error"} onClose={() => setDialog(null)} />
      <ReferenceDialog caseId={caseId} intimation={reference} onClose={() => setReference(null)} />
    </Card>
  );
}
