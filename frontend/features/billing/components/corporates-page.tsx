"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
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
import { formatMoney, formatPhone, minorToInput } from "@/shared/lib/format";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useCorporates, useSaveCorporate } from "../hooks/use-billing";
import { corporateSchema, corporateToBody, type CorporateFormInput, type CorporateFormValues } from "../schemas/tariff-schemas";
import type { Corporate } from "../types";

function toForm(c: Corporate | null): CorporateFormInput {
  return {
    code: c?.code ?? "",
    name: c?.name ?? "",
    contactName: c?.contactName ?? "",
    phone: c?.phone ?? "",
    email: c?.email ?? "",
    gstin: c?.gstin ?? "",
    address: c?.address ?? "",
    creditDays: String(c?.creditDays ?? 30),
    creditLimit: c?.creditLimitMinor != null ? minorToInput(c.creditLimitMinor) : "",
  };
}

function CorporateDialog({ corporate, open, onClose }: { corporate: Corporate | null; open: boolean; onClose: () => void }) {
  const save = useSaveCorporate();
  const [active, setActive] = useState(corporate?.isActive ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CorporateFormInput, unknown, CorporateFormValues>({ resolver: zodResolver(corporateSchema), defaultValues: toForm(corporate) });
  const editing = corporate !== null;
  const submit = handleSubmit((values) => {
    setFormError(null);
    const body = corporateToBody(values, active);
    save.mutate(editing ? { ...body, id: corporate.id, version: corporate.version } : body, {
      onSuccess: (c) => {
        toast(editing ? `Saved ${c.name}` : `Added ${c.name}`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["code", "name", "email", "gstin", "creditDays", "creditLimit"])),
    });
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${corporate.name}` : "Add corporate client"}
      description="A company that pays for its employees' treatment and settles on credit."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="corporate-form" disabled={save.isPending}>
            {editing ? "Save changes" : "Add client"}
          </Button>
        </>
      }
    >
      <form id="corporate-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="critical" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Code" htmlFor="corp-code" required error={errors.code?.message}>
            <Input id="corp-code" className="font-mono uppercase" disabled={editing} invalid={!!errors.code} {...register("code")} />
          </Field>
          <Field label="Company name" htmlFor="corp-name" required error={errors.name?.message} hint="As patients write it at registration">
            <Input id="corp-name" invalid={!!errors.name} {...register("name")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Contact person" htmlFor="corp-contact">
            <Input id="corp-contact" {...register("contactName")} />
          </Field>
          <Field label="Phone" htmlFor="corp-phone">
            <Input id="corp-phone" inputMode="tel" {...register("phone")} />
          </Field>
          <Field label="Email" htmlFor="corp-email" error={errors.email?.message}>
            <Input id="corp-email" type="email" invalid={!!errors.email} {...register("email")} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="GSTIN" htmlFor="corp-gstin" error={errors.gstin?.message}>
            <Input id="corp-gstin" className="font-mono uppercase" invalid={!!errors.gstin} {...register("gstin")} />
          </Field>
          <Field label="Credit days" htmlFor="corp-days" error={errors.creditDays?.message} hint="Days to pay an invoice">
            <Input id="corp-days" inputMode="numeric" className="font-mono" invalid={!!errors.creditDays} {...register("creditDays")} />
          </Field>
          <Field label="Credit limit (₹, optional)" htmlFor="corp-limit" error={errors.creditLimit?.message}>
            <Input id="corp-limit" inputMode="decimal" className="font-mono" invalid={!!errors.creditLimit} {...register("creditLimit")} />
          </Field>
        </div>
        <Field label="Billing address" htmlFor="corp-address">
          <Input id="corp-address" {...register("address")} />
        </Field>
        {editing && <Checkbox id="corp-active" label="In use" description="Switched off, the company can no longer be chosen on new tariffs." checked={active} onChange={(e) => setActive(e.target.checked)} />}
      </form>
    </Dialog>
  );
}

// Companies that pay for their staff. Their tariffs and outstanding amounts hang off this list.
export function CorporatesPage() {
  const canManage = usePermission("billing.corporates.manage");
  const list = useListState();
  const corporates = useCorporates({ ...list.query, search: list.debouncedSearch || undefined });
  // undefined: dialog closed; null: adding; a client: editing.
  const [editing, setEditing] = useState<Corporate | null | undefined>(undefined);

  const columns: Column<Corporate>[] = [
    {
      key: "name",
      header: "Company",
      cell: (c) => (
        <span className="flex flex-col">
          <span className="font-medium">{c.name}</span>
          <span className="font-mono text-caption text-ink-muted">
            {c.code}
            {c.gstin ? ` · ${c.gstin}` : ""}
          </span>
        </span>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      cell: (c) =>
        c.contactName || c.phone ? (
          <span className="flex flex-col">
            <span>{c.contactName}</span>
            {c.phone && <span className="font-mono text-caption text-ink-muted">{formatPhone(c.phone)}</span>}
          </span>
        ) : (
          <span className="text-ink-muted">Not given</span>
        ),
    },
    { key: "terms", header: "Credit", cell: (c) => <span className="font-mono">{c.creditDays} days</span> },
    { key: "limit", header: "Limit", numeric: true, cell: (c) => (c.creditLimitMinor != null ? <span className="font-mono">{formatMoney(c.creditLimitMinor)}</span> : <span className="text-ink-muted">None</span>) },
    { key: "status", header: "Status", cell: (c) => <StatusPill tone={c.isActive ? "success" : "neutral"}>{c.isActive ? "In use" : "Switched off"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Corporate clients"
        description="Companies that pay for their employees' treatment, and their credit terms"
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden /> Add client
            </Button>
          )
        }
      />
      <DataTable
        caption="Corporate clients"
        columns={columns}
        rows={corporates.data?.data}
        rowKey={(c) => c.id}
        loading={corporates.isPending}
        busy={corporates.isPlaceholderData}
        error={corporates.error?.message}
        emptyMessage={list.debouncedSearch ? "No company matches." : "No corporate clients yet."}
        toolbar={<SearchInput label="Search companies" placeholder="Name or code" value={list.search} onChange={list.setSearch} />}
        actions={
          canManage
            ? (c) => (
                <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                  Edit
                </Button>
              )
            : undefined
        }
        pagination={corporates.data && { ...corporates.data.meta, onPageChange: list.setPage }}
      />
      {editing !== undefined && <CorporateDialog key={editing?.id ?? "new"} corporate={editing} open onClose={() => setEditing(undefined)} />}
    </>
  );
}
