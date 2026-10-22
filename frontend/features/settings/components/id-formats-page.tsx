"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Checkbox, Field, Input } from "@/shared/components/field";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { useIdFormats, useUpdateIdFormat } from "../hooks/use-settings";
import { idFormatSchema, type IdFormatFormInput, type IdFormatValues } from "../schemas/settings-schemas";
import type { IdFormat } from "../types";

function preview(values: IdFormatFormInput) {
  const digits = Math.min(Math.max(Number(values.padding) || 0, 1), 10);
  const number = String(Math.max(Number(values.nextValue) || 1, 1)).padStart(digits, "0");
  const prefix = (values.prefix || "?").toUpperCase();
  return values.includeYear ? `${prefix}-${new Date().getFullYear()}-${number}` : `${prefix}-${number}`;
}

function IdFormatDialog({ format, onClose }: { format: IdFormat; onClose: () => void }) {
  const update = useUpdateIdFormat();
  const [formError, setFormError] = useState<string | null>(null);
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
      resetYearly: format.resetYearly,
      padding: String(format.padding),
      nextValue: String(format.nextValue),
    },
  });
  const watched = useWatch({ control }) as IdFormatFormInput;

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // Send nextValue only when it changed, so it does not trip the "no going back" rule after
    // someone else issued more IDs meanwhile.
    const { nextValue, ...rest } = values;
    const body = nextValue === format.nextValue ? rest : values;
    update.mutate(
      { key: format.key, body, version: format.version },
      { onSuccess: onClose, onError: (error) => setFormError(applyApiErrors(error, setError, ["prefix", "padding", "nextValue"])) },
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
          <Button type="submit" form="id-format-form" disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save format"}
          </Button>
        </>
      }
    >
      <form id="id-format-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <div className="rounded-sm bg-surface-sunken px-4 py-3">
          <div className="text-eyebrow font-semibold tracking-[0.06em] text-ink-muted uppercase">Next ID will look like</div>
          <div className="font-mono text-vital">{preview(watched)}</div>
        </div>
        <Field label="Prefix" htmlFor="fmt-prefix" required error={errors.prefix?.message}>
          <Input id="fmt-prefix" className="max-w-32 font-mono uppercase" invalid={!!errors.prefix} {...register("prefix")} />
        </Field>
        <Field label="Digits" htmlFor="fmt-padding" required hint="Numbers are padded with zeros to this length." error={errors.padding?.message}>
          <Input id="fmt-padding" type="number" min={3} max={10} className="max-w-24 font-mono" invalid={!!errors.padding} {...register("padding")} />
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
        <Checkbox id="fmt-year" label="Include the year" {...register("includeYear")} />
        <Checkbox id="fmt-reset" label="Restart numbering at 1 each year" description="Only makes sense with the year included." {...register("resetYearly")} />
      </form>
    </Dialog>
  );
}

export function IdFormatsPage() {
  const canManage = usePermission("settings.masters.manage");
  const formats = useIdFormats();
  const [editing, setEditing] = useState<IdFormat | null>(null);

  const columns: Column<IdFormat>[] = [
    { key: "label", header: "Record", cell: (f) => <span className="font-semibold">{f.label}</span> },
    { key: "next", header: "Next ID", cell: (f) => <span className="font-mono">{f.nextId}</span> },
    {
      key: "rules",
      header: "Numbering",
      cell: (f) => (f.resetYearly ? <StatusPill tone="info">Restarts yearly</StatusPill> : <StatusPill tone="neutral">Continuous</StatusPill>),
    },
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
