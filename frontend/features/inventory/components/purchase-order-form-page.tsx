"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { formatMoney, minorToInput, parseMoneyToMinor } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useItemChoices, useSupplierChoices } from "../hooks/use-inventory";
import { usePurchaseOrder, useSavePurchaseOrder } from "../hooks/use-purchase-orders";
import type { PurchaseOrderDetail } from "../po-types";
import { purchaseOrderFormToBody, purchaseOrderSchema, type PurchaseOrderFormInput, type PurchaseOrderFormValues } from "../schemas/po-schemas";

const EMPTY_LINE = { itemId: "", quantity: "", unitRate: "", taxRate: "" };

// New order, or edit of a draft (?id): only a draft can be edited.
export function PurchaseOrderFormPage({ orderId }: { orderId?: string }) {
  const order = usePurchaseOrder(orderId);
  if (!orderId) return <OrderForm />;
  if (order.isPending) return <PageSkeleton />;
  if (order.isError) {
    return (
      <Alert tone="critical" title="Purchase order could not load">
        {order.error.message}
      </Alert>
    );
  }
  if (order.data.status !== "DRAFT") {
    return (
      <Alert tone="warning" title="Only a draft can be edited">
        {order.data.poNumber} has been submitted. Cancel it and raise a new order to change it.
      </Alert>
    );
  }
  return <OrderForm order={order.data} />;
}

function OrderForm({ order }: { order?: PurchaseOrderDetail }) {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const suppliers = useSupplierChoices();
  const items = useItemChoices();
  const save = useSavePurchaseOrder();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PurchaseOrderFormInput, unknown, PurchaseOrderFormValues>({
    resolver: zodResolver(purchaseOrderSchema),
    defaultValues: order
      ? {
          supplierId: order.supplier.id,
          expectedDate: order.expectedDate ?? "",
          notes: order.notes ?? "",
          lines: order.lines.map((l) => ({
            itemId: l.item.id,
            quantity: String(l.quantityOrdered),
            unitRate: minorToInput(l.unitRateMinor),
            taxRate: String(l.taxRateBasisPoints / 100),
          })),
        }
      : { supplierId: "", expectedDate: "", notes: "", lines: [EMPTY_LINE] },
  });
  const lines = useFieldArray({ control, name: "lines" });
  const watched = useWatch({ control, name: "lines" });
  const total = (watched ?? []).reduce((sum, l) => {
    const qty = Number(l.quantity);
    const rate = parseMoneyToMinor(l.unitRate ?? "");
    const tax = Number(l.taxRate || 0);
    if (!Number.isInteger(qty) || qty <= 0 || rate === null || Number.isNaN(tax)) return sum;
    const sub = qty * rate;
    return sum + sub + Math.round((sub * Math.round(tax * 100)) / 10_000);
  }, 0);

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { id: order?.id, version: order?.version, body: purchaseOrderFormToBody(values) },
      {
        onSuccess: (saved) => {
          toast(order ? `${saved.poNumber} saved` : `${saved.poNumber} drafted`);
          router.push(`/inventory/purchase-orders/${saved.id}`);
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["supplierId", "expectedDate", "notes"])),
      },
    );
  });

  return (
    <>
      <PageHeader title={order ? `Edit ${order.poNumber}` : "New purchase order"} description={order ? "Saved as a draft until you submit it" : "A number (PO) is given when you save"} />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && (
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" htmlFor="po-supplier" required error={errors.supplierId?.message}>
            <Select id="po-supplier" invalid={!!errors.supplierId} {...register("supplierId")}>
              <option value="">Choose a supplier</option>
              {suppliers.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Expected delivery" htmlFor="po-expected" error={errors.expectedDate?.message}>
            <DatePicker id="po-expected" invalid={!!errors.expectedDate} {...register("expectedDate")} />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="text-section-title">Items to order</legend>
          {errors.lines?.root?.message && <p className="text-label font-medium text-critical">{errors.lines.root.message}</p>}
          {errors.lines?.message && <p className="text-label font-medium text-critical">{errors.lines.message}</p>}
          {lines.fields.map((field, index) => {
            const e = errors.lines?.[index];
            return (
              <div key={field.id} className="grid items-start gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <Field label="Item" htmlFor={`po-${index}-item`} required error={e?.itemId?.message}>
                  <Select id={`po-${index}-item`} invalid={!!e?.itemId} {...register(`lines.${index}.itemId`)}>
                    <option value="">Choose an item</option>
                    {items.data?.data.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quantity" htmlFor={`po-${index}-qty`} required error={e?.quantity?.message}>
                  <Input id={`po-${index}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${index}.quantity`)} />
                </Field>
                <Field label={`Unit rate (${hospital.currency})`} htmlFor={`po-${index}-rate`} required error={e?.unitRate?.message}>
                  <Input id={`po-${index}-rate`} inputMode="decimal" className="font-mono" invalid={!!e?.unitRate} {...register(`lines.${index}.unitRate`)} />
                </Field>
                <Field label="Tax (%)" htmlFor={`po-${index}-tax`} error={e?.taxRate?.message}>
                  <Input id={`po-${index}-tax`} inputMode="decimal" className="font-mono" invalid={!!e?.taxRate} {...register(`lines.${index}.taxRate`)} />
                </Field>
                <div className="flex h-full items-end">
                  <Button variant="ghost" size="sm" disabled={lines.fields.length === 1} onClick={() => lines.remove(index)} aria-label={`Remove line ${index + 1}`}>
                    <Trash2 size={16} aria-hidden /> Remove
                  </Button>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" size="sm" onClick={() => lines.append(EMPTY_LINE)}>
              <Plus size={16} aria-hidden /> Add another item
            </Button>
            <p className="text-ink-muted">
              Total with tax <span className="font-mono text-[20px] font-medium text-ink">{formatMoney(total, hospital.currency)}</span>
            </p>
          </div>
        </fieldset>

        <Field label="Notes (optional)" htmlFor="po-notes" error={errors.notes?.message}>
          <Input id="po-notes" invalid={!!errors.notes} {...register("notes")} />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save draft"}
          </Button>
          <Link href={order ? `/inventory/purchase-orders/${order.id}` : "/inventory/purchase-orders"} className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
