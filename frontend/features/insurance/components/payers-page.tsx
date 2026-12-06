"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { usePayers, useSavePayer } from "../hooks/use-insurance";
import { payerSchema, payerToBody, type PayerFormInput, type PayerFormValues } from "../schemas/insurance-schemas";
import { PAYER_KIND_LABELS, PAYER_KINDS, type InsurancePayer, type PayerKind } from "../types";

export function PayerDialog({ payer, onClose }: { payer: InsurancePayer | null; onClose: () => void }) {
  const save = useSavePayer();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PayerFormInput, unknown, PayerFormValues>({
    resolver: zodResolver(payerSchema),
    defaultValues: {
      kind: payer?.kind ?? "INSURER",
      name: payer?.name ?? "",
      code: payer?.code ?? "",
      contactName: payer?.contactName ?? "",
      phone: payer?.phone ?? "",
      email: payer?.email ?? "",
      isActive: payer?.isActive ?? true,
    },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { payer, body: payerToBody(values), isActive: values.isActive },
      {
        onSuccess: (p) => {
          toast(`${p.name} saved`);
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["kind", "name", "code", "contactName", "phone", "email"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={payer ? `Edit ${payer.name}` : "Add payer"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="payer-form" disabled={save.isPending}>
            Save payer
          </Button>
        </>
      }
    >
      <form id="payer-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind" htmlFor="payer-kind" required>
            <Select id="payer-kind" {...register("kind")}>
              {PAYER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PAYER_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Code" htmlFor="payer-code" required error={errors.code?.message}>
            <Input id="payer-code" className="font-mono" invalid={!!errors.code} {...register("code")} />
          </Field>
        </div>
        <Field label="Name" htmlFor="payer-name" required error={errors.name?.message}>
          <Input id="payer-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Contact person (optional)" htmlFor="payer-contact">
            <Input id="payer-contact" {...register("contactName")} />
          </Field>
          <Field label="Phone (optional)" htmlFor="payer-phone">
            <Input id="payer-phone" {...register("phone")} />
          </Field>
        </div>
        <Field label="Email (optional)" htmlFor="payer-email" error={errors.email?.message}>
          <Input id="payer-email" type="email" invalid={!!errors.email} {...register("email")} />
        </Field>
        {payer && <Checkbox id="payer-active" label="Active" {...register("isActive")} />}
      </form>
    </Dialog>
  );
}

export function PayersPage() {
  const canManage = usePermission("insurance.masters.manage");
  const list = useListState({ filters: { kind: "" } });
  const payers = usePayers({ ...list.query, kind: (list.filters.kind || undefined) as PayerKind | undefined });
  const [editing, setEditing] = useState<InsurancePayer | null | "new">(null);

  const columns: Column<InsurancePayer>[] = [
    { key: "name", header: "Name", sortKey: "name", cell: (p) => p.name },
    { key: "code", header: "Code", sortKey: "code", cell: (p) => <span className="font-mono">{p.code}</span> },
    { key: "kind", header: "Kind", cell: (p) => PAYER_KIND_LABELS[p.kind] },
    { key: "contact", header: "Contact", cell: (p) => [p.contactName, p.phone, p.email].filter(Boolean).join(", ") || "—" },
    { key: "active", header: "Status", cell: (p) => <StatusPill tone={p.isActive ? "success" : "neutral"}>{p.isActive ? "Active" : "Inactive"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Insurers and TPAs"
        description="Insurers, third-party administrators, corporate and scheme payers."
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus size={18} aria-hidden /> Add payer
            </Button>
          )
        }
      />
      <DataTable
        caption="Payers"
        columns={columns}
        rows={payers.data?.data}
        rowKey={(p) => p.id}
        loading={payers.isPending}
        busy={payers.isPlaceholderData}
        error={payers.error?.message}
        emptyMessage="No payers yet."
        sort={list.sort}
        onSortChange={list.setSort}
        actions={
          canManage
            ? (p) => (
                <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                  Edit
                </Button>
              )
            : undefined
        }
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a payer" placeholder="Name or code" value={list.search} onChange={list.setSearch} />
            <Field label="Kind" htmlFor="payer-filter-kind">
              <Select id="payer-filter-kind" value={list.filters.kind} onChange={(e) => list.setFilter("kind", e.target.value)}>
                <option value="">All kinds</option>
                {PAYER_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {PAYER_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={payers.data && { ...payers.data.meta, onPageChange: list.setPage }}
      />
      {editing && <PayerDialog payer={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
