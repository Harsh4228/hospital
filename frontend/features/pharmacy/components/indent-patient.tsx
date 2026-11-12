"use client";

import { PatientHeader } from "@/features/patients";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";

// The patient on a ward indent screen: the full sticky banner for staff who can read patient
// records; otherwise name, MRN, ward and bed with the allergies, which are always shown.
export function IndentPatient({
  patient,
}: {
  patient: { patientId: string; patientName: string; uhid: string; wardName: string; bedCode: string; admissionNumber: string; allergies: string[] };
}) {
  const canReadPatients = usePermission("patients.read");
  return (
    <div className="flex flex-col gap-2">
      {canReadPatients ? (
        <PatientHeader patientId={patient.patientId} />
      ) : (
        <section aria-label={`Patient: ${patient.patientName}`} className="sticky top-0 z-10 flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
          <div className="flex flex-wrap gap-x-4 text-label text-ink-muted">
            <span className="font-semibold text-ink">{patient.patientName}</span>
            <span>
              MRN <span className="font-mono text-ink">{patient.uhid}</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {patient.allergies.length > 0 ? (
              patient.allergies.map((a) => (
                <StatusPill key={a} tone="critical">
                  Allergy: {a}
                </StatusPill>
              ))
            ) : (
              <StatusPill tone="neutral">No allergies recorded</StatusPill>
            )}
          </div>
        </section>
      )}
      <p className="text-label text-ink-muted">
        Admission <span className="font-mono text-ink">{patient.admissionNumber}</span> · {patient.wardName}, bed{" "}
        <span className="font-mono text-ink">{patient.bedCode}</span>
      </p>
    </div>
  );
}
