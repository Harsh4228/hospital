"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm, useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useUpdateMedicalHistory } from "../hooks/use-patients";
import { ALLERGY_KIND_LABELS, BLOOD_GROUP_LABELS, SEVERITY_LABELS } from "../labels";
import { historyFormToBody, medicalHistorySchema, patientToHistoryForm, type MedicalHistoryForm } from "../schemas/patient-schemas";
import { ALLERGY_KINDS, ALLERGY_SEVERITIES, BLOOD_GROUPS, type Patient } from "../types";

function HistoryRows({
  name,
  label,
  addLabel,
  control,
  register,
  errors,
}: {
  name: "conditions" | "surgeries";
  label: string;
  addLabel: string;
  control: Control<MedicalHistoryForm>;
  register: UseFormRegister<MedicalHistoryForm>;
  errors: FieldErrors<MedicalHistoryForm>;
}) {
  const { fields, append, remove } = useFieldArray({ control, name });
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-section-title">{label}</legend>
      {fields.length === 0 && <p className="text-ink-muted">None recorded.</p>}
      {fields.map((f, i) => (
        <div key={f.id} className={`grid gap-2 rounded-sm border border-border p-3 ${name === "conditions" ? "sm:grid-cols-[1fr_120px_96px_auto]" : "sm:grid-cols-[1fr_96px_auto]"}`}>
          <Field label="Description" htmlFor={`${name}-${i}-d`} error={errors[name]?.[i]?.description?.message}>
            <Input id={`${name}-${i}-d`} invalid={!!errors[name]?.[i]?.description} {...register(`${name}.${i}.description`)} />
          </Field>
          {name === "conditions" && (
            <Field label="ICD-10 (optional)" htmlFor={`${name}-${i}-c`} error={errors[name]?.[i]?.icd10Code?.message}>
              <Input id={`${name}-${i}-c`} placeholder="E11.9" className="font-mono uppercase" invalid={!!errors[name]?.[i]?.icd10Code} {...register(`${name}.${i}.icd10Code`)} />
            </Field>
          )}
          <Field label="Year" htmlFor={`${name}-${i}-y`} error={errors[name]?.[i]?.year?.message}>
            <Input id={`${name}-${i}-y`} inputMode="numeric" maxLength={4} className="font-mono" invalid={!!errors[name]?.[i]?.year} {...register(`${name}.${i}.year`)} />
          </Field>
          <Button variant="ghost" size="sm" className="self-end" onClick={() => remove(i)} aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}>
            <Trash2 size={16} aria-hidden /> Remove
          </Button>
          <Field label="Notes (optional)" htmlFor={`${name}-${i}-n`} className={name === "conditions" ? "sm:col-span-4" : "sm:col-span-3"}>
            <Input id={`${name}-${i}-n`} {...register(`${name}.${i}.notes`)} />
          </Field>
        </div>
      ))}
      <div>
        <Button variant="secondary" size="sm" onClick={() => append({ description: "", icd10Code: "", year: "", notes: "" })}>
          <Plus size={16} aria-hidden /> {addLabel}
        </Button>
      </div>
    </fieldset>
  );
}

export function MedicalHistoryDialog({ patient, open, onClose }: { patient: Patient; open: boolean; onClose: () => void }) {
  const update = useUpdateMedicalHistory(patient.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<MedicalHistoryForm>({ resolver: zodResolver(medicalHistorySchema), values: patientToHistoryForm(patient) });
  const allergies = useFieldArray({ control, name: "allergies" });
  const noKnownAllergies = useWatch({ control, name: "noKnownAllergies" });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    update.mutate({ ...historyFormToBody(values), version: patient.version }, {
      onSuccess: () => {
        onClose();
        toast("Medical history saved");
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["bloodGroup", "noKnownAllergies"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Medical history"
      description={`${patient.fullName} · ${patient.mrn}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="history-form" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save medical history"}
          </Button>
        </>
      }
    >
      <form id="history-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}

        <Field label="Blood group" htmlFor="bloodGroup">
          <Select id="bloodGroup" className="max-w-40" {...register("bloodGroup")}>
            <option value="">Not known</option>
            {BLOOD_GROUPS.map((g) => (
              <option key={g} value={g}>
                {BLOOD_GROUP_LABELS[g]}
              </option>
            ))}
          </Select>
        </Field>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-section-title">Allergies</legend>
          <Checkbox
            id="noKnownAllergies"
            label="No known allergies"
            description="Tick only after asking the patient. Leaving the list empty without ticking shows “Allergies not recorded”."
            disabled={allergies.fields.length > 0}
            {...register("noKnownAllergies")}
          />
          {errors.noKnownAllergies && <p className="text-label font-medium text-critical">{errors.noKnownAllergies.message}</p>}
          {allergies.fields.map((f, i) => (
            <div key={f.id} className="grid gap-2 rounded-sm border border-critical/40 bg-critical-soft/40 p-3 sm:grid-cols-[120px_1fr_1fr_140px_auto]">
              <Field label="Type" htmlFor={`al-${i}-k`}>
                <Select id={`al-${i}-k`} {...register(`allergies.${i}.kind`)}>
                  {ALLERGY_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {ALLERGY_KIND_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Allergic to" htmlFor={`al-${i}-a`} error={errors.allergies?.[i]?.allergen?.message}>
                <Input id={`al-${i}-a`} invalid={!!errors.allergies?.[i]?.allergen} {...register(`allergies.${i}.allergen`)} />
              </Field>
              <Field label="Reaction (optional)" htmlFor={`al-${i}-r`}>
                <Input id={`al-${i}-r`} {...register(`allergies.${i}.reaction`)} />
              </Field>
              <Field label="Severity" htmlFor={`al-${i}-s`}>
                <Select id={`al-${i}-s`} {...register(`allergies.${i}.severity`)}>
                  {ALLERGY_SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button variant="ghost" size="sm" className="self-end" onClick={() => allergies.remove(i)} aria-label={`Remove allergy ${i + 1}`}>
                <Trash2 size={16} aria-hidden /> Remove
              </Button>
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={noKnownAllergies}
              onClick={() => {
                setValue("noKnownAllergies", false);
                allergies.append({ kind: "DRUG", allergen: "", reaction: "", severity: "MODERATE" });
              }}
            >
              <Plus size={16} aria-hidden /> Add allergy
            </Button>
          </div>
        </fieldset>

        <HistoryRows name="conditions" label="Chronic conditions" addLabel="Add condition" control={control} register={register} errors={errors} />
        <HistoryRows name="surgeries" label="Past surgeries" addLabel="Add surgery" control={control} register={register} errors={errors} />
      </form>
    </Dialog>
  );
}
