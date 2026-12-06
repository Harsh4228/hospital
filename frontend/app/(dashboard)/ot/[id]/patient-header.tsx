"use client";

import { SurgeryPage } from "@/features/ot";
import { PatientHeader } from "@/features/patients";

// Composes the surgery record with the patients feature's sticky banner (allergies always shown).
export function OtSurgery({ surgeryId }: { surgeryId: string }) {
  return <SurgeryPage surgeryId={surgeryId} renderPatient={(patientId) => <PatientHeader patientId={patientId} />} />;
}
