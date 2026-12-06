"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { PatientHeader, PatientPicker, usePatient, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDate, formatMoney } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { allergyWarningsOf, formErrorOf } from "../api/pharmacy-api";
import { useCreateSale, useMedicineDetails } from "../hooks/use-pharmacy";
import {
  allergyMatches,
  issuableBatches,
  linePrice,
  saleFormSchema,
  saleFormToBody,
  sumPrices,
  type SaleFormValues,
} from "../schemas/pharmacy-schemas";
import type { AllergyWarning } from "../types";
import { AllergyOverride, mergeWarnings } from "./allergy-override";
import { MedicinePicker } from "./pickers";

const SALE_FIELDS = ["note", "allergyOverrideReason", "prescriberName", "prescriberRegistrationNumber"] as const;

const EMPTY_LINE = { medicineId: "", batchId: "", quantity: "1" };

// A counter sale: walk-in, or for a registered patient (then the banner and their allergies show,
// and a medicine that matches an allergy needs a reason). Prices come from the medicine list.
export function NewSalePage() {
  const canPickPatient = usePermission("patients.read");
  const [patient, setPatient] = useState<PickedPatient | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New counter sale" description="Sell medicines to a walk-in customer or a registered patient." />

      {patient ? (
        <div className="flex flex-col gap-2">
          <PatientHeader patientId={patient.id} />
          <div>
            <Button variant="secondary" size="sm" type="button" onClick={() => setPatient(null)}>
              Make it a walk-in sale
            </Button>
          </div>
        </div>
      ) : canPickPatient ? (
        <PatientPicker title="For a registered patient? (leave empty for walk-in)" onPick={setPatient} />
      ) : null}

      {patient ? <PatientSaleForm patientId={patient.id} /> : <SaleForm patientId="" allergies={[]} />}
    </div>
  );
}

function PatientSaleForm({ patientId }: { patientId: string }) {
  const record = usePatient(patientId);
  return <SaleForm patientId={patientId} allergies={record.data?.allergies.map((a) => a.allergen) ?? []} />;
}

function SaleForm({ patientId, allergies }: { patientId: string; allergies: string[] }) {
  const router = useRouter();
  const createSale = useCreateSale();
  const [apiWarnings, setApiWarnings] = useState<AllergyWarning[] | null>(null);
  const [formError, setFormError] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<SaleFormValues>({
    resolver: zodResolver(saleFormSchema),
    defaultValues: {
      patientId: "",
      note: "",
      allergyOverrideReason: "",
      prescriberName: "",
      prescriberRegistrationNumber: "",
      items: [EMPTY_LINE],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = useWatch({ control, name: "items" });
  const details = useMedicineDetails(items.map((i) => i.medicineId));

  const localWarnings: AllergyWarning[] = items.flatMap((line) => {
    const detail = details[line.medicineId];
    const allergens = detail ? allergyMatches(allergies, detail) : [];
    return detail && allergens.length > 0 ? [{ medicineId: detail.id, medicine: detail.name, allergens }] : [];
  });
  const warnings = patientId ? mergeWarnings(localWarnings, apiWarnings) : [];
  const hasScheduled = items.some((line) => details[line.medicineId]?.schedule);
  const totals = sumPrices(
    items.flatMap((line) => {
      const detail = details[line.medicineId];
      const qty = Number(line.quantity);
      return detail && Number.isInteger(qty) && qty > 0 ? [linePrice(qty, detail.priceMinor, detail.taxPercent)] : [];
    }),
  );

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    if (warnings.length > 0 && !values.allergyOverrideReason) {
      setError("allergyOverrideReason", {
        message: "Give the reason to sell anyway",
      });
      return;
    }
    if (hasScheduled && (!values.prescriberName || !values.prescriberRegistrationNumber)) {
      if (!values.prescriberName) setError("prescriberName", { message: "Enter the prescriber for a scheduled medicine" });
      if (!values.prescriberRegistrationNumber) setError("prescriberRegistrationNumber", { message: "Enter the registration number" });
      return;
    }
    createSale.mutate(saleFormToBody({ ...values, patientId }), {
      onSuccess: (res) => {
        toast(`${res.saleNumber}: sale recorded`);
        router.push(`/pharmacy/sales/${res.id}`);
      },
      onError: (error) => {
        const fromApi = allergyWarningsOf(error);
        if (fromApi) {
          setApiWarnings(fromApi);
          return;
        }
        // Lines are sent as typed, so the API's items.N.field paths match the form's.
        const lineFields = values.items.flatMap((_l, i) => [`items.${i}.medicineId`, `items.${i}.batchId`, `items.${i}.quantity`]);
        setFormError(formErrorOf(error, setError, [...SALE_FIELDS, ...lineFields]));
      },
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      {formError && (
        <Alert tone="critical" title={formError.title}>
          {formError.message}
        </Alert>
      )}

      <ul aria-label="Sale lines" className="flex flex-col gap-3">
        {fields.map((field, idx) => {
          const line = items[idx];
          const detail = details[line?.medicineId ?? ""];
          const batches = detail ? issuableBatches(detail.batches) : [];
          const batch = batches.find((b) => b.id === line?.batchId);
          const qty = Number(line?.quantity);
          const price = detail && Number.isInteger(qty) && qty > 0 ? linePrice(qty, detail.priceMinor, detail.taxPercent) : null;
          const matches = detail ? allergyMatches(allergies, detail) : [];
          const e = errors.items?.[idx];
          const prefix = `sale-${idx}`;
          return (
            <li key={field.id} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[2fr_2fr_1fr_auto]">
              <Field label="Medicine" htmlFor={`${prefix}-medicine`} required error={e?.medicineId?.message}>
                <Controller
                  control={control}
                  name={`items.${idx}.medicineId`}
                  render={({ field: f }) => (
                    <MedicinePicker
                      id={`${prefix}-medicine`}
                      invalid={!!e?.medicineId}
                      selectedLabel={detail?.name}
                      {...f}
                      onChange={(next) => {
                        f.onChange(next);
                        setValue(`items.${idx}.batchId`, "");
                      }}
                    />
                  )}
                />
              </Field>
              <Field label="Batch" htmlFor={`${prefix}-batch`} required error={e?.batchId?.message}>
                <Select id={`${prefix}-batch`} invalid={!!e?.batchId} className="font-mono" {...register(`items.${idx}.batchId`)}>
                  <option value="">{!line?.medicineId ? "Choose a medicine first" : !detail ? "Finding batches…" : batches.length === 0 ? "No batch in stock" : "Choose a batch"}</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} · exp {formatDate(b.expiryDate, "UTC")} · {b.quantity} left
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Quantity" htmlFor={`${prefix}-qty`} required error={e?.quantity?.message}>
                <Input
                  id={`${prefix}-qty`}
                  inputMode="numeric"
                  className="font-mono"
                  invalid={!!e?.quantity}
                  {...register(`items.${idx}.quantity`)}
                />
              </Field>
              <div className="flex items-end">
                <Button variant="ghost" size="sm" type="button" onClick={() => remove(idx)} disabled={fields.length === 1}>
                  <Trash2 size={16} aria-hidden /> Remove line
                </Button>
              </div>
              <p className="font-mono text-label text-ink-muted sm:col-span-4">
                {detail ? (
                  <>
                    {formatMoney(detail.priceMinor)} + {detail.taxPercent}% GST
                    {price && <span className="font-semibold text-ink"> · Line total {formatMoney(price.totalMinor)}</span>}
                  </>
                ) : (
                  "Price shows once a medicine is chosen"
                )}
              </p>
              {batch && Number.isInteger(qty) && qty > batch.quantity && (
                <p className="text-label font-medium text-warning sm:col-span-4">
                  Not enough stock: only {batch.quantity} left in batch {batch.batchNumber}.
                </p>
              )}
              {matches.length > 0 && (
                <p className="text-label font-semibold text-critical sm:col-span-4">
                  Allergy: {detail?.name} matches {matches.join(", ")}.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div>
        <Button variant="secondary" size="sm" type="button" onClick={() => append(EMPTY_LINE)}>
          <Plus size={16} aria-hidden /> Add medicine
        </Button>
      </div>
      {errors.items?.message && <p className="text-label text-critical">{errors.items.message}</p>}

      {hasScheduled && (
        <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-label font-medium text-ink">Controlled drug register</legend>
          <p className="text-label text-ink-muted sm:col-span-2">A scheduled medicine is in this sale. Enter the prescriber from the prescription.</p>
          <Field label="Prescriber's name" htmlFor="sale-prescriber" required error={errors.prescriberName?.message}>
            <Input id="sale-prescriber" invalid={!!errors.prescriberName} {...register("prescriberName")} />
          </Field>
          <Field label="Registration number" htmlFor="sale-prescriber-reg" required error={errors.prescriberRegistrationNumber?.message}>
            <Input id="sale-prescriber-reg" className="font-mono" invalid={!!errors.prescriberRegistrationNumber} {...register("prescriberRegistrationNumber")} />
          </Field>
        </fieldset>
      )}

      {warnings.length > 0 && (
        <AllergyOverride
          warnings={warnings}
          confirmedByApi={apiWarnings !== null}
          reason={register("allergyOverrideReason")}
          error={errors.allergyOverrideReason?.message}
        />
      )}

      <Field label="Note" htmlFor="sale-note" error={errors.note?.message}>
        <Input id="sale-note" invalid={!!errors.note} {...register("note")} />
      </Field>

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-border pt-3">
        <dt className="text-ink-muted">Subtotal</dt>
        <dd className="text-right font-mono">{formatMoney(totals.grossMinor)}</dd>
        <dt className="text-ink-muted">GST</dt>
        <dd className="text-right font-mono">{formatMoney(totals.taxMinor)}</dd>
        <dt className="font-semibold">Total</dt>
        <dd className="text-right font-mono font-semibold">{formatMoney(totals.totalMinor)}</dd>
      </dl>

      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={createSale.isPending}>
          {createSale.isPending ? "Recording sale…" : "Record sale"}
        </Button>
      </div>
    </form>
  );
}
