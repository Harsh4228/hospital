"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { PatientHeader, PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { TRIAGE_LEVELS, TriageChip } from "@/shared/components/triage-chip";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateCase } from "../hooks/use-emergency";
import { newCaseSchema, newCaseToBody, type NewCaseFormInput, type NewCaseValues } from "../schemas/emergency-schemas";

const NEW_PATIENT_FIELDS = ["firstName", "lastName", "gender", "ageYears", "phone"] as const;

// Quick registration, usable in seconds: a registered patient found by search, or whatever is
// known about a new one. For an unconscious patient a guessed age is enough; the case is marked
// "details to complete" until the desk fills them in.
export function RegisterEmergencyPage() {
  const router = useRouter();
  const canSearch = usePermission("patients.read");
  const create = useCreateCase();
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<NewCaseFormInput, unknown, NewCaseValues>({
    resolver: zodResolver(newCaseSchema),
    defaultValues: { patientId: "", firstName: "", lastName: "", gender: "UNKNOWN", ageYears: "", phone: "", chiefComplaint: "", triageLevel: "", triageNotes: "" },
  });
  const level = useWatch({ control, name: "triageLevel" });

  const pick = (p: PickedPatient | null) => {
    setPatient(p);
    setValue("patientId", p?.id ?? "");
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(newCaseToBody(values), {
      onSuccess: (c) => {
        toast(`${c.caseNumber} registered`);
        router.push(`/emergency/${c.id}`);
      },
      onError: (error) => {
        // The new patient's fields come back as newPatient.<field>; show them on the form's fields.
        if (error instanceof ApiError) {
          for (const [path, message] of Object.entries(error.fieldErrors())) {
            const name = path.replace(/^newPatient\./, "");
            if (path !== name && (NEW_PATIENT_FIELDS as readonly string[]).includes(name)) setError(name as (typeof NEW_PATIENT_FIELDS)[number], { message });
          }
        }
        setFormError(applyApiErrors(error, setError, ["chiefComplaint", "triageLevel", "triageNotes", ...NEW_PATIENT_FIELDS.map((f) => `newPatient.${f}`)]));
      },
    });
  });

  return (
    <>
      <PageHeader title="Register emergency patient" description="Only the reason and the triage level are needed. Complete the details later." />
      {patient ? (
        <div className="flex flex-col gap-2">
          <PatientHeader patientId={patient.id} />
          <div>
            <Button variant="secondary" size="sm" onClick={() => pick(null)}>
              Register a new patient instead
            </Button>
          </div>
        </div>
      ) : (
        canSearch && <PatientPicker title="Already registered? (leave empty for a new patient)" onPick={pick} />
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && (
          <Alert tone="critical" title="Not registered">
            {formError}
          </Alert>
        )}

        {!patient && (
          <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="mb-2 text-section-title">New patient</legend>
            <Field label="First name" htmlFor="er-first" hint="Leave empty if not known" error={errors.firstName?.message}>
              <Input id="er-first" invalid={!!errors.firstName} {...register("firstName")} />
            </Field>
            <Field label="Last name" htmlFor="er-last" error={errors.lastName?.message}>
              <Input id="er-last" invalid={!!errors.lastName} {...register("lastName")} />
            </Field>
            <Field label="Sex" htmlFor="er-gender" required error={errors.gender?.message}>
              <Select id="er-gender" invalid={!!errors.gender} {...register("gender")}>
                <option value="UNKNOWN">Not known</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </Select>
            </Field>
            <Field label="Age (years)" htmlFor="er-age" required hint="A guess is fine" error={errors.ageYears?.message}>
              <Input id="er-age" inputMode="numeric" className="font-mono" invalid={!!errors.ageYears} {...register("ageYears")} />
            </Field>
            <Field label="Phone" htmlFor="er-phone" hint="Leave empty if not known" error={errors.phone?.message} className="lg:col-span-2">
              <Input id="er-phone" inputMode="tel" className="font-mono" invalid={!!errors.phone} {...register("phone")} />
            </Field>
          </fieldset>
        )}

        <Field label="Came with" htmlFor="er-complaint" required hint="In a few words, like Chest pain or Road accident" error={errors.chiefComplaint?.message}>
          <Input id="er-complaint" invalid={!!errors.chiefComplaint} {...register("chiefComplaint")} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-label font-medium">
            Triage level <span className="text-critical">*</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {TRIAGE_LEVELS.map((t) => (
              <label
                key={t.level}
                className={`flex cursor-pointer items-center gap-2 rounded-sm border p-2 ${level === String(t.level) ? "border-primary bg-primary-soft" : "border-border"}`}
              >
                <input type="radio" value={String(t.level)} className="sr-only" {...register("triageLevel")} />
                <TriageChip level={t.level} showTarget />
              </label>
            ))}
          </div>
          {errors.triageLevel?.message && <p className="text-label font-medium text-critical">{errors.triageLevel.message}</p>}
        </fieldset>

        <Field label="Triage notes (optional)" htmlFor="er-triage-notes" error={errors.triageNotes?.message}>
          <Input id="er-triage-notes" invalid={!!errors.triageNotes} {...register("triageNotes")} />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Registering…" : "Register patient"}
          </Button>
          <Link href="/emergency" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
