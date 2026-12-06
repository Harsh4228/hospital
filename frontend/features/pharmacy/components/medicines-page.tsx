"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { SkeletonList } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatMoney, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateMedicine, useMedicine, useMedicines, useUpdateMedicine } from "../hooks/use-pharmacy";
import { medicineFormToBody, medicineSchema, type MedicineFormInput, type MedicineValues } from "../schemas/pharmacy-schemas";
import type { PharmacyMedicineDetail, PharmacyMedicineSummary } from "../types";

const FIELDS = ["code", "name", "genericName", "category", "form", "strength", "unit", "priceMinor", "taxPercent", "reorderLevel", "schedule"] as const;

function MedicineForm({ medicine, onClose }: { medicine: PharmacyMedicineDetail | null; onClose: () => void }) {
  const create = useCreateMedicine();
  const update = useUpdateMedicine();
  const saving = create.isPending || update.isPending;
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MedicineFormInput, unknown, MedicineValues>({
    resolver: zodResolver(medicineSchema),
    defaultValues: {
      code: medicine?.code ?? "",
      name: medicine?.name ?? "",
      genericName: medicine?.genericName ?? "",
      category: medicine?.category ?? "",
      form: medicine?.form ?? "",
      strength: medicine?.strength ?? "",
      unit: medicine?.unit ?? "strip",
      price: medicine ? minorToInput(medicine.priceMinor) : "",
      taxPercent: String(medicine?.taxPercent ?? 5),
      reorderLevel: String(medicine?.reorderLevel ?? 0),
      schedule: medicine?.schedule ?? "",
    },
  });

  // The API names the price priceMinor; the form calls it price.
  const setApiError: UseFormSetError<MedicineFormInput & { priceMinor?: string }> = (name, error, options) =>
    setError(name === "priceMinor" ? "price" : name, error, options);

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const body = medicineFormToBody(values);
    const done = {
      onSuccess: () => {
        toast(medicine ? "Medicine saved" : "Medicine added");
        onClose();
      },
      onError: (error: unknown) => setFormError(applyApiErrors(error, setApiError, FIELDS)),
    };
    if (medicine) {
      // The code is fixed once added; everything else can change.
      const { name, genericName, category, form, strength, unit, priceMinor, taxPercent, reorderLevel, schedule } = body;
      update.mutate({ id: medicine.id, body: { name, genericName, category, form, strength, unit, priceMinor, taxPercent, reorderLevel, schedule, version: medicine.version } }, done);
    } else {
      create.mutate(body, done);
    }
  });

  return (
    <form id="medicine-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {formError && (
        <div className="sm:col-span-2">
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        </div>
      )}
      <Field label="Name" htmlFor="med-name" required error={errors.name?.message} className="sm:col-span-2">
        <Input id="med-name" invalid={!!errors.name} {...register("name")} />
      </Field>
      <Field label="Code" htmlFor="med-code" required error={errors.code?.message} hint={medicine ? "The code cannot change." : undefined}>
        <Input id="med-code" className="font-mono uppercase" disabled={Boolean(medicine)} invalid={!!errors.code} {...register("code")} />
      </Field>
      <Field label="Generic name" htmlFor="med-generic" error={errors.genericName?.message} hint="Used for the allergy check.">
        <Input id="med-generic" invalid={!!errors.genericName} {...register("genericName")} />
      </Field>
      <Field label="Form" htmlFor="med-form" required error={errors.form?.message}>
        <Input id="med-form" placeholder="Tablet" invalid={!!errors.form} {...register("form")} />
      </Field>
      <Field label="Strength" htmlFor="med-strength" error={errors.strength?.message}>
        <Input id="med-strength" placeholder="500 mg" invalid={!!errors.strength} {...register("strength")} />
      </Field>
      <Field label="Category" htmlFor="med-category" error={errors.category?.message}>
        <Input id="med-category" placeholder="Analgesic" invalid={!!errors.category} {...register("category")} />
      </Field>
      <Field label="Sold by" htmlFor="med-unit" required error={errors.unit?.message}>
        <Input id="med-unit" invalid={!!errors.unit} {...register("unit")} />
      </Field>
      <Field label="Price (₹)" htmlFor="med-price" required hint="Per unit, before GST. New sales only." error={errors.price?.message}>
        <Input id="med-price" inputMode="decimal" className="font-mono" invalid={!!errors.price} {...register("price")} />
      </Field>
      <Field label="GST (%)" htmlFor="med-tax" required error={errors.taxPercent?.message}>
        <Input id="med-tax" inputMode="numeric" className="font-mono" invalid={!!errors.taxPercent} {...register("taxPercent")} />
      </Field>
      <Field label="Reorder at" htmlFor="med-reorder" required hint="Flagged as low stock at or below this." error={errors.reorderLevel?.message}>
        <Input id="med-reorder" inputMode="numeric" className="font-mono" invalid={!!errors.reorderLevel} {...register("reorderLevel")} />
      </Field>
      <Field label="Controlled drug schedule" htmlFor="med-schedule" hint="Scheduled medicines are written to the controlled-drug register." error={errors.schedule?.message}>
        <Select id="med-schedule" invalid={!!errors.schedule} {...register("schedule")}>
          <option value="">Not controlled</option>
          <option value="H">Schedule H</option>
          <option value="H1">Schedule H1</option>
          <option value="X">Schedule X</option>
          <option value="NDPS">NDPS</option>
        </Select>
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : medicine ? "Save changes" : "Add medicine"}
        </Button>
      </div>
    </form>
  );
}

// Editing needs the medicine's version, which only the detail carries.
function MedicineDialog({ medicineId, open, onClose }: { medicineId: string | null; open: boolean; onClose: () => void }) {
  const detail = useMedicine(medicineId ?? undefined);
  const editing = Boolean(medicineId);
  return (
    <Dialog open={open} onClose={onClose} title={editing ? `Edit ${detail.data?.name ?? "medicine"}` : "Add medicine"} description={editing ? "A new price applies to new sales only." : undefined}>
      {!editing ? (
        <MedicineForm medicine={null} onClose={onClose} />
      ) : detail.isError ? (
        <Alert tone="critical" title="Medicine could not load">
          {detail.error.message}
        </Alert>
      ) : detail.data ? (
        // Keyed by version too: a fresher copy (someone else saved it) resets the form to it.
        <MedicineForm key={`${detail.data.id}:${detail.data.version}`} medicine={detail.data} onClose={onClose} />
      ) : (
        <SkeletonList rows={4} label="Loading the medicine" />
      )}
    </Dialog>
  );
}

export function MedicinesPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("pharmacy.medicines.manage");
  const list = useListState({ filters: { show: "active" } });
  const show = list.filters.show;
  const medicines = useMedicines({
    page: list.query.page,
    pageSize: list.query.pageSize,
    search: list.query.search,
    isActive: show === "active" ? true : show === "inactive" ? false : undefined,
    lowStock: show === "low" ? true : undefined,
  });
  // undefined: closed; null: adding; an id: editing.
  const [editing, setEditing] = useState<string | null | undefined>(undefined);

  const columns: Column<PharmacyMedicineSummary>[] = [
    {
      key: "name",
      header: "Medicine",
      cell: (m) => (
        <div>
          <div className="font-semibold">{m.name}</div>
          <div className="text-caption text-ink-muted">
            <span className="font-mono">{m.code}</span>
            {m.genericName && <> · {m.genericName}</>}
          </div>
        </div>
      ),
    },
    { key: "form", header: "Form", cell: (m) => [m.form, m.strength].filter(Boolean).join(" ") },
    {
      key: "price",
      header: "Price",
      numeric: true,
      cell: (m) => (
        <span className="font-mono whitespace-nowrap">
          {formatMoney(m.priceMinor, hospital.currency)} / {m.unit}
        </span>
      ),
    },
    { key: "gst", header: "GST", numeric: true, cell: (m) => `${m.taxPercent}%` },
    { key: "stock", header: "In stock", numeric: true, cell: (m) => m.quantityOnHand },
    {
      key: "status",
      header: "Status",
      cell: (m) =>
        !m.isActive ? (
          <StatusPill tone="neutral">Inactive</StatusPill>
        ) : m.quantityOnHand <= m.reorderLevel ? (
          <StatusPill tone="warning">Low stock</StatusPill>
        ) : (
          <StatusPill tone="success">In stock</StatusPill>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Medicines"
        description="The medicine list: what pharmacy sells, its price and GST"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add medicine
            </Button>
          )
        }
      />
      <DataTable
        caption="Medicines"
        columns={columns}
        rows={medicines.data?.data}
        rowKey={(m) => m.id}
        loading={medicines.isPending}
        busy={medicines.isPlaceholderData}
        error={medicines.error?.message}
        pagination={medicines.data && { ...medicines.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || show !== "active" ? "No medicine matches." : "No medicines yet. Add the medicines pharmacy sells."}
        actions={
          canManage
            ? (m) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(m.id)}>
                    Edit
                  </Button>
                </div>
              )
            : undefined
        }
        toolbar={
          <>
            <SearchInput label="Search medicines" placeholder="Name, generic name or code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Which medicines" className="max-w-48" value={show} onChange={(e) => list.setFilter("show", e.target.value)}>
              <option value="active">Active</option>
              <option value="low">Low stock</option>
              <option value="inactive">Inactive</option>
              <option value="">All medicines</option>
            </Select>
          </>
        }
      />
      <MedicineDialog medicineId={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </>
  );
}
