import { formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";

interface Totals {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor?: number;
  dueMinor?: number;
}

// The money column under a bill: subtotal, discount, tax, total, and once final what is paid
// and what is still due. Figures are mono and right-aligned so they line up.
export function BillTotals({ totals }: { totals: Totals }) {
  const { hospital } = useSessionInfo();
  const row = (label: string, minor: number, strong = false) => (
    <div className={`flex justify-between gap-6 ${strong ? "border-t border-border pt-2 font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-ink-muted"}>{label}</dt>
      <dd className={`font-mono ${strong ? "text-[20px]" : ""}`}>{formatMoney(minor, hospital.currency)}</dd>
    </div>
  );
  return (
    <dl className="flex flex-col gap-1 self-end rounded-md border border-border bg-ground p-4 sm:min-w-72">
      {row("Subtotal", totals.subtotalMinor)}
      {totals.discountMinor > 0 && row("Discount", -totals.discountMinor)}
      {row("Tax", totals.taxMinor)}
      {row("Total", totals.totalMinor, true)}
      {totals.paidMinor !== undefined && row("Paid", totals.paidMinor)}
      {totals.dueMinor !== undefined && (
        <div className="flex justify-between gap-6 font-semibold">
          <dt>{totals.dueMinor > 0 ? "Due" : "Nothing due"}</dt>
          <dd className={`font-mono ${totals.dueMinor > 0 ? "text-warning" : "text-success"}`}>{formatMoney(totals.dueMinor, hospital.currency)}</dd>
        </div>
      )}
    </dl>
  );
}
