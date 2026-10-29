"use client";

import { PatientBanner } from "@/shared/components/patient-banner";
import { Skeleton } from "@/shared/components/skeleton";
import { usePatient } from "../hooks/use-patients";
import { BLOOD_GROUP_LABELS } from "../labels";

// The patient banner (name, age, MRN, allergies) for screens other features build about one
// patient, such as a new bill or an appointment. Pages pass it in as a slot.
export function PatientHeader({ patientId }: { patientId: string }) {
  const patient = usePatient(patientId);
  if (!patient.data) return <Skeleton className="h-20 w-full" />;
  const p = patient.data;
  return (
    <PatientBanner
      fullName={p.fullName}
      gender={p.gender}
      dateOfBirth={p.dateOfBirth}
      dobIsEstimated={p.dobIsEstimated}
      mrn={p.mrn}
      phone={p.phone}
      bloodGroup={p.bloodGroup ? BLOOD_GROUP_LABELS[p.bloodGroup] : null}
      allergies={p.allergies}
      noKnownAllergies={p.noKnownAllergies}
    />
  );
}
