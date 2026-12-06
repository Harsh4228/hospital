"use client";

import { useState, useSyncExternalStore } from "react";
import { Card } from "@/shared/components/card";
import { DatePicker } from "@/shared/components/date-picker";
import { Field, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { PanelLoader } from "@/shared/components/skeleton";
import { useListState } from "@/shared/hooks/use-list-state";
import { formatDay, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useCollections, usePayments } from "../hooks/use-billing";
import { PAYMENT_KIND_LABELS, PAYMENT_KINDS, PAYMENT_MODE_LABELS, PAYMENT_MODES, type PaymentKind, type PaymentMode } from "../types";
import { PaymentsTable } from "./payments-table";

const noSubscribe = () => () => {};

// The day's money by payment mode, for closing the cash drawer at the end of a shift.
function DailyCollection() {
  const { hospital } = useSessionInfo();
  // Today is only known in the browser (Cache Components keep render free of the clock).
  const today = useSyncExternalStore(noSubscribe, () => todayIn(hospital.timezone), () => "");
  const [chosen, setChosen] = useState("");
  const date = chosen || today;
  const day = useCollections(date);
  const d = day.data;
  return (
    <Card
      title="Collection"
      description={date ? `Money in and out on ${formatDay(date)}, by how it was paid. "From deposit" moves money within the hospital and is not counted.` : undefined}
      action={
        <Field label="Day" htmlFor="collection-day">
          <DatePicker id="collection-day" value={date} max={today} onChange={(e) => setChosen(e.target.value)} />
        </Field>
      }
    >
      {!d ? (
        <PanelLoader label="Loading the collection" />
      ) : (
        <table className="w-full text-left">
          <caption className="sr-only">Collection by payment mode</caption>
          <thead>
            <tr className="text-label text-ink-muted">
              <th scope="col" className="py-1 font-medium">Mode</th>
              <th scope="col" className="py-1 text-right font-medium">Receipts</th>
              <th scope="col" className="py-1 text-right font-medium">Received</th>
              <th scope="col" className="py-1 text-right font-medium">Refunded</th>
              <th scope="col" className="py-1 text-right font-medium">Net</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {d.byMode.length === 0 && (
              <tr>
                <td colSpan={5} className="py-2 font-sans text-ink-muted">
                  No money taken on this day.
                </td>
              </tr>
            )}
            {d.byMode.map((m) => (
              <tr key={m.mode} className={`border-t border-border ${m.mode === "ADVANCE" ? "text-ink-muted" : ""}`}>
                <th scope="row" className="py-1.5 font-sans font-medium">{PAYMENT_MODE_LABELS[m.mode]}</th>
                <td className="py-1.5 text-right">{m.count}</td>
                <td className="py-1.5 text-right">{formatMoney(m.receivedMinor, hospital.currency)}</td>
                <td className="py-1.5 text-right">{formatMoney(m.refundedMinor, hospital.currency)}</td>
                <td className="py-1.5 text-right">{formatMoney(m.netMinor, hospital.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border-strong font-semibold">
              <th scope="row" className="py-2">Total money</th>
              <td />
              <td className="py-2 text-right font-mono">{formatMoney(d.receivedMinor, hospital.currency)}</td>
              <td className="py-2 text-right font-mono">{formatMoney(d.refundedMinor, hospital.currency)}</td>
              <td className="py-2 text-right font-mono">{formatMoney(d.netMinor, hospital.currency)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </Card>
  );
}

export function ReceiptsPage() {
  const list = useListState({ filters: { kind: "", mode: "" } });
  const { kind, mode } = list.filters;
  const payments = usePayments({ ...list.query, kind: (kind || undefined) as PaymentKind | undefined, mode: (mode || undefined) as PaymentMode | undefined });
  return (
    <>
      <PageHeader title="Receipts" description="Payments, deposits and refunds, and the day's collection" />
      <DailyCollection />
      <PaymentsTable
        caption="Receipts"
        payments={payments.data?.data}
        showPatient
        showBill
        loading={payments.isPending}
        busy={payments.isPlaceholderData}
        error={payments.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={payments.data && { ...payments.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || kind || mode ? "No receipt matches." : "No receipts yet."}
        toolbar={
          <>
            <SearchInput label="Search receipts" placeholder="Receipt number" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by kind" className="max-w-40" value={kind} onChange={(e) => list.setFilter("kind", e.target.value)}>
              <option value="">All kinds</option>
              {PAYMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PAYMENT_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
            <Select aria-label="Filter by mode" className="max-w-44" value={mode} onChange={(e) => list.setFilter("mode", e.target.value)}>
              <option value="">All modes</option>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}
