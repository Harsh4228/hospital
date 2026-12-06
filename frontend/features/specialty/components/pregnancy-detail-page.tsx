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
import { Field, Input, Select, Textarea } from "@/shared/components/field";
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
import { useAddVisit, useMarkPregnancyError, usePregnancy, useUpdatePregnancy } from "../hooks/use-specialty";
import { endPregnancySchema, isHighBp, visitSchema, visitToBody, type VisitFormInput, type VisitFormValues } from "../schemas/specialty-schemas";
import { formatGestation, OEDEMA_GRADES, OEDEMA_LABELS, PREGNANCY_STATUS, PRESENTATION_LABELS, PRESENTATIONS, RISK_LABELS, type AncVisit, type Pregnancy, type RiskFlag } from "../types";
import { InErrorNote, MarkErrorDialog } from "./mark-error-dialog";

export function AddVisitDialog({ pregnancy, onClose }: { pregnancy: Pregnancy; onClose: () => void }) {
  const { hospital } = useSessionInfo();
  const add = useAddVisit(pregnancy.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<VisitFormInput, unknown, VisitFormValues>({
    resolver: zodResolver(visitSchema),
    defaultValues: { visitDate: todayIn(hospital.timezone), bpSystolic: "", bpDiastolic: "", weightKg: "", fundalHeightCm: "", fetalHeartRate: "", presentation: "", oedema: "", note: "" },
  });
  const sys = Number(watch("bpSystolic")) || null;
  const dia = Number(watch("bpDiastolic")) || null;
  const submit = handleSubmit((values) => {
    setFormError(null);
    add.mutate(visitToBody(values), {
      onSuccess: () => {
        toast("Antenatal visit recorded");
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["visitDate", "bpSystolic", "bpDiastolic", "weightKg", "fundalHeightCm", "fetalHeartRate"])),
    });
  });
  const num = (name: keyof VisitFormInput, label: string, hint?: string) => (
    <Field label={label} htmlFor={`visit-${name}`} hint={hint} error={errors[name]?.message}>
      <Input id={`visit-${name}`} inputMode="decimal" className="font-mono" invalid={!!errors[name]} {...register(name)} />
    </Field>
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record antenatal visit"
      description="Gestational age is worked out from the EDD."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="visit-form" disabled={add.isPending}>
            Record visit
          </Button>
        </>
      }
    >
      <form id="visit-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        {isHighBp(sys, dia) && (
          <Alert tone="critical" title="High blood pressure">
            BP of 140/90 or above. Check for pre-eclampsia and tell the doctor.
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Visit date" htmlFor="visit-date" required error={errors.visitDate?.message}>
            <DatePicker id="visit-date" invalid={!!errors.visitDate} {...register("visitDate")} />
          </Field>
          {num("weightKg", "Weight", "kg")}
          {num("bpSystolic", "BP systolic", "mmHg")}
          {num("bpDiastolic", "BP diastolic", "mmHg")}
          {num("fundalHeightCm", "Fundal height", "cm")}
          {num("fetalHeartRate", "Fetal heart rate", "beats a minute")}
          <Field label="Presentation" htmlFor="visit-pres">
            <Select id="visit-pres" {...register("presentation")}>
              <option value="">Not recorded</option>
              {PRESENTATIONS.map((p) => (
                <option key={p} value={p}>
                  {PRESENTATION_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Oedema" htmlFor="visit-oedema">
            <Select id="visit-oedema" {...register("oedema")}>
              <option value="">Not recorded</option>
              {OEDEMA_GRADES.map((o) => (
                <option key={o} value={o}>
                  {OEDEMA_LABELS[o]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Notes (optional)" htmlFor="visit-note">
          <Textarea id="visit-note" rows={2} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function EndPregnancyDialog({ pregnancy, onClose }: { pregnancy: Pregnancy; onClose: () => void }) {
  const update = useUpdatePregnancy(pregnancy.id);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof endPregnancySchema>, unknown, z.output<typeof endPregnancySchema>>({
    resolver: zodResolver(endPregnancySchema),
    defaultValues: { status: "DELIVERED", endedOn: "", outcomeNote: "" },
  });
  const submit = handleSubmit((values) =>
    update.mutate(
      {
        version: pregnancy.version,
        edd: pregnancy.edd,
        gravida: pregnancy.gravida,
        para: pregnancy.para,
        living: pregnancy.living,
        abortions: pregnancy.abortions,
        riskFlags: pregnancy.riskFlags,
        note: pregnancy.note,
        ...values,
      },
      {
        onSuccess: () => {
          toast(values.status === "DELIVERED" ? "Pregnancy marked delivered" : "Pregnancy closed");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="End antenatal care"
      description="The record can no longer be changed afterwards."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="end-pregnancy-form" disabled={update.isPending}>
            Save outcome
          </Button>
        </>
      }
    >
      <form id="end-pregnancy-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {update.error && (
          <Alert tone="critical" title="Not saved">
            {update.error.message}
          </Alert>
        )}
        <Field label="Outcome" htmlFor="end-status" required error={errors.status?.message}>
          <Select id="end-status" {...register("status")}>
            <option value="DELIVERED">Delivered</option>
            <option value="CLOSED">Closed (loss, transfer or other)</option>
          </Select>
        </Field>
        <Field label="Date (optional)" htmlFor="end-date" hint="Today when left empty" error={errors.endedOn?.message}>
          <DatePicker id="end-date" {...register("endedOn")} />
        </Field>
        <Field label="Outcome note (optional)" htmlFor="end-note">
          <Input id="end-note" {...register("outcomeNote")} />
        </Field>
      </form>
    </Dialog>
  );
}

function VisitRow({ visit, onMarkError, canManage }: { visit: AncVisit; onMarkError: () => void; canManage: boolean }) {
  const struck = visit.enteredInError ? "text-ink-muted line-through" : "";
  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`flex flex-wrap items-center gap-3 ${struck}`}>
          <span className="font-mono font-semibold">{formatDay(visit.visitDate)}</span>
          <span className="font-mono">{formatGestation(visit.gestation)}</span>
          {visit.bpSystolic !== null && <span className="font-mono">{`BP ${visit.bpSystolic}/${visit.bpDiastolic}`}</span>}
          {visit.weightKg !== null && <span className="font-mono">{`${visit.weightKg} kg`}</span>}
          {visit.fundalHeightCm !== null && <span className="font-mono">{`FH ${visit.fundalHeightCm} cm`}</span>}
          {visit.fetalHeartRate !== null && <span className="font-mono">{`FHR ${visit.fetalHeartRate}`}</span>}
          {visit.presentation && <span>{PRESENTATION_LABELS[visit.presentation as keyof typeof PRESENTATION_LABELS] ?? visit.presentation}</span>}
          {visit.oedema && <span>{`Oedema: ${OEDEMA_LABELS[visit.oedema as keyof typeof OEDEMA_LABELS] ?? visit.oedema}`}</span>}
        </span>
        <span className="flex items-center gap-2">
          {visit.highBp && !visit.enteredInError && <StatusPill tone="critical">High BP</StatusPill>}
          {canManage && !visit.enteredInError && (
            <Button size="sm" variant="ghost" onClick={onMarkError}>
              Mark in error
            </Button>
          )}
        </span>
      </div>
      {visit.note && <p className={`text-label ${struck}`}>{visit.note}</p>}
      <span className="text-caption text-ink-muted">{visit.recordedByName ?? "Unknown"}</span>
      {visit.enteredInError && <InErrorNote reason={visit.errorReason} />}
    </li>
  );
}

export function PregnancyDetailPage({ pregnancyId }: { pregnancyId: string }) {
  const q = usePregnancy(pregnancyId);
  const showLoading = useMinimumLoading(q.isPending);
  const canManage = usePermission("specialty.manage");
  const mark = useMarkPregnancyError(pregnancyId);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState(false);
  const [marking, setMarking] = useState<{ what: string; childId?: string; version: number } | null>(null);

  if (showLoading || q.isPending) return <PageSkeleton variant="patient" />;
  if (q.error) return <Alert tone="critical" title="Record not loaded">{q.error.message}</Alert>;
  const p = q.data;
  const editable = canManage && p.status === "ONGOING" && !p.enteredInError;

  return (
    <>
      <PatientHeader patientId={p.patient.id} />
      <PageHeader
        title="Antenatal care"
        description={`${p.patient.fullName}, EDD ${formatDay(p.edd)}`}
        actions={
          <>
            {editable && <Button onClick={() => setAdding(true)}>Record visit</Button>}
            {editable && (
              <Button variant="secondary" onClick={() => setEnding(true)}>
                End antenatal care
              </Button>
            )}
            {canManage && !p.enteredInError && (
              <Button variant="ghost" onClick={() => setMarking({ what: "Antenatal record", version: p.version })}>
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
      {p.highBpVisits > 0 && !p.enteredInError && (
        <Alert tone="critical" title="High blood pressure recorded">
          {`${p.highBpVisits} visit${p.highBpVisits > 1 ? "s" : ""} with BP of 140/90 or above.`}
        </Alert>
      )}
      <Card title="Pregnancy">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={PREGNANCY_STATUS[p.status].tone}>{PREGNANCY_STATUS[p.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="LMP">
            <span className="font-mono">{formatDay(p.lmp)}</span>
          </DetailRow>
          <DetailRow label="EDD">
            <span className="font-mono">{formatDay(p.edd)}</span>
            {p.eddCorrected && <span className="ml-2 text-caption text-ink-muted">corrected (not LMP + 280 days)</span>}
          </DetailRow>
          {p.gestationToday && (
            <DetailRow label="Gestation today">
              <span className="font-mono">{formatGestation(p.gestationToday)}</span>
            </DetailRow>
          )}
          <DetailRow label="Obstetric history">
            <span className="font-mono">{`G${p.gravida} P${p.para} L${p.living} A${p.abortions}`}</span>
          </DetailRow>
          <DetailRow label="Risk factors">{p.riskFlags.length > 0 ? p.riskFlags.map((f) => RISK_LABELS[f as RiskFlag] ?? f).join(", ") : "None recorded"}</DetailRow>
          {p.endedOn && (
            <DetailRow label="Ended">
              <span className="font-mono">{formatDay(p.endedOn)}</span>
              {p.outcomeNote ? `, ${p.outcomeNote}` : ""}
            </DetailRow>
          )}
          {p.note && <DetailRow label="Note">{p.note}</DetailRow>}
        </DetailList>
      </Card>
      <Card title="Visits" description={`${p.visitCount} recorded`}>
        {p.visits.length === 0 ? (
          <p className="text-ink-muted">No visit recorded yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {[...p.visits].reverse().map((v) => (
              <VisitRow key={v.id} visit={v} canManage={canManage} onMarkError={() => setMarking({ what: "Visit", childId: v.id, version: v.version })} />
            ))}
          </ul>
        )}
      </Card>
      {adding && <AddVisitDialog pregnancy={p} onClose={() => setAdding(false)} />}
      {ending && <EndPregnancyDialog pregnancy={p} onClose={() => setEnding(false)} />}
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
