"use client";

import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatDateTime, formatPhone } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useCaseMlc, useEmergencyCase } from "../hooks/use-emergency";
import { INTIMATION_MODE_LABELS, MLC_TYPE_LABELS } from "../types";

// The written intimation to the police for a medico-legal case, signed by the doctor on duty.
export function MlcPrintPage({ caseId }: { caseId: string }) {
  const { hospital: session } = useSessionInfo();
  const hospital = useHospital();
  const mlc = useCaseMlc(caseId);
  const c = useEmergencyCase(caseId);

  if (mlc.isPending || c.isPending || hospital.isPending) return <PageSkeleton />;
  if (mlc.isError || c.isError || hospital.isError || !mlc.data) {
    return (
      <Alert tone="warning" title="Nothing to print">
        {mlc.data === null ? "This case is not marked as a medico-legal case." : "The details could not load. Go back to the case and try again."}
      </Alert>
    );
  }
  const m = mlc.data;
  const first = m.intimations[0];
  const tz = session.timezone;

  return (
    <PrintLayout hospital={hospital.data} title="Medico-legal intimation" backHref={`/emergency/${caseId}`} backLabel="Back to the case">
      {m.enteredInError && (
        <div className="print:hidden">
          <Alert tone="warning" title="Marked in error">
            This record was marked in error and should not be sent.
          </Alert>
        </div>
      )}
      <article className="mx-auto flex w-full max-w-[180mm] flex-col gap-4 text-[11pt] leading-relaxed">
        <header className="flex items-baseline justify-between border-b border-ink pb-2">
          <p className="text-[14pt] font-bold">Intimation of a medico-legal case</p>
          <p className="font-mono font-semibold">{m.mlcNumber}</p>
        </header>
        <p>
          To the Station House Officer, <span className="font-semibold">{first?.policeStation ?? "________________"}</span> police station.
        </p>
        <p>
          This is to inform you that the patient named below was brought to the emergency department of {hospital.data.name} on{" "}
          <span className="font-mono">{formatDateTime(c.data.arrivalTime, tz)}</span> and is being treated as a medico-legal case.
        </p>
        <dl className="grid grid-cols-[45mm_1fr] gap-x-4 gap-y-1">
          <dt>Patient</dt>
          <dd className="font-semibold">{m.patient.fullName}</dd>
          <dt>MRN</dt>
          <dd className="font-mono">{m.patient.mrn}</dd>
          <dt>Emergency case</dt>
          <dd className="font-mono">{c.data.caseNumber}</dd>
          <dt>Kind of case</dt>
          <dd>{MLC_TYPE_LABELS[m.type]}</dd>
          <dt>Reason</dt>
          <dd>{m.reason}</dd>
          <dt>Brought by</dt>
          <dd>
            {m.broughtByName ?? "Not known"}
            {m.broughtByRelation && ` (${m.broughtByRelation})`}
            {m.broughtByPhone && <span className="font-mono"> {formatPhone(m.broughtByPhone)}</span>}
          </dd>
          <dt>Injuries seen</dt>
          <dd className="whitespace-pre-line">{m.injuryDescription ?? "As in the case record."}</dd>
          {first && (
            <>
              <dt>Police told</dt>
              <dd>
                {INTIMATION_MODE_LABELS[first.mode]}, <span className="font-mono">{formatDateTime(first.intimatedAt, tz)}</span>
                {first.officerName && `, to ${first.officerName}`}
                {first.officerBadge && <span className="font-mono"> ({first.officerBadge})</span>}
              </dd>
              {first.referenceNumber && (
                <>
                  <dt>FIR or diary no.</dt>
                  <dd className="font-mono">{first.referenceNumber}</dd>
                </>
              )}
            </>
          )}
        </dl>
        <footer className="mt-12 grid grid-cols-2 gap-8">
          <div className="border-t border-ink pt-1">
            Doctor on duty{m.markedByName ? `: ${m.markedByName}` : ""}
            <br />
            Signature, date and time
          </div>
          <div className="border-t border-ink pt-1">
            Received by (police)
            <br />
            Name, number, signature
          </div>
        </footer>
      </article>
    </PrintLayout>
  );
}
