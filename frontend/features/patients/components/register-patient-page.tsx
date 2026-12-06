"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { ApiError } from "@/shared/lib/api-client";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useRegisterPatient } from "../hooks/use-patients";
import { GENDER_LABELS } from "../labels";
import { emptyPatientDetails, formToPatientBody, patientDetailsSchema, type PatientDetailsForm, type PatientDetailsValues } from "../schemas/patient-schemas";
import type { DuplicateCandidate } from "../types";
import { PatientDetailsFields } from "./patient-details-fields";

// API field paths (nested) mapped to the flat form fields.
const API_FIELD_MAP: Record<string, keyof PatientDetailsForm> = {
  "idProof.number": "idProofNumber",
  "idProof.type": "idProofType",
  "emergencyContact.name": "emergencyName",
  "emergencyContact.phone": "emergencyPhone",
  "emergencyContact.relation": "emergencyRelation",
};
// The rest of the API's fields have the same names as the form's.
const FORM_FIELDS = Object.keys(emptyPatientDetails);

export function RegisterPatientPage() {
  const router = useRouter();
  const registerPatient = useRegisterPatient();
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<{ candidates: DuplicateCandidate[]; body: PatientDetailsValues } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PatientDetailsForm>({ resolver: zodResolver(patientDetailsSchema), defaultValues: emptyPatientDetails });

  const send = (body: PatientDetailsValues, confirmNotDuplicate: boolean) => {
    setFormError(null);
    registerPatient.mutate(
      { ...body, confirmNotDuplicate },
      {
        onSuccess: (patient) => router.push(`/patients/${patient.id}?registered=1`),
        onError: (error) => {
          if (error instanceof ApiError && error.code === "POSSIBLE_DUPLICATES") {
            setDuplicates({ candidates: (error.details as { candidates: DuplicateCandidate[] }).candidates, body });
            return;
          }
          if (error instanceof ApiError) {
            for (const [path, message] of Object.entries(error.fieldErrors())) {
              const field = API_FIELD_MAP[path];
              if (field) setError(field, { message });
            }
          }
          setFormError(applyApiErrors(error, setError, FORM_FIELDS));
        },
      },
    );
  };

  const onSubmit = handleSubmit((values) => {
    if (values.idProofType && !values.idProofNumber) {
      setError("idProofNumber", { message: "Enter the ID number, or set the type to None" });
      return;
    }
    send(formToPatientBody(values), false);
  });

  return (
    <>
      <PageHeader title="Register patient" description="A new MRN is given when you save" />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && <Alert tone="critical" title="Not registered">{formError}</Alert>}
        <PatientDetailsFields register={register} control={control} errors={errors} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={registerPatient.isPending}>
            {registerPatient.isPending ? "Registering…" : "Register patient"}
          </Button>
          <Link href="/patients" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>

      <Dialog
        open={duplicates !== null}
        onClose={() => setDuplicates(null)}
        title="This patient may already be registered"
        description="Open the existing record if it is the same person. Register a new one only if you are sure it is someone else."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDuplicates(null)}>
              Go back and check
            </Button>
            <Button disabled={registerPatient.isPending} onClick={() => duplicates && send(duplicates.body, true)}>
              Register as a new patient
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-2">
          {duplicates?.candidates.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border p-3">
              <div>
                <div className="font-semibold">{c.fullName}</div>
                <div className="text-label text-ink-muted">
                  <span className="font-mono text-ink">{c.mrn}</span> · {GENDER_LABELS[c.gender]} · born {formatDay(c.dateOfBirth)}
                  {c.dobIsEstimated && " (est.)"} · <span className="font-mono">{formatPhone(c.phone)}</span>
                  {c.city && ` · ${c.city}`}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {c.reasons.map((r) => (
                    <span key={r} className="rounded-sm bg-warning-soft px-2 py-0.5 text-caption font-medium text-warning">
                      {r}
                    </span>
                  ))}
                </div>
              </div>
              <Link href={`/patients/${c.id}`} className={buttonClass("secondary", "sm")}>
                Open this patient
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
