"use client";

import Link from "next/link";
import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { buttonClass } from "@/shared/components/button";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { usePermission } from "@/shared/hooks/use-permission";
import { ApiError } from "@/shared/lib/api-client";
import { formatDate, formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useSale } from "../hooks/use-pharmacy";

const cell = "border border-black/40 px-1.5 py-1";
const num = `${cell} text-right font-mono whitespace-nowrap`;

// The pharmacy invoice: each line keeps the batch, price and GST it was sold with. A sale for a
// registered patient is also on their bill, whose number is shown.
export function SaleDetailPage({ saleId }: { saleId: string }) {
  const { hospital: session } = useSessionInfo();
  const sale = useSale(saleId);
  const hospital = useHospital();
  const canReturn = usePermission("pharmacy.returns.create");

  if (sale.isPending || hospital.isPending) return <PageSkeleton />;
  if (sale.isError) {
    const missing = sale.error instanceof ApiError && sale.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Sale not found" : "Sale could not load"}>
        {missing ? "Go back to Sales and search again." : sale.error.message}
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

  const s = sale.data;
  const money = (minor: number) => formatMoney(minor, session.currency);
  const tz = session.timezone;

  return (
    <PrintLayout
      hospital={hospital.data}
      title={s.taxMinor > 0 ? "Tax invoice" : "Bill of supply"}
      subtitle={`Pharmacy sale ${s.saleNumber}`}
      backHref="/pharmacy/sales"
      backLabel="Back to sales"
      actions={
        canReturn && (
          <Link href={`/pharmacy/sales/${s.id}/return`} className={buttonClass("secondary", "sm")}>
            Return medicines
          </Link>
        )
      }
    >
      <div className="flex flex-col gap-4 text-[10pt] leading-normal">
        <div className="grid grid-cols-2 gap-4 text-[9.5pt]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3">
            <dt className="font-bold">Patient</dt>
            <dd>{s.patientName ?? "Walk-in customer"}</dd>
            {s.uhid && (
              <>
                <dt className="font-bold">MRN</dt>
                <dd className="font-mono">{s.uhid}</dd>
              </>
            )}
          </dl>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3">
            <dt className="font-bold">Invoice no.</dt>
            <dd className="font-mono">{s.saleNumber}</dd>
            <dt className="font-bold">Date</dt>
            <dd className="font-mono">{formatDateTime(s.createdAt, tz)}</dd>
            {s.billNumber && (
              <>
                <dt className="font-bold">On bill</dt>
                <dd className="font-mono">{s.billNumber}</dd>
              </>
            )}
          </dl>
        </div>

        <table className="w-full border-collapse text-[9pt]" aria-label="Medicines sold">
          <thead>
            <tr className="text-left">
              <th className={cell}>#</th>
              <th className={cell}>Medicine</th>
              <th className={cell}>Batch</th>
              <th className={cell}>Expiry</th>
              <th className={`${cell} text-right`}>Qty</th>
              <th className={`${cell} text-right`}>Rate</th>
              <th className={`${cell} text-right`}>GST</th>
              <th className={`${cell} text-right`}>GST amount</th>
              <th className={`${cell} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {s.lines.map((l, index) => (
              <tr key={l.id}>
                <td className={`${cell} font-mono`}>{index + 1}</td>
                <td className={cell}>
                  {l.medicineName}
                  {l.substitutionReason && <span className="block text-[8pt]">Given in place of the prescribed medicine: {l.substitutionReason}</span>}
                </td>
                <td className={`${cell} font-mono`}>{l.batchNumber}</td>
                <td className={`${cell} font-mono`}>{formatDate(l.expiryDate, "UTC")}</td>
                <td className={num}>{l.quantity}</td>
                <td className={num}>{money(l.unitPriceMinor)}</td>
                <td className={num}>{l.taxPercent > 0 ? `${l.taxPercent}%` : "Nil"}</td>
                <td className={num}>{money(l.taxMinor)}</td>
                <td className={num}>{money(l.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto flex min-w-64 flex-col gap-0.5 text-[9.5pt]" aria-label="Sale totals">
          <div className="flex justify-between gap-6">
            <dt>Subtotal</dt>
            <dd className="font-mono">{money(s.subtotalMinor)}</dd>
          </div>
          <div className="flex justify-between gap-6">
            <dt>GST</dt>
            <dd className="font-mono">{money(s.taxMinor)}</dd>
          </div>
          <div className="flex justify-between gap-6 border-t border-black pt-1 text-[11pt] font-bold">
            <dt>Total</dt>
            <dd className="font-mono">{money(s.totalMinor)}</dd>
          </div>
        </dl>

        {s.note && <p className="text-[9pt]">Note: {s.note}</p>}

        <div className="mt-8 flex items-end justify-between text-[9pt]">
          <span>Unexpired medicines can be returned with this invoice.</span>
          <span className="border-t border-black px-6 pt-1">Pharmacist</span>
        </div>
      </div>
    </PrintLayout>
  );
}
