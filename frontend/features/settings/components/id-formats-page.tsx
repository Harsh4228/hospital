"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useIdFormats, useUpdateIdFormat } from "../hooks/use-settings";
import { idFormatSchema, type IdFormatFormInput, type IdFormatValues } from "../schemas/settings-schemas";
import { ID_RESET_RULE_LABELS, ID_RESET_RULES, type IdFormat, type IdResetRule } from "../types";

// GST invoice numbers: at most 16 characters.
const INVOICE_MAX = 16;

// The same format the API uses: 2026 for a calendar year, 26-27 for the financial year 2026-27.
function yearLabel(rule: IdResetRule, now = new Date()) {
  const year = now.getFullYear();
  if (rule !== "FINANCIAL_YEAR") return String(year);
  const start = now.getMonth() >= 3 ? year : year - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

function preview(values: IdFormatFormInput) {
  const digits = Math.min(Math.max(Number(values.padding) || 0, 1), 10);
  const number = String(Math.max(Number(values.nextValue) || 1, 1)).padStart(digits, "0");
  const prefix = (values.prefix || "?").toUpperCase();
  return values.includeYear ? `${prefix}-${yearLabel(values.resetRule)}-${number}` : `${prefix}-${number}`;
}

function IdFormatDialog({ format, onClose }: { format: IdFormat; onClose: () => void }) {
  const update = useUpdateIdFormat();
  const [formError, setFormError] = useState<string | null>(null);
  const isMrn = format.key === "patient_mrn";
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<IdFormatFormInput, unknown, IdFormatValues>({
    resolver: zodResolver(idFormatSchema),
    defaultValues: {
      prefix: format.prefix,
      includeYear: format.includeYear,
      resetRule: format.resetRule,
      padding: String(format.padding),
      nextValue: String(format.nextValue),
    },
  });
  const watched = useWatch({ control }) as IdFormatFormInput;
  const sample = preview(watched);
  const tooLong = format.invoice && sample.length > INVOICE_MAX;
  const repeats = watched.resetRule !== "NEVER" && !watched.includeYear;

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // Send only what changed: locked fields stay out, and nextValue does not trip the
    // "no going back" rule after someone else issued more IDs meanwhile.
    const body: Partial<IdFormatValues> = {};
    if (values.prefix !== format.prefix) body.prefix = values.prefix;
    if (values.padding !== format.padding) body.padding = values.padding;
    if (values.includeYear !== format.includeYear) body.includeYear = values.includeYear;
    if (values.resetRule !== format.resetRule) body.resetRule = values.resetRule;
    if (values.nextValue !== format.nextValue) body.nextValue = values.nextValue;
    update.mutate(
      { key: format.key, body, version: format.version },
      { onSuccess: () => { onClose(); toast("ID format saved"); }, onError: (error) => setFormError(applyApiErrors(error, setError, ["prefix", "padding", "nextValue", "resetRule"])) },
    );
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${format.label} format`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="id-format-form" disabled={update.isPending || tooLong || repeats}>
            {update.isPending ? "Saving…" : "Save format"}
          </Button>
        </>
      }
    >
      <form id="id-format-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <div className="rounded-sm bg-surface-sunken px-4 py-3">
          <div className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">Next ID will look like</div>
          <div className="font-mono text-vital">{sample}</div>
          {format.invoice && (
            <div className={`mt-1 text-caption ${tooLong ? "font-medium text-warning" : "text-ink-muted"}`}>
              GST invoice: {sample.length} of {INVOICE_MAX} characters{tooLong ? ". Use a shorter prefix or fewer digits." : ""}
            </div>
          )}
        </div>
        {format.locked && (
          <Alert tone="info" title="Prefix, digits and year are locked">
            {format.label} IDs have already been issued, so new ones must look the same. You can still change the next number and when numbering restarts.
          </Alert>
        )}
        <Field label="Prefix" htmlFor="fmt-prefix" required error={errors.prefix?.message}>
          <Input id="fmt-prefix" className="max-w-32 font-mono uppercase" disabled={format.locked} invalid={!!errors.prefix} {...register("prefix")} />
        </Field>
        <Field label="Digits" htmlFor="fmt-padding" required hint="Numbers are padded with zeros to this length." error={errors.padding?.message}>
          <Input id="fmt-padding" type="number" min={3} max={10} className="max-w-24 font-mono" disabled={format.locked} invalid={!!errors.padding} {...register("padding")} />
        </Field>
        <Field
          label="Next number"
          htmlFor="fmt-next"
          required
          hint={`Can only go up from ${format.nextValue}, so issued IDs never repeat. Raise it to continue from an old system.`}
          error={errors.nextValue?.message}
        >
          <Input id="fmt-next" type="number" min={format.nextValue} className="max-w-40 font-mono" invalid={!!errors.nextValue} {...register("nextValue")} />
        </Field>
        <Checkbox id="fmt-year" label="Include the year" disabled={format.locked} {...register("includeYear")} />
        <Field
          label="Numbering restarts"
          htmlFor="fmt-reset"
          hint={isMrn ? "A patient keeps one MRN for life, so MRNs never restart." : "Bills and receipts usually restart each financial year."}
          error={errors.resetRule?.message ?? (repeats ? "Include the year, or the same ID would be issued twice." : undefined)}
        >
          <Select id="fmt-reset" className="max-w-80" disabled={isMrn} invalid={repeats} {...register("resetRule")}>
            {ID_RESET_RULES.map((rule) => (
              <option key={rule} value={rule}>
                {ID_RESET_RULE_LABELS[rule]}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

export function IdFormatsPage() {
  const canManage = usePermission("settings.masters.manage");
  const formats = useIdFormats();
  const [editing, setEditing] = useState<IdFormat | null>(null);

  const columns: Column<IdFormat>[] = [
    { key: "label", header: "Record", sortKey: "label", sortValue: (f) => f.label, cell: (f) => <span className="font-semibold">{f.label}</span> },
    { key: "next", header: "Next ID", cell: (f) => <span className="font-mono">{f.nextId}</span> },
    {
      key: "rules",
      header: "Numbering",
      cell: (f) => <StatusPill tone={f.resetRule === "NEVER" ? "neutral" : "info"}>{ID_RESET_RULE_LABELS[f.resetRule]}</StatusPill>,
    },
    { key: "state", header: "Format", cell: (f) => (f.locked ? <span className="text-ink-muted">Locked, in use</span> : "Not used yet") },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "text-right",
            cell: (f: IdFormat) => (
              <Button variant="ghost" size="sm" onClick={() => setEditing(f)}>
                Edit
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="ID formats" description="How MRNs, bill numbers and other IDs are numbered" />
      {formats.isError && <Alert tone="critical" title="ID formats could not load">{formats.error.message}</Alert>}
      <DataTable caption="ID formats" columns={columns} rows={formats.data} rowKey={(f) => f.key} loading={formats.isPending} />
      {editing && <IdFormatDialog format={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
