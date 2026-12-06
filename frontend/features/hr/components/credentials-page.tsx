"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { apiUrl } from "@/shared/lib/api-client";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCreateCredential, useCredentials } from "../hooks/use-hr";
import { credentialSchema, credentialToBody, type CredentialFormInput, type CredentialFormValues } from "../schemas/hr-schemas";
import { CREDENTIAL_LABELS, CREDENTIAL_TONES, type HrCredential } from "../types";
import { StaffPicker } from "./staff-picker";

function AddCredentialDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateCredential();
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CredentialFormInput, unknown, CredentialFormValues>({
    resolver: zodResolver(credentialSchema),
    defaultValues: { staffId: "", kind: "", number: "", authority: "", issuedOn: "", expiresOn: "" },
  });
  const submit = handleSubmit((values) =>
    create.mutate(
      { body: credentialToBody(values), file },
      {
        onSuccess: () => {
          toast("Credential recorded");
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["staffId", "kind", "number", "authority", "issuedOn", "expiresOn"])),
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Record credential"
      description="A licence or registration, with its expiry. It is listed 60 days before it expires."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cred-form" disabled={create.isPending}>
            Record credential
          </Button>
        </>
      }
    >
      <form id="cred-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Credential not recorded">
            {formError}
          </Alert>
        )}
        <Field label="Staff member" htmlFor="cred-staff" required error={errors.staffId?.message}>
          <Controller control={control} name="staffId" render={({ field }) => <StaffPicker id="cred-staff" value={field.value} invalid={!!errors.staffId} onChange={(id) => field.onChange(id)} />} />
        </Field>
        <Field label="What it is" htmlFor="cred-kind" required hint="For example Medical council registration" error={errors.kind?.message}>
          <Input id="cred-kind" invalid={!!errors.kind} {...register("kind")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Number" htmlFor="cred-number" required error={errors.number?.message}>
            <Input id="cred-number" className="font-mono" invalid={!!errors.number} {...register("number")} />
          </Field>
          <Field label="Issued by" htmlFor="cred-authority" required error={errors.authority?.message}>
            <Input id="cred-authority" invalid={!!errors.authority} {...register("authority")} />
          </Field>
          <Field label="Issued on" htmlFor="cred-issued" error={errors.issuedOn?.message}>
            <DatePicker id="cred-issued" className="font-mono" {...register("issuedOn")} />
          </Field>
          <Field label="Expires on" htmlFor="cred-expires" error={errors.expiresOn?.message}>
            <DatePicker id="cred-expires" className="font-mono" invalid={!!errors.expiresOn} {...register("expiresOn")} />
          </Field>
        </div>
        <Field label="Scanned document (optional)" htmlFor="cred-file" hint="PDF, JPEG or PNG">
          <Input id="cred-file" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
      </form>
    </Dialog>
  );
}

export function CredentialsPage() {
  const canManage = usePermission("hr.attendance.manage");
  const list = useListState({ filters: { expiring: "true" } });
  const creds = useCredentials({ ...list.query, expiring: list.filters.expiring === "true" ? "true" : undefined });
  const [adding, setAdding] = useState(false);
  const columns: Column<HrCredential>[] = [
    { key: "staff", header: "Staff", cell: (c) => <span className="font-medium">{c.staff.name ?? "—"}</span> },
    { key: "kind", header: "Credential", sortKey: "kind", cell: (c) => c.kind },
    { key: "number", header: "Number", cell: (c) => <span className="font-mono">{c.number}</span> },
    { key: "authority", header: "Issued by", cell: (c) => c.authority },
    { key: "expires", header: "Expires", sortKey: "expiresOn", cell: (c) => <span className="font-mono">{formatDay(c.expiresOn)}</span> },
    { key: "status", header: "Status", cell: (c) => <StatusPill tone={CREDENTIAL_TONES[c.status]}>{CREDENTIAL_LABELS[c.status]}</StatusPill> },
    {
      key: "doc",
      header: "Document",
      cell: (c) =>
        c.document ? (
          <a className="text-primary underline" href={apiUrl(`/hr/credentials/${c.id}/document`)} target="_blank" rel="noreferrer">
            Open
          </a>
        ) : (
          "—"
        ),
    },
  ];
  return (
    <>
      <PageHeader
        title="Credentials"
        description="Licences and registrations of staff. Expired and expiring within 60 days are shown first."
        actions={
          canManage && (
            <Button onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> Record credential
            </Button>
          )
        }
      />
      <DataTable
        caption="Credentials"
        columns={columns}
        rows={creds.data?.data}
        rowKey={(c) => c.id}
        loading={creds.isPending}
        busy={creds.isPlaceholderData}
        error={creds.error?.message}
        emptyMessage="Nothing expires in the next 60 days."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a credential" placeholder="Kind or number" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="cred-filter">
              <Select id="cred-filter" value={list.filters.expiring} onChange={(e) => list.setFilter("expiring", e.target.value)}>
                <option value="true">Expiring in 60 days</option>
                <option value="">All</option>
              </Select>
            </Field>
          </div>
        }
        pagination={creds.data && { ...creds.data.meta, onPageChange: list.setPage }}
      />
      {adding && <AddCredentialDialog onClose={() => setAdding(false)} />}
    </>
  );
}
