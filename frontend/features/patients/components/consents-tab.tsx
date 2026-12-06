"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FileSignature } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { SignaturePad } from "@/shared/components/signature-pad";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { patientsApi } from "../api/patients-api";
import { useConsents, useDocuments, useRecordConsent, useWithdrawConsent } from "../hooks/use-patients";
import { consentSchema, withdrawSchema, type ConsentBody, type ConsentFormInput } from "../schemas/consent-schemas";
import { CONSENT_TYPE_LABELS, CONSENT_TYPES, CONSENT_TYPES_NEEDING_DETAILS, type Consent } from "../types";

function RecordConsentDialog({ patientId, patientName, open, onClose }: { patientId: string; patientName: string; open: boolean; onClose: () => void }) {
  const record = useRecordConsent(patientId);
  const documents = useDocuments(patientId);
  const forms = documents.data?.filter((d) => d.kind === "CONSENT_FORM") ?? [];
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ConsentFormInput, unknown, ConsentBody>({
    resolver: zodResolver(consentSchema),
    defaultValues: { type: "" as ConsentFormInput["type"], details: "", givenBy: "PATIENT", signerName: patientName, signerRelation: "", witnessName: "", language: "", signaturePng: null, documentId: "" },
  });
  const [type, givenBy] = useWatch({ control, name: ["type", "givenBy"] });
  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };
  const submit = handleSubmit((body) => {
    setFormError(null);
    record.mutate(body, {
      onSuccess: () => {
        close();
        toast("Consent recorded");
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["type", "details", "signerName", "signerRelation", "witnessName", "language", "signaturePng", "documentId"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Record consent"
      description="Explain it in a language the patient understands, then have them (or their guardian) sign below, or choose the signed form you uploaded."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="consent-form" disabled={record.isPending}>
            {record.isPending ? "Saving…" : "Record consent"}
          </Button>
        </>
      }
    >
      <form id="consent-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not recorded">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="Consent for" htmlFor="consent-type" required error={errors.type?.message}>
          <Select id="consent-type" invalid={!!errors.type} {...register("type")}>
            <option value="">Choose</option>
            {CONSENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {CONSENT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Explained in" htmlFor="consent-lang" hint="Language" error={errors.language?.message}>
          <Input id="consent-lang" invalid={!!errors.language} {...register("language")} />
        </Field>
        <Field
          label={CONSENT_TYPES_NEEDING_DETAILS.includes(type) ? "What exactly" : "Details (optional)"}
          htmlFor="consent-details"
          required={CONSENT_TYPES_NEEDING_DETAILS.includes(type)}
          hint="The procedure, and the risks explained"
          error={errors.details?.message}
          className="sm:col-span-2"
        >
          <Input id="consent-details" invalid={!!errors.details} {...register("details")} />
        </Field>
        <Field label="Signed by" htmlFor="consent-given-by" required>
          <Select id="consent-given-by" {...register("givenBy")}>
            <option value="PATIENT">The patient</option>
            <option value="GUARDIAN">A guardian or relative</option>
          </Select>
        </Field>
        <Field label="Name of who signed" htmlFor="consent-signer" required error={errors.signerName?.message}>
          <Input id="consent-signer" invalid={!!errors.signerName} {...register("signerName")} />
        </Field>
        {givenBy === "GUARDIAN" && (
          <Field label="Relation to the patient" htmlFor="consent-relation" required error={errors.signerRelation?.message}>
            <Input id="consent-relation" invalid={!!errors.signerRelation} {...register("signerRelation")} />
          </Field>
        )}
        <Field label="Witness (optional)" htmlFor="consent-witness" error={errors.witnessName?.message}>
          <Input id="consent-witness" invalid={!!errors.witnessName} {...register("witnessName")} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Signature" htmlFor="consent-signature" error={errors.signaturePng?.message}>
            <Controller control={control} name="signaturePng" render={({ field }) => <SignaturePad label="Signature" invalid={!!errors.signaturePng} onChange={field.onChange} />} />
          </Field>
        </div>
        <Field label="Or the signed paper form" htmlFor="consent-doc" hint="Upload it under Documents as a consent form first" error={errors.documentId?.message} className="sm:col-span-2">
          <Select id="consent-doc" invalid={!!errors.documentId} disabled={documents.isPending} {...register("documentId")}>
            <option value="">
              {documents.isPending ? "Checking uploaded forms…" : documents.isError ? "Uploaded forms could not load" : forms.length === 0 ? "No consent forms uploaded" : "None"}
            </option>
            {forms.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

function WithdrawDialog({ patientId, consent, onClose }: { patientId: string; consent: Consent | null; onClose: () => void }) {
  const withdraw = useWithdrawConsent(patientId);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.input<typeof withdrawSchema>, unknown, z.output<typeof withdrawSchema>>({ resolver: zodResolver(withdrawSchema), defaultValues: { reason: "" } });
  const close = () => {
    reset();
    withdraw.reset();
    onClose();
  };
  const submit = handleSubmit(({ reason }) =>
    consent &&
    withdraw.mutate(
      { consentId: consent.id, reason, version: consent.version },
      {
        onSuccess: () => {
          close();
          toast("Withdrawal recorded");
        },
      },
    ),
  );
  return (
    <Dialog
      open={consent !== null}
      onClose={close}
      title={consent ? `Withdraw consent for ${CONSENT_TYPE_LABELS[consent.type].toLowerCase()}?` : ""}
      description="The consent stays on the record, marked withdrawn, with the reason and the time."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Keep it
          </Button>
          <Button variant="danger" type="submit" form="withdraw-form" disabled={withdraw.isPending}>
            Record withdrawal
          </Button>
        </>
      }
    >
      <form id="withdraw-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {withdraw.error && (
          <Alert tone="critical" title="Not recorded">
            {withdraw.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="withdraw-reason" required error={errors.reason?.message}>
          <Input id="withdraw-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Patient record tab: consents given, how they were signed, and any withdrawal.
export function ConsentsTab({ patientId, patientName }: { patientId: string; patientName: string }) {
  const { hospital } = useSessionInfo();
  const canRecord = usePermission("patients.consents.record");
  const consents = useConsents(patientId);
  const [recording, setRecording] = useState(false);
  const [withdrawing, setWithdrawing] = useState<Consent | null>(null);

  const columns: Column<Consent>[] = [
    { key: "at", header: "Given", cell: (c) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(c.givenAt, hospital.timezone)}</span> },
    {
      key: "type",
      header: "Consent for",
      cell: (c) => (
        <span className="flex flex-col">
          <span className="font-medium">{CONSENT_TYPE_LABELS[c.type]}</span>
          {c.details && <span className="text-caption text-ink-muted">{c.details}</span>}
        </span>
      ),
    },
    {
      key: "signer",
      header: "Signed by",
      cell: (c) => (
        <span className="flex flex-col">
          <span>
            {c.signerName}
            {c.givenBy === "GUARDIAN" && c.signerRelation ? ` (${c.signerRelation})` : ""}
          </span>
          <span className="text-caption text-ink-muted">
            {[c.witnessName && `Witness ${c.witnessName}`, c.language && `explained in ${c.language}`].filter(Boolean).join(", ")}
          </span>
        </span>
      ),
    },
    {
      key: "proof",
      header: "Signature",
      cell: (c) => (
        <span className="flex flex-col gap-1">
          {c.hasSignature && (
            <a href={patientsApi.consentSignatureUrl(patientId, c.id)} target="_blank" rel="noreferrer" className="text-primary hover:underline">
              View signature
            </a>
          )}
          {c.document && <span className="text-label">Paper form: {c.document.title}</span>}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (c) =>
        c.status === "GIVEN" ? (
          <StatusPill tone="success">Given</StatusPill>
        ) : (
          <span className="flex flex-col items-start gap-1">
            <StatusPill tone="neutral">Withdrawn</StatusPill>
            <span className="text-caption text-ink-muted">
              {c.withdrawnAt ? formatDateTime(c.withdrawnAt, hospital.timezone) : ""}: {c.withdrawnReason}
            </span>
          </span>
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      {canRecord && (
        <div>
          <Button onClick={() => setRecording(true)}>
            <FileSignature size={18} aria-hidden /> Record consent
          </Button>
        </div>
      )}
      <DataTable
        caption="Consents"
        columns={columns}
        rows={consents.data}
        rowKey={(c) => c.id}
        loading={consents.isPending}
        error={consents.error?.message}
        emptyMessage="No consents recorded yet."
        actions={
          canRecord
            ? (c) =>
                c.status === "GIVEN" ? (
                  <Button variant="ghost" size="sm" onClick={() => setWithdrawing(c)}>
                    Withdraw
                  </Button>
                ) : null
            : undefined
        }
      />
      {canRecord && <RecordConsentDialog patientId={patientId} patientName={patientName} open={recording} onClose={() => setRecording(false)} />}
      <WithdrawDialog patientId={patientId} consent={withdrawing} onClose={() => setWithdrawing(null)} />
    </div>
  );
}
