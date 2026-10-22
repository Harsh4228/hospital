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
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { useDebouncedValue } from "@/shared/hooks/use-debounced-value";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatMoney, formatRate, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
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
      price: service ? minorToInput(service.priceMinor) : "",
    },
  });

  const onSubmit = handleSubmit(({ price, ...rest }) => {
    setFormError(null);
    save.mutate(
      { id: service?.id, body: { ...rest, priceMinor: price }, version: service?.version },
      {
        onSuccess: onClose,
        onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "category", "departmentId", "taxId"])),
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
        <Field label="Department (optional)" htmlFor="svc-dept" error={errors.departmentId?.message} className="sm:col-span-2">
          <Select id="svc-dept" invalid={!!errors.departmentId} {...register("departmentId")}>
            <option value="">No department</option>
            {departments.data?.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            {service?.department && !departments.data?.data.some((d) => d.id === service.department!.id) && (
              <option value={service.department.id}>{service.department.name} (inactive)</option>
            )}
          </Select>
        </Field>
      </form>
    </Dialog>
  );
}

export function ServicesPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("settings.masters.manage");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ServiceCategory | "">("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);
  const services = useServices({ page, pageSize: 25, search: debouncedSearch || undefined, category: category || undefined });
  const save = useSaveService();
  const [editing, setEditing] = useState<Service | null | undefined>(undefined);

  const columns: Column<Service>[] = [
    {
      key: "name",
      header: "Service",
      cell: (s) => (
        <div>
          <div className="font-semibold">{s.name}</div>
          <div className="font-mono text-caption text-ink-muted">{s.code}</div>
        </div>
      ),
    },
    { key: "category", header: "Category", cell: (s) => SERVICE_CATEGORY_LABELS[s.category] },
    { key: "department", header: "Department", cell: (s) => s.department?.name ?? <span className="text-ink-muted">—</span> },
    { key: "price", header: "Price", numeric: true, cell: (s) => formatMoney(s.priceMinor, hospital.currency) },
    { key: "tax", header: "Tax", cell: (s) => (s.tax ? formatRate(s.tax.rateBasisPoints) : <span className="text-ink-muted">None</span>) },
    { key: "status", header: "Status", cell: (s) => (s.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "whitespace-nowrap text-right",
            cell: (s: Service) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: s.id, body: { isActive: !s.isActive }, version: s.version })}>
                  {s.isActive ? "Deactivate" : "Reactivate"}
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
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label="Search services"
          placeholder="Search by name or code"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Filter by category"
          className="max-w-48"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as ServiceCategory | "");
            setPage(1);
          }}
        >
          <option value="">All categories</option>
          {SERVICE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {SERVICE_CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
      </div>
      {services.isError && <Alert tone="critical" title="Services could not load">{services.error.message}</Alert>}
      <DataTable
        caption="Services"
        columns={columns}
        rows={services.data?.data}
        rowKey={(s) => s.id}
        loading={services.isPending}
        emptyMessage={debouncedSearch || category ? "No services match these filters." : "No services yet. Add consultations, procedures and other charges."}
      />
      {services.data && <Pagination {...services.data.meta} onPageChange={setPage} />}
      <ServiceDialog service={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
    </>
  );
}
