"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatRate } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useSaveTax, useTaxes } from "../hooks/use-settings";
import { taxSchema, type TaxFormInput, type TaxValues } from "../schemas/settings-schemas";
import type { Tax } from "../types";

function TaxDialog({ tax, open, onClose }: { tax: Tax | null; open: boolean; onClose: () => void }) {
  const save = useSaveTax();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TaxFormInput, unknown, TaxValues>({
    resolver: zodResolver(taxSchema),
    values: { name: tax?.name ?? "", rate: tax ? String(tax.rateBasisPoints / 100) : "" },
  });

  const onSubmit = handleSubmit(({ name, rate }) => {
    setFormError(null);
    save.mutate(
      { id: tax?.id, body: { name, rateBasisPoints: rate }, version: tax?.version },
      {
        onSuccess: () => {
          onClose();
          toast(tax ? "Tax saved" : "Tax added");
        },
        onError: (error) => {
          const message = applyApiErrors(error, setError, ["name"]);
          setFormError(message);
        },
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tax ? `Edit ${tax.name}` : "Add tax"}
      description={tax ? "Changing a rate affects new bills only; issued bills keep the rate they were made with." : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="tax-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : tax ? "Save changes" : "Add tax"}
          </Button>
        </>
      }
    >
      <form id="tax-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="critical" title="Not saved">{formError}</Alert>}
        <Field label="Name" htmlFor="tax-name" required hint="As printed on bills, for example GST 18%." error={errors.name?.message}>
          <Input id="tax-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Rate (%)" htmlFor="tax-rate" required error={errors.rate?.message}>
          <Input id="tax-rate" inputMode="decimal" className="max-w-32 font-mono" invalid={!!errors.rate} {...register("rate")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function TaxesPage() {
  const canManage = usePermission("settings.masters.manage");
  const taxes = useTaxes();
  const save = useSaveTax();
  const [editing, setEditing] = useState<Tax | null | undefined>(undefined);

  const columns: Column<Tax>[] = [
    { key: "name", header: "Name", sortKey: "name", sortValue: (t) => t.name, cell: (t) => <span className="font-semibold">{t.name}</span> },
    { key: "rate", header: "Rate", numeric: true, sortKey: "rate", sortValue: (t) => t.rateBasisPoints, cell: (t) => formatRate(t.rateBasisPoints) },
    { key: "status", header: "Status", cell: (t) => (t.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "whitespace-nowrap text-right",
            cell: (t: Tax) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(t)}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: t.id, body: { isActive: !t.isActive }, version: t.version })}>
                  {t.isActive ? "Deactivate" : "Reactivate"}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Taxes"
        description="Rates that services and bills can use"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add tax
            </Button>
          )
        }
      />
      {taxes.isError && <Alert tone="critical" title="Taxes could not load">{taxes.error.message}</Alert>}
      <DataTable caption="Taxes" columns={columns} rows={taxes.data} rowKey={(t) => t.id} loading={taxes.isPending} emptyMessage="No taxes yet. Add the rates your hospital charges." />
      <TaxDialog tax={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </>
  );
}
