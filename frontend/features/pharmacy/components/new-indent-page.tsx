"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/skeleton";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { usePermission } from "@/shared/hooks/use-permission";
import { toast } from "@/shared/lib/toast";
import { formErrorOf } from "../api/pharmacy-api";
import { useCreateIndent, useIndentAdmission } from "../hooks/use-pharmacy";
import { allergyMatches, indentFormSchema, indentFormToBody, type IndentFormInput, type IndentFormValues } from "../schemas/pharmacy-schemas";
import type { PharmacyIndentAdmission } from "../types";
import { IndentPatient } from "./indent-patient";
import { IndentMedicinePicker } from "./pickers";

type Picked = { id: string; name: string; genericName?: string | null; unit: string; quantityOnHand: number };

const EMPTY_LINE = { medicineId: "", quantity: "", note: "" };

// The ward asks the pharmacy for an admitted patient's medicines. Started from the admission
// (?admissionId=...), so the patient, ward and bed are known.
export function NewIndentPage({ admissionId }: { admissionId?: string }) {
  const canOpenIpd = usePermission("ipd.read");
  const admission = useIndentAdmission(admissionId ?? "");
  const showLoading = useMinimumLoading(admission.isPending && Boolean(admissionId));

  if (!admissionId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Order medicines" />
        <Alert tone="info" title="Start from the patient's admission">
          Open the admitted patient and choose Order medicines, so the pharmacy knows the ward and bed.{" "}
          {canOpenIpd && (
            <Link href="/ipd" className="font-medium text-primary underline">
              Go to inpatients
            </Link>
          )}
        </Alert>
      </div>
    );
  }
  if (showLoading || admission.isPending) return <PageSkeleton variant="patient" />;
  if (admission.isError) {
    return (
      <Alert tone="critical" title="Admission could not load">
        {admission.error.message}
      </Alert>
    );
  }
  const a = admission.data;
  return (
    <div className="flex flex-col gap-6">
      <IndentPatient patient={a} />
      <PageHeader title="Order medicines" description={`From ${a.wardName} for ${a.patientName}. The pharmacy dispenses them and adds the cost to the running bill.`} />
      {a.status !== "ADMITTED" ? (
        <Alert tone="warning" title="Patient discharged">
          Medicines are asked for from the ward only during the stay.
        </Alert>
      ) : (
        <IndentForm admission={a} />
      )}
    </div>
  );
}

function IndentForm({ admission }: { admission: PharmacyIndentAdmission }) {
  const router = useRouter();
  const createIndent = useCreateIndent();
  // What each chosen medicine is, for the stock hint and the allergy check.
  const [known, setKnown] = useState<Record<string, Picked>>({});
  const [formError, setFormError] = useState<{ title: string; message: string } | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<IndentFormInput, unknown, IndentFormValues>({
    resolver: zodResolver(indentFormSchema),
    defaultValues: { note: "", lines: [EMPTY_LINE] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = useWatch({ control, name: "lines" });

  const allergyLines = lines.flatMap((l) => {
    const m = known[l.medicineId];
    const matched = m ? allergyMatches(admission.allergies, m) : [];
    return m && matched.length > 0 ? [`${m.name} matches the recorded allergy to ${matched.join(", ")}`] : [];
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    createIndent.mutate(indentFormToBody(values, admission.admissionId), {
      onSuccess: (res) => {
        toast(`${res.indentNumber}: sent to the pharmacy`);
        router.push(`/pharmacy/indents/${res.id}`);
      },
      onError: (error) => {
        const lineFields = values.lines.flatMap((_l, i) => [`lines.${i}.medicineId`, `lines.${i}.quantity`, `lines.${i}.note`]);
        setFormError(formErrorOf(error, setError, ["note", "lines", ...lineFields]));
      },
    });
  });

  const listError = errors.lines?.message ?? errors.lines?.root?.message;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-6">
      {formError && (
        <Alert tone="critical" title={formError.title}>
          {formError.message}
        </Alert>
      )}

      <ul aria-label="Medicines asked for" className="flex flex-col gap-3">
        {fields.map((field, idx) => {
          const e = errors.lines?.[idx];
          const medicine = known[lines[idx]?.medicineId ?? ""];
          return (
            <li key={field.id} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-start">
              <Field label="Medicine" htmlFor={`indent-${idx}-medicine`} required error={e?.medicineId?.message} hint={medicine ? `${medicine.quantityOnHand} ${medicine.unit} in stock` : undefined}>
                <Controller
                  control={control}
                  name={`lines.${idx}.medicineId`}
                  render={({ field: f }) => (
                    <IndentMedicinePicker
                      id={`indent-${idx}-medicine`}
                      invalid={!!e?.medicineId}
                      {...f}
                      onPick={(picked) => setKnown((k) => ({ ...k, [picked.id]: picked }))}
                    />
                  )}
                />
              </Field>
              <Field label="Quantity" htmlFor={`indent-${idx}-qty`} required error={e?.quantity?.message} hint={medicine?.unit}>
                <Input id={`indent-${idx}-qty`} inputMode="numeric" className="font-mono" invalid={!!e?.quantity} {...register(`lines.${idx}.quantity`)} />
              </Field>
              <Field label="Note for the pharmacy" htmlFor={`indent-${idx}-note`} error={e?.note?.message}>
                <Input id={`indent-${idx}-note`} invalid={!!e?.note} {...register(`lines.${idx}.note`)} />
              </Field>
              <div className="sm:pt-7">
                <Button variant="ghost" size="sm" type="button" disabled={fields.length === 1} onClick={() => remove(idx)} aria-label={`Remove medicine ${idx + 1}`}>
                  <Trash2 size={16} aria-hidden /> Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {listError && <p className="text-label font-medium text-critical">{listError}</p>}
      <div>
        <Button variant="secondary" size="sm" type="button" onClick={() => append(EMPTY_LINE)}>
          <Plus size={16} aria-hidden /> Add medicine
        </Button>
      </div>

      {allergyLines.length > 0 && (
        <Alert tone="critical" title="Allergy warning">
          <ul className="list-disc pl-5">
            {allergyLines.map((line) => (
              <li key={line}>{line}.</li>
            ))}
          </ul>
          <p className="mt-1">Check with the doctor. The pharmacist will ask for the reason before giving it.</p>
        </Alert>
      )}

      <Field label="Note" htmlFor="indent-note" error={errors.note?.message}>
        <Input id="indent-note" invalid={!!errors.note} {...register("note")} />
      </Field>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-3">
        <Link href="/pharmacy/indents" className={buttonClass("secondary")}>
          Cancel
        </Link>
        <Button type="submit" disabled={createIndent.isPending}>
          {createIndent.isPending ? "Sending…" : "Send to pharmacy"}
        </Button>
      </div>
    </form>
  );
}
