"use client";

import { useAdmission } from "@/features/ipd";
import { PatientHeader } from "@/features/patients";

// The sticky patient banner (allergies always shown) for nursing screens about one admission:
// the patient comes from the IPD admission, the banner from the patients feature.
export function AdmissionPatientBanner({ admissionId }: { admissionId: string }) {
  const { admission } = useAdmission(admissionId);
  return admission ? <PatientHeader patientId={admission.patientId} /> : null;
}
