"use client";

import { Field, Textarea } from "@/shared/components/field";

// Editable fields of a draft, so the clinician can correct it before accepting.
export function DraftFields<K extends string>({
  idPrefix,
  fields,
  values,
  onChange,
}: {
  idPrefix: string;
  fields: { key: K; label: string }[];
  values: Record<K, string>;
  onChange: (key: K, value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {fields.map((f) => (
        <Field key={f.key} label={f.label} htmlFor={`${idPrefix}-${f.key}`}>
          <Textarea id={`${idPrefix}-${f.key}`} rows={3} value={values[f.key]} onChange={(e) => onChange(f.key, e.target.value)} />
        </Field>
      ))}
    </div>
  );
}
