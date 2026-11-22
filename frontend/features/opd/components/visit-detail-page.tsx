"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Plus, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { PatientHeader } from "@/features/patients";
import { MedicineSuggestions } from "@/features/pharmacy";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input } from "@/shared/components/field";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatDateTime } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCompleteVisit, useMakeVisitBill, useOpdVisit, useSaveVisit } from "../hooks/use-opd";
import {
  consultationFormToBody,
  consultationSchema,
  type ConsultationFormInput,
  type ConsultationFormValues,
} from "../schemas/opd-schemas";
import { VISIT_TYPE_LABELS, type OpdVisit } from "../types";
import { OrderPicker } from "./order-picker";

// Read-only presentation of a finished visit (or when viewer lacks opd.consult)
function CompletedVisitView({
  visit,
  onMakeBill,
  makingBill,
}: {
  visit: OpdVisit;
  onMakeBill: () => void;
  makingBill: boolean;
}) {
  const { hospital } = useSessionInfo();
  const canBill = usePermission("opd.visits.bill");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-section-title font-semibold text-ink">{visit.visitNumber}</h1>
            <StatusPill tone="success">Completed</StatusPill>
            <span className="text-label text-ink-muted">{VISIT_TYPE_LABELS[visit.visitType]}</span>
          </div>
          <p className="text-caption text-ink-muted">
            Seen by {visit.doctor.name ?? "Doctor"} · Started {formatDateTime(visit.startedAt, hospital.timezone)}
            {visit.completedAt && ` · Completed ${formatDateTime(visit.completedAt, hospital.timezone)}`}
            {visit.completedBy?.name && ` by ${visit.completedBy.name}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canBill && !visit.billId && (
            <Button variant="secondary" onClick={onMakeBill} disabled={makingBill}>
              {makingBill ? "Making bill…" : "Make bill"}
            </Button>
          )}
          {visit.billId && (
            <Link href={`/billing/${visit.billId}`} className={buttonClass("secondary")}>
              View bill
            </Link>
          )}
          <Link href={`/opd/visits/${visit.id}/print`} className={buttonClass("primary")}>
            <Printer size={16} aria-hidden /> Print prescription
          </Link>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Clinical notes">
          <div className="flex flex-col gap-4 text-body">
            <div>
              <span className="text-label font-medium text-ink-muted block">Complaints</span>
              <p className="whitespace-pre-wrap">{visit.complaints || "None recorded"}</p>
            </div>
            <div>
              <span className="text-label font-medium text-ink-muted block">Examination findings</span>
              <p className="whitespace-pre-wrap">{visit.examination || "None recorded"}</p>
            </div>
            <div className="rounded-md border border-border bg-surface-sunken p-3">
              <span className="text-label font-medium text-ink-muted block">Diagnosis</span>
              <p className="font-medium text-ink">{visit.diagnosis || "No diagnosis recorded"}</p>
            </div>
          </div>
        </Card>

        <Card title="Advice & Follow-up">
          <div className="flex flex-col gap-4 text-body">
            <div>
              <span className="text-label font-medium text-ink-muted block">Doctor&apos;s advice</span>
              <p className="whitespace-pre-wrap">{visit.advice || "None recorded"}</p>
            </div>
            <div>
              <span className="text-label font-medium text-ink-muted block">Follow-up date</span>
              <p>{visit.followUpDate ? formatDay(visit.followUpDate) : "None"}</p>
            </div>
            {visit.admissionAdvised && (
              <div className="rounded-md border border-warning bg-warning-soft p-3">
                <span className="text-label font-medium text-warning block">Hospital admission advised</span>
                <p className="text-ink">{visit.admissionReason}</p>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card title="Prescribed medicines">
        {visit.medicines.length === 0 ? (
          <p className="text-ink-muted">No medicines prescribed.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-body">
              <thead>
                <tr className="border-b border-border text-label text-ink-muted">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Medicine</th>
                  <th className="py-2 pr-3">Dose</th>
                  <th className="py-2 pr-3">Frequency</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2">Instructions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visit.medicines.map((m, idx) => (
                  <tr key={m.id || idx}>
                    <td className="py-2.5 pr-3 font-mono text-ink-muted text-caption">{idx + 1}</td>
                    <td className="py-2.5 pr-3 font-medium text-ink">{m.medicine}</td>
                    <td className="py-2.5 pr-3 font-mono text-caption">{m.dose}</td>
                    <td className="py-2.5 pr-3 font-mono text-caption">{m.frequency}</td>
                    <td className="py-2.5 pr-3 font-mono text-caption">{m.duration}</td>
                    <td className="py-2.5 text-ink-muted text-caption">{m.instructions || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Ordered tests & imaging">
        {visit.orders.length === 0 ? (
          <p className="text-ink-muted">No lab tests or imaging ordered.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-body">
              <thead>
                <tr className="border-b border-border text-label text-ink-muted">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Investigation</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visit.orders.map((o, idx) => (
                  <tr key={o.id || idx}>
                    <td className="py-2.5 pr-3 font-mono text-ink-muted text-caption">{idx + 1}</td>
                    <td className="py-2.5 pr-3 font-mono text-caption">{o.code}</td>
                    <td className="py-2.5 pr-3 font-medium text-ink">{o.name}</td>
                    <td className="py-2.5 pr-3 text-caption">{o.category === "LAB_TEST" ? "Lab Test" : "Imaging"}</td>
                    <td className="py-2.5 text-ink-muted text-caption">{o.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// Active consultation editor form
export function VisitDetailPage({ visitId }: { visitId: string }) {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const visitQuery = useOpdVisit(visitId);
  const saveVisit = useSaveVisit();
  const completeVisit = useCompleteVisit();
  const makeBill = useMakeVisitBill();
  const canConsult = usePermission("opd.consult");

  const [formError, setFormError] = useState<string | null>(null);
  const [finishDialogOpen, setFinishDialogOpen] = useState(false);

  const visit = visitQuery.data;

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ConsultationFormInput, unknown, ConsultationFormValues>({
    resolver: zodResolver(consultationSchema),
    values: visit
      ? {
          complaints: visit.complaints ?? "",
          examination: visit.examination ?? "",
          diagnosis: visit.diagnosis ?? "",
          advice: visit.advice ?? "",
          followUpDate: visit.followUpDate ?? "",
          admissionAdvised: visit.admissionAdvised ?? false,
          admissionReason: visit.admissionReason ?? "",
          medicines: visit.medicines.map((m) => ({
            medicine: m.medicine,
            dose: m.dose,
            frequency: m.frequency,
            duration: m.duration,
            instructions: m.instructions ?? "",
          })),
          orders: visit.orders.map((o) => ({
            serviceId: o.serviceId,
            code: o.code,
            name: o.name,
            category: o.category,
            note: o.note ?? "",
          })),
        }
      : undefined,
  });

  const medicinesField = useFieldArray({ control, name: "medicines" });
  const ordersField = useFieldArray({ control, name: "orders" });

  const watchedAdviseAdmit = useWatch({ control, name: "admissionAdvised" });
  const watchedOrders = useWatch({ control, name: "orders" }) ?? [];
  const watchedMedicines = useWatch({ control, name: "medicines" }) ?? [];
  const existingServiceIds = new Set(watchedOrders.map((o) => o.serviceId));

  if (visitQuery.isPending) return <PageSkeleton variant="patient" />;
  if (visitQuery.isError) {
    return (
      <Alert tone="critical" title="Could not load OPD visit">
        {visitQuery.error.message}
      </Alert>
    );
  }
  if (!visit) return null;

  const handleMakeBill = () => {
    makeBill.mutate(
      { id: visit.id, version: visit.version },
      {
        onSuccess: (data) => {
          toast(`Draft bill created for visit ${visit.visitNumber}`);
          router.push(`/billing/${data.billId}`);
        },
        onError: (err: unknown) => {
          toast(err instanceof Error ? err.message : "Failed to make bill");
        },
      },
    );
  };

  // If completed, or doctor cannot consult, show read-only view
  if (visit.status === "COMPLETED" || !canConsult) {
    return (
      <div className="flex flex-col gap-4">
        <PatientHeader patientId={visit.patient.id} />
        <CompletedVisitView visit={visit} onMakeBill={handleMakeBill} makingBill={makeBill.isPending} />
      </div>
    );
  }

  const handleSave = handleSubmit((values) => {
    setFormError(null);
    const body = consultationFormToBody(values, visit.version);
    saveVisit.mutate(
      { id: visit.id, body },
      {
        onSuccess: () => {
          toast("Consultation saved");
        },
        onError: (err) => {
          setFormError(applyApiErrors(err, setError, ["diagnosis", "admissionReason"]));
        },
      },
    );
  });

  const handleFinishConfirm = handleSubmit(async (values) => {
    setFormError(null);
    if (!values.diagnosis || !values.diagnosis.trim()) {
      setError("diagnosis", { message: "Diagnosis is required before finishing the visit" });
      setFormError("Diagnosis is required before finishing the visit.");
      setFinishDialogOpen(false);
      return;
    }
    if (values.admissionAdvised && (!values.admissionReason || !values.admissionReason.trim())) {
      setError("admissionReason", { message: "Give the reason for advising admission" });
      setFormError("Admission reason is required when admission is advised.");
      setFinishDialogOpen(false);
      return;
    }

    try {
      // Save changes first
      const saved = await saveVisit.mutateAsync({
        id: visit.id,
        body: consultationFormToBody(values, visit.version),
      });

      // Complete visit with updated version
      await completeVisit.mutateAsync({
        id: visit.id,
        version: saved.version,
      });

      setFinishDialogOpen(false);
      toast("Visit completed and locked");
    } catch (err: unknown) {
      setFinishDialogOpen(false);
      setFormError(applyApiErrors(err, setError, ["diagnosis", "admissionReason"]));
    }
  });

  return (
    <div className="flex flex-col gap-4">
      <PatientHeader patientId={visit.patient.id} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-section-title font-semibold text-ink">{visit.visitNumber}</h1>
            <StatusPill tone="primary">In progress</StatusPill>
            <span className="text-label text-ink-muted">{VISIT_TYPE_LABELS[visit.visitType]}</span>
          </div>
          <p className="text-caption text-ink-muted">
            Doctor: {visit.doctor.name ?? "—"} · Started {formatDateTime(visit.startedAt, hospital.timezone)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleSave} disabled={saveVisit.isPending || completeVisit.isPending}>
            {saveVisit.isPending ? "Saving…" : "Save"}
          </Button>
          <Button onClick={() => setFinishDialogOpen(true)} disabled={saveVisit.isPending || completeVisit.isPending}>
            <Check size={16} aria-hidden /> Finish visit
          </Button>
        </div>
      </div>

      {formError && (
        <Alert tone="critical" title="Not saved">
          {formError}
        </Alert>
      )}

      <form onSubmit={handleSave} noValidate className="flex flex-col gap-6">
        {/* Clinical notes card */}
        <Card title="Consultation notes">
          <div className="flex flex-col gap-4">
            <Field label="Chief complaints" htmlFor="opd-complaints" error={errors.complaints?.message}>
              <textarea
                id="opd-complaints"
                rows={3}
                className="w-full rounded-sm border border-border bg-ground px-3 py-2 text-body text-ink focus:border-primary focus:outline-none"
                placeholder="Presenting complaints, onset and duration…"
                {...register("complaints")}
              />
            </Field>

            <Field label="Examination findings" htmlFor="opd-examination" error={errors.examination?.message}>
              <textarea
                id="opd-examination"
                rows={3}
                className="w-full rounded-sm border border-border bg-ground px-3 py-2 text-body text-ink focus:border-primary focus:outline-none"
                placeholder="General and systemic physical examination findings…"
                {...register("examination")}
              />
            </Field>

            <Field
              label="Diagnosis"
              htmlFor="opd-diagnosis"
              required
              hint="Required to finish visit. Becomes part of the permanent medical record."
              error={errors.diagnosis?.message}
            >
              <Input
                id="opd-diagnosis"
                invalid={!!errors.diagnosis}
                placeholder="Provisional or final clinical diagnosis…"
                {...register("diagnosis")}
              />
            </Field>
          </div>
        </Card>

        {/* Medicines / E-Prescription Card */}
        <Card
          title="Prescription"
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                medicinesField.append({
                  medicine: "",
                  dose: "",
                  frequency: "",
                  duration: "",
                  instructions: "",
                })
              }
            >
              <Plus size={16} aria-hidden /> Add medicine
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            {medicinesField.fields.length === 0 && (
              <p className="text-ink-muted text-body">
                No medicines prescribed yet. Click &ldquo;Add medicine&rdquo; above to prescribe.
              </p>
            )}

            {medicinesField.fields.map((field, idx) => {
              const e = errors.medicines?.[idx];
              return (
                <div
                  key={field.id}
                  className="grid items-start gap-2 rounded-md border border-border bg-ground p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_1.5fr_auto]"
                >
                  <Field label="Medicine" htmlFor={`med-${idx}-name`} required error={e?.medicine?.message}>
                    <Input
                      id={`med-${idx}-name`}
                      placeholder="e.g. Paracetamol 500 mg"
                      list={`med-${idx}-list`}
                      autoComplete="off"
                      invalid={!!e?.medicine}
                      {...register(`medicines.${idx}.medicine`)}
                    />
                  </Field>
                  {/* Names the pharmacy dispenses by; anything else has to be matched by hand. */}
                  <MedicineSuggestions id={`med-${idx}-list`} search={watchedMedicines[idx]?.medicine ?? ""} />
                  <Field label="Dose" htmlFor={`med-${idx}-dose`} required error={e?.dose?.message}>
                    <Input
                      id={`med-${idx}-dose`}
                      placeholder="e.g. 650 mg"
                      className="font-mono"
                      invalid={!!e?.dose}
                      {...register(`medicines.${idx}.dose`)}
                    />
                  </Field>
                  <Field label="Frequency" htmlFor={`med-${idx}-freq`} required error={e?.frequency?.message}>
                    <Input
                      id={`med-${idx}-freq`}
                      placeholder="e.g. 1-0-1"
                      className="font-mono"
                      invalid={!!e?.frequency}
                      {...register(`medicines.${idx}.frequency`)}
                    />
                  </Field>
                  <Field label="Duration" htmlFor={`med-${idx}-dur`} required error={e?.duration?.message}>
                    <Input
                      id={`med-${idx}-dur`}
                      placeholder="e.g. 5 days"
                      className="font-mono"
                      invalid={!!e?.duration}
                      {...register(`medicines.${idx}.duration`)}
                    />
                  </Field>
                  <Field label="Instructions" htmlFor={`med-${idx}-inst`}>
                    <Input
                      id={`med-${idx}-inst`}
                      placeholder="e.g. After food"
                      {...register(`medicines.${idx}.instructions`)}
                    />
                  </Field>
                  <div className="flex h-full items-end pb-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => medicinesField.remove(idx)}
                      aria-label={`Remove medicine ${idx + 1}`}
                    >
                      <Trash2 size={16} aria-hidden />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Orders Card (Lab tests & Imaging) */}
        <Card title="Lab & Imaging orders">
          <div className="flex flex-col gap-4">
            <OrderPicker
              onPick={(order) => ordersField.append(order)}
              existingServiceIds={existingServiceIds}
            />

            {ordersField.fields.length === 0 ? (
              <p className="text-ink-muted text-body">No lab tests or imaging scans ordered yet.</p>
            ) : (
              <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-ground">
                {ordersField.fields.map((field, idx) => (
                  <div key={field.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="flex flex-col">
                      <span className="font-medium text-body">
                        {field.name} <span className="font-mono text-caption text-ink-muted">({field.code})</span>
                      </span>
                      <span className="text-caption text-ink-muted">
                        {field.category === "LAB_TEST" ? "Lab Test" : "Imaging"}
                      </span>
                    </div>

                    <div className="flex flex-1 items-center justify-end gap-3 min-w-[240px]">
                      <Input
                        placeholder="Clinical note (e.g. fasting, right arm)…"
                        className="text-body"
                        {...register(`orders.${idx}.note`)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => ordersField.remove(idx)}
                        aria-label={`Remove ${field.name}`}
                      >
                        <Trash2 size={16} aria-hidden /> Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Advice, follow-up & admission */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Advice & Follow-up">
            <div className="flex flex-col gap-4">
              <Field label="Advice & instructions" htmlFor="opd-advice">
                <textarea
                  id="opd-advice"
                  rows={3}
                  className="w-full rounded-sm border border-border bg-ground px-3 py-2 text-body text-ink focus:border-primary focus:outline-none"
                  placeholder="Diet, precautions, general guidance…"
                  {...register("advice")}
                />
              </Field>

              <Field label="Follow-up date (optional)" htmlFor="opd-follow-up">
                <Input
                  id="opd-follow-up"
                  type="date"
                  className="w-48 font-mono"
                  {...register("followUpDate")}
                />
              </Field>
            </div>
          </Card>

          <Card title="Hospital admission">
            <div className="flex flex-col gap-4">
              <Checkbox
                id="opd-advise-admit"
                label="Advise admission to hospital (IPD)"
                {...register("admissionAdvised")}
              />

              {watchedAdviseAdmit && (
                <Field
                  label="Reason for advising admission"
                  htmlFor="opd-admit-reason"
                  required
                  error={errors.admissionReason?.message}
                >
                  <textarea
                    id="opd-admit-reason"
                    rows={3}
                    className="w-full rounded-sm border border-border bg-ground px-3 py-2 text-body text-ink focus:border-primary focus:outline-none"
                    placeholder="Clinical reason why inpatient care is recommended…"
                    {...register("admissionReason")}
                  />
                </Field>
              )}
            </div>
          </Card>
        </div>

        {/* Bottom save bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-4">
          <Button
            type="submit"
            variant="secondary"
            disabled={saveVisit.isPending || completeVisit.isPending}
          >
            {saveVisit.isPending ? "Saving…" : "Save draft"}
          </Button>

          <Button
            type="button"
            onClick={() => setFinishDialogOpen(true)}
            disabled={saveVisit.isPending || completeVisit.isPending}
          >
            <Check size={16} aria-hidden /> Finish visit
          </Button>
        </div>
      </form>

      {/* Confirmation dialog to complete visit */}
      <Dialog
        open={finishDialogOpen}
        onClose={() => setFinishDialogOpen(false)}
        title={`Finish consultation for ${visit.patient.fullName}?`}
        description="A finished consultation is a locked legal medical record and can no longer be edited. The appointment in today's queue will be marked complete."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFinishDialogOpen(false)}>
              Keep editing
            </Button>
            <Button
              onClick={handleFinishConfirm}
              disabled={saveVisit.isPending || completeVisit.isPending}
            >
              {completeVisit.isPending ? "Finishing…" : "Finish and lock"}
            </Button>
          </>
        }
      >
        <p className="text-body text-ink">
          Ensure diagnosis, medicines, and any investigation orders are accurate before locking.
        </p>
      </Dialog>
    </div>
  );
}
