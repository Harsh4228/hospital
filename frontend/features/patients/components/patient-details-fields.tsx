"use client";

import { useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { Field, Input, Select } from "@/shared/components/field";
import { GENDER_LABELS, ID_PROOF_LABELS } from "../labels";
import type { PatientDetailsForm } from "../schemas/patient-schemas";
import { GENDERS, ID_PROOF_TYPES } from "../types";

interface Props {
  register: UseFormRegister<PatientDetailsForm>;
  control: Control<PatientDetailsForm>;
  errors: FieldErrors<PatientDetailsForm>;
  // While editing, the stored ID number is not shown; leaving the field empty keeps it.
  existingIdProofLast4?: string | null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 border-b border-border pb-6 last:border-b-0 sm:grid-cols-2">
      <legend className="mb-2 text-section-title">{title}</legend>
      {children}
    </fieldset>
  );
}

// The patient's details, used both when registering and when editing.
export function PatientDetailsFields({ register, control, errors, existingIdProofLast4 }: Props) {
  const birthMode = useWatch({ control, name: "birthMode" });
  const idProofType = useWatch({ control, name: "idProofType" });
  const field = (name: keyof PatientDetailsForm) => ({ id: `pt-${name}`, invalid: !!errors[name], ...register(name) });

  return (
    <div className="flex flex-col gap-6">
      <Section title="Personal">
        <Field label="First name" htmlFor="pt-firstName" required error={errors.firstName?.message}>
          <Input autoComplete="off" autoFocus {...field("firstName")} />
        </Field>
        <Field label="Middle name (optional)" htmlFor="pt-middleName" error={errors.middleName?.message}>
          <Input autoComplete="off" {...field("middleName")} />
        </Field>
        <Field label="Last name (optional)" htmlFor="pt-lastName" error={errors.lastName?.message}>
          <Input autoComplete="off" {...field("lastName")} />
        </Field>
        <Field label="Gender" htmlFor="pt-gender" required error={errors.gender?.message}>
          <Select className="max-w-48" {...field("gender")}>
            <option value="">Choose</option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {GENDER_LABELS[g]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-label="Date of birth or age" className="flex gap-4 text-label">
            <label className="flex items-center gap-2">
              <input type="radio" value="dob" className="accent-primary" {...register("birthMode")} /> Date of birth
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" value="age" className="accent-primary" {...register("birthMode")} /> Age only
            </label>
          </div>
          {birthMode === "dob" ? (
            <Field label="Date of birth" htmlFor="pt-dateOfBirth" required error={errors.dateOfBirth?.message}>
              <Input type="date" className="max-w-48" {...field("dateOfBirth")} />
            </Field>
          ) : (
            <Field label="Age in years" htmlFor="pt-ageYears" required hint="The date of birth is estimated from the age." error={errors.ageYears?.message}>
              <Input inputMode="numeric" className="max-w-24 font-mono" {...field("ageYears")} />
            </Field>
          )}
        </div>
      </Section>

      <Section title="Contact">
        <Field label="Mobile number" htmlFor="pt-phone" required hint="Used to find the patient and to send reminders." error={errors.phone?.message}>
          <Input type="tel" autoComplete="off" className="max-w-56 font-mono" {...field("phone")} />
        </Field>
        <Field label="Other phone (optional)" htmlFor="pt-alternatePhone" error={errors.alternatePhone?.message}>
          <Input type="tel" autoComplete="off" className="max-w-56 font-mono" {...field("alternatePhone")} />
        </Field>
        <Field label="Email (optional)" htmlFor="pt-email" error={errors.email?.message} className="sm:col-span-2">
          <Input type="email" autoComplete="off" {...field("email")} />
        </Field>
        <Field label="Address (optional)" htmlFor="pt-addressLine1" error={errors.addressLine1?.message} className="sm:col-span-2">
          <Input autoComplete="off" {...field("addressLine1")} />
        </Field>
        <Field label="Address line 2 (optional)" htmlFor="pt-addressLine2" error={errors.addressLine2?.message} className="sm:col-span-2">
          <Input autoComplete="off" {...field("addressLine2")} />
        </Field>
        <Field label="City / town" htmlFor="pt-city" error={errors.city?.message}>
          <Input autoComplete="off" {...field("city")} />
        </Field>
        <Field label="State" htmlFor="pt-state" error={errors.state?.message}>
          <Input autoComplete="off" {...field("state")} />
        </Field>
        <Field label="PIN code" htmlFor="pt-postalCode" error={errors.postalCode?.message}>
          <Input inputMode="numeric" maxLength={6} className="max-w-32 font-mono" {...field("postalCode")} />
        </Field>
      </Section>

      <Section title="ID proof (optional)">
        <Field label="Type of ID" htmlFor="pt-idProofType" error={errors.idProofType?.message}>
          <Select className="max-w-56" {...field("idProofType")}>
            <option value="">None</option>
            {ID_PROOF_TYPES.map((t) => (
              <option key={t} value={t}>
                {ID_PROOF_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        {idProofType && (
          <Field
            label="ID number"
            htmlFor="pt-idProofNumber"
            hint={
              existingIdProofLast4
                ? `Stored number ends ${existingIdProofLast4}. Leave empty to keep it.`
                : idProofType === "AADHAAR"
                  ? "Checked, then only the last 4 digits are kept. Aadhaar is optional."
                  : "Stored encrypted. Only the last 4 characters are shown afterwards."
            }
            error={errors.idProofNumber?.message}
          >
            <Input autoComplete="off" className="max-w-72 font-mono uppercase" {...field("idProofNumber")} />
          </Field>
        )}
      </Section>

      <Section title="Emergency contact (optional)">
        <Field label="Name" htmlFor="pt-emergencyName" error={errors.emergencyName?.message}>
          <Input autoComplete="off" {...field("emergencyName")} />
        </Field>
        <Field label="Relation" htmlFor="pt-emergencyRelation" hint="For example Husband, Mother" error={errors.emergencyRelation?.message}>
          <Input autoComplete="off" className="max-w-56" {...field("emergencyRelation")} />
        </Field>
        <Field label="Phone" htmlFor="pt-emergencyPhone" error={errors.emergencyPhone?.message}>
          <Input type="tel" autoComplete="off" className="max-w-56 font-mono" {...field("emergencyPhone")} />
        </Field>
      </Section>
    </div>
  );
}
