"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { applyApiErrors } from "@/shared/lib/forms";
import { useReportIncident } from "../hooks/use-quality";
import { incidentSchema, incidentToBody, type IncidentFormInput, type IncidentFormValues } from "../schemas/quality-schemas";
import { INCIDENT_TYPES, SEVERITIES, SEVERITY, TYPE_LABELS, type IncidentReceipt, type IncidentSeverity, type IncidentType } from "../types";

// Any staff member reports an incident here, optionally without their name.
export function ReportIncidentPage() {
  const report = useReportIncident();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [pickingPatient, setPickingPatient] = useState(false);
  const [done, setDone] = useState<IncidentReceipt | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<IncidentFormInput, unknown, IncidentFormValues>({
    resolver: zodResolver(incidentSchema),
    defaultValues: { type: "" as IncidentType, severity: "" as IncidentSeverity, occurredAt: "", location: "", description: "", anonymous: false },
  });

  const submit = handleSubmit((values) => {
    setFormError(null);
    report.mutate(incidentToBody(values, patient?.id ?? null), {
      onSuccess: (r) => {
        setDone(r);
        reset();
        setPatient(null);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["type", "severity", "occurredAt", "location", "description"])),
    });
  });

  if (done) {
    return (
      <>
        <PageHeader title="Incident reported" />
        <Alert tone="success" title={`Reported as ${done.incidentNumber}`}>
          {done.anonymous ? "Your name was not stored with this report." : "The quality team will review it."}
        </Alert>
        <div className="mt-4">
          <Button onClick={() => setDone(null)}>Report another incident</Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Report an incident" description="Falls, medication errors, needle-stick injuries, near misses and anything that did or could have caused harm." />
      <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not reported">
            {formError}
          </Alert>
        )}
        <Card title="What happened">
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" htmlFor="inc-type" required error={errors.type?.message}>
                <Select id="inc-type" invalid={!!errors.type} {...register("type")}>
                  <option value="">Choose</option>
                  {INCIDENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Harm" htmlFor="inc-severity" required error={errors.severity?.message}>
                <Select id="inc-severity" invalid={!!errors.severity} {...register("severity")}>
                  <option value="">Choose</option>
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY[s].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="When" htmlFor="inc-when" required error={errors.occurredAt?.message}>
                <DateTimePicker id="inc-when" invalid={!!errors.occurredAt} {...register("occurredAt")} />
              </Field>
              <Field label="Where" htmlFor="inc-where" required error={errors.location?.message} hint="Ward, room or area">
                <Input id="inc-where" invalid={!!errors.location} {...register("location")} />
              </Field>
            </div>
            <Field label="Description" htmlFor="inc-description" required error={errors.description?.message} hint="What happened, what was done straight away">
              <Textarea id="inc-description" rows={5} invalid={!!errors.description} {...register("description")} />
            </Field>
          </div>
        </Card>
        <Card title="Patient (optional)">
          {patient ? (
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
              <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
                Remove patient
              </Button>
            </p>
          ) : pickingPatient ? (
            <PatientPicker
              title="Which patient was involved?"
              onPick={(p) => {
                setPatient(p);
                setPickingPatient(false);
              }}
            />
          ) : (
            <Button variant="secondary" onClick={() => setPickingPatient(true)}>
              Add a patient
            </Button>
          )}
        </Card>
        <Checkbox id="inc-anonymous" label="Report anonymously" description="Your name is not stored with the report." {...register("anonymous")} />
        <div className="flex gap-3">
          <Button type="submit" disabled={report.isPending}>
            Report incident
          </Button>
          <Link href="/dashboard" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
