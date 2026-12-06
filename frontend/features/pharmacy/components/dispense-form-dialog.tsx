"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch, type Control, type FieldErrors, type UseFormRegister, type UseFormSetValue } from "react-hook-form";
import { PatientHeader } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { SkeletonList } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatDate, formatMoney } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { allergyWarningsOf, formErrorOf } from "../api/pharmacy-api";
import { useCachedBatches, useDispense, useMedicineDetails, usePrescription, useSubstitutes } from "../hooks/use-pharmacy";
import {
  allergyMatches,
  dispenseFormSchema,
  dispenseFormToBody,
  firstBatchId,
  isSubstitution,
  withFirstBatches,
  issuableBatches,
  linePrice,
  sumPrices,
  type DispenseFormValues,
} from "../schemas/pharmacy-schemas";
import type { AllergyWarning, PharmacyMedicineDetail, PharmacyPrescriptionDetail, PharmacyPrescriptionItemDetail } from "../types";
import { AllergyOverride, mergeWarnings } from "./allergy-override";
import { MedicinePicker } from "./pickers";

const DISPENSE_FIELDS = ["note", "allergyOverrideReason", "prescriberName", "prescriberRegistrationNumber"] as const;

interface DispenseFormDialogProps {
  visitId: string | null;
  onClose: () => void;
}

export function DispenseFormDialog({ visitId, onClose }: DispenseFormDialogProps) {
  const prescription = usePrescription(visitId);
  const data = prescription.data;

  return (
    <Dialog
      open={Boolean(visitId)}
      onClose={onClose}
      title={data ? `Dispense prescription ${data.visitNumber}` : "Dispense prescription"}
      description="Match each line to a medicine and batch. Prices come from the medicine list."
      footer={
        data && (
          <>
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="dispense-form">
              Dispense medicines
            </Button>
          </>
        )
      }
    >
      {prescription.isError ? (
        <Alert tone="critical" title="Prescription could not load">
          {prescription.error.message}
        </Alert>
      ) : !data ? (
        <SkeletonList rows={3} label="Loading the prescription" />
      ) : (
        <DispenseForm key={data.visitId} prescription={data} onDone={onClose} />
      )}
    </Dialog>
  );
}

function defaultsFor(prescription: PharmacyPrescriptionDetail): DispenseFormValues {
  return {
    note: "",
    allergyOverrideReason: "",
    prescriberName: "",
    prescriberRegistrationNumber: "",
    items: prescription.items.map((item) => ({
      include: Boolean(item.medicineId) && item.availableStock > 0,
      prescriptionItemId: item.id,
      prescribedMedicineId: item.medicineId ?? null,
      medicineId: item.medicineId ?? "",
      batchId: issuableBatches(item.availableBatches)[0]?.id ?? "",
      quantity: "1",
      substitutionReason: "",
    })),
  };
}

function DispenseForm({ prescription, onDone }: { prescription: PharmacyPrescriptionDetail; onDone: () => void }) {
  const dispense = useDispense();
  const canReadPatients = usePermission("patients.read");
  const [apiWarnings, setApiWarnings] = useState<AllergyWarning[] | null>(null);
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const cachedBatches = useCachedBatches();
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<DispenseFormValues>({
    // Checked with each empty batch filled in from its medicine's loaded batches, as shown.
    resolver: (values, context, options) => zodResolver(dispenseFormSchema)(withFirstBatches(values, cachedBatches), context, options),
    defaultValues: defaultsFor(prescription),
  });

  const watched = useWatch({ control, name: "items" });
  const details = useMedicineDetails(watched.map((i) => i.medicineId));
  // A line with no batch chosen shows and sends its medicine's first-to-expire batch, derived from
  // the loaded batches rather than copied into form state by an effect.
  const items = watched.map((line) => ({ ...line, batchId: firstBatchId(line, details[line.medicineId]?.batches) }));
  const hasScheduled = items.some((line) => line.include && details[line.medicineId]?.schedule);

  const included = items.filter((i) => i.include);
  const localWarnings: AllergyWarning[] = included.flatMap((line) => {
    const detail = details[line.medicineId];
    const allergens = detail ? allergyMatches(prescription.allergies, detail) : [];
    return detail && allergens.length > 0 ? [{ medicineId: detail.id, medicine: detail.name, allergens }] : [];
  });
  const warnings = mergeWarnings(localWarnings, apiWarnings);
  const totals = sumPrices(
    included.flatMap((line) => {
      const detail = details[line.medicineId];
      const qty = Number(line.quantity);
      return detail && Number.isInteger(qty) && qty > 0 ? [linePrice(qty, detail.priceMinor, detail.taxPercent)] : [];
    }),
  );

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    if (warnings.length > 0 && !values.allergyOverrideReason) {
      setError("allergyOverrideReason", { message: "Give the reason to dispense anyway" });
      return;
    }
    dispense.mutate(dispenseFormToBody(values, prescription), {
      onSuccess: (res) => {
        toast(`${res.saleNumber}: medicines dispensed`);
        onDone();
      },
      onError: (error) => {
        const fromApi = allergyWarningsOf(error);
        if (fromApi) {
          setApiWarnings(fromApi);
          return;
        }
        setFormError(formErrorOf(error, setError, DISPENSE_FIELDS));
      },
    });
  });

  const listError = errors.items?.message ?? errors.items?.root?.message;

  return (
    <form id="dispense-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {canReadPatients ? (
        <PatientHeader patientId={prescription.patientId} />
      ) : (
        <PrescriptionPatient prescription={prescription} />
      )}
      <p className="text-label text-ink-muted">
        Prescribed by <span className="font-medium text-ink">{prescription.doctorName}</span>
        {prescription.diagnosis && <> for {prescription.diagnosis}</>}
      </p>

      {formError && (
        <Alert tone="critical" title={formError.title}>
          {formError.message}
        </Alert>
      )}

      <ul aria-label="Prescribed medicines" className="flex flex-col gap-3">
        {prescription.items.map((item, idx) => (
          <DispenseLine
            key={item.id}
            idx={idx}
            item={item}
            line={items[idx]}
            detail={details[items[idx]?.medicineId ?? ""]}
            control={control}
            allergies={prescription.allergies}
            register={register}
            setValue={setValue}
            errors={errors}
          />
        ))}
      </ul>
      {listError && <p className="text-label text-critical">{listError}</p>}

      {hasScheduled && (
        <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-label font-medium text-ink">Controlled drug register</legend>
          <p className="text-label text-ink-muted sm:col-span-2">
            A scheduled medicine is on this prescription. Left empty, the prescriber is taken from {prescription.doctorName}&apos;s staff record.
          </p>
          <Field label="Prescriber's name" htmlFor="dispense-prescriber" error={errors.prescriberName?.message}>
            <Input id="dispense-prescriber" invalid={!!errors.prescriberName} {...register("prescriberName")} />
          </Field>
          <Field label="Registration number" htmlFor="dispense-prescriber-reg" error={errors.prescriberRegistrationNumber?.message}>
            <Input id="dispense-prescriber-reg" className="font-mono" invalid={!!errors.prescriberRegistrationNumber} {...register("prescriberRegistrationNumber")} />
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

      <Field label="Note" htmlFor="dispense-note" error={errors.note?.message}>
        <Input id="dispense-note" invalid={!!errors.note} {...register("note")} />
      </Field>

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-border pt-3 text-body">
        <dt className="text-ink-muted">Subtotal</dt>
        <dd className="text-right font-mono">{formatMoney(totals.grossMinor)}</dd>
        <dt className="text-ink-muted">GST</dt>
        <dd className="text-right font-mono">{formatMoney(totals.taxMinor)}</dd>
        <dt className="font-semibold">Total</dt>
        <dd className="text-right font-mono font-semibold" aria-label="Total">
          {formatMoney(totals.totalMinor)}
        </dd>
      </dl>
      {dispense.isPending && <p className="text-label text-ink-muted">Dispensing…</p>}
    </form>
  );
}

// Without patients.read the full banner is not available; the allergies are still always shown.
function PrescriptionPatient({ prescription }: { prescription: PharmacyPrescriptionDetail }) {
  return (
    <section aria-label={`Patient: ${prescription.patientName}`} className="sticky top-0 z-10 flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
      <div className="flex flex-wrap gap-x-4 text-label text-ink-muted">
        <span className="font-semibold text-ink">{prescription.patientName}</span>
        <span>
          {prescription.gender === "MALE" ? "M" : prescription.gender === "FEMALE" ? "F" : prescription.gender === "OTHER" ? "O" : "Sex not known"} ·{" "}
          {prescription.age}
        </span>
        <span>
          MRN <span className="font-mono text-ink">{prescription.uhid}</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {prescription.allergies.length > 0 ? (
          prescription.allergies.map((a) => (
            <StatusPill key={a} tone="critical">
              Allergy: {a}
            </StatusPill>
          ))
        ) : (
          <StatusPill tone="neutral">No allergies recorded</StatusPill>
        )}
      </div>
    </section>
  );
}

function DispenseLine({
  idx,
  item,
  line,
  detail,
  control,
  allergies,
  register,
  setValue,
  errors,
}: {
  idx: number;
  item: PharmacyPrescriptionItemDetail;
  line: DispenseFormValues["items"][number] | undefined;
  detail: PharmacyMedicineDetail | undefined;
  control: Control<DispenseFormValues>;
  allergies: string[];
  register: UseFormRegister<DispenseFormValues>;
  setValue: UseFormSetValue<DispenseFormValues>;
  errors: FieldErrors<DispenseFormValues>;
}) {
  const e = errors.items?.[idx];
  const included = line?.include ?? false;
  const prefix = `dispense-${idx}`;
  // The prescribed medicine is always on offer, even when the search has not found it.
  const prescribed = item.medicineId ? [{ value: item.medicineId, label: item.medicine, caption: "Prescribed" }] : [];
  const batches = detail ? issuableBatches(detail.batches) : item.medicineId === line?.medicineId ? issuableBatches(item.availableBatches) : [];
  const batch = batches.find((b) => b.id === line?.batchId);
  const qty = Number(line?.quantity);
  const price = detail && Number.isInteger(qty) && qty > 0 ? linePrice(qty, detail.priceMinor, detail.taxPercent) : null;
  const matches = detail ? allergyMatches(allergies, detail) : [];

  return (
    <li className="flex flex-col gap-3 rounded-md border border-border bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-ink">{item.medicine}</p>
          <p className="text-label text-ink-muted">
            {item.dose} · {item.frequency} · {item.duration}
            {item.instructions && <> · {item.instructions}</>}
          </p>
        </div>
        {item.availableStock > 0 ? (
          <StatusPill tone="success">{item.availableStock} in stock</StatusPill>
        ) : (
          <StatusPill tone="warning">{item.medicineId ? "Out of stock" : "Not matched to the medicine list"}</StatusPill>
        )}
      </div>

      {/* A line written in the doctor's words is matched by hand: tick it, then choose the medicine given. */}
      <Checkbox
        id={`${prefix}-include`}
        label={item.medicineId ? `Dispense ${item.medicine}` : `Dispense ${item.medicine}: tick, then choose the medicine to give`}
        {...register(`items.${idx}.include`)}
      />

      {included && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Medicine given" htmlFor={`${prefix}-medicine`} required error={e?.medicineId?.message}>
            <Controller
              control={control}
              name={`items.${idx}.medicineId`}
              render={({ field }) => (
                <MedicinePicker
                  id={`${prefix}-medicine`}
                  invalid={!!e?.medicineId}
                  extraOptions={prescribed}
                  selectedLabel={detail?.name ?? (field.value === item.medicineId ? item.medicine : undefined)}
                  {...field}
                  onChange={(next) => {
                    field.onChange(next);
                    setValue(`items.${idx}.batchId`, "");
                  }}
                />
              )}
            />
          </Field>

          <Substitutes
            medicineId={item.medicineId ?? null}
            currentId={line?.medicineId ?? ""}
            onChoose={(id) => {
              setValue(`items.${idx}.medicineId`, id);
              setValue(`items.${idx}.batchId`, "");
            }}
          />

          <Field label="Batch" htmlFor={`${prefix}-batch`} required error={e?.batchId?.message} hint="First to expire is listed first">
            <Select id={`${prefix}-batch`} invalid={!!e?.batchId} className="font-mono" {...register(`items.${idx}.batchId`)} value={line?.batchId ?? ""}>
              <option value="">{!line?.medicineId ? "Choose a medicine first" : batches.length === 0 && detail ? "No batch in stock" : batches.length === 0 ? "Finding batches…" : "Choose a batch"}</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} · exp {formatDate(b.expiryDate, "UTC")} · {b.quantity} left
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Quantity" htmlFor={`${prefix}-qty`} required error={e?.quantity?.message}>
            <Input id={`${prefix}-qty`} inputMode="numeric" invalid={!!e?.quantity} className="font-mono" {...register(`items.${idx}.quantity`)} />
          </Field>

          <div className="flex flex-col gap-1">
            <span className="text-label font-medium text-ink">Price</span>
            {detail ? (
              <p className="font-mono text-body">
                {formatMoney(detail.priceMinor)} + {detail.taxPercent}% GST
                {price && <span className="block font-semibold">Line total {formatMoney(price.totalMinor)}</span>}
              </p>
            ) : (
              <p className="text-ink-muted">Choose a medicine</p>
            )}
          </div>

          {batch && Number.isInteger(qty) && qty > batch.quantity && (
            <p className="text-label font-medium text-warning sm:col-span-2">
              Not enough stock: only {batch.quantity} left in batch {batch.batchNumber}.
            </p>
          )}

          {matches.length > 0 && (
            <p className="text-label font-semibold text-critical sm:col-span-2">
              Allergy: {detail?.name} matches {matches.join(", ")}.
            </p>
          )}

          {line && isSubstitution(line) && (
            <Field
              label="Reason for a different medicine"
              htmlFor={`${prefix}-reason`}
              required
              error={e?.substitutionReason?.message}
              hint={`Prescribed: ${item.medicine}`}
              className="sm:col-span-2"
            >
              <Input id={`${prefix}-reason`} invalid={!!e?.substitutionReason} {...register(`items.${idx}.substitutionReason`)} />
            </Field>
          )}
        </div>
      )}
    </li>
  );
}

// Other medicines in date stock with the prescribed one's generic name and strength.
function Substitutes({ medicineId, currentId, onChoose }: { medicineId: string | null; currentId: string; onChoose: (id: string) => void }) {
  const canDispense = usePermission("pharmacy.dispense");
  const substitutes = useSubstitutes(canDispense ? medicineId : null);
  const options = (substitutes.data ?? []).filter((m) => m.id !== currentId);
  if (!medicineId || options.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 sm:col-span-2" aria-label="Generic substitutes">
      <span className="text-label font-medium text-ink">Same generic and strength in stock</span>
      <ul className="flex flex-wrap gap-2">
        {options.map((m) => (
          <li key={m.id}>
            <Button variant="secondary" size="sm" type="button" onClick={() => onChoose(m.id)}>
              Give {m.name} ({m.availableStock} in stock, {formatMoney(m.priceMinor)})
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
