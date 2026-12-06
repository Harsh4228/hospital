"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatMoney, minorToInput } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useDietTypes, useSaveDietType } from "../hooks/use-diet";
import { dietTypeSchema, dietTypeToBody, type DietTypeFormInput, type DietTypeFormValues } from "../schemas/diet-schemas";
import type { DietType } from "../types";

export function DietTypeDialog({ existing, onClose }: { existing: DietType | null; onClose: () => void }) {
  const save = useSaveDietType(existing);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DietTypeFormInput, unknown, DietTypeFormValues>({
    resolver: zodResolver(dietTypeSchema),
    defaultValues: {
      name: existing?.name ?? "",
      description: existing?.description ?? "",
      dailyCharge: existing?.dailyChargeMinor != null ? minorToInput(existing.dailyChargeMinor) : "",
      isActive: existing?.isActive ?? true,
    },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(dietTypeToBody(values, existing?.serviceId ?? null), {
      onSuccess: (t) => {
        toast(`Diet type ${t.name} saved`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["name", "description"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : "Add diet type"}
      description="A changed charge applies to new bills only."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="diet-type-form" disabled={save.isPending}>
            Save diet type
          </Button>
        </>
      }
    >
      <form id="diet-type-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Diet type not saved">
            {formError}
          </Alert>
        )}
        <Field label="Name" htmlFor="diet-type-name" required error={errors.name?.message}>
          <Input id="diet-type-name" autoComplete="off" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Description (optional)" htmlFor="diet-type-description" error={errors.description?.message}>
          <Input id="diet-type-description" {...register("description")} />
        </Field>
        <Field label="Daily charge in rupees (optional)" htmlFor="diet-type-charge" hint="Leave blank if the diet is not charged" error={errors.dailyCharge?.message}>
          <Input id="diet-type-charge" inputMode="decimal" className="font-mono" invalid={!!errors.dailyCharge} {...register("dailyCharge")} />
        </Field>
        {existing && <Checkbox id="diet-type-active" label="In use" description="Diets not in use cannot be ordered" {...register("isActive")} />}
      </form>
    </Dialog>
  );
}

export function DietTypesPage() {
  const canManage = usePermission("diet.masters.manage");
  const list = useListState({ filters: {} });
  const types = useDietTypes({ ...list.query, includeInactive: "true" });
  const [editing, setEditing] = useState<DietType | "new" | null>(null);

  const columns: Column<DietType>[] = [
    {
      key: "name",
      header: "Diet",
      sortKey: "name",
      cell: (t) => (
        <span className="flex flex-col">
          <span className="font-medium">{t.name}</span>
          {t.description && <span className="text-caption text-ink-muted">{t.description}</span>}
        </span>
      ),
    },
    { key: "charge", header: "Daily charge", numeric: true, cell: (t) => <span className="font-mono">{t.dailyChargeMinor != null ? formatMoney(t.dailyChargeMinor) : "Not charged"}</span> },
    { key: "status", header: "Status", cell: (t) => (t.isActive ? <StatusPill tone="success">In use</StatusPill> : <StatusPill tone="neutral">Not in use</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Diet types"
        description="Diets that doctors and nurses can order for admitted patients."
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus size={18} aria-hidden /> Add diet type
            </Button>
          )
        }
      />
      <DataTable
        caption="Diet types"
        columns={columns}
        rows={types.data?.data}
        rowKey={(t) => t.id}
        loading={types.isPending}
        busy={types.isPlaceholderData}
        error={types.error?.message}
        emptyMessage="No diet types yet. Add normal, diabetic, renal, liquid, soft and NBM."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={<SearchInput label="Find a diet" placeholder="Diet name" value={list.search} onChange={list.setSearch} />}
        actions={(t) =>
          canManage ? (
            <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>
              <Pencil size={16} aria-hidden /> Edit
            </Button>
          ) : null
        }
        pagination={types.data && { ...types.data.meta, onPageChange: list.setPage }}
      />
      {editing && <DietTypeDialog existing={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
