"use client";

import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { ApiError } from "@/shared/lib/api-client";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { amountInWords } from "../gst";
import { usePayment } from "../hooks/use-billing";
import { PAYMENT_MODE_LABELS, type PaymentKind } from "../types";

const TITLES: Record<PaymentKind, string> = { PAYMENT: "Payment receipt", DEPOSIT: "Advance deposit receipt", REFUND: "Refund voucher" };

// One printed receipt: who paid, how much (in figures and words), how, and against which bill.
export function ReceiptPrintPage({ paymentId }: { paymentId: string }) {
  const { hospital: session } = useSessionInfo();
  const payment = usePayment(paymentId);
  const hospital = useHospital();

  if (payment.isPending || hospital.isPending) return <PageSkeleton />;
  if (payment.isError) {
    const missing = payment.error instanceof ApiError && payment.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Receipt not found" : "Receipt could not load"}>
        {missing ? "Go back to Receipts and search again." : payment.error.message}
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

  const p = payment.data;
  const refund = p.kind === "REFUND";
  const row = (label: string, value: React.ReactNode, mono = false) => (
    <>
      <dt className="font-bold">{label}</dt>
      <dd className={mono ? "font-mono" : ""}>{value}</dd>
    </>
  );

  return (
    <PrintLayout
      hospital={hospital.data}
      title={TITLES[p.kind]}
      backHref={p.bill ? `/billing/${p.bill.id}` : "/billing/payments"}
      backLabel={p.bill ? "Back to bill" : "Back to receipts"}
    >
      <div className="flex flex-col gap-4 text-[10pt] leading-normal">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {row(refund ? "Voucher no." : "Receipt no.", p.receiptNumber, true)}
          {row("Date", formatDateTime(p.receivedAt, session.timezone), true)}
          {row(refund ? "Paid to" : "Received from", p.patient.fullName)}
          {row("MRN", p.patient.mrn, true)}
          {row("Against", p.bill ? <span className="font-mono">{p.bill.billNumber}</span> : refund ? "Deposit balance" : "Advance deposit")}
          {row("Mode", `${PAYMENT_MODE_LABELS[p.mode]}${p.reference ? ` · ${p.reference}` : ""}`)}
          {p.note && row("Note", p.note)}
        </dl>

        <div className="flex items-baseline justify-between border-y-2 border-black py-2">
          <span className="font-bold uppercase">{refund ? "Amount refunded" : "Amount received"}</span>
          <span className="font-mono text-[14pt] font-bold" aria-label="Amount">
            {formatMoney(p.amountMinor, session.currency)}
          </span>
        </div>
        <p>
          <span className="font-bold">In words: </span>
          {amountInWords(p.amountMinor)}
        </p>

        <div className="mt-8 flex items-end justify-between text-[9pt]">
          <span>{p.receivedBy?.name ? `${refund ? "Paid" : "Received"} by ${p.receivedBy.name}` : ""}</span>
          <span className="border-t border-black px-6 pt-1">Authorised signatory</span>
        </div>
      </div>
    </PrintLayout>
  );
}
