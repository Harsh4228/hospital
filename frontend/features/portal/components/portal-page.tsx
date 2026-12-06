"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LogOut } from "lucide-react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { Field, Input } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatCard } from "@/shared/components/stat-card";
import { StatusPill, type Tone } from "@/shared/components/status-pill";
import { ApiError } from "@/shared/lib/api-client";
import { formatClock12, formatDate, formatDateTime12, formatDay, formatMoney } from "@/shared/lib/format";
import { useClosePortal, usePortalView, useVerify } from "../hooks/use-portal";
import { verifySchema, type VerifyInput } from "../schemas/portal-schemas";
import type { PortalView } from "../types";
import { PortalExtras } from "./portal-extras";

const MODE: Record<PortalView["payments"][number]["mode"], string> = { CASH: "Cash", CARD: "Card", UPI: "UPI", BANK_TRANSFER: "Bank transfer", ADVANCE: "From deposit" };
const KIND: Record<PortalView["payments"][number]["kind"], string> = { PAYMENT: "Payment", DEPOSIT: "Advance deposit", REFUND: "Refund" };
const VISIT: Record<PortalView["appointments"][number]["status"], { label: string; tone: Tone }> = {
  BOOKED: { label: "Booked", tone: "info" },
  CHECKED_IN: { label: "Checked in", tone: "info" },
  IN_CONSULTATION: { label: "With the doctor", tone: "primary" },
  COMPLETED: { label: "Seen", tone: "success" },
  NO_SHOW: { label: "Missed", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

function VerifyForm({ token }: { token: string }) {
  const verify = useVerify();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<VerifyInput>({ resolver: zodResolver(verifySchema), defaultValues: { dateOfBirth: "", phoneLast4: "" } });
  const submit = handleSubmit((values) => verify.mutate({ ...values, token }));
  const ended = verify.error instanceof ApiError && [410, 423].includes(verify.error.status);
  return (
    <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-md border border-border bg-surface p-6">
      <h1 className="font-serif text-[26px] leading-tight">Your bills and appointments</h1>
      <p className="text-ink-muted">To keep your records private, confirm it is you.</p>
      {verify.error && (
        <Alert tone={ended ? "warning" : "critical"} title={ended ? "This link cannot be opened" : "Not opened"}>
          {verify.error.message}
        </Alert>
      )}
      <Field label="Your date of birth" htmlFor="my-dob" required error={errors.dateOfBirth?.message}>
        <DatePicker id="my-dob" invalid={!!errors.dateOfBirth} {...register("dateOfBirth")} />
      </Field>
      <Field label="Last 4 digits of your phone number" htmlFor="my-phone" required hint="The number the hospital has for you" error={errors.phoneLast4?.message}>
        <Input id="my-phone" inputMode="numeric" maxLength={4} autoComplete="off" className="max-w-32 font-mono" invalid={!!errors.phoneLast4} {...register("phoneLast4")} />
      </Field>
      <Button type="submit" disabled={verify.isPending || ended}>
        {verify.isPending ? "Checking…" : "Show my records"}
      </Button>
    </form>
  );
}

function View({ view }: { view: PortalView }) {
  const close = useClosePortal();
  const { currency, timezone } = view.hospital;
  const money = (minor: number) => formatMoney(minor, currency);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-label text-ink-muted">{view.hospital.name}</p>
          <h1 className="font-serif text-[28px] leading-tight">{view.patient.fullName}</h1>
          <p className="font-mono text-label text-ink-muted">{view.patient.mrn}</p>
        </div>
        <Button variant="secondary" onClick={() => close.mutate()}>
          <LogOut size={18} aria-hidden /> Close
        </Button>
      </header>
      <section aria-label="Your account" className="grid gap-4 sm:grid-cols-3">
        <StatCard label="To pay" value={money(view.account.dueMinor)} meta={view.account.dueMinor > 0 ? "Please pay at the billing desk" : "Nothing to pay"} />
        <StatCard label="Paid" value={money(view.account.paidMinor)} meta={view.account.lastPaymentAt ? `Last on ${formatDate(view.account.lastPaymentAt, timezone)}` : "No payments yet"} />
        <StatCard label="Advance held" value={money(view.account.depositBalanceMinor)} meta="Used for your next bills" />
      </section>

      <PortalExtras timezone={timezone} ownName={view.patient.fullName} />

      <Card title="Appointments" description="From the last three months, latest first.">
        {view.appointments.length === 0 ? (
          <p className="text-ink-muted">No appointments.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {view.appointments.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-mono">
                    {formatDay(a.date)}
                    {a.time ? ` ${formatClock12(a.time)}` : ""}
                  </span>{" "}
                  with {a.doctorName ?? "the doctor"} · token <span className="font-mono">{a.tokenNumber}</span>
                </span>
                <StatusPill tone={VISIT[a.status].tone}>{VISIT[a.status].label}</StatusPill>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Bills">
        {view.bills.length === 0 ? (
          <p className="text-ink-muted">No bills.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {view.bills.map((b) => (
              <section key={b.id} aria-label={`Bill ${b.billNumber}`} className="rounded-sm border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-medium">{b.billNumber}</span>
                  <span className="text-label text-ink-muted">{b.finalisedAt ? formatDate(b.finalisedAt, timezone) : ""}</span>
                  {b.dueMinor > 0 ? <StatusPill tone="warning">{money(b.dueMinor)} to pay</StatusPill> : <StatusPill tone="success">Paid</StatusPill>}
                </div>
                <table className="mt-2 w-full text-left text-label">
                  <caption className="sr-only">Services on bill {b.billNumber}</caption>
                  <tbody>
                    {b.items.map((item, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="py-1">
                          {item.name}
                          {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                        </td>
                        <td className="py-1 text-right font-mono">{money(item.totalMinor)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border-strong font-semibold">
                      <td className="py-1">Total</td>
                      <td className="py-1 text-right font-mono">{money(b.totalMinor)}</td>
                    </tr>
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        )}
      </Card>

      <Card title="Receipts">
        {view.payments.length === 0 ? (
          <p className="text-ink-muted">No receipts.</p>
        ) : (
          <table className="w-full text-left text-label">
            <caption className="sr-only">Receipts</caption>
            <thead>
              <tr className="text-ink-muted">
                <th scope="col" className="py-1 font-medium">Receipt</th>
                <th scope="col" className="py-1 font-medium">When</th>
                <th scope="col" className="py-1 font-medium">What</th>
                <th scope="col" className="py-1 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {view.payments.map((p) => (
                <tr key={p.receiptNumber} className="border-t border-border">
                  <td className="py-1 font-mono">{p.receiptNumber}</td>
                  <td className="py-1 font-mono whitespace-nowrap">{formatDateTime12(p.receivedAt, timezone)}</td>
                  <td className="py-1">
                    {KIND[p.kind]}, {MODE[p.mode].toLowerCase()}
                    {p.billNumber ? ` (${p.billNumber})` : ""}
                  </td>
                  <td className="py-1 text-right font-mono">
                    {p.kind === "REFUND" ? "−" : ""}
                    {money(p.amountMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-caption text-ink-muted">This link works until {formatDateTime12(view.linkExpiresAt, timezone)}. For questions about a bill, contact the billing desk.</p>
    </div>
  );
}

// What a patient sees from a link the hospital shared: first a check that it is them, then a
// read-only view of their bills, receipts and appointments. No staff login involved.
export function PortalPage({ token }: { token: string }) {
  const view = usePortalView();
  return (
    <main className="min-h-screen bg-ground px-4 py-8 sm:py-12">
      {view.isPending ? (
        <div className="mx-auto max-w-md">
          <ContentSkeleton />
        </div>
      ) : view.data ? (
        <View view={view.data} />
      ) : (
        <VerifyForm token={token} />
      )}
    </main>
  );
}
