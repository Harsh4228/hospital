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
import { Field, Input, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddSession, useMarkPlanError, usePhysioPlan, useUpdatePlanStatus } from "../hooks/use-specialty";
import { sessionSchema, sessionToBody, type SessionFormInput, type SessionFormValues } from "../schemas/specialty-schemas";
import { PLAN_STATUS, type PhysioPlan } from "../types";
import { InErrorNote, MarkErrorDialog } from "./mark-error-dialog";

export function AddSessionDialog({ plan, onClose }: { plan: PhysioPlan; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const add = useAddSession(plan.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SessionFormInput, unknown, SessionFormValues>({
    resolver: zodResolver(sessionSchema),
    defaultValues: { sessionDate: todayIn(hospital.timezone), modalities: "", exercises: "", painBefore: "", painAfter: "", note: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    add.mutate(sessionToBody(values), {
      onSuccess: () => {
        toast("Physiotherapy session recorded");
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["sessionDate", "modalities", "exercises", "painBefore", "painAfter", "note"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record physiotherapy session"
      description={`Session ${plan.sessionsDone + 1} of ${plan.plannedSessions}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="session-form" disabled={add.isPending}>
            Record session
          </Button>
        </>
      }
    >
      <form id="session-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <Field label="Date" htmlFor="ses-date" required error={errors.sessionDate?.message}>
          <DatePicker id="ses-date" invalid={!!errors.sessionDate} {...register("sessionDate")} />
        </Field>
        <Field label="Modalities" htmlFor="ses-mod" required hint="e.g. TENS, ultrasound, hot pack" error={errors.modalities?.message}>
          <Input id="ses-mod" invalid={!!errors.modalities} {...register("modalities")} />
        </Field>
        <Field label="Exercises (optional)" htmlFor="ses-ex">
          <Textarea id="ses-ex" rows={2} {...register("exercises")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pain before" htmlFor="ses-pb" hint="0 to 10" error={errors.painBefore?.message}>
            <Input id="ses-pb" inputMode="numeric" className="font-mono" invalid={!!errors.painBefore} {...register("painBefore")} />
          </Field>
          <Field label="Pain after" htmlFor="ses-pa" hint="0 to 10" error={errors.painAfter?.message}>
            <Input id="ses-pa" inputMode="numeric" className="font-mono" invalid={!!errors.painAfter} {...register("painAfter")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="ses-note">
          <Input id="ses-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function PhysioPlanPage({ planId }: { planId: string }) {
  const q = usePhysioPlan(planId);
  const showLoading = useMinimumLoading(q.isPending);
  const canManage = usePermission("specialty.manage");
  const mark = useMarkPlanError(planId);
  const [adding, setAdding] = useState(false);
  const [marking, setMarking] = useState<{ what: string; childId?: string; version: number } | null>(null);

  if (showLoading || q.isPending) return <PageSkeleton variant="patient" />;
  if (q.error) return <Alert tone="critical" title="Plan not loaded">{q.error.message}</Alert>;
  const p = q.data;
  const active = canManage && p.status === "ACTIVE" && !p.enteredInError;

  return (
    <>
      <PatientHeader patientId={p.patient.id} />
      <PageHeader
        title="Physiotherapy plan"
        description={`${p.patient.fullName}: ${p.diagnosis}`}
        actions={
          <>
            {active && <Button onClick={() => setAdding(true)}>Record session</Button>}
            {active && <PlanStatusButtons plan={p} />}
            {canManage && !p.enteredInError && (
              <Button variant="ghost" onClick={() => setMarking({ what: "Plan", version: p.version })}>
                Mark in error
              </Button>
            )}
          </>
        }
      />
      {p.enteredInError && (
        <Alert tone="warning" title="Entered in error">
          {p.errorReason}
        </Alert>
      )}
      <Card title="Plan">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={PLAN_STATUS[p.status].tone}>{PLAN_STATUS[p.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Progress">
            <span className="font-mono">{`${p.sessionsDone} of ${p.plannedSessions} sessions`}</span>
          </DetailRow>
          <DetailRow label="Started">
            <span className="font-mono">{formatDay(p.startDate)}</span>
          </DetailRow>
          <DetailRow label="Frequency">{p.frequency}</DetailRow>
          <DetailRow label="Goals">{p.goals}</DetailRow>
          {p.note && <DetailRow label="Note">{p.note}</DetailRow>}
        </DetailList>
      </Card>
      <Card title="Sessions">
        {p.sessions.length === 0 ? (
          <p className="text-ink-muted">No session recorded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {[...p.sessions].reverse().map((s) => {
              const struck = s.enteredInError ? "text-ink-muted line-through" : "";
              return (
                <li key={s.id} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`flex flex-wrap items-center gap-3 ${struck}`}>
                      <span className="font-mono font-semibold">{formatDay(s.sessionDate)}</span>
                      <span>{s.modalities}</span>
                      {(s.painBefore !== null || s.painAfter !== null) && <span className="font-mono">{`Pain ${s.painBefore ?? "—"} to ${s.painAfter ?? "—"}`}</span>}
                    </span>
                    {canManage && !s.enteredInError && (
                      <Button size="sm" variant="ghost" onClick={() => setMarking({ what: "Session", childId: s.id, version: s.version })}>
                        Mark in error
                      </Button>
                    )}
                  </div>
                  {s.exercises && <p className={`text-label ${struck}`}>{s.exercises}</p>}
                  {s.note && <p className={`text-label ${struck}`}>{s.note}</p>}
                  <span className="text-caption text-ink-muted">{s.recordedByName ?? "Unknown"}</span>
                  {s.enteredInError && <InErrorNote reason={s.errorReason} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {adding && <AddSessionDialog plan={p} onClose={() => setAdding(false)} />}
      {marking && (
        <MarkErrorDialog
          what={marking.what}
          pending={mark.isPending}
          error={mark.error}
          onClose={() => setMarking(null)}
          onConfirm={(reason, done) => mark.mutate({ childId: marking.childId, version: marking.version, reason }, { onSuccess: done })}
        />
      )}
    </>
  );
}

function PlanStatusButtons({ plan }: { plan: PhysioPlan }) {
  const update = useUpdatePlanStatus(plan);
  const set = (status: "COMPLETED" | "DISCONTINUED") =>
    update.mutate(status, { onSuccess: () => toast(status === "COMPLETED" ? "Plan marked completed" : "Plan discontinued"), onError: (e) => toast(e.message) });
  return (
    <>
      <Button variant="secondary" disabled={update.isPending} onClick={() => set("COMPLETED")}>
        Complete plan
      </Button>
      <Button variant="ghost" disabled={update.isPending} onClick={() => set("DISCONTINUED")}>
        Discontinue plan
      </Button>
    </>
  );
}
