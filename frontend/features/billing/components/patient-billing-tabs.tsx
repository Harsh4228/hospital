"use client";

import { Plus, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { useBills, usePatientAccount, usePatientServices, usePayments } from "../hooks/use-billing";
import { BILL_STATUS, BILL_ITEM_CATEGORY_LABELS, type ServiceUsed } from "../types";
import { BillsTable } from "./bills-table";
import { PaymentDialog, type PaymentTarget } from "./payment-dialog";
import { PaymentsTable } from "./payments-table";

// Patient record tab: what the patient owes and has paid, their deposit, every bill and receipt.
export function PatientBillingTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const canMake = usePermission("billing.bills.create");
  const canTake = usePermission("billing.payments.record");
  const canRefund = usePermission("billing.refunds.create");
  const account = usePatientAccount(patientId);
  const billList = useListState({ pageSize: 10 });
  const receiptList = useListState({ pageSize: 10 });
  const bills = useBills({ ...billList.query, patientId });
  const receipts = usePayments({ ...receiptList.query, patientId });
  const [paying, setPaying] = useState<PaymentTarget | null>(null);
  const a = account.data;
  const money = (minor: number | undefined) => (minor === undefined ? "—" : formatMoney(minor, hospital.currency));
  const deposit = (kind: "DEPOSIT" | "REFUND") => setPaying({ kind, patientId, bill: null, depositBalanceMinor: a?.depositBalanceMinor ?? 0 });

  return (
    <div className="flex flex-col gap-4">
      {account.isError && (
        <Alert tone="critical" title="Account could not load">
          {account.error.message}
        </Alert>
      )}
      <section aria-label="Account at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Due" loading={account.isPending} value={money(a?.dueMinor)} meta={a ? (a.unpaidBills > 0 ? `${a.unpaidBills} bill${a.unpaidBills === 1 ? "" : "s"} not fully paid` : "Nothing owed") : undefined} />
        <StatCard label="Paid" loading={account.isPending} value={money(a?.paidMinor)} meta={a?.lastPaymentAt ? `Last receipt ${formatDateTime(a.lastPaymentAt, hospital.timezone)}` : "No receipts yet"} />
        <StatCard label="Billed" loading={account.isPending} value={money(a?.billedMinor)} meta={a && a.draftBills > 0 ? `${a.draftBills} draft${a.draftBills === 1 ? "" : "s"} not finalised` : "Final bills"} />
        <StatCard label="Deposit" loading={account.isPending} value={money(a?.depositBalanceMinor)} meta="Advance held for the patient" />
      </section>
      <div className="flex flex-wrap gap-2">
        {canMake && (
          <Link href={`/billing/new?patientId=${patientId}`} className={buttonClass("primary")}>
            <Plus size={18} aria-hidden /> New bill
          </Link>
        )}
        {canTake && (
          <Button variant="secondary" onClick={() => deposit("DEPOSIT")}>
            <Wallet size={18} aria-hidden /> Take deposit
          </Button>
        )}
        {canRefund && a && a.depositBalanceMinor > 0 && (
          <Button variant="secondary" onClick={() => deposit("REFUND")}>
            <Undo2 size={18} aria-hidden /> Refund deposit
          </Button>
        )}
      </div>
      <Card title="Bills" description="Open a bill to take payment, refund or print it.">
        <BillsTable
          caption="Bills of this patient"
          bills={bills.data?.data}
          loading={bills.isPending}
          busy={bills.isPlaceholderData}
          error={bills.error?.message}
          sort={billList.sort}
          onSortChange={billList.setSort}
          pagination={bills.data && { ...bills.data.meta, onPageChange: billList.setPage }}
          emptyMessage="No bills yet."
        />
      </Card>
      <Card title="Receipts" description="Payments, deposits and refunds, newest first.">
        <PaymentsTable
          caption="Receipts of this patient"
          payments={receipts.data?.data}
          showBill
          loading={receipts.isPending}
          busy={receipts.isPlaceholderData}
          error={receipts.error?.message}
          sort={receiptList.sort}
          onSortChange={receiptList.setSort}
          pagination={receipts.data && { ...receipts.data.meta, onPageChange: receiptList.setPage }}
        />
      </Card>
      <PaymentDialog target={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

// Patient record tab: every service billed to the patient, newest first, from draft and final
// bills (cancelled bills are left out).
export function PatientServicesTab({ patientId }: { patientId: string }) {
  const { hospital } = useSessionInfo();
  const list = useListState({ pageSize: 25 });
  const services = usePatientServices(patientId, list.page);
  const columns: Column<ServiceUsed>[] = [
    { key: "at", header: "When", cell: (s) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(s.at, hospital.timezone)}</span> },
    {
      key: "service",
      header: "Service",
      cell: (s) => (
        <span>
          {s.name} <span className="font-mono text-caption text-ink-muted">{s.code}</span>
        </span>
      ),
    },
    { key: "category", header: "Kind", cell: (s) => BILL_ITEM_CATEGORY_LABELS[s.category] },
    { key: "qty", header: "Qty", numeric: true, cell: (s) => s.quantity },
    { key: "amount", header: "Amount", numeric: true, cell: (s) => <span className="font-mono">{formatMoney(s.totalMinor, hospital.currency)}</span> },
    {
      key: "bill",
      header: "Bill",
      cell: (s) => (
        <Link href={`/billing/${s.bill.id}`} className="inline-flex items-center gap-2 text-primary hover:underline">
          <span className="font-mono">{s.bill.billNumber ?? "Draft"}</span>
          {s.bill.status === "DRAFT" && <StatusPill tone={BILL_STATUS.DRAFT.tone}>{BILL_STATUS.DRAFT.label}</StatusPill>}
        </Link>
      ),
    },
  ];
  return (
    <DataTable
      caption="Services used"
      columns={columns}
      rows={services.data?.data}
      rowKey={(s) => s.id}
      loading={services.isPending}
      busy={services.isPlaceholderData}
      error={services.error?.message}
      pagination={services.data && { ...services.data.meta, onPageChange: list.setPage }}
      emptyMessage="No services billed yet. Consultations, procedures and tests appear here once they are on a bill."
    />
  );
}
