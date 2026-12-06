"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCreateIndicator, useIndicators } from "../hooks/use-quality";
import { indicatorSchema, indicatorToBody, type IndicatorFormInput, type IndicatorFormValues } from "../schemas/quality-schemas";
import { TARGET_STATUS, type QualityIndicator } from "../types";
import { formatRate, targetWords } from "./indicator-format";

function NewIndicatorDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateIndicator();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<IndicatorFormInput, unknown, IndicatorFormValues>({
    resolver: zodResolver(indicatorSchema),
    defaultValues: { code: "", name: "", numeratorDefinition: "", denominatorDefinition: "", multiplier: "100", unit: "%", target: "", direction: "HIGHER_BETTER" },
  });
  const submit = handleSubmit((v) =>
    create.mutate(indicatorToBody(v), {
      onSuccess: (i) => {
        toast(`Indicator ${i.code} added`);
        onClose();
      },
      onError: (e) => setFormError(applyApiErrors(e, setError, ["code", "name", "numeratorDefinition", "denominatorDefinition", "multiplier", "unit", "target"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add quality indicator"
      description="Rate = numerator / denominator x multiplier, entered every month."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="indicator-form" disabled={create.isPending}>
            Add indicator
          </Button>
        </>
      }
    >
      <form id="indicator-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not added">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_3fr]">
          <Field label="Code" htmlFor="ind-code" required error={errors.code?.message}>
            <Input id="ind-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Name" htmlFor="ind-name" required error={errors.name?.message}>
            <Input id="ind-name" invalid={!!errors.name} {...register("name")} />
          </Field>
        </div>
        <Field label="Numerator" htmlFor="ind-num" required error={errors.numeratorDefinition?.message} hint="What is counted, e.g. hand hygiene opportunities complied with">
          <Input id="ind-num" invalid={!!errors.numeratorDefinition} {...register("numeratorDefinition")} />
        </Field>
        <Field label="Denominator" htmlFor="ind-den" required error={errors.denominatorDefinition?.message} hint="Out of what, e.g. opportunities observed">
          <Input id="ind-den" invalid={!!errors.denominatorDefinition} {...register("denominatorDefinition")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Multiplier" htmlFor="ind-mult" required error={errors.multiplier?.message} hint="100 for %">
            <Input id="ind-mult" inputMode="numeric" className="font-mono" invalid={!!errors.multiplier} {...register("multiplier")} />
          </Field>
          <Field label="Unit" htmlFor="ind-unit" required error={errors.unit?.message}>
            <Input id="ind-unit" invalid={!!errors.unit} {...register("unit")} />
          </Field>
          <Field label="Target" htmlFor="ind-target" required error={errors.target?.message}>
            <Input id="ind-target" inputMode="decimal" className="font-mono" invalid={!!errors.target} {...register("target")} />
          </Field>
          <Field label="Better when" htmlFor="ind-dir">
            <Select id="ind-dir" {...register("direction")}>
              <option value="HIGHER_BETTER">Higher</option>
              <option value="LOWER_BETTER">Lower</option>
            </Select>
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

export function IndicatorsPage() {
  const canManage = usePermission("quality.manage");
  const list = useListState();
  const indicators = useIndicators(list.query);
  const [creating, setCreating] = useState(false);

  const columns: Column<QualityIndicator>[] = [
    { key: "code", header: "Code", sortKey: "code", cell: (i) => <span className="font-mono">{i.code}</span> },
    { key: "name", header: "Indicator", sortKey: "name", cell: (i) => i.name },
    { key: "target", header: "Target", cell: (i) => targetWords(i) },
    { key: "month", header: "Latest month", cell: (i) => <span className="font-mono">{i.latest?.month ?? "—"}</span> },
    { key: "rate", header: "Rate", numeric: true, cell: (i) => (i.latest ? formatRate(i.latest.rate, i.unit) : "—") },
    {
      key: "status",
      header: "Status",
      cell: (i) => {
        const s = TARGET_STATUS[i.latest?.status ?? "NO_DATA"];
        return <StatusPill tone={s.tone}>{s.label}</StatusPill>;
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Quality indicators"
        description="NABH-style indicators with monthly values. Open one to enter a month and see its trend."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Add indicator
            </Button>
          )
        }
      />
      <DataTable
        caption="Quality indicators"
        columns={columns}
        rows={indicators.data?.data}
        rowKey={(i) => i.id}
        rowHref={(i) => `/quality/indicators/${i.id}`}
        loading={indicators.isPending}
        busy={indicators.isPlaceholderData}
        error={indicators.error?.message}
        emptyMessage="No indicators yet."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={<SearchInput label="Find an indicator" placeholder="Name or code" value={list.search} onChange={list.setSearch} />}
        pagination={indicators.data && { ...indicators.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewIndicatorDialog onClose={() => setCreating(false)} />}
    </>
  );
}
