'use client';

import { Alert } from '@/shared/components/alert';
import { ContentSkeleton } from '@/shared/components/skeleton';
import { StatusPill } from '@/shared/components/status-pill';
import { formatDay, formatMoney } from '@/shared/lib/format';
import { useSessionInfo } from '@/shared/lib/session-context';
import { useAdmissionBill } from '../hooks/use-ipd';
import type { IpdRunningBillDetail } from '../types';

const cell = 'px-3 py-2';
const num = `${cell} text-right font-mono`;

const STATUS_WORDS: Record<IpdRunningBillDetail['billStatus'], { tone: 'warning' | 'success' | 'neutral'; label: string }> = {
  NONE: { tone: 'neutral', label: 'No bill yet' },
  DRAFT: { tone: 'warning', label: 'Running, not final' },
  FINAL: { tone: 'success', label: 'Final' },
  CANCELLED: { tone: 'neutral', label: 'Cancelled' },
};

// The money lines that decide clearance: total, deposit, paid and what is still due.
export function StayBillTotals({ bill }: { bill: IpdRunningBillDetail }) {
  const { hospital } = useSessionInfo();
  const money = (minor: number) => formatMoney(minor, hospital.currency);
  const final = bill.billStatus === 'FINAL';
  return (
    <dl className="grid gap-1 text-body">
      <div className="flex justify-between gap-4">
        <dt className="text-ink-muted">{final ? 'Bill total' : 'Total so far'}</dt>
        <dd className="font-mono">{money(bill.estimatedTotalMinor)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-ink-muted">{final ? 'Deposit used' : 'Deposit to be used'}</dt>
        <dd className="font-mono">{money(bill.depositAppliedMinor)}</dd>
      </div>
      {final && (
        <div className="flex justify-between gap-4">
          <dt className="text-ink-muted">Paid, including deposit</dt>
          <dd className="font-mono">{money(bill.paidMinor)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-4">
        <dt className="text-ink-muted">Deposit still held</dt>
        <dd className="font-mono">{money(bill.depositBalanceMinor)}</dd>
      </div>
      <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
        <dt>Balance due</dt>
        <dd className={`font-mono ${bill.balanceDueMinor > 0 ? 'text-critical' : ''}`}>{money(bill.balanceDueMinor)}</dd>
      </div>
    </dl>
  );
}

// The running bill of a stay: tests and medicines on it, room charges counted from the bed
// assignments, and the deposit.
export function StayBillPanel({ admissionId }: { admissionId: string }) {
  const { hospital } = useSessionInfo();
  const { bill, loading, error } = useAdmissionBill(admissionId);
  const money = (minor: number) => formatMoney(minor, hospital.currency);

  if (loading) return <ContentSkeleton />;
  if (error || !bill) {
    return (
      <Alert tone="critical" title="The bill could not load">
        {error}
      </Alert>
    );
  }

  const status = STATUS_WORDS[bill.billStatus];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-section-title">{bill.billNumber ? `Bill ${bill.billNumber}` : 'Running bill'}</h2>
          <p className="text-caption text-ink-muted">Room charges: one day for each midnight in a bed, at least one day.</p>
        </div>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>

      {bill.roomCharges.some((r) => r.tariffMissing) && (
        <Alert tone="warning" title="A bed type has no room tariff">
          Those days are charged at {money(0)}. Set the tariff in bed setup before the final bill.
        </Alert>
      )}

      <div className="overflow-x-auto rounded-sm border border-border">
        <table className="w-full text-body">
          <caption className="sr-only">Charges for this stay</caption>
          <thead className="bg-surface-sunken text-left text-label text-ink-muted">
            <tr>
              <th className={cell}>Charge</th>
              <th className={`${cell} text-right`}>Quantity</th>
              <th className={`${cell} text-right`}>Rate</th>
              <th className={`${cell} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {bill.roomCharges.map((room) => (
              <tr key={`${room.bedCode}-${room.from}`}>
                <td className={cell}>
                  Room, {room.wardName} bed <span className="font-mono">{room.bedCode}</span>
                  <span className="block text-caption text-ink-muted">
                    {formatDay(room.from)} to {formatDay(room.to)}
                  </span>
                </td>
                <td className={num}>
                  {room.days} {room.days === 1 ? 'day' : 'days'}
                </td>
                <td className={num}>{money(room.dailyRateMinor)}</td>
                <td className={num}>{money(room.amountMinor)}</td>
              </tr>
            ))}
            {bill.items.map((item) => (
              <tr key={item.id}>
                <td className={cell}>
                  {item.name} <span className="font-mono text-caption text-ink-muted">{item.code}</span>
                </td>
                <td className={num}>{item.quantity}</td>
                <td className={num}>{money(item.unitPriceMinor)}</td>
                <td className={num}>{money(item.totalMinor)}</td>
              </tr>
            ))}
            {bill.roomCharges.length === 0 && bill.items.length === 0 && (
              <tr>
                <td colSpan={4} className={`${cell} text-ink-muted`}>
                  Nothing charged yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="ml-auto w-full max-w-sm">
        <StayBillTotals bill={bill} />
      </div>
    </div>
  );
}
