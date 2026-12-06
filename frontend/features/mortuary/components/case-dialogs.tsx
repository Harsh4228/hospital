"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useMortuaryBoard, useMoveChamber, useReleaseBody, useSaveCertificate, useUpdateMortuaryCase } from "../hooks/use-mortuary";
import {
  certificateSchema,
  releaseSchema,
  releaseToBody,
  updateCaseSchema,
  type CertificateFormInput,
  type CertificateFormValues,
  type ReleaseFormInput,
  type ReleaseFormValues,
  type UpdateCaseFormInput,
  type UpdateCaseFormValues,
} from "../schemas/mortuary-schemas";
import { ID_TYPE_LABELS, MANNER_LABELS, MANNERS_OF_DEATH, RECEIVER_ID_TYPES, type MannerOfDeath, type MortuaryCase, type ReceiverIdType } from "../types";

function footer(onClose: () => void, form: string, label: string, pending: boolean) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" form={form} disabled={pending}>
        {label}
      </Button>
    </>
  );
}

// Hand the body over to a relative (or police). The ID number is sent once and never shown again.
export function ReleaseDialog({ mortuaryCase: c, onClose }: { mortuaryCase: MortuaryCase; onClose: () => void }) {
  const release = useReleaseBody();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ReleaseFormInput, unknown, ReleaseFormValues>({
    resolver: zodResolver(releaseSchema(c.isMlc)),
    defaultValues: { receiverName: "", receiverRelation: "", receiverIdType: "" as ReceiverIdType, receiverIdNumber: "", receiverPhone: "", witnessName: "", releasedAt: "", policeNocReference: "", note: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    release.mutate(
      { c, body: releaseToBody(values) },
      {
        onSuccess: (r) => {
          toast(`Body ${r.caseNumber} released`);
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["receiverName", "receiverRelation", "receiverIdNumber", "receiverPhone", "witnessName", "releasedAt", "policeNocReference"])),
      },
    );
  });
  return (
    <Dialog open onClose={onClose} title={`Release body ${c.caseNumber}`} description={`${c.displayName}. The chamber is freed at once.`} footer={footer(onClose, "release-form", "Release body", release.isPending)}>
      <form id="release-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not released">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Received by" htmlFor="rel-name" required error={errors.receiverName?.message}>
            <Input id="rel-name" invalid={!!errors.receiverName} {...register("receiverName")} />
          </Field>
          <Field label="Relation" htmlFor="rel-relation" required error={errors.receiverRelation?.message} hint="e.g. Son, Wife, Police">
            <Input id="rel-relation" invalid={!!errors.receiverRelation} {...register("receiverRelation")} />
          </Field>
          <Field label="ID proof" htmlFor="rel-idtype" required error={errors.receiverIdType?.message}>
            <Select id="rel-idtype" invalid={!!errors.receiverIdType} {...register("receiverIdType")}>
              <option value="">Choose</option>
              {RECEIVER_ID_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ID_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="ID number" htmlFor="rel-idnum" required error={errors.receiverIdNumber?.message} hint="Stored encrypted; only the last 4 are shown">
            <Input id="rel-idnum" className="font-mono" autoComplete="off" invalid={!!errors.receiverIdNumber} {...register("receiverIdNumber")} />
          </Field>
          <Field label="Phone" htmlFor="rel-phone" required error={errors.receiverPhone?.message}>
            <Input id="rel-phone" inputMode="tel" className="font-mono" invalid={!!errors.receiverPhone} {...register("receiverPhone")} />
          </Field>
          <Field label="Witness" htmlFor="rel-witness" required error={errors.witnessName?.message}>
            <Input id="rel-witness" invalid={!!errors.witnessName} {...register("witnessName")} />
          </Field>
          <Field label="Released at" htmlFor="rel-at" required error={errors.releasedAt?.message}>
            <DateTimePicker id="rel-at" className="font-mono" invalid={!!errors.releasedAt} {...register("releasedAt")} />
          </Field>
          <Field label={c.isMlc ? "Police NOC reference" : "Police NOC reference (optional)"} htmlFor="rel-noc" required={c.isMlc} error={errors.policeNocReference?.message}>
            <Input id="rel-noc" className="font-mono" invalid={!!errors.policeNocReference} {...register("policeNocReference")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="rel-note">
          <Textarea id="rel-note" rows={2} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Form 4 / 4A details: cause of death in parts, and the certifying doctor.
export function CertificateDialog({ mortuaryCase: c, onClose }: { mortuaryCase: MortuaryCase; onClose: () => void }) {
  const save = useSaveCertificate();
  const cert = c.certificate;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CertificateFormInput, unknown, CertificateFormValues>({
    resolver: zodResolver(certificateSchema),
    defaultValues: {
      immediateCause: cert?.immediateCause ?? "",
      immediateInterval: cert?.immediateInterval ?? "",
      antecedentCause: cert?.antecedentCause ?? "",
      antecedentInterval: cert?.antecedentInterval ?? "",
      underlyingCause: cert?.underlyingCause ?? "",
      underlyingInterval: cert?.underlyingInterval ?? "",
      otherConditions: cert?.otherConditions ?? "",
      mannerOfDeath: cert?.mannerOfDeath ?? ("" as MannerOfDeath),
      certifyingDoctorName: cert?.certifyingDoctorName ?? "",
      certifyingDoctorRegNo: cert?.certifyingDoctorRegNo ?? "",
    },
  });
  const submit = handleSubmit((body) =>
    save.mutate(
      { c, body },
      {
        onSuccess: () => {
          toast("Certificate details saved");
          onClose();
        },
      },
    ),
  );
  const part = (label: string, cause: "immediateCause" | "antecedentCause" | "underlyingCause", interval: "immediateInterval" | "antecedentInterval" | "underlyingInterval", required = false) => (
    <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
      <Field label={label} htmlFor={`cert-${cause}`} required={required} error={errors[cause]?.message}>
        <Input id={`cert-${cause}`} invalid={!!errors[cause]} {...register(cause)} />
      </Field>
      <Field label="Interval to death" htmlFor={`cert-${interval}`} hint="e.g. 3 days">
        <Input id={`cert-${interval}`} {...register(interval)} />
      </Field>
    </div>
  );
  return (
    <Dialog open onClose={onClose} title="Cause of death certificate details" description="For Form 4 (institutional death) or 4A." footer={footer(onClose, "cert-form", "Save details", save.isPending)}>
      <form id="cert-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {save.error && (
          <Alert tone="critical" title="Not saved">
            {save.error.message}
          </Alert>
        )}
        {part("Part I (a) Immediate cause", "immediateCause", "immediateInterval", true)}
        {part("(b) Due to (antecedent cause)", "antecedentCause", "antecedentInterval")}
        {part("(c) Due to (underlying cause)", "underlyingCause", "underlyingInterval")}
        <Field label="Part II Other significant conditions" htmlFor="cert-other">
          <Textarea id="cert-other" rows={2} {...register("otherConditions")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Manner of death" htmlFor="cert-manner" required error={errors.mannerOfDeath?.message}>
            <Select id="cert-manner" invalid={!!errors.mannerOfDeath} {...register("mannerOfDeath")}>
              <option value="">Choose</option>
              {MANNERS_OF_DEATH.map((m) => (
                <option key={m} value={m}>
                  {MANNER_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Certifying doctor" htmlFor="cert-doctor" required error={errors.certifyingDoctorName?.message}>
            <Input id="cert-doctor" invalid={!!errors.certifyingDoctorName} {...register("certifyingDoctorName")} />
          </Field>
          <Field label="Registration no. (optional)" htmlFor="cert-reg">
            <Input id="cert-reg" className="font-mono" {...register("certifyingDoctorRegNo")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

// Cause of death, police details and post-mortem status.
export function UpdateCaseDialog({ mortuaryCase: c, onClose }: { mortuaryCase: MortuaryCase; onClose: () => void }) {
  const update = useUpdateMortuaryCase();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<UpdateCaseFormInput, unknown, UpdateCaseFormValues>({
    resolver: zodResolver(updateCaseSchema),
    defaultValues: {
      causeOfDeath: c.causeOfDeath ?? "",
      isMlc: c.isMlc,
      policeStation: c.policeStation ?? "",
      firNumber: c.firNumber ?? "",
      postMortemRequested: c.postMortemRequested,
      postMortemDone: c.postMortemDone,
    },
  });
  const isMlc = watch("isMlc");
  const submit = handleSubmit((body) =>
    update.mutate(
      { c, body },
      {
        onSuccess: () => {
          toast("Record saved");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog open onClose={onClose} title={`Edit ${c.caseNumber}`} footer={footer(onClose, "update-form", "Save record", update.isPending)}>
      <form id="update-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {update.error && (
          <Alert tone="critical" title="Not saved">
            {update.error.message}
          </Alert>
        )}
        <Field label="Cause of death" htmlFor="upd-cause">
          <Textarea id="upd-cause" rows={2} {...register("causeOfDeath")} />
        </Field>
        <Checkbox id="upd-pm-req" label="Post-mortem requested" {...register("postMortemRequested")} />
        <Checkbox id="upd-pm-done" label="Post-mortem done" {...register("postMortemDone")} />
        {errors.postMortemDone && <p className="text-label text-critical">{errors.postMortemDone.message}</p>}
        <Checkbox id="upd-mlc" label="Medico-legal case" {...register("isMlc")} />
        {isMlc && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Police station" htmlFor="upd-ps" required error={errors.policeStation?.message}>
              <Input id="upd-ps" invalid={!!errors.policeStation} {...register("policeStation")} />
            </Field>
            <Field label="FIR number (optional)" htmlFor="upd-fir">
              <Input id="upd-fir" className="font-mono" {...register("firNumber")} />
            </Field>
          </div>
        )}
      </form>
    </Dialog>
  );
}

export function MoveChamberDialog({ mortuaryCase: c, onClose }: { mortuaryCase: MortuaryCase; onClose: () => void }) {
  const board = useMortuaryBoard();
  const move = useMoveChamber();
  const [chamberId, setChamberId] = useState("");
  const free = (board.data ?? []).filter((ch) => ch.status === "FREE");
  return (
    <Dialog
      open
      onClose={onClose}
      title={c.chamber ? `Move from chamber ${c.chamber.code}` : "Put in a chamber"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!chamberId || move.isPending}
            onClick={() =>
              move.mutate(
                { c, chamberId },
                {
                  onSuccess: (r) => {
                    toast(`Body in chamber ${r.chamber?.code ?? ""}`);
                    onClose();
                  },
                },
              )
            }
          >
            Assign chamber
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {move.error && (
          <Alert tone="critical" title="Not moved">
            {move.error.message}
          </Alert>
        )}
        <Field label="Free chamber" htmlFor="move-chamber" hint={free.length === 0 && !board.isPending ? "No chamber is free" : undefined}>
          <Select id="move-chamber" value={chamberId} onChange={(e) => setChamberId(e.target.value)}>
            <option value="">Choose</option>
            {free.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.code}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
