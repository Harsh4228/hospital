"use client";

import JsBarcode from "jsbarcode";
import { Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { QrCode } from "@/shared/components/qr-code";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { formatAge, formatDay } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { usePatient } from "../hooks/use-patients";
import { BLOOD_GROUP_LABELS } from "../labels";
import { BackButton } from "@/shared/components/back-button";

const SEX = { MALE: "M", FEMALE: "F", OTHER: "O", UNKNOWN: "Sex not known" } as const;

// The identification wristband for admitted and emergency patients: a 25 × 250 mm strip for
// thermal wristband printers. Name, MRN, age and sex, blood group and allergies, with the MRN as
// a QR code and a Code 128 barcode, so ward, pharmacy and lab scanners read it.
export function WristbandPage({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const patient = usePatient(patientId);
  const showLoading = useMinimumLoading(patient.isPending);
  const barcode = useRef<SVGSVGElement>(null);
  const mrn = patient.data?.mrn;

  useEffect(() => {
    if (!barcode.current || !mrn) return;
    JsBarcode(barcode.current, mrn, { format: "CODE128", displayValue: false, height: 30, width: 1.2, margin: 0, background: "#ffffff", lineColor: "#000000" });
  }, [mrn]);

  if (showLoading || patient.isPending) return <PageSkeleton variant="patient" />;
  if (patient.isError) return <Alert tone="critical" title="Patient could not load">{patient.error.message}</Alert>;
  const p = patient.data;
  const allergies =
    p.allergies.length > 0 ? `ALLERGY: ${p.allergies.map((a) => a.allergen).join(", ")}` : p.noKnownAllergies ? "No known allergies" : "Allergies not recorded";

  return (
    <>
      <style>{`@media print { @page { size: 250mm 25mm; margin: 0; } }`}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <BackButton fallback="/dashboard" className="-ml-2" />
        <h1 className="text-page-title">Wristband</h1>
        <span className="flex-1" />
        <Link href={`/patients/${p.id}`} className={buttonClass("secondary")}>
          Back to patient
        </Link>
        <Button onClick={() => window.print()}>
          <Printer size={18} aria-hidden /> Print wristband
        </Button>
      </div>
      <p className="text-label text-ink-muted print:hidden">
        Prints as a 25 × 250 mm strip. Choose the wristband printer and turn off headers and footers. Check the name and MRN with the patient before fastening it.
      </p>

      {/* A printed object: black on white whatever the theme. The left 60 mm is left blank for the clasp. */}
      <article className="flex h-[25mm] w-[250mm] items-center gap-[3mm] overflow-hidden rounded-md border border-black bg-white py-[1.5mm] pr-[4mm] pl-[60mm] font-sans text-black print:rounded-none print:border-0">
        <QrCode value={p.mrn} size="21mm" label={`QR code for ${p.mrn}`} />
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[0.6mm]">
          <div className="truncate text-[11pt] leading-tight font-bold">{p.fullName.toUpperCase()}</div>
          <div className="flex gap-[3mm] text-[8pt] leading-tight">
            <span className="font-mono font-semibold">{p.mrn}</span>
            <span>
              {SEX[p.gender]} · {formatAge(p.dateOfBirth)} · Born {formatDay(p.dateOfBirth)}
              {p.dobIsEstimated && " (est.)"}
            </span>
            {p.bloodGroup && <span>Blood {BLOOD_GROUP_LABELS[p.bloodGroup]}</span>}
          </div>
          <div className={`truncate text-[8pt] leading-tight ${p.allergies.length > 0 ? "font-bold" : ""}`}>{allergies}</div>
        </div>
        <div className="flex flex-col items-end gap-[0.5mm]">
          <svg ref={barcode} role="img" aria-label={`Barcode for ${p.mrn}`} className="h-[12mm]" />
          <div className="text-[6pt] leading-none">{hospital.name}</div>
        </div>
      </article>
    </>
  );
}
