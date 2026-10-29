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
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { formatPhone } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useSaveSupplier, useSuppliers } from "../hooks/use-inventory";
import { supplierSchema, type SupplierBody, type SupplierFormInput } from "../schemas/inventory-schemas";
import type { Supplier } from "../types";

const FIELDS = ["name", "contactPerson", "phone", "email", "gstin", "address", "city", "state", "postalCode", "paymentTermsDays", "leadTimeDays", "notes"];

function SupplierDialog({ supplier, open, onClose }: { supplier: Supplier | null; open: boolean; onClose: () => void }) {
  const save = useSaveSupplier();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SupplierFormInput, unknown, SupplierBody>({
    resolver: zodResolver(supplierSchema),
    values: {
      name: supplier?.name ?? "",
      contactPerson: supplier?.contactPerson ?? "",
      phone: supplier?.phone ?? "",
      email: supplier?.email ?? "",
      gstin: supplier?.gstin ?? "",
      address: supplier?.address ?? "",
      city: supplier?.city ?? "",
      state: supplier?.state ?? "",
      postalCode: supplier?.postalCode ?? "",
      paymentTermsDays: supplier?.paymentTermsDays?.toString() ?? "",
      leadTimeDays: supplier?.leadTimeDays?.toString() ?? "",
      notes: supplier?.notes ?? "",
    },
  });

  const onSubmit = handleSubmit((body) => {
    setFormError(null);
    save.mutate(
      { id: supplier?.id, body, version: supplier?.version },
      {
        onSuccess: () => {
          onClose();
          toast(supplier ? "Supplier saved" : "Supplier added");
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, FIELDS)),
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={supplier ? `Edit ${supplier.name}` : "Add supplier"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="supplier-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : supplier ? "Save changes" : "Add supplier"}
          </Button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {formError && (
          <div className="sm:col-span-2">
            <Alert tone="critical" title="Not saved">
              {formError}
            </Alert>
          </div>
        )}
        <Field label="Name" htmlFor="sup-name" required error={errors.name?.message} className="sm:col-span-2">
          <Input id="sup-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Contact person" htmlFor="sup-contact" error={errors.contactPerson?.message}>
          <Input id="sup-contact" invalid={!!errors.contactPerson} {...register("contactPerson")} />
        </Field>
        <Field label="Phone" htmlFor="sup-phone" error={errors.phone?.message}>
          <Input id="sup-phone" inputMode="tel" className="max-w-48 font-mono" invalid={!!errors.phone} {...register("phone")} />
        </Field>
        <Field label="Email" htmlFor="sup-email" error={errors.email?.message}>
          <Input id="sup-email" type="email" invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="GSTIN" htmlFor="sup-gstin" hint="15 characters, if registered for GST." error={errors.gstin?.message}>
          <Input id="sup-gstin" className="max-w-56 font-mono uppercase" invalid={!!errors.gstin} {...register("gstin")} />
        </Field>
        <Field label="Address" htmlFor="sup-address" error={errors.address?.message} className="sm:col-span-2">
          <Input id="sup-address" invalid={!!errors.address} {...register("address")} />
        </Field>
        <Field label="City" htmlFor="sup-city" error={errors.city?.message}>
          <Input id="sup-city" invalid={!!errors.city} {...register("city")} />
        </Field>
        <Field label="State" htmlFor="sup-state" error={errors.state?.message}>
          <Input id="sup-state" invalid={!!errors.state} {...register("state")} />
        </Field>
        <Field label="PIN code" htmlFor="sup-pin" error={errors.postalCode?.message}>
          <Input id="sup-pin" inputMode="numeric" className="max-w-32 font-mono" invalid={!!errors.postalCode} {...register("postalCode")} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Pays in (days)" htmlFor="sup-terms" hint="Payment terms" error={errors.paymentTermsDays?.message}>
            <Input id="sup-terms" inputMode="numeric" className="font-mono" invalid={!!errors.paymentTermsDays} {...register("paymentTermsDays")} />
          </Field>
          <Field label="Delivers in (days)" htmlFor="sup-lead" hint="Lead time" error={errors.leadTimeDays?.message}>
            <Input id="sup-lead" inputMode="numeric" className="font-mono" invalid={!!errors.leadTimeDays} {...register("leadTimeDays")} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="sup-notes" hint="What they supply, ordering times, anything the store should know." error={errors.notes?.message} className="sm:col-span-2">
          <Input id="sup-notes" invalid={!!errors.notes} {...register("notes")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function SuppliersPage() {
  const canManage = usePermission("inventory.suppliers.manage");
  const list = useListState({ filters: { status: "true" } });
  const suppliers = useSuppliers({ ...list.query, isActive: list.filters.status === "" ? undefined : list.filters.status === "true" });
  const save = useSaveSupplier();
  const [editing, setEditing] = useState<Supplier | null | undefined>(undefined);

  const columns: Column<Supplier>[] = [
    {
      key: "name",
      header: "Supplier",
      sortKey: "name",
      cell: (s) => (
        <div>
          <div className="font-semibold">{s.name}</div>
          {s.contactPerson && <div className="text-caption text-ink-muted">{s.contactPerson}</div>}
        </div>
      ),
    },
    { key: "phone", header: "Phone", cell: (s) => <span className="font-mono">{s.phone ? formatPhone(s.phone) : "—"}</span> },
    { key: "city", header: "City", cell: (s) => (s.city ? [s.city, s.state].filter(Boolean).join(", ") : <span className="text-ink-muted">—</span>) },
    {
      key: "terms",
      header: "Terms",
      cell: (s) =>
        s.paymentTermsDays !== null || s.leadTimeDays !== null ? (
          <span className="text-label">
            {s.paymentTermsDays !== null && `Pay in ${s.paymentTermsDays} days`}
            {s.paymentTermsDays !== null && s.leadTimeDays !== null && " · "}
            {s.leadTimeDays !== null && `delivers in ${s.leadTimeDays}`}
          </span>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    { key: "gstin", header: "GSTIN", cell: (s) => (s.gstin ? <span className="font-mono">{s.gstin}</span> : <span className="text-ink-muted">—</span>) },
    { key: "status", header: "Status", cell: (s) => (s.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Inactive</StatusPill>) },
  ];

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who the store buys from"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add supplier
            </Button>
          )
        }
      />
      {save.isError && editing === undefined && (
        <Alert tone="critical" title="Not changed">
          {save.error.message}
        </Alert>
      )}
      <DataTable
        caption="Suppliers"
        columns={columns}
        rows={suppliers.data?.data}
        rowKey={(s) => s.id}
        loading={suppliers.isPending}
        busy={suppliers.isPlaceholderData}
        error={suppliers.error?.message}
        sort={list.sort}
        onSortChange={list.setSort}
        pagination={suppliers.data && { ...suppliers.data.meta, onPageChange: list.setPage }}
        emptyMessage={list.debouncedSearch ? "No supplier matches." : "No suppliers yet. Add the first one before recording goods received."}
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
            <SearchInput label="Search suppliers" placeholder="Name, contact, phone, GSTIN or city" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Filter by status" className="max-w-40" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
              <option value="">All</option>
            </Select>
          </>
        }
      />
      {canManage && <SupplierDialog supplier={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />}
    </>
  );
}
