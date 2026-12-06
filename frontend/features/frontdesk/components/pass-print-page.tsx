"use client";

import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { QrCode } from "@/shared/components/qr-code";
import { PageSkeleton } from "@/shared/components/skeleton";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePass, usePatientLocation } from "../hooks/use-frontdesk";
import { PASS_KIND_LABELS, PASS_STATUS } from "../types";

// A pass the visitor carries: their name large enough for the guard to read at arm's length,
// where they may go, until when, and a QR of the pass number for the ward door.
// No diagnosis or clinical detail, only the patient's name and bed.
export function PassPrintPage({ passId }: { passId: string }) {
  const { hospital: session } = useSessionInfo();
  const hospital = useHospital();
  const pass = usePass(passId);
  const location = usePatientLocation(pass.data?.patient.id ?? "");

  if (pass.isPending || hospital.isPending) return <PageSkeleton />;
  if (pass.isError) {
    const missing = pass.error instanceof ApiError && pass.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Pass not found" : "Pass could not load"}>
        {missing ? "Go back to Visitor passes and search again." : pass.error.message}
      </Alert>
    );
  }
  if (hospital.isError) {
    return (
      <Alert tone="critical" title="Hospital details could not load">
        {hospital.error.message}
      </Alert>
    );
  }

  const p = pass.data;
  const admission = location.data?.admission;
  const live = p.status === "ISSUED" || p.status === "CHECKED_IN";

  return (
    <PrintLayout hospital={hospital.data} title={`${PASS_KIND_LABELS[p.kind]} pass`} backHref="/frontdesk/visitors" backLabel="Back to passes">
      {!live && (
        <div className="print:hidden">
          <Alert tone="warning" title={`This pass is ${PASS_STATUS[p.status].label.toLowerCase()}`}>
            It no longer lets the visitor in. Issue a new pass if they need one.
          </Alert>
        </div>
      )}
      <article className="mx-auto flex w-full max-w-[105mm] flex-col gap-3 rounded-md border-2 border-ink p-4 text-[10pt] leading-snug">
        <header className="flex items-start justify-between gap-3 border-b border-ink pb-2">
          <div>
            <p className="text-[9pt]">{hospital.data.name}</p>
            <p className="text-[14pt] font-bold">{p.kind === "ATTENDANT" ? "Attendant" : "Visitor"}</p>
          </div>
          <p className="font-mono text-[10pt] font-semibold">{p.passNumber}</p>
        </header>
        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-[18pt] leading-tight font-bold break-words">{p.visitorName}</p>
            {p.relation && <p>{p.relation} of the patient</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <dt>Visiting</dt>
              <dd className="font-semibold">{p.patient.fullName}</dd>
              <dt>MRN</dt>
              <dd className="font-mono">{p.patient.mrn}</dd>
              {admission && (
                <>
                  <dt>Ward</dt>
                  <dd className="font-semibold">{admission.wardName}</dd>
                  <dt>Bed</dt>
                  <dd className="font-mono font-semibold">{admission.bedCode}</dd>
                </>
              )}
            </dl>
          </div>
          <QrCode value={p.passNumber} size="28mm" label={`QR code of pass ${p.passNumber}`} />
        </div>
        <footer className="flex flex-col gap-0.5 border-t border-ink pt-2">
          <p>
            Valid until <span className="font-mono font-bold">{formatDateTime(p.validUntil, session.timezone)}</span>
          </p>
          <p className="text-[8.5pt]">Show this pass at the ward door. Hand it back at the main desk when you leave. Not transferable.</p>
        </footer>
      </article>
    </PrintLayout>
  );
}
