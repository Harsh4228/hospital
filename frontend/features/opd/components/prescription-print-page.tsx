"use client";

import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatAge, formatDate, formatDay } from "@/shared/lib/format";
import { useOpdVisit } from "../hooks/use-opd";

const GENDER_SHORT: Record<string, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  UNKNOWN: "Unknown",
};

export function PrescriptionPrintPage({ visitId }: { visitId: string }) {
  const visitQuery = useOpdVisit(visitId);
  const hospitalQuery = useHospital();

  if (visitQuery.isPending || hospitalQuery.isPending) return <PageSkeleton variant="patient" />;
  if (visitQuery.isError) {
    return (
      <Alert tone="critical" title="Could not load visit">
        {visitQuery.error.message}
      </Alert>
    );
  }
  if (!visitQuery.data) return null;

  const visit = visitQuery.data;
  const hospital = hospitalQuery.data ?? {
    name: "Hospital",
    legalName: null,
    logoUrl: null,
    addressLine1: null,
    addressLine2: null,
    city: null,
    state: null,
    postalCode: null,
    phone: null,
    email: null,
    registrationNumber: null,
    taxNumber: null,
  };

  const doctor = visit.doctor;
  const doctorDetails = visit.doctorDetails;
  const patient = visit.patient;
  const patientDetails = visit.patientDetails;

  return (
    <PrintLayout
      hospital={hospital}
      title="PRESCRIPTION / OPD CONSULTATION"
      subtitle={`Visit ${visit.visitNumber} · ${formatDate(visit.startedAt)}`}
      backHref={`/opd/visits/${visit.id}`}
      backLabel="Back to consultation"
    >
      <div className="flex flex-col gap-4 text-black font-sans text-[10pt] leading-normal">
        {/* Patient & Doctor details grid */}
        <div className="grid grid-cols-2 gap-4 border-b border-black pb-3">
          <div className="flex flex-col gap-0.5">
            <div>
              <span className="font-semibold">Patient: </span>
              <span className="font-bold text-[11pt]">{patient.fullName}</span>
            </div>
            <div>
              <span className="font-semibold">Age / Sex: </span>
              <span>
                {formatAge(patientDetails.dateOfBirth)} / {GENDER_SHORT[patientDetails.gender] ?? patientDetails.gender}
              </span>
            </div>
            <div>
              <span className="font-semibold">MRN (UHID): </span>
              <span className="font-mono font-semibold">{patient.mrn}</span>
            </div>
            <div>
              <span className="font-semibold">Visit No: </span>
              <span className="font-mono">{visit.visitNumber}</span>
            </div>
          </div>

          <div className="flex flex-col gap-0.5 text-right">
            <div>
              <span className="font-semibold">Consultant: </span>
              <span className="font-bold text-[11pt]">{doctor.name ?? "Medical Officer"}</span>
            </div>
            {doctorDetails.qualifications && (
              <div className="text-[9pt] text-black/90">{doctorDetails.qualifications}</div>
            )}
            {doctorDetails.specialty && (
              <div className="text-[9pt] text-black/90">{doctorDetails.specialty}</div>
            )}
            {doctorDetails.registrationNumber && (
              <div className="text-[9pt]">
                <span className="font-semibold">Reg. No: </span>
                <span className="font-mono">{doctorDetails.registrationNumber}</span>
              </div>
            )}
            <div>
              <span className="font-semibold">Date: </span>
              <span>{formatDay(visit.startedAt)}</span>
            </div>
          </div>
        </div>

        {/* Clinical findings & Diagnosis */}
        <div className="flex flex-col gap-2 border-b border-black pb-3">
          {visit.complaints && (
            <div>
              <span className="font-bold">Chief Complaints: </span>
              <span>{visit.complaints}</span>
            </div>
          )}
          {visit.examination && (
            <div>
              <span className="font-bold">Clinical Examination: </span>
              <span>{visit.examination}</span>
            </div>
          )}
          <div>
            <span className="font-bold text-[11pt]">Diagnosis: </span>
            <span className="font-bold text-[11pt]">{visit.diagnosis || "Provisional / Under evaluation"}</span>
          </div>
        </div>

        {/* Rx / Medicines */}
        <div className="flex flex-col gap-2 border-b border-black pb-4">
          <div className="text-[12pt] font-serif font-bold italic">Rx (Medicines)</div>
          {visit.medicines.length === 0 ? (
            <p className="italic text-black/70">No medicines prescribed.</p>
          ) : (
            <table className="w-full border-collapse text-left text-[9.5pt]">
              <thead>
                <tr className="border-b border-black font-semibold">
                  <th className="py-1 pr-2 w-8">#</th>
                  <th className="py-1 pr-3">Medicine Name</th>
                  <th className="py-1 pr-3 w-28">Dose</th>
                  <th className="py-1 pr-3 w-28">Frequency</th>
                  <th className="py-1 pr-3 w-24">Duration</th>
                  <th className="py-1">Instructions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/20">
                {visit.medicines.map((m, idx) => (
                  <tr key={m.id || idx}>
                    <td className="py-1.5 pr-2 font-mono text-[9pt]">{idx + 1}</td>
                    <td className="py-1.5 pr-3 font-semibold">{m.medicine}</td>
                    <td className="py-1.5 pr-3 font-mono">{m.dose}</td>
                    <td className="py-1.5 pr-3 font-mono">{m.frequency}</td>
                    <td className="py-1.5 pr-3 font-mono">{m.duration}</td>
                    <td className="py-1.5">{m.instructions || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Orders / Investigations */}
        {visit.orders.length > 0 && (
          <div className="flex flex-col gap-2 border-b border-black pb-3">
            <div className="font-bold">Investigations Ordered (Lab / Imaging):</div>
            <ul className="list-inside list-disc flex flex-col gap-1 pl-2">
              {visit.orders.map((o) => (
                <li key={o.id}>
                  <span className="font-semibold">{o.name}</span>
                  <span className="font-mono text-[8.5pt] text-black/80"> ({o.code})</span>
                  {o.note && <span className="italic text-black/80"> — {o.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Advice & Follow-up */}
        <div className="flex flex-col gap-2">
          {visit.advice && (
            <div>
              <span className="font-bold">Advice & Instructions: </span>
              <p className="whitespace-pre-wrap pl-2">{visit.advice}</p>
            </div>
          )}
          {visit.followUpDate && (
            <div>
              <span className="font-bold">Review / Follow-up: </span>
              <span className="font-semibold">{formatDay(visit.followUpDate)}</span>
            </div>
          )}
          {visit.admissionAdvised && (
            <div className="rounded border border-black p-2 mt-1">
              <span className="font-bold text-black uppercase">Admission Advised: </span>
              <span>{visit.admissionReason}</span>
            </div>
          )}
        </div>

        {/* Doctor Signature Block */}
        <div className="mt-12 flex justify-end pt-8">
          <div className="flex flex-col items-center text-center min-w-[200px]">
            <div className="w-48 border-b border-black mb-1" />
            <div className="font-bold">{doctor.name ?? "Doctor"}</div>
            {doctorDetails.qualifications && <div className="text-[8.5pt]">{doctorDetails.qualifications}</div>}
            {doctorDetails.registrationNumber && (
              <div className="text-[8.5pt] font-mono">Reg: {doctorDetails.registrationNumber}</div>
            )}
            <div className="text-[8pt] text-black/70">Authorized Signatory</div>
          </div>
        </div>
      </div>
    </PrintLayout>
  );
}

