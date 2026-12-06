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
import { formatPhone } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { useCreateReferralSource, useReferralReport, useReferralSources } from "../hooks/use-crm";
import { referralSourceSchema, referralSourceToBody, type ReferralSourceFormInput, type ReferralSourceFormValues } from "../schemas/crm-schemas";
import { KIND_LABELS, REFERRAL_KINDS, type CrmReferralReport, type CrmReferralSource } from "../types";

function NewSourceDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateReferralSource();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ReferralSourceFormInput, unknown, ReferralSourceFormValues>({
    resolver: zodResolver(referralSourceSchema),
    defaultValues: { name: "", kind: "", phone: "", organisation: "" },
  });
  const submit = handleSubmit((v) =>
    create.mutate(referralSourceToBody(v), {
      onSuccess: () => (toast("Referral source added"), onClose()),
      onError: (e) => setFormError(applyApiErrors(e, setError, ["name", "kind", "phone"])),
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add referral source"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="source-form" disabled={create.isPending}>
            Add source
          </Button>
        </>
      }
    >
      <form id="source-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="warning" title="Not added">{formError}</Alert>}
        <Field label="Name" htmlFor="src-name" required error={errors.name?.message}>
          <Input id="src-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Kind" htmlFor="src-kind" required error={errors.kind?.message}>
          <Select id="src-kind" invalid={!!errors.kind} {...register("kind")}>
            <option value="">Choose</option>
            {REFERRAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor="src-phone" error={errors.phone?.message}>
            <Input id="src-phone" inputMode="tel" className="font-mono" invalid={!!errors.phone} {...register("phone")} />
          </Field>
          <Field label="Clinic or organisation" htmlFor="src-org">
            <Input id="src-org" {...register("organisation")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

function ReferralReport({ report }: { report: CrmReferralReport | undefined }) {
  type Row = CrmReferralReport["rows"][number];
  const columns: Column<Row>[] = [
    { key: "source", header: "Source", cell: (r) => r.source.name },
    ...(report?.months ?? []).map((m, i) => ({ key: m, header: monthLabel(m), numeric: true, cell: (r: Row) => r.counts[i] })),
    { key: "total", header: "Total", numeric: true, cell: (r) => <span className="font-semibold">{r.total}</span> },
  ];
  return <DataTable caption="Referrals per month" columns={columns} rows={report?.rows} rowKey={(r) => r.source.id} loading={!report} emptyMessage="No referred enquiry in these months." />;
}

export function ReferralSourcesPage() {
  const canManage = usePermission("crm.manage");
  const list = useListState();
  const sources = useReferralSources(list.query);
  const report = useReferralReport();
  const [creating, setCreating] = useState(false);

  const columns: Column<CrmReferralSource>[] = [
    { key: "name", header: "Name", cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: "kind", header: "Kind", cell: (s) => KIND_LABELS[s.kind] },
    { key: "org", header: "Organisation", cell: (s) => s.organisation ?? "Not given" },
    { key: "phone", header: "Phone", cell: (s) => <span className="font-mono">{formatPhone(s.phone)}</span> },
    { key: "active", header: "Status", cell: (s) => <StatusPill tone={s.isActive ? "success" : "neutral"}>{s.isActive ? "Active" : "Retired"}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Referral sources"
        description="Referring doctors and agents, and how many enquiries each sent per month."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Add source
            </Button>
          )
        }
      />
      <div className="flex flex-col gap-6">
        <ReferralReport report={report.data} />
        <DataTable
          caption="Referral sources"
          columns={columns}
          rows={sources.data?.data}
          rowKey={(s) => s.id}
          loading={sources.isPending}
          busy={sources.isPlaceholderData}
          error={sources.error?.message}
          emptyMessage="No referral source yet."
          toolbar={<SearchInput label="Find a source" placeholder="Name or organisation" value={list.search} onChange={list.setSearch} />}
          pagination={sources.data && { ...sources.data.meta, onPageChange: list.setPage }}
        />
      </div>
      {creating && <NewSourceDialog onClose={() => setCreating(false)} />}
    </>
  );
}
