"use client";

import JsBarcode from "jsbarcode";
import { Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { formatDay, formatPhone } from "@/shared/lib/format";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePatient } from "../hooks/use-patients";
import { patientsApi } from "../api/patients-api";
import { BLOOD_GROUP_LABELS, categoryTag, GENDER_LABELS } from "../labels";
import { BackButton } from "@/shared/components/back-button";

// The patient ID card: credit-card size (85.6 × 54 mm), MRN as a Code 128 barcode for scanners
// at registration, OPD, lab and pharmacy.
export function PatientCardPage({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const patient = usePatient(patientId);
  const showLoading = useMinimumLoading(patient.isPending);
  const barcode = useRef<SVGSVGElement>(null);
  const mrn = patient.data?.mrn;

  useEffect(() => {
    if (!barcode.current || !mrn) return;
    JsBarcode(barcode.current, mrn, { format: "CODE128", displayValue: false, height: 36, width: 1.4, margin: 0, background: "#ffffff", lineColor: "#000000" });
  }, [mrn]);

  if (showLoading || patient.isPending) return <PageSkeleton variant="patient" />;
  if (patient.isError) return <Alert tone="critical" title="Patient could not load">{patient.error.message}</Alert>;
  const p = patient.data;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <BackButton fallback="/dashboard" className="-ml-2" />
        <h1 className="text-page-title">Patient card</h1>
        <span className="flex-1" />
        <Link href={`/patients/${p.id}`} className={buttonClass("secondary")}>
          Back to patient
        </Link>
        <Button onClick={() => window.print()}>
          <Printer size={18} aria-hidden /> Print card
        </Button>
      </div>
      <p className="text-label text-ink-muted print:hidden">Prints at card size. In the print dialog, turn off headers and footers.</p>

      {/* Always black on white: it is a printed object, whatever the screen theme. */}
      <article className="flex h-[54mm] w-[85.6mm] flex-col justify-between overflow-hidden rounded-md border border-black bg-white p-[3mm] font-sans text-black print:rounded-none">
        <header className="flex items-start justify-between gap-2 border-b border-black pb-[1mm]">
          <div className="text-[9pt] leading-tight font-semibold">{hospital.name}</div>
          <div className="text-[6.5pt] leading-tight">Patient card</div>
        </header>
        <div className="flex items-center gap-[2mm]">
          {p.hasPhoto && (
            // eslint-disable-next-line @next/next/no-img-element -- served by the API with the session cookie
            <img src={patientsApi.photoUrl(p.id, p.version)} alt="" className="h-[15mm] w-[15mm] border border-black object-cover" />
          )}
        <div className="flex min-w-0 flex-col gap-[0.5mm]">
          <div className="truncate text-[11pt] leading-tight font-semibold">{p.fullName}</div>
          {categoryTag(p) && <div className="text-[7pt] leading-tight font-semibold">{categoryTag(p)}</div>}
          <div className="text-[7.5pt] leading-tight">
            {GENDER_LABELS[p.gender]} · Born {formatDay(p.dateOfBirth)}
            {p.dobIsEstimated && " (est.)"}
            {p.bloodGroup && ` · Blood ${BLOOD_GROUP_LABELS[p.bloodGroup]}`}
          </div>
          <div className="font-mono text-[7.5pt] leading-tight">{formatPhone(p.phone)}</div>
        </div>
        </div>
        <footer className="flex flex-col items-start gap-[0.5mm]">
          <svg ref={barcode} role="img" aria-label={`Barcode for ${p.mrn}`} className="h-[9mm] max-w-full" />
          <div className="font-mono text-[9pt] leading-none font-semibold tracking-wide">{p.mrn}</div>
        </footer>
      </article>
    </>
  );
}
