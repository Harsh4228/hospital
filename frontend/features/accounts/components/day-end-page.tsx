"use client";

import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDay, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useDayBook, useDayEnd, usePostDayEnd } from "../hooks/use-accounts";
import { TYPE_LABELS, type AccountVoucher, type DayEndPreview } from "../types";

type Line = DayEndPreview["lines"][number];
const money = (minor: number) => (minor === 0 ? "" : formatMoney(minor));

function yesterday(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function DayEndPage() {
  const canPost = usePermission("accounts.post");
  const today = todayIn(useSessionInfo().hospital.timezone);
  const [date, setDate] = useState(yesterday(today));
  const preview = useDayEnd(date);
  const dayBook = useDayBook(date);
  const post = usePostDayEnd();
  const [error, setError] = useState<string | null>(null);
  const p = preview.data;

  const lineColumns: Column<Line>[] = [
    { key: "ledger", header: "Ledger", cell: (l) => l.ledgerName },
    { key: "debit", header: "Debit", numeric: true, cell: (l) => <span className="font-mono">{money(l.debitMinor)}</span> },
    { key: "credit", header: "Credit", numeric: true, cell: (l) => <span className="font-mono">{money(l.creditMinor)}</span> },
  ];
  const bookColumns: Column<AccountVoucher>[] = [
    { key: "number", header: "Voucher", cell: (v) => <span className="font-mono">{v.voucherNumber}</span> },
    { key: "type", header: "Type", cell: (v) => TYPE_LABELS[v.type] },
    { key: "narration", header: "Narration", cell: (v) => v.narration },
    { key: "status", header: "Status", cell: (v) => (v.status === "REVERSED" ? "Reversed" : "Posted") },
    { key: "total", header: "Amount", numeric: true, cell: (v) => <span className="font-mono">{formatMoney(v.totalMinor)}</span> },
  ];

  const submit = () => {
    setError(null);
    post.mutate(date, {
      onSuccess: (v) => toast(`${formatDay(date)} posted as ${v.voucherNumber}`),
      onError: (e) => setError(e.message),
    });
  };

  return (
    <>
      <PageHeader
        title="Day-end posting"
        description="Posts a day's billing as one summary journal: bills to patient receivables, income and GST; money taken to cash and bank. Once per day."
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Day" htmlFor="day-end-date">
          <DatePicker id="day-end-date" max={today} className="font-mono" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {p && <StatusPill tone={p.posted ? "success" : "warning"}>{p.posted ? `Posted as ${p.voucher?.voucherNumber}` : "Not posted"}</StatusPill>}
      </div>
      {error && (
        <Alert tone="warning" title="Day not posted">
          {error}
        </Alert>
      )}
      <Card title="Summary journal" description={p ? `Billed ${formatMoney(p.billedMinor)}, collected ${formatMoney(p.collectedMinor)}` : undefined}>
        <DataTable caption="Summary journal lines" columns={lineColumns} rows={p?.lines} rowKey={(l) => l.ledgerId} loading={preview.isPending} error={preview.error?.message} emptyMessage="No bills or collections on this day." />
        {canPost && p && !p.posted && (
          <div className="mt-3">
            <Button onClick={submit} disabled={post.isPending || p.lines.length === 0 || date >= today}>
              Post day-end journal
            </Button>
          </div>
        )}
      </Card>
      <div className="mt-6">
        <Card title="Day book" description={dayBook.data ? `Total ${formatMoney(dayBook.data.debitMinor)}` : undefined}>
          <DataTable caption="Day book" columns={bookColumns} rows={dayBook.data?.vouchers} rowKey={(v) => v.id} loading={dayBook.isPending} error={dayBook.error?.message} emptyMessage="No vouchers dated this day." />
        </Card>
      </div>
    </>
  );
}
