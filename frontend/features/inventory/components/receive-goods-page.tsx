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
import { usePurchaseOrder } from "../hooks/use-purchase-orders";
import type { PurchaseOrderDetail } from "../po-types";
import { applyApiErrors } from "@/shared/lib/forms";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useItemChoices, useLocationChoices, useReceiveGoods, useSupplierChoices } from "../hooks/use-inventory";
import { purchaseFormToBody, purchaseSchema, type PurchaseFormInput, type PurchaseFormValues } from "../schemas/inventory-schemas";

const EMPTY_LINE = { itemId: "", purchaseOrderLineId: "", batchNumber: "", expiryDate: "", quantity: "", unitCost: "", locationId: "" };

// Started from a purchase order (?po=...): the supplier and the open lines are filled in.
export function ReceiveGoodsPage({ purchaseOrderId }: { purchaseOrderId?: string }) {
  const order = usePurchaseOrder(purchaseOrderId);
  if (!purchaseOrderId) return <ReceiveGoodsForm />;
  if (order.isPending) return <PageSkeleton />;
  if (order.isError) {
    return (
      <Alert tone="critical" title="Purchase order could not load">
        {order.error.message}
      </Alert>
    );
  }
  return <ReceiveGoodsForm order={order.data} />;
}

// Recording a delivery: who it came from, then one line per item and batch, at the price on
// the supplier's invoice. Saving takes every line into stock at once.
function ReceiveGoodsForm({ order }: { order?: PurchaseOrderDetail }) {
  const router = useRouter();
  const { hospital } = useSessionInfo();
  const suppliers = useSupplierChoices();
  const items = useItemChoices();
  const locations = useLocationChoices();
  const receive = useReceiveGoods();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PurchaseFormInput, unknown, PurchaseFormValues>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: order
      ? {
          supplierId: order.supplier.id,
          supplierInvoiceNumber: "",
          invoiceDate: "",
          note: "",
          purchaseOrderId: order.id,
          lines: order.lines
            .filter((l) => l.quantityOpen > 0)
            .map((l) => ({ ...EMPTY_LINE, itemId: l.item.id, purchaseOrderLineId: l.id, quantity: String(l.quantityOpen), unitCost: minorToInput(l.unitRateMinor) })),
        }
      : { supplierId: "", supplierInvoiceNumber: "", invoiceDate: "", note: "", lines: [EMPTY_LINE] },
  });
  const lines = useFieldArray({ control, name: "lines" });
  const watched = useWatch({ control, name: "lines" });
  const total = (watched ?? []).reduce((sum, l) => {
    const qty = Number(l.quantity);
    const cost = parseMoneyToMinor(l.unitCost ?? "");
    return Number.isInteger(qty) && qty > 0 && cost !== null ? sum + qty * cost : sum;
  }, 0);

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    receive.mutate(purchaseFormToBody(values), {
      onSuccess: (purchase) => {
        toast(`${purchase.purchaseNumber} received into stock`);
        router.push(`/inventory/purchases/${purchase.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["supplierId", "supplierInvoiceNumber", "invoiceDate", "note"])),
    });
  });

  const noSuppliers = suppliers.data?.data.length === 0;
  const noItems = items.data?.data.length === 0;

  return (
    <>
      <PageHeader
        title={order ? `Receive goods against ${order.poNumber}` : "Receive goods"}
        description={order ? "Up to what is still open on each line. A number (GRN) is given when you save" : "A number (GRN) is given when you save"}
      />
      {(noSuppliers || noItems) && (
        <Alert tone="info" title="Set up the store first">
          {noSuppliers && "Add a supplier under Suppliers. "}
          {noItems && "Add the items you stock under Items."}
        </Alert>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && (
          <Alert tone="critical" title="Not received">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Supplier" htmlFor="grn-supplier" required error={errors.supplierId?.message} className="lg:col-span-2">
            <Select id="grn-supplier" invalid={!!errors.supplierId} {...register("supplierId")}>
              <option value="">Choose a supplier</option>
              {suppliers.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Supplier invoice number" htmlFor="grn-invoice" error={errors.supplierInvoiceNumber?.message}>
            <Input id="grn-invoice" className="font-mono" invalid={!!errors.supplierInvoiceNumber} {...register("supplierInvoiceNumber")} />
          </Field>
          <Field label="Invoice date" htmlFor="grn-date" error={errors.invoiceDate?.message}>
            <DatePicker id="grn-date" invalid={!!errors.invoiceDate} {...register("invoiceDate")} />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="text-section-title">Items received</legend>
          {errors.lines?.root?.message && <p className="text-label font-medium text-critical">{errors.lines.root.message}</p>}
          {errors.lines?.message && <p className="text-label font-medium text-critical">{errors.lines.message}</p>}
          {lines.fields.map((field, index) => {
            const e = errors.lines?.[index];
            return (
              <div key={field.id} className="grid items-start gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_0.8fr_1fr_1.2fr_auto]">
                <Field label="Item" htmlFor={`l-${index}-item`} required error={e?.itemId?.message}>
                  <Select id={`l-${index}-item`} invalid={!!e?.itemId} {...register(`lines.${index}.itemId`)}>
                    <option value="">Choose an item</option>
                    {items.data?.data.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Batch" htmlFor={`l-${index}-batch`} error={e?.batchNumber?.message}>
                  <Input id={`l-${index}-batch`} className="font-mono" invalid={!!e?.batchNumber} {...register(`lines.${index}.batchNumber`)} />
                </Field>
                <Field label="Expiry" htmlFor={`l-${index}-expiry`} error={e?.expiryDate?.message}>
                  <DatePicker id={`l-${index}-expiry`} invalid={!!e?.expiryDate} {...register(`lines.${index}.expiryDate`)} />
                </Field>
                <Field label="Quantity" htmlFor={`l-${index}-qty`} required error={e?.quantity?.message}>
                  <Input id={`l-${index}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${index}.quantity`)} />
                </Field>
                <Field label={`Unit cost (${hospital.currency})`} htmlFor={`l-${index}-cost`} required error={e?.unitCost?.message}>
                  <Input id={`l-${index}-cost`} inputMode="decimal" className="font-mono" invalid={!!e?.unitCost} {...register(`lines.${index}.unitCost`)} />
                </Field>
                <Field label="Put in" htmlFor={`l-${index}-loc`} error={e?.locationId?.message}>
                  <Select id={`l-${index}-loc`} invalid={!!e?.locationId} {...register(`lines.${index}.locationId`)}>
                    <option value="">Usual place</option>
                    {locations.data?.data.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </Select>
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
            {order ? (
              <span />
            ) : (
              <Button variant="secondary" size="sm" onClick={() => lines.append(EMPTY_LINE)}>
                <Plus size={16} aria-hidden /> Add another item
              </Button>
            )}
            <p className="text-ink-muted">
              Total <span className="font-mono text-[20px] font-medium text-ink">{formatMoney(total, hospital.currency)}</span>
            </p>
          </div>
        </fieldset>

        <Field label="Note (optional)" htmlFor="grn-note" error={errors.note?.message}>
          <Input id="grn-note" invalid={!!errors.note} {...register("note")} />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={receive.isPending}>
            {receive.isPending ? "Receiving…" : "Receive into stock"}
          </Button>
          <Link href="/inventory/purchases" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
