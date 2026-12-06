"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { DetailList, DetailRow } from "@/shared/components/detail-list";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { ApiError } from "@/shared/lib/api-client";
import { formatDate, formatDateTime, formatMoney, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { formErrorOf, saleErrorOf } from "../api/pharmacy-api";
import {
  useCreateSupplierReturn,
  useCreditSupplierReturn,
  useExpiryReport,
  useSendSupplierReturn,
  useSupplierReturn,
  useSupplierReturns,
} from "../hooks/use-pharmacy";
import {
  MAX_MINOR,
  supplierCreditSchema,
  supplierCreditToBody,
  supplierReturnSchema,
  supplierReturnToBody,
  type SupplierCreditInput,
  type SupplierCreditValues,
  type SupplierReturnFormInput,
  type SupplierReturnValues,
} from "../schemas/pharmacy-schemas";
import { SUPPLIER_RETURN_STATUS, type PharmacySupplierReturnSummary, type SupplierReturnStatus } from "../types";
import { SupplierPicker } from "./pickers";

const isReturnStatus = (v: string): v is SupplierReturnStatus => Object.hasOwn(SUPPLIER_RETURN_STATUS, v);
// The most batches the expiry report gives on one page (the API caps pageSize at 100).
const RETURN_ROWS = 100;

// Expired or near-expiry stock going back to suppliers: Draft, then Sent (stock taken), then Credited.
export function SupplierReturnsPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("pharmacy.supplier_returns.manage");
  const list = useListState({ filters: { status: "" } });
  const returns = useSupplierReturns({ ...list.query, status: isReturnStatus(list.filters.status) ? list.filters.status : undefined });

  const columns: Column<PharmacySupplierReturnSummary>[] = [
    { key: "no", header: "Return no.", cell: (r) => <span className="font-mono font-medium">{r.returnNumber}</span> },
    { key: "supplier", header: "Supplier", cell: (r) => r.supplierName },
    { key: "status", header: "Status", cell: (r) => <StatusPill tone={SUPPLIER_RETURN_STATUS[r.status].tone}>{SUPPLIER_RETURN_STATUS[r.status].label}</StatusPill> },
    { key: "date", header: "Made", cell: (r) => <span className="font-mono">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
    { key: "value", header: "Value at cost", numeric: true, cell: (r) => formatMoney(r.totalMinor, hospital.currency) },
    { key: "credit", header: "Credit", numeric: true, cell: (r) => (r.creditAmountMinor == null ? "—" : formatMoney(r.creditAmountMinor, hospital.currency)) },
  ];

  return (
    <>
      <PageHeader
        title="Returns to suppliers"
        description="Expired and near-expiry stock sent back, and the credit given for it"
        actions={
          canManage && (
            <Link href="/pharmacy/supplier-returns/new" className={buttonClass("primary")}>
              Return stock to supplier
            </Link>
          )
        }
      />
      <DataTable
        caption="Returns to suppliers"
        columns={columns}
        rows={returns.data?.data}
        rowKey={(r) => r.id}
        rowHref={(r) => `/pharmacy/supplier-returns/${r.id}`}
        loading={returns.isPending}
        busy={returns.isPlaceholderData}
        error={returns.error?.message}
        pagination={returns.data && { ...returns.data.meta, onPageChange: list.setPage }}
        emptyMessage="No returns to suppliers yet."
        toolbar={
          <Select aria-label="Status" className="max-w-56" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="SENT">Sent, awaiting credit</option>
            <option value="CREDITED">Credited</option>
          </Select>
        }
      />
    </>
  );
}

// A new return: every batch in stock expiring within 90 days (expired ones first) is listed.
export function NewSupplierReturnPage() {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const batches = useExpiryReport(90, 1, undefined, RETURN_ROWS);
  const create = useCreateSupplierReturn();
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const rows = batches.data?.data ?? [];

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SupplierReturnFormInput, unknown, SupplierReturnValues>({
    resolver: zodResolver(supplierReturnSchema),
    values: { supplierId: "", reason: "Expired", note: "", lines: rows.map((r) => ({ batchId: r.id, available: r.quantity, quantity: "" })) },
    resetOptions: { keepDirtyValues: true },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(supplierReturnToBody(values), {
      onSuccess: (ret) => {
        toast(`${ret.returnNumber} drafted`);
        router.push(`/pharmacy/supplier-returns/${ret.id}`);
      },
      onError: (error) => setFormError(formErrorOf(error, setError, ["supplierId", "reason", "note"])),
    });
  });

  if (batches.isPending) return <PageSkeleton />;
  const total = batches.data?.meta.total ?? 0;

  return (
    <>
      <PageHeader title="Return stock to supplier" description="Saved as a draft. Stock is taken when you mark it sent." />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && (
          <Alert tone="critical" title={formError.title}>
            {formError.message}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" htmlFor="sr-supplier" required error={errors.supplierId?.message}>
            <Controller control={control} name="supplierId" render={({ field }) => <SupplierPicker id="sr-supplier" invalid={!!errors.supplierId} {...field} />} />
          </Field>
          <Field label="Reason" htmlFor="sr-reason" required error={errors.reason?.message}>
            <Input id="sr-reason" invalid={!!errors.reason} {...register("reason")} />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-section-title">Batches expiring within 90 days</legend>
          {errors.lines?.message && <p className="text-label font-medium text-critical">{errors.lines.message}</p>}
          {errors.lines?.root?.message && <p className="text-label font-medium text-critical">{errors.lines.root.message}</p>}
          {batches.isError && (
            <Alert tone="critical" title="Batches could not load">
              {batches.error.message}
            </Alert>
          )}
          {!batches.isError && rows.length === 0 && <p className="text-ink-muted">Nothing in stock is expired or expiring within 90 days.</p>}
          {total > rows.length && (
            <p className="text-label text-ink-muted">
              Showing the first {rows.length} of {total} batches, expired first. Save this return, then make another for the rest.
            </p>
          )}
          {rows.map((r, idx) => (
            <div key={r.id} className="grid items-end gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
              <div>
                <p className="font-medium text-ink">{r.medicineName}</p>
                <p className="text-label text-ink-muted">
                  Batch <span className="font-mono">{r.batchNumber}</span> · exp <span className="font-mono">{formatDate(r.expiryDate, "UTC")}</span>{" "}
                  {r.isExpired ? <StatusPill tone="critical">Expired</StatusPill> : <StatusPill tone="warning">In {r.daysToExpiry} days</StatusPill>}
                </p>
              </div>
              <p className="text-label text-ink-muted">{r.quantity} in stock</p>
              <p className="font-mono text-label">{formatMoney(r.unitCostMinor, hospital.currency)} each</p>
              <Field label="Quantity to return" htmlFor={`sr-${idx}-qty`} error={errors.lines?.[idx]?.quantity?.message}>
                <Input id={`sr-${idx}-qty`} inputMode="numeric" className="font-mono" invalid={!!errors.lines?.[idx]?.quantity} {...register(`lines.${idx}.quantity`)} />
              </Field>
            </div>
          ))}
        </fieldset>
        <Field label="Note (optional)" htmlFor="sr-note" error={errors.note?.message}>
          <Input id="sr-note" invalid={!!errors.note} {...register("note")} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Saving…" : "Save draft return"}
          </Button>
          <Link href="/pharmacy/supplier-returns" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}

export function SupplierReturnDetailPage({ returnId }: { returnId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("pharmacy.supplier_returns.manage");
  const ret = useSupplierReturn(returnId);
  const send = useSendSupplierReturn(returnId);
  const credit = useCreditSupplierReturn(returnId);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const money = (minor: number) => formatMoney(minor, hospital.currency);

  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors },
  } = useForm<SupplierCreditInput, unknown, SupplierCreditValues>({
    // At most the return's value at cost, as the API checks.
    resolver: (values, context, options) => zodResolver(supplierCreditSchema(ret.data?.totalMinor ?? MAX_MINOR))(values, context, options),
    values: { credit: ret.data ? minorToInput(ret.data.totalMinor) : "", creditNoteNumber: "" },
  });

  if (ret.isPending) return <PageSkeleton />;
  if (ret.isError) {
    const missing = ret.error instanceof ApiError && ret.error.status === 404;
    return (
      <Alert tone={missing ? "warning" : "critical"} title={missing ? "Return not found" : "Return could not load"}>
        {ret.error.message}
      </Alert>
    );
  }
  const r = ret.data;
  const onCredit = handleSubmit((values) => {
    setError(null);
    credit.mutate(supplierCreditToBody(values, r.version), {
      onSuccess: () => toast(`${r.returnNumber} credited`),
      onError: (e) => setError(formErrorOf(e, setFieldError, ["creditNoteNumber"])),
    });
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Return ${r.returnNumber}`}
        description={`To ${r.supplierName}`}
        actions={
          <Link href="/pharmacy/supplier-returns" className={buttonClass("secondary")}>
            Back to returns
          </Link>
        }
      />
      {error && (
        <Alert tone="critical" title={error.title}>
          {error.message}
        </Alert>
      )}
      <Card title="Details">
        <DetailList>
          <DetailRow label="Status">
            <StatusPill tone={SUPPLIER_RETURN_STATUS[r.status].tone}>{SUPPLIER_RETURN_STATUS[r.status].label}</StatusPill>
          </DetailRow>
          <DetailRow label="Reason">{r.reason}</DetailRow>
          <DetailRow label="Value at cost">{money(r.totalMinor)}</DetailRow>
          <DetailRow label="Made">{`${formatDateTime(r.createdAt, hospital.timezone)}${r.createdByName ? ` by ${r.createdByName}` : ""}`}</DetailRow>
          <DetailRow label="Sent">{r.sentAt ? `${formatDateTime(r.sentAt, hospital.timezone)}${r.sentByName ? ` by ${r.sentByName}` : ""}` : null}</DetailRow>
          <DetailRow label="Credit">{r.creditAmountMinor == null ? null : `${money(r.creditAmountMinor)}${r.creditNoteNumber ? `, credit note ${r.creditNoteNumber}` : ""}`}</DetailRow>
        </DetailList>
      </Card>
      <DataTable
        caption="Batches returned"
        rows={r.lines}
        rowKey={(l) => l.id}
        columns={[
          { key: "medicine", header: "Medicine", cell: (l) => l.medicineName },
          { key: "batch", header: "Batch", cell: (l) => <span className="font-mono">{l.batchNumber}</span> },
          { key: "expiry", header: "Expires", cell: (l) => <span className="font-mono">{formatDate(l.expiryDate, "UTC")}</span> },
          { key: "qty", header: "Qty", numeric: true, cell: (l) => l.quantity },
          { key: "cost", header: "Unit cost", numeric: true, cell: (l) => money(l.unitCostMinor) },
          { key: "total", header: "Value", numeric: true, cell: (l) => money(l.lineTotalMinor) },
        ]}
      />
      {canManage && r.status === "DRAFT" && (
        <div>
          <Button
            disabled={send.isPending}
            onClick={() => {
              setError(null);
              send.mutate(r.version, { onSuccess: () => toast(`${r.returnNumber} sent; stock taken`), onError: (e) => setError(saleErrorOf(e)) });
            }}
          >
            {send.isPending ? "Sending…" : "Mark sent and take stock"}
          </Button>
        </div>
      )}
      {canManage && r.status === "SENT" && (
        <Card title="Record the supplier's credit">
          <form onSubmit={onCredit} noValidate className="grid gap-4 sm:grid-cols-3">
            <Field label="Credit amount (₹)" htmlFor="sr-credit" required error={errors.credit?.message} hint={`At most ${money(r.totalMinor)}`}>
              <Input id="sr-credit" inputMode="decimal" className="font-mono" invalid={!!errors.credit} {...register("credit")} />
            </Field>
            <Field label="Credit note number" htmlFor="sr-cn" error={errors.creditNoteNumber?.message}>
              <Input id="sr-cn" className="font-mono" invalid={!!errors.creditNoteNumber} {...register("creditNoteNumber")} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={credit.isPending}>
                {credit.isPending ? "Saving…" : "Record credit"}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
