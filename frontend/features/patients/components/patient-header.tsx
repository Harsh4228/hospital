"use client";

import { Alert } from "@/shared/components/alert";
import { PatientBanner } from "@/shared/components/patient-banner";
import { Skeleton } from "@/shared/components/skeleton";
import { usePermission } from "@/shared/hooks/use-permission";
import { usePatient } from "../hooks/use-patients";
import { patientsApi } from "../api/patients-api";
import { BLOOD_GROUP_LABELS, categoryTag } from "../labels";

function Banner({ patientId }: { patientId: string }) {
  const patient = usePatient(patientId);
  // Never a blank space where allergies should be: say that they could not be shown.
  if (patient.isError) {
    return (
      <Alert tone="warning" title="Patient details could not load">
        Allergies are not shown. Reload the page before making clinical decisions.
      </Alert>
    );
  }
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
      photoUrl={p.hasPhoto ? patientsApi.photoUrl(p.id, p.version) : null}
      category={categoryTag(p)}
      deceased={p.deceasedAt !== null}
    />
  );
}

// The patient banner (name, age, MRN, allergies) for screens other features build about one
// patient, such as a bill or an appointment. Roles that cannot read patient records (Management)
// see the screen without it.
export function PatientHeader({ patientId }: { patientId: string }) {
  return usePermission("patients.read") ? <Banner patientId={patientId} /> : null;
}
