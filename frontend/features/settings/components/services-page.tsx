"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Combobox } from "@/shared/components/combobox";
import { Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatMoney, formatRate, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useActiveDepartments, useSaveService, useServices, useTaxes } from "../hooks/use-settings";
import { serviceSchema, type ServiceFormInput, type ServiceValues } from "../schemas/settings-schemas";
import { SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS, type Service, type ServiceCategory } from "../types";

function ServiceDialog({ service, open, onClose }: { service: Service | null; open: boolean; onClose: () => void }) {
  const save = useSaveService();
  const departments = useActiveDepartments();
  const taxes = useTaxes();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ServiceFormInput, unknown, ServiceValues>({
    resolver: zodResolver(serviceSchema),
    values: {
      code: service?.code ?? "",
      name: service?.name ?? "",
      category: service?.category ?? ("" as ServiceCategory),
      departmentId: service?.departmentId ?? "",
      taxId: service?.taxId ?? "",
      hsnSac: service?.hsnSac ?? "",
      price: service ? minorToInput(service.priceMinor) : "",
    },
  });

  const onSubmit = handleSubmit(({ price, ...rest }) => {
    setFormError(null);
    save.mutate(
      { id: service?.id, body: { ...rest, priceMinor: price }, version: service?.version },
      {
        onSuccess: () => {
          onClose();
          toast(service ? "Service saved" : "Service added");
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "category", "departmentId", "taxId", "hsnSac"])),
      },
    );
  });

  // Keep a deactivated tax or department visible on a service that still uses it.
  const activeTaxes = taxes.data?.filter((t) => t.isActive || t.id === service?.taxId) ?? [];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={service ? `Edit ${service.name}` : "Add service"}
      description={service ? "A new price applies to new bills only." : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="service-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : service ? "Save changes" : "Add service"}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">{formError}</Alert>
          </div>
        )}
        <Field label="Name" htmlFor="svc-name" required error={errors.name?.message} className="sm:col-span-2">
          <Input id="svc-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Code" htmlFor="svc-code" required error={errors.code?.message}>
          <Input id="svc-code" className="font-mono uppercase" invalid={!!errors.code} {...register("code")} />
        </Field>
        <Field label="Category" htmlFor="svc-category" required error={errors.category?.message}>
          <Select id="svc-category" invalid={!!errors.category} {...register("category")}>
            <option value="">Choose a category</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {SERVICE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Price (₹)" htmlFor="svc-price" required hint="Before tax." error={errors.price?.message}>
          <Input id="svc-price" inputMode="decimal" className="max-w-40 font-mono" invalid={!!errors.price} {...register("price")} />
        </Field>
        <Field label="Tax" htmlFor="svc-tax" error={errors.taxId?.message}>
          <Select id="svc-tax" invalid={!!errors.taxId} {...register("taxId")}>
            <option value="">No tax</option>
            {activeTaxes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({formatRate(t.rateBasisPoints)})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="HSN/SAC code (optional)" htmlFor="svc-hsn" hint="Printed on GST bills." error={errors.hsnSac?.message}>
          <Input id="svc-hsn" inputMode="numeric" className="max-w-40 font-mono" invalid={!!errors.hsnSac} {...register("hsnSac")} />
        </Field>
        <Field label="Department (optional)" htmlFor="svc-dept" error={errors.departmentId?.message} className="sm:col-span-2">
          <Controller
            control={control}
            name="departmentId"
            render={({ field }) => (
              <Combobox
                id="svc-dept"
                invalid={!!errors.departmentId}
                loading={departments.isPending}
                placeholder="Type a department"
                emptyMessage="No department matches."
                options={[
                  { value: "", label: "No department" },
                  ...(departments.data?.data ?? []).map((d) => ({ value: d.id, label: d.name, caption: d.code })),
                  ...(service?.department && !departments.data?.data.some((d) => d.id === service.department!.id)
                    ? [{ value: service.department.id, label: `${service.department.name} (inactive)` }]
                    : []),
                ]}
                {...field}
                value={field.value ?? ""}
              />
            )}
          />
        </Field>
      </form>
    </Dialog>
  );
}

export function ServicesPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("settings.masters.manage");
  const list = useListState({ filters: { category: "" } });
  const services = useServices({ ...list.query, category: (list.filters.category as ServiceCategory) || undefined });
  const save = useSaveService();
  const [editing, setEditing] = useState<Service | null | undefined>(undefined);

  const columns: Column<Service>[] = [
    {
      key: "name",
      header: "Service",
      sortKey: "name",
      cell: (s) => (
        <div>
          <div className="font-semibold">{s.name}</div>
          <div className="font-mono text-caption text-ink-muted">{s.code}</div>
        </div>
      ),
    },
    { key: "category", header: "Category", cell: (s) => SERVICE_CATEGORY_LABELS[s.category] },
    { key: "department", header: "Department", cell: (s) => s.department?.name ?? <span className="text-ink-muted">—</span> },
    { key: "price", header: "Price", numeric: true, sortKey: "price", cell: (s) => formatMoney(s.priceMinor, hospital.currency) },
    { key: "tax", header: "Tax", cell: (s) => (s.tax ? formatRate(s.tax.rateBasisPoints) : <span className="text-ink-muted">None</span>) },
    { key: "status", header: "Status", cell: (s) => (s.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Services and prices"
        description="Everything the hospital bills for"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add service
            </Button>
          )
        }
      />
      <DataTable
        caption="Services"
        columns={columns}
        rows={services.data?.data}
        rowKey={(s) => s.id}
        loading={services.isPending}
        busy={services.isPlaceholderData}
        error={services.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={services.data && { ...services.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch || list.filters.category ? "No services match these filters." : "No services yet. Add consultations, procedures and other charges."}
        actions={
          canManage
            ? (s) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: s.id, body: { isActive: !s.isActive }, version: s.version })}>
                    {s.isActive ? "Deactivate" : "Reactivate"}
                  </Button>
                </div>
              )
            : undefined
        }
        toolbar={
          <>
            <SearchInput label="Search services" placeholder="Search by name or code" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by category" className="max-w-48" value={list.filters.category} onChange={(e) => list.setFilter("category", e.target.value)}>
              <option value="">All categories</option>
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {SERVICE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <ServiceDialog service={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </>
  );
}
