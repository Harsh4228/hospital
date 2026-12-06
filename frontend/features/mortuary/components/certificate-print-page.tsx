"use client";

import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useMortuaryCase } from "../hooks/use-mortuary";
import { MANNER_LABELS } from "../types";

// Medical certificate of cause of death details, laid out like Form 4 / 4A, to sign and attach.
export function CertificatePrintPage({ caseId }: { caseId: string }) {
  const { hospital: session } = useSessionInfo();
  const hospital = useHospital();
  const q = useMortuaryCase(caseId);
  if (q.isPending || hospital.isPending) return <PageSkeleton />;
  if (q.isError || hospital.isError || !q.data.certificate) {
    return (
      <Alert tone="warning" title="Nothing to print">
        {q.data && !q.data.certificate ? "The certificate details are not recorded yet." : "The details could not load. Go back and try again."}
      </Alert>
    );
  }
  const c = q.data;
  const cert = c.certificate!;
  const tz = session.timezone;
  const rows: [string, string | null, string | null][] = [
    ["(a) Immediate cause", cert.immediateCause, cert.immediateInterval],
    ["(b) Antecedent cause, due to", cert.antecedentCause, cert.antecedentInterval],
    ["(c) Underlying cause, due to", cert.underlyingCause, cert.underlyingInterval],
  ];
  return (
    <PrintLayout hospital={hospital.data} title="Medical certificate of cause of death" subtitle="Form 4 / 4A details" backHref={`/mortuary/cases/${c.id}`} backLabel="Back to the record">
      <article className="mx-auto flex w-full max-w-[180mm] flex-col gap-4 text-[11pt] leading-relaxed">
        <header className="flex items-baseline justify-between border-b border-ink pb-2">
          <p className="text-[14pt] font-bold">Cause of death</p>
          <p className="font-mono font-semibold">{c.caseNumber}</p>
        </header>
        <dl className="grid grid-cols-[45mm_1fr] gap-x-4 gap-y-1">
          <dt>Name of deceased</dt>
          <dd className="font-semibold">{c.displayName}</dd>
          {c.patient && (
            <>
              <dt>MRN</dt>
              <dd className="font-mono">{c.patient.mrn}</dd>
            </>
          )}
          <dt>Date and time of death</dt>
          <dd className="font-mono">{formatDateTime(c.timeOfDeath, tz)}</dd>
          <dt>Manner of death</dt>
          <dd>{MANNER_LABELS[cert.mannerOfDeath]}</dd>
        </dl>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-ink">
              <th className="py-1 pr-4 font-semibold">Part I</th>
              <th className="py-1 pr-4 font-semibold">Disease or condition</th>
              <th className="py-1 font-semibold">Interval between onset and death</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cause, interval]) => (
              <tr key={label} className="border-b border-border">
                <td className="py-1 pr-4">{label}</td>
                <td className="py-1 pr-4">{cause ?? ""}</td>
                <td className="py-1">{interval ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <span className="font-semibold">Part II.</span> Other significant conditions contributing to death: {cert.otherConditions ?? "None recorded"}
        </p>
        <footer className="mt-12 grid grid-cols-2 gap-8">
          <div className="border-t border-ink pt-1">
            {cert.certifyingDoctorName}
            {cert.certifyingDoctorRegNo && <span className="font-mono"> (Reg. {cert.certifyingDoctorRegNo})</span>}
          </div>
          <div className="border-t border-ink pt-1">Signature and date</div>
        </footer>
      </article>
    </PrintLayout>
  );
}
