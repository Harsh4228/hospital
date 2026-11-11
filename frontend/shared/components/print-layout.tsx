"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { Button, buttonClass } from "./button";

export interface HospitalPrintDetails {
  name: string;
  legalName?: string | null;
  logoUrl?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  taxNumber?: string | null;
  registrationNumber?: string | null;
}

export interface PrintLayoutProps {
  hospital: HospitalPrintDetails;
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

// Shared layout for printed hospital documents: prescriptions, bills, receipts, lab reports,
// discharge summaries. Always black on white with hospital branding, standard Indian hospital
// headers (address, phone, registration and GST numbers), print controls and clean page breaks.
export function PrintLayout({ hospital, title, subtitle, backHref, backLabel = "Back", actions, children }: PrintLayoutProps) {
  const addressParts = [hospital.addressLine1, hospital.addressLine2, hospital.city, hospital.state, hospital.postalCode].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      {/* Screen toolbar: hidden when printing */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-3 print:hidden">
        <div className="flex items-center gap-2">
          {backHref && (
            <Link href={backHref} className={buttonClass("secondary", "sm")}>
              {backLabel}
            </Link>
          )}
          <span className="font-medium text-ink">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <Button size="sm" onClick={() => window.print()}>
            <Printer size={16} aria-hidden /> Print
          </Button>
        </div>
      </div>

      {/* Printable paper area: always black on white */}
      <article className="mx-auto w-full max-w-[210mm] rounded-sm border border-border bg-white p-8 text-black print:m-0 print:max-w-none print:border-none print:p-0">
        <header className="border-b-2 border-black pb-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col">
              <h1 className="text-[16pt] font-bold tracking-tight uppercase">{hospital.name}</h1>
              {hospital.legalName && hospital.legalName !== hospital.name && (
                <div className="text-[8.5pt] text-gray-700">{hospital.legalName}</div>
              )}
              {addressParts.length > 0 && <div className="text-[9pt] text-gray-800">{addressParts.join(", ")}</div>}
              <div className="mt-1 flex flex-wrap gap-x-4 text-[8.5pt] text-gray-700">
                {hospital.phone && <span>Tel: {hospital.phone}</span>}
                {hospital.email && <span>Email: {hospital.email}</span>}
                {hospital.registrationNumber && <span>Reg: {hospital.registrationNumber}</span>}
                {hospital.taxNumber && <span>GSTIN: {hospital.taxNumber}</span>}
              </div>
            </div>
            {hospital.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={hospital.logoUrl} alt="" className="h-14 max-w-[160px] object-contain" />
            )}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-gray-300 pt-2 text-[10pt] font-bold uppercase tracking-wider">
            <span>{title}</span>
            {subtitle && <span className="text-[8.5pt] font-normal normal-case text-gray-700">{subtitle}</span>}
          </div>
        </header>

        <main className="pt-4">{children}</main>
      </article>
    </div>
  );
}

