"use client";

import { FlowsheetPage } from "@/features/icu";
import { PatientHeader } from "@/features/patients";

// Composes the ICU flowsheet with the patients feature's sticky banner (allergies always shown).
export function IcuFlowsheet({ admissionId }: { admissionId: string }) {
  return <FlowsheetPage admissionId={admissionId} renderPatient={(patientId) => <PatientHeader patientId={patientId} />} />;
}
