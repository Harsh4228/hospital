"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { TRIAGE_LEVELS, TriageChip } from "@/shared/components/triage-chip";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddNote, useEmergencyCase, useUpdateStatus, useUpdateTriage } from "../hooks/use-emergency";
import { noteSchema, triageSchema, type NoteBody, type TriageFormInput } from "../schemas/emergency-schemas";
import type { EmergencyCaseDetail, EmergencyNote } from "../types";
import { AdmitDialog, CompleteDetailsDialog, LeaveDialog, NoteErrorDialog } from "./case-dialogs";
import { CaseStatus, CaseWait } from "./case-status";

const isOpen = (c: EmergencyCaseDetail) => c.status === "WAITING" || c.status === "IN_TREATMENT";

// One emergency case: the patient banner, triage, notes, and what happens next (treat, discharge,
// transfer or admit).
export function EmergencyCasePage({ caseId }: { caseId: string }) {
  const { hospital } = useSessionInfo();
  const query = useEmergencyCase(caseId);
  const canReadPatients = usePermission("patients.read");
  const canRegister = usePermission("emergency.register");
  const canDispose = usePermission("emergency.disposition");
  const startTreatment = useUpdateStatus(caseId);
  const [dialog, setDialog] = useState<"details" | "admit" | "DISCHARGED" | "TRANSFERRED" | null>(null);

  if (query.isPending) return <PageSkeleton variant="patient" />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Case not found" : "Case could not load"}>
        {missing ? "Go back to the emergency board." : query.error.message}
      </Alert>
    );
  }
  const c = query.data;
  const open = isOpen(c);

  return (
    <div className="flex flex-col gap-6">
      {canReadPatients && <PatientHeader patientId={c.patientId} />}
      <PageHeader
        title={`Emergency case ${c.caseNumber}`}
        description={`${c.patientName} · arrived ${formatDateTime(c.arrivalTime, hospital.timezone)}`}
        actions={
          canDispose &&
          open && (
            <>
              {c.status === "WAITING" && (
                <Button
                  disabled={startTreatment.isPending}
                  onClick={() => startTreatment.mutate({ status: "IN_TREATMENT", disposition: null, dispositionNotes: null, version: c.version }, { onSuccess: () => toast("Treatment started") })}
                >
                  Start treatment
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDialog("admit")}>
                Admit patient
              </Button>
              <Button variant="secondary" onClick={() => setDialog("DISCHARGED")}>
                Discharge
              </Button>
              <Button variant="ghost" onClick={() => setDialog("TRANSFERRED")}>
                Transfer
              </Button>
            </>
          )
        }
      />
      {startTreatment.isError && (
        <Alert tone="critical" title="Not saved">
          {startTreatment.error.message}
        </Alert>
      )}
      {c.overdue && (
        <Alert tone="critical" title={c.overdueText ?? "Past target time"}>
          A level {c.triageLevel} patient should be seen within {c.targetMinutes} min. See them now or change the triage level.
        </Alert>
      )}
      {c.detailsIncomplete && (
        <Alert tone="warning" title="Details to complete">
          Registered in a hurry with placeholder details.{" "}
          {canRegister && (
            <Button variant="ghost" size="sm" onClick={() => setDialog("details")}>
              Complete details
            </Button>
          )}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Case">
          <DetailList>
            <DetailRow label="Triage">
              <TriageChip level={c.triageLevel} showTarget />
            </DetailRow>
            <DetailRow label="Status">
              <CaseStatus status={c.status} />
            </DetailRow>
            <DetailRow label="Came with">{c.chiefComplaint}</DetailRow>
            <DetailRow label="Wait">
              <CaseWait c={c} />
            </DetailRow>
            <DetailRow label="Treatment started">{c.treatmentStartedAt && <span className="font-mono">{formatDateTime(c.treatmentStartedAt, hospital.timezone)}</span>}</DetailRow>
            <DetailRow label="Doctor">{c.assignedDoctorName}</DetailRow>
            {c.disposition && <DetailRow label="Left">{c.disposition}</DetailRow>}
            {c.dispositionNotes && <DetailRow label="Notes on leaving">{c.dispositionNotes}</DetailRow>}
            {c.admissionId && (
              <DetailRow label="Admission">
                <Link href={`/ipd/${c.admissionId}`} className="text-primary hover:underline">
                  Open the admission
                </Link>
              </DetailRow>
            )}
          </DetailList>
        </Card>
        <TriageCard c={c} />
      </div>

      <NotesCard c={c} />

      <CompleteDetailsDialog c={c} open={dialog === "details"} onClose={() => setDialog(null)} />
      <AdmitDialog c={c} open={dialog === "admit"} onClose={() => setDialog(null)} />
      <LeaveDialog c={c} status={dialog === "DISCHARGED" || dialog === "TRANSFERRED" ? dialog : null} onClose={() => setDialog(null)} />
    </div>
  );
}

function TriageCard({ c }: { c: EmergencyCaseDetail }) {
  const { hospital } = useSessionInfo();
  const canTriage = usePermission("emergency.triage");
  const update = useUpdateTriage(c.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TriageFormInput, unknown, { triageLevel: number; triageNotes: string | null }>({
    resolver: zodResolver(triageSchema),
    values: { triageLevel: String(c.triageLevel), triageNotes: c.triageNotes ?? "" },
  });
  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    update.mutate({ ...values, version: c.version }, {
      onSuccess: () => toast("Triage saved"),
      onError: (error) => setFormError(applyApiErrors(error, setError, ["triageLevel", "triageNotes"])),
    });
  });

  return (
    <Card title="Triage" description={c.triagedByName ? `Last set by ${c.triagedByName}, ${formatDateTime(c.triagedAt, hospital.timezone)}` : undefined}>
      {canTriage && isOpen(c) ? (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {formError && (
            <Alert tone="critical" title="Not saved">
              {formError}
            </Alert>
          )}
          <Field label="Triage level" htmlFor="tri-level" required error={errors.triageLevel?.message}>
            <Select id="tri-level" invalid={!!errors.triageLevel} {...register("triageLevel")}>
              {TRIAGE_LEVELS.map((t) => (
                <option key={t.level} value={t.level}>
                  {t.level} {t.name} (within {t.targetMinutes} min)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Triage notes" htmlFor="tri-notes" error={errors.triageNotes?.message}>
            <Input id="tri-notes" invalid={!!errors.triageNotes} {...register("triageNotes")} />
          </Field>
          <div>
            <Button type="submit" variant="secondary" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save triage"}
            </Button>
          </div>
        </form>
      ) : (
        <p>{c.triageNotes ?? <span className="text-ink-muted">No triage notes.</span>}</p>
      )}
    </Card>
  );
}

function NotesCard({ c }: { c: EmergencyCaseDetail }) {
  const { hospital } = useSessionInfo();
  const canWrite = usePermission("emergency.notes.write");
  const add = useAddNote(c.id);
  const [wrong, setWrong] = useState<EmergencyNote | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NoteBody>({ resolver: zodResolver(noteSchema), defaultValues: { note: "" } });
  const onSubmit = handleSubmit((values) =>
    add.mutate(values, {
      onSuccess: () => {
        reset();
        toast("Note added");
      },
    }),
  );

  return (
    <Card title="Case notes" description="Notes are never changed or deleted. A wrong one is marked entered in error.">
      <div className="flex flex-col gap-4">
        {canWrite && isOpen(c) && (
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-2">
            {add.isError && (
              <Alert tone="critical" title="Note not added">
                {add.error.message}
              </Alert>
            )}
            <Field label="New note" htmlFor="er-note" error={errors.note?.message}>
              <Input id="er-note" invalid={!!errors.note} {...register("note")} />
            </Field>
            <div>
              <Button type="submit" variant="secondary" size="sm" disabled={add.isPending}>
                {add.isPending ? "Adding…" : "Add note"}
              </Button>
            </div>
          </form>
        )}
        {c.notes.length === 0 ? (
          <p className="text-ink-muted">No notes yet.</p>
        ) : (
          <ul aria-label="Case notes" className="flex flex-col divide-y divide-border">
            {c.notes.map((n) => (
              <li key={n.id} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-label text-ink-muted">
                  <span>
                    {n.authorName} · <span className="font-mono">{formatDateTime(n.createdAt, hospital.timezone)}</span>
                  </span>
                  {n.isEnteredInError ? (
                    <StatusPill tone="neutral">Entered in error</StatusPill>
                  ) : (
                    canWrite && (
                      <Button variant="ghost" size="sm" onClick={() => setWrong(n)}>
                        Mark entered in error
                      </Button>
                    )
                  )}
                </div>
                <p className={n.isEnteredInError ? "text-ink-muted line-through" : ""}>{n.note}</p>
                {n.isEnteredInError && (
                  <p className="text-label text-ink-muted">
                    Marked by {n.errorMarkedByName} on {formatDateTime(n.errorMarkedAt, hospital.timezone)}: {n.errorReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <NoteErrorDialog caseId={c.id} note={wrong} onClose={() => setWrong(null)} />
    </Card>
  );
}
