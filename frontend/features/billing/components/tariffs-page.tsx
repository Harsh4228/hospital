"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Combobox } from "@/shared/components/combobox";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCorporates, useCreateTariff, useTariffs } from "../hooks/use-billing";
import { tariffSchema, type TariffFormInput, type TariffFormValues } from "../schemas/tariff-schemas";
import { PATIENT_CATEGORIES, PATIENT_CATEGORY_LABELS, PAYER_KINDS, PAYER_KIND_LABELS, type Tariff } from "../types";

export const shareLabel = (basisPoints: number) => `${(basisPoints / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;

function NewTariffDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateTariff();
  const corporates = useCorporates({ page: 1, pageSize: 100, active: "true" });
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<TariffFormInput, unknown, TariffFormValues>({
    resolver: zodResolver(tariffSchema),
    defaultValues: { code: "", name: "", payerKind: "SELF", categories: [], corporateId: "", payerShare: "0", note: "" },
  });
  const payerKind = useWatch({ control, name: "payerKind" });
  const close = () => {
    reset();
    setFormError(null);
    onClose();
  };
  const submit = handleSubmit((values) =>
    create.mutate(values.body, {
      onSuccess: (t) => {
        toast(`Tariff ${t.name} created. Add its rates next.`);
        close();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "corporateId"])),
    }),
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      title="New tariff"
      description="A rate list for one kind of patient. Services you do not price here are billed at the service master price."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="tariff-form" disabled={create.isPending}>
            Create tariff
          </Button>
        </>
      }
    >
      <form id="tariff-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not created">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Code" htmlFor="tariff-code" required error={errors.code?.message} hint="Short, e.g. CGHS-26">
            <Input id="tariff-code" className="font-mono uppercase" invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Name" htmlFor="tariff-name" required error={errors.name?.message}>
            <Input id="tariff-name" invalid={!!errors.name} {...register("name")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who pays" htmlFor="tariff-payer">
            <Select id="tariff-payer" {...register("payerKind")}>
              {PAYER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PAYER_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          {payerKind !== "SELF" && (
            <Field label="Payer covers" htmlFor="tariff-share" error={errors.payerShare?.message} hint="Percent of the bill; the patient pays the rest">
              <Input id="tariff-share" inputMode="decimal" className="font-mono" invalid={!!errors.payerShare} {...register("payerShare")} />
            </Field>
          )}
        </div>
        {payerKind === "CORPORATE" && (
          <Field label="Company" htmlFor="tariff-corporate" required error={errors.corporateId?.message}>
            <Controller
              control={control}
              name="corporateId"
              render={({ field }) => (
                <Combobox
                  id="tariff-corporate"
                  invalid={!!errors.corporateId}
                  loading={corporates.isPending}
                  placeholder="Type the company name or code"
                  emptyMessage={corporates.data?.data.length === 0 ? "No companies yet. Add the company under Corporate clients first." : "No company matches."}
                  options={(corporates.data?.data ?? []).map((c) => ({ value: c.id, label: c.name, caption: c.code }))}
                  {...field}
                />
              )}
            />
          </Field>
        )}
        <fieldset>
          <legend className="text-label font-medium">Used by default for</legend>
          <p className="mb-2 text-caption text-ink-muted">Patients registered in these categories are billed on this tariff unless staff choose another.</p>
          <Controller
            control={control}
            name="categories"
            render={({ field }) => (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PATIENT_CATEGORIES.map((c) => (
                  <Checkbox
                    key={c}
                    id={`tariff-cat-${c}`}
                    label={PATIENT_CATEGORY_LABELS[c]}
                    checked={field.value.includes(c)}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, c] : field.value.filter((v) => v !== c))}
                  />
                ))}
              </div>
            )}
          />
        </fieldset>
        <Field label="Note (optional)" htmlFor="tariff-note" hint="For example the government circular or contract it comes from">
          <Input id="tariff-note" {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

// Rate lists for cash, company, insurance and scheme patients. Each bill keeps the prices it was
// made with, so changing a tariff affects new bills only.
export function TariffsPage() {
  const canManage = usePermission("billing.tariffs.manage");
  const list = useListState();
  const tariffs = useTariffs({ ...list.query, search: list.debouncedSearch || undefined });
  const [creating, setCreating] = useState(false);

  const columns: Column<Tariff>[] = [
    {
      key: "name",
      header: "Tariff",
      cell: (t) => (
        <span className="flex flex-col">
          <Link href={`/billing/tariffs/${t.id}`} className="font-medium text-primary hover:underline">
            {t.name}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{t.code}</span>
        </span>
      ),
    },
    {
      key: "payer",
      header: "Who pays",
      cell: (t) => (
        <span className="flex flex-col">
          <span>{t.payerKind === "CORPORATE" && t.corporate?.name ? t.corporate.name : PAYER_KIND_LABELS[t.payerKind]}</span>
          {t.payerKind !== "SELF" && <span className="text-caption text-ink-muted">Covers {shareLabel(t.payerShareBasisPoints)}</span>}
        </span>
      ),
    },
    {
      key: "categories",
      header: "Default for",
      cell: (t) =>
        t.categories.length === 0 ? (
          <span className="text-ink-muted">Chosen by hand</span>
        ) : (
          <span className="flex flex-wrap gap-1">
            {t.categories.map((c) => (
              <StatusPill key={c} tone="neutral">
                {PATIENT_CATEGORY_LABELS[c]}
              </StatusPill>
            ))}
          </span>
        ),
    },
    { key: "rates", header: "Rates", numeric: true, cell: (t) => <span className="font-mono">{t.rateCount}</span> },
    { key: "status", header: "Status", cell: (t) => <StatusPill tone={t.isActive ? "success" : "neutral"}>{t.isActive ? "In use" : "Switched off"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Tariffs"
        description="Rate lists for cash, company, insurance and scheme patients. Changes affect new bills only."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> New tariff
            </Button>
          )
        }
      />
      <DataTable
        caption="Tariffs"
        columns={columns}
        rows={tariffs.data?.data}
        rowKey={(t) => t.id}
        rowHref={(t) => `/billing/tariffs/${t.id}`}
        loading={tariffs.isPending}
        busy={tariffs.isPlaceholderData}
        error={tariffs.error?.message}
        emptyMessage={list.debouncedSearch ? "No tariff matches." : "No tariffs yet. Every bill uses the service master price until you add one."}
        toolbar={<SearchInput label="Search tariffs" placeholder="Name or code" value={list.search} onChange={list.setSearch} />}
        pagination={tariffs.data && { ...tariffs.data.meta, onPageChange: list.setPage }}
      />
      {canManage && <NewTariffDialog open={creating} onClose={() => setCreating(false)} />}
    </>
  );
}
