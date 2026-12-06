"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { formatDay } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useBatches, useSupplierChoices } from "../hooks/use-inventory";
import { useCreateVendorReturn } from "../hooks/use-purchase-orders";
import { RETURN_REASON_LABELS, RETURN_REASONS } from "../po-types";
import { vendorReturnSchema, type VendorReturnBody, type VendorReturnFormInput } from "../schemas/po-schemas";

const EMPTY_LINE = { batchId: "", quantity: "" };

// Sending stock back: the supplier, why, and which batches. Stock goes down when saved.
export function VendorReturnFormPage() {
  const router = useRouter();
  const suppliers = useSupplierChoices();
  // shortcut: the first 100 batches in stock (the API's page limit).
  const batches = useBatches({ page: 1, pageSize: 100, sort: "itemName" });
  const create = useCreateVendorReturn();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<VendorReturnFormInput, unknown, VendorReturnBody>({
    resolver: zodResolver(vendorReturnSchema),
    defaultValues: { supplierId: "", reason: "" as VendorReturnFormInput["reason"], note: "", lines: [EMPTY_LINE] },
  });
  const lines = useFieldArray({ control, name: "lines" });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(values, {
      onSuccess: (saved) => {
        toast(`${saved.returnNumber} recorded; stock taken out`);
        router.push("/inventory/vendor-returns");
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["supplierId", "reason", "note"])),
    });
  });

  return (
    <>
      <PageHeader title="Return stock to a supplier" description="A number (VR) is given when you save" />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-md border border-border bg-surface p-4 sm:p-6">
        {formError && (
          <Alert tone="critical" title="Not returned">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" htmlFor="vr-supplier" required error={errors.supplierId?.message}>
            <Select id="vr-supplier" invalid={!!errors.supplierId} {...register("supplierId")}>
              <option value="">Choose a supplier</option>
              {suppliers.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reason" htmlFor="vr-reason" required error={errors.reason?.message}>
            <Select id="vr-reason" invalid={!!errors.reason} {...register("reason")}>
              <option value="">Choose a reason</option>
              {RETURN_REASONS.map((r) => (
                <option key={r} value={r}>
                  {RETURN_REASON_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="text-section-title">Batches to return</legend>
          {errors.lines?.root?.message && <p className="text-label font-medium text-critical">{errors.lines.root.message}</p>}
          {errors.lines?.message && <p className="text-label font-medium text-critical">{errors.lines.message}</p>}
          {lines.fields.map((field, index) => {
            const e = errors.lines?.[index];
            return (
              <div key={field.id} className="grid items-start gap-3 rounded-md border border-border bg-ground p-3 sm:grid-cols-[3fr_1fr_auto]">
                <Field label="Batch" htmlFor={`vr-${index}-batch`} required error={e?.batchId?.message}>
                  <Select id={`vr-${index}-batch`} invalid={!!e?.batchId} {...register(`lines.${index}.batchId`)}>
                    <option value="">Choose a batch</option>
                    {batches.data?.data.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.item.name} {b.batchNumber ? `batch ${b.batchNumber}` : "(no batch number)"}
                        {b.expiryDate ? `, expires ${formatDay(b.expiryDate)}` : ""}: {b.quantity} {b.item.unit}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quantity" htmlFor={`vr-${index}-qty`} required error={e?.quantity?.message}>
                  <Input id={`vr-${index}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${index}.quantity`)} />
                </Field>
                <div className="flex h-full items-end">
                  <Button variant="ghost" size="sm" disabled={lines.fields.length === 1} onClick={() => lines.remove(index)} aria-label={`Remove line ${index + 1}`}>
                    <Trash2 size={16} aria-hidden /> Remove
                  </Button>
                </div>
              </div>
            );
          })}
          <Button variant="secondary" size="sm" className="w-fit" onClick={() => lines.append(EMPTY_LINE)}>
            <Plus size={16} aria-hidden /> Add another batch
          </Button>
        </fieldset>

        <Field label="Note (optional)" htmlFor="vr-note" error={errors.note?.message}>
          <Input id="vr-note" invalid={!!errors.note} {...register("note")} />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Returning…" : "Return stock"}
          </Button>
          <Link href="/inventory/vendor-returns" className={buttonClass("secondary")}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
