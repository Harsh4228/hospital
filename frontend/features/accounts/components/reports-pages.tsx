"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Field } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { formatDay, formatMoney, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { accountsApi } from "../api/accounts-api";
import { useLedgerStatement, useTrialBalance } from "../hooks/use-accounts";
import { NATURE_LABELS, TYPE_LABELS, type LedgerStatement, type TrialBalance } from "../types";
import { balanceText } from "./chart-page";

const money = (minor: number) => (minor === 0 ? "" : formatMoney(minor));

function firstOfMonth(day: string) {
  return `${day.slice(0, 8)}01`;
}

// ---- Ledger statement ----------------------------------------------------------------------------

type Entry = LedgerStatement["entries"][number];

export function LedgerStatementPage({ ledgerId }: { ledgerId: string }) {
  const today = todayIn(useSessionInfo().hospital.timezone);
  const [from, setFrom] = useState(firstOfMonth(today));
  const [to, setTo] = useState(today);
  const statement = useLedgerStatement(ledgerId, from, to);
  const s = statement.data;

  const columns: Column<Entry>[] = [
    { key: "date", header: "Date", cell: (e) => <span className="font-mono">{formatDay(e.voucherDate)}</span> },
    { key: "number", header: "Voucher", cell: (e) => <span className="font-mono">{e.voucherNumber}</span> },
    { key: "type", header: "Type", cell: (e) => TYPE_LABELS[e.type] },
    { key: "narration", header: "Narration", cell: (e) => e.narration },
    { key: "debit", header: "Debit", numeric: true, cell: (e) => <span className="font-mono">{money(e.debitMinor)}</span> },
    { key: "credit", header: "Credit", numeric: true, cell: (e) => <span className="font-mono">{money(e.creditMinor)}</span> },
    { key: "balance", header: "Balance", numeric: true, cell: (e) => <span className="font-mono">{balanceText(e.balanceMinor)}</span> },
  ];

  return (
    <>
      <PageHeader title={s ? `${s.ledger.name} (${s.ledger.code})` : "Ledger statement"} description={s ? `${s.ledger.groupName}, ${NATURE_LABELS[s.ledger.nature]}` : undefined} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="From" htmlFor="statement-from">
          <DatePicker id="statement-from" className="font-mono" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To" htmlFor="statement-to">
          <DatePicker id="statement-to" className="font-mono" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      {s && (
        <p className="mb-3 font-mono text-label">
          Opening {balanceText(s.openingMinor)}. Debits {formatMoney(s.debitMinor)}, credits {formatMoney(s.creditMinor)}. Closing {balanceText(s.closingMinor)}.
        </p>
      )}
      <DataTable
        caption="Ledger entries"
        columns={columns}
        rows={s?.entries}
        rowKey={(e) => `${e.voucherId}-${e.balanceMinor}-${e.debitMinor}-${e.creditMinor}`}
        loading={statement.isPending}
        error={statement.error?.message}
        emptyMessage="No entries in this period."
      />
      <p className="mt-3">
        <Link href="/accounts" className="text-primary hover:underline">
          Back to the chart of accounts
        </Link>
      </p>
    </>
  );
}

// ---- Trial balance ---------------------------------------------------------------------------------

type Row = TrialBalance["rows"][number];

export function TrialBalancePage() {
  const today = todayIn(useSessionInfo().hospital.timezone);
  const [asOn, setAsOn] = useState(today);
  const [from, setFrom] = useState(firstOfMonth(today));
  const [to, setTo] = useState(today);
  const tb = useTrialBalance(asOn);
  const t = tb.data;

  const columns: Column<Row>[] = [
    { key: "code", header: "Code", sortValue: (r) => r.code, cell: (r) => <span className="font-mono">{r.code}</span> },
    {
      key: "name",
      header: "Ledger",
      sortValue: (r) => r.name,
      cell: (r) => (
        <Link href={`/accounts/ledgers/${r.ledgerId}`} className="text-primary hover:underline">
          {r.name}
        </Link>
      ),
    },
    { key: "group", header: "Group", sortValue: (r) => r.groupName, cell: (r) => r.groupName },
    { key: "debit", header: "Debit", numeric: true, sortValue: (r) => r.debitMinor, cell: (r) => <span className="font-mono">{money(r.debitMinor)}</span> },
    { key: "credit", header: "Credit", numeric: true, sortValue: (r) => r.creditMinor, cell: (r) => <span className="font-mono">{money(r.creditMinor)}</span> },
  ];

  return (
    <>
      <PageHeader title="Trial balance" description="Every ledger's closing balance, including opening balances. Debits and credits must agree." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="As on" htmlFor="tb-as-on">
          <DatePicker id="tb-as-on" className="font-mono" value={asOn} onChange={(e) => setAsOn(e.target.value)} />
        </Field>
      </div>
      {t && t.debitMinor !== t.creditMinor && (
        <Alert tone="critical" title="The trial balance does not agree">
          Debits {formatMoney(t.debitMinor)}, credits {formatMoney(t.creditMinor)}. Check the opening balances.
        </Alert>
      )}
      <DataTable caption="Trial balance" columns={columns} rows={t?.rows} rowKey={(r) => r.ledgerId} loading={tb.isPending} error={tb.error?.message} emptyMessage="No balances yet." />
      {t && (
        <p className="mt-3 font-mono text-label">
          Total debits {formatMoney(t.debitMinor)}, total credits {formatMoney(t.creditMinor)}
        </p>
      )}
      <div className="mt-6">
        <Card title="Export for Tally" description="Vouchers in a date range as Tally import XML. Ledger names must match the ledgers in Tally.">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="From" htmlFor="tally-from">
              <DatePicker id="tally-from" className="font-mono" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To" htmlFor="tally-to">
              <DatePicker id="tally-to" className="font-mono" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Button variant="secondary" onClick={() => accountsApi.downloadTally({ from, to })} disabled={!from || !to}>
              <Download size={18} aria-hidden /> Download Tally XML
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}

