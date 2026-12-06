"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddAddendum, useSaveNotes, useSurgery, useSurgeryStatus, useTickChecklist } from "../hooks/use-ot";
import { addendumSchema, cancelSchema, notesSchema, notesToForm, type NotesFormInput, type NotesFormValues } from "../schemas/ot-schemas";
import { ANAESTHESIA_LABELS, PRIORITY_LABELS, SURGERY_STATUS, type AnaesthesiaType, type OtSurgery } from "../types";

const errorText = (e: unknown) => applyApiErrors(e, () => undefined, []) ?? "Something went wrong. Try again.";

// WHO surgical safety checklist: sign in, time out, sign out, ticked in order.
function ChecklistCard({ surgery, canRecord }: { surgery: OtSurgery; canRecord: boolean }) {
  const { hospital } = useSessionInfo();
  const tick = useTickChecklist(surgery.id);
  const [error, setError] = useState<string | null>(null);
  const open = surgery.status === "SCHEDULED" || surgery.status === "IN_PROGRESS";
  const firstOpen = surgery.checklist.findIndex((p) => !p.complete);

  return (
    <Card title="Safety checklist" description="Each phase is complete before the next can be ticked.">
      {error && (
        <Alert tone="warning" title="Not saved">
          {error}
        </Alert>
      )}
      <ol className="flex flex-col gap-4">
        {surgery.checklist.map((phase, i) => {
          const locked = firstOpen !== -1 && i > firstOpen;
          return (
            <li key={phase.phase} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{phase.label}</h3>
                {phase.complete ? <StatusPill tone="success">Complete</StatusPill> : locked ? <StatusPill tone="neutral">Waiting</StatusPill> : <StatusPill tone="info">To do</StatusPill>}
              </div>
              <ul className="flex flex-col gap-1">
                {phase.items.map((item) => {
                  const id = `chk-${item.key}`;
                  return (
                    <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <input
                        id={id}
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={item.done}
                        disabled={!canRecord || !open || locked || tick.isPending}
                        onChange={(e) => {
                          setError(null);
                          tick.mutate({ surgery, item: item.key, done: e.target.checked }, { onError: (err) => setError(errorText(err)) });
                        }}
                      />
                      <label htmlFor={id} className={item.done ? "text-ink" : "text-ink-muted"}>
                        {item.label}
                      </label>
                      {item.done && (
                        <span className="text-label text-ink-muted">
                          {item.byName ?? "Staff"}, <span className="font-mono">{formatDateTime(item.at, hospital.timezone)}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function NotesCard({ surgery, canRecord }: { surgery: OtSurgery; canRecord: boolean }) {
  const save = useSaveNotes(surgery.id);
  const [formError, setFormError] = useState<string | null>(null);
  const locked = surgery.status === "COMPLETED" || surgery.status === "CANCELLED";
  const editable = canRecord && !locked;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
    reset,
  } = useForm<NotesFormInput, unknown, NotesFormValues>({ resolver: zodResolver(notesSchema), values: notesToForm(surgery.notes) });

  const submit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { ...values, version: surgery.version },
      {
        onSuccess: (s) => {
          toast("Notes saved");
          reset(notesToForm(s.notes));
        },
        onError: (e) => setFormError(applyApiErrors(e, setError, Object.keys(values))),
      },
    );
  });

  const text = (name: keyof NotesFormInput, label: string, rows = 3) => (
    <Field label={label} htmlFor={`notes-${name}`} error={errors[name]?.message}>
      <Textarea id={`notes-${name}`} rows={rows} disabled={!editable} invalid={!!errors[name]} {...register(name)} />
    </Field>
  );
  const line = (name: keyof NotesFormInput, label: string, props: { type?: string; inputMode?: "numeric" } = {}) => (
    <Field label={label} htmlFor={`notes-${name}`} error={errors[name]?.message}>
      <Input id={`notes-${name}`} className="font-mono" disabled={!editable} invalid={!!errors[name]} {...props} {...register(name)} />
    </Field>
  );

  return (
    <Card
      title="Operation and anaesthesia notes"
      description={locked ? `Locked when the surgery closed. Written by ${surgery.notes.writtenByName ?? "staff"}; add an addendum to correct.` : "The procedure done is required before the surgery can be completed."}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Notes not saved">
            {formError}
          </Alert>
        )}
        {text("procedureDone", "Procedure done", 4)}
        {text("findings", "Findings")}
        <div className="grid gap-4 sm:grid-cols-2">
          {text("implants", "Implants used", 2)}
          {text("complications", "Complications", 2)}
          {line("bloodLossMl", "Blood loss (ml)", { inputMode: "numeric" })}
          {line("asaGrade", "ASA grade (1 to 6)", { inputMode: "numeric" })}
          {line("airway", "Airway")}
          {line("anaesthesiaStart", "Anaesthesia start", { type: "datetime-local" })}
          {line("anaesthesiaEnd", "Anaesthesia end", { type: "datetime-local" })}
        </div>
        {text("anaesthesiaDrugs", "Anaesthesia drugs", 2)}
        {editable && (
          <div>
            <Button type="submit" disabled={!isDirty || save.isPending}>
              Save notes
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function AddendaCard({ surgery, canRecord }: { surgery: OtSurgery; canRecord: boolean }) {
  const { hospital } = useSessionInfo();
  const add = useAddAddendum(surgery.id);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ note: string }>({ resolver: zodResolver(addendumSchema), defaultValues: { note: "" } });
  const canAdd = canRecord && surgery.status === "COMPLETED";
  if (!canAdd && surgery.addenda.length === 0) return null;

  return (
    <Card title="Addenda" description="Corrections and later notes. The original notes stay as written.">
      {surgery.addenda.length > 0 && (
        <ul className="flex flex-col gap-3">
          {surgery.addenda.map((a) => (
            <li key={a.id} className="border-l-2 border-border-strong pl-3">
              <p className="whitespace-pre-wrap">{a.note}</p>
              <p className="text-label text-ink-muted">
                {a.authorName ?? "Staff"}, <span className="font-mono">{formatDateTime(a.createdAt, hospital.timezone)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={form.handleSubmit(({ note }) => {
            setError(null);
            add.mutate(note, {
              onSuccess: () => {
                toast("Addendum added");
                form.reset();
              },
              onError: (e) => setError(errorText(e)),
            });
          })}
        >
          {error && (
            <Alert tone="warning" title="Addendum not added">
              {error}
            </Alert>
          )}
          <Field label="New addendum" htmlFor="ot-addendum" error={form.formState.errors.note?.message}>
            <Textarea id="ot-addendum" rows={3} invalid={!!form.formState.errors.note} {...form.register("note")} />
          </Field>
          <div>
            <Button type="submit" variant="secondary" disabled={add.isPending}>
              Add addendum
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function CancelDialog({ surgery, onClose }: { surgery: OtSurgery; onClose: () => void }) {
  const status = useSurgeryStatus(surgery.id);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ reason: string }>({ resolver: zodResolver(cancelSchema), defaultValues: { reason: "" } });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Cancel this surgery"
      description="The theatre slot is freed. The booking stays on record with the reason."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep booking
          </Button>
          <Button type="submit" form="cancel-surgery" variant="danger" disabled={status.isPending}>
            Cancel surgery
          </Button>
        </>
      }
    >
      <form
        id="cancel-surgery"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit(({ reason }) => {
          setError(null);
          status.mutate(
            { status: "CANCELLED", reason, version: surgery.version },
            {
              onSuccess: () => {
                toast("Surgery cancelled");
                onClose();
              },
              onError: (e) => setError(errorText(e)),
            },
          );
        })}
      >
        {error && (
          <Alert tone="warning" title="Not cancelled">
            {error}
          </Alert>
        )}
        <Field label="Reason" htmlFor="cancel-reason" required error={form.formState.errors.reason?.message}>
          <Input id="cancel-reason" invalid={!!form.formState.errors.reason} {...form.register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function StatusActions({ surgery }: { surgery: OtSurgery }) {
  const canRecord = usePermission("ot.record");
  const canSchedule = usePermission("ot.schedule");
  const status = useSurgeryStatus(surgery.id);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = (next: "IN_PROGRESS" | "COMPLETED", done: string) => {
    setError(null);
    status.mutate({ status: next, version: surgery.version }, { onSuccess: () => toast(done), onError: (e) => setError(errorText(e)) });
  };
  const signInDone = surgery.checklist[0]?.complete ?? false;
  const allDone = surgery.checklist.every((p) => p.complete);

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {canSchedule && surgery.status === "SCHEDULED" && (
          <Button variant="secondary" onClick={() => setCancelling(true)}>
            Cancel surgery
          </Button>
        )}
        {canRecord && surgery.status === "SCHEDULED" && (
          <Button onClick={() => move("IN_PROGRESS", "Surgery started")} disabled={!signInDone || status.isPending} title={signInDone ? undefined : "Complete sign in first"}>
            Start surgery
          </Button>
        )}
        {canRecord && surgery.status === "IN_PROGRESS" && (
          <Button onClick={() => move("COMPLETED", "Surgery completed")} disabled={!allDone || !surgery.notes.procedureDone || status.isPending}>
            <Check size={18} aria-hidden /> Complete surgery
          </Button>
        )}
      </div>
      {error && <p className="text-label text-warning">{error}</p>}
      {cancelling && <CancelDialog surgery={surgery} onClose={() => setCancelling(false)} />}
    </div>
  );
}

export function SurgeryPage({ surgeryId, renderPatient }: { surgeryId: string; renderPatient?: (patientId: string) => ReactNode }) {
  const { hospital } = useSessionInfo();
  const canRecord = usePermission("ot.record");
  const { data: surgery, isPending, error } = useSurgery(surgeryId);

  if (isPending) return <ContentSkeleton />;
  if (error || !surgery)
    return (
      <Alert tone="warning" title="This surgery could not load">
        It may not exist, or you may not have access.{" "}
        <Link href="/ot" className="text-primary hover:underline">
          Back to the schedule
        </Link>
      </Alert>
    );

  const st = SURGERY_STATUS[surgery.status];
  const tz = hospital.timezone;
  return (
    <div className="flex flex-col gap-6">
      {surgery.patient.id && renderPatient?.(surgery.patient.id)}
      <PageHeader
        title={surgery.procedureName}
        description={`Surgery ${surgery.surgeryNumber}`}
        actions={<StatusActions surgery={surgery} />}
      />
      {surgery.status === "CANCELLED" && (
        <Alert tone="info" title="Cancelled">
          {surgery.cancelReason}
        </Alert>
      )}
      <Card title="Booking">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={st.tone}>{st.label}</StatusPill>
            {surgery.priority === "EMERGENCY" && (
              <span className="ml-2">
                <StatusPill tone="warning">{PRIORITY_LABELS.EMERGENCY}</StatusPill>
              </span>
            )}
          </DetailRow>
          <DetailRow label="Theatre">
            <span className="font-mono">{surgery.theatre.code}</span> {surgery.theatre.name}
          </DetailRow>
          <DetailRow label="Planned">
            <span className="font-mono">
              {formatDateTime(surgery.plannedStart, tz)}, {surgery.plannedMinutes} min
            </span>
          </DetailRow>
          <DetailRow label="Surgeon">{surgery.surgeon.name}</DetailRow>
          <DetailRow label="Anaesthetist">{surgery.anaesthetist?.name}</DetailRow>
          <DetailRow label="Anaesthesia">{surgery.anaesthesiaType ? ANAESTHESIA_LABELS[surgery.anaesthesiaType as AnaesthesiaType] ?? surgery.anaesthesiaType : null}</DetailRow>
          {surgery.startedAt && (
            <DetailRow label="Started">
              <span className="font-mono">{formatDateTime(surgery.startedAt, tz)}</span>
            </DetailRow>
          )}
          {surgery.completedAt && (
            <DetailRow label="Completed">
              <span className="font-mono">{formatDateTime(surgery.completedAt, tz)}</span>
            </DetailRow>
          )}
          {surgery.admissionId && (
            <DetailRow label="Admission">
              <Link href={`/ipd/${surgery.admissionId}`} className="text-primary hover:underline">
                Open admission
              </Link>
            </DetailRow>
          )}
        </DetailList>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChecklistCard surgery={surgery} canRecord={canRecord} />
        <NotesCard surgery={surgery} canRecord={canRecord} />
      </div>
      <AddendaCard surgery={surgery} canRecord={canRecord} />
    </div>
  );
}
