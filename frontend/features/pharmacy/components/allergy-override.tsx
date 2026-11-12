"use client";

import type { UseFormRegisterReturn } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Field, Input } from "@/shared/components/field";
import type { AllergyWarning } from "../types";

// The drug-allergy stop on a dispense or sale: names each medicine and the allergy it matches,
// and asks why it is given anyway. Shown as soon as a chosen medicine matches the patient's
// allergies, and again when the API answers ALLERGY_WARNING.
export function AllergyOverride({
  warnings,
  confirmedByApi,
  reason,
  error,
}: {
  warnings: AllergyWarning[];
  confirmedByApi: boolean;
  reason: UseFormRegisterReturn;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-critical p-3">
      <Alert tone="critical" title={confirmedByApi ? "Not given: the patient is allergic" : "Allergy warning"}>
        <ul className="list-disc pl-5">
          {warnings.map((w) => (
            <li key={w.medicineId}>
              <span className="font-semibold">{w.medicine}</span> matches the recorded allergy to{" "}
              <span className="font-semibold">{w.allergens.join(", ")}</span>.
            </li>
          ))}
        </ul>
        <p className="mt-1">Check with the doctor before giving it. To go ahead, give the reason.</p>
      </Alert>
      <Field label="Reason to dispense anyway" htmlFor="allergy-override" required error={error}>
        <Input id="allergy-override" invalid={!!error} placeholder="e.g. Doctor confirmed, tolerated before" {...reason} />
      </Field>
    </div>
  );
}

// Merges the warnings found on screen with those the API gave, one per medicine.
export function mergeWarnings(local: AllergyWarning[], fromApi: AllergyWarning[] | null) {
  const byId = new Map<string, AllergyWarning>();
  for (const w of [...local, ...(fromApi ?? [])]) {
    const known = byId.get(w.medicineId);
    byId.set(w.medicineId, known ? { ...known, allergens: [...new Set([...known.allergens, ...w.allergens])] } : w);
  }
  return [...byId.values()];
}
