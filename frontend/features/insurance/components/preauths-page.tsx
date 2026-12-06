"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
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
import { formatDateTime, formatMoney } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAdmissionOptions, useCreatePreauth, usePolicies, usePreauths } from "../hooks/use-insurance";
import { preauthSchema, type PreauthFormInput, type PreauthFormValues } from "../schemas/insurance-schemas";
import { PREAUTH_STATUS, type InsurancePreauth, type PreauthStatus } from "../types";

function NewPreauthForm({ patient, onClose }: { patient: PickedPatient; onClose: () => void }) {
  const router = useRouter();
  const create = useCreatePreauth();
  const policies = usePolicies(patient.id);
  const admissions = useAdmissionOptions(patient.id);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PreauthFormInput, unknown, PreauthFormValues>({
    resolver: zodResolver(preauthSchema),
    defaultValues: { policyId: "", admissionId: "", diagnosis: "", plannedProcedure: "", requested: "" },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    create.mutate(
      { policyId: v.policyId, admissionId: v.admissionId, diagnosis: v.diagnosis, plannedProcedure: v.plannedProcedure, requestedMinor: v.requested },
      {
        onSuccess: (p) => {
          toast(`Pre-authorisation ${p.preauthNumber} drafted`);
          onClose();
          router.push(`/insurance/preauths/${p.id}`);
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["policyId", "admissionId", "diagnosis", "plannedProcedure"])),
      },
    );
  });
  const active = policies.data?.data.filter((p) => p.isActive) ?? [];
  return (
    <form id="preauth-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p>
        For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
      </p>
      {formError && (
        <Alert tone="warning" title="Not saved">
          {formError}
        </Alert>
      )}
      {policies.data && active.length === 0 && (
        <Alert tone="warning" title="No policy on file">
          Add the patient&apos;s policy under Patient policies first.
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Policy" htmlFor="pa-policy" required error={errors.policyId?.message}>
          <Select id="pa-policy" invalid={!!errors.policyId} {...register("policyId")}>
            <option value="">Choose</option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {`${p.insurer?.name ?? "Insurer"} ending ${p.policyNumberLast4}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Admission (optional)" htmlFor="pa-admission">
          <Select id="pa-admission" {...register("admissionId")}>
            <option value="">None yet (planned admission)</option>
            {admissions.data?.data.map((a) => (
              <option key={a.id} value={a.id}>
                {a.admissionNumber}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Diagnosis" htmlFor="pa-diagnosis" required error={errors.diagnosis?.message}>
        <Input id="pa-diagnosis" invalid={!!errors.diagnosis} {...register("diagnosis")} />
      </Field>
      <Field label="Planned procedure (optional)" htmlFor="pa-procedure">
        <Input id="pa-procedure" {...register("plannedProcedure")} />
      </Field>
      <Field label="Amount asked for (Rs)" htmlFor="pa-amount" required error={errors.requested?.message}>
        <Input id="pa-amount" inputMode="decimal" className="font-mono" invalid={!!errors.requested} {...register("requested")} />
      </Field>
    </form>
  );
}

export function NewPreauthDialog({ onClose }: { onClose: () => void }) {
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title="New pre-authorisation"
      description="Saved as a draft. Submit it to the payer from its page."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="preauth-form" disabled={!patient}>
            Save draft
          </Button>
        </>
      }
    >
      {patient ? <NewPreauthForm patient={patient} onClose={onClose} /> : <PatientPicker title="Which patient?" onPick={setPatient} />}
    </Dialog>
  );
}

const STATUSES = Object.keys(PREAUTH_STATUS) as PreauthStatus[];

export function PreauthsPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("insurance.manage");
  const list = useListState({ filters: { status: "" } });
  const preauths = usePreauths({ ...list.query, status: (list.filters.status || undefined) as PreauthStatus | undefined });
  const [creating, setCreating] = useState(false);

  const columns: Column<InsurancePreauth>[] = [
    { key: "number", header: "Pre-auth", sortKey: "preauthNumber", cell: (p) => <span className="font-mono">{p.preauthNumber}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (p) => (
        <span className="flex flex-col">
          <span>{p.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{p.patient.mrn}</span>
        </span>
      ),
    },
    { key: "payer", header: "Payer", cell: (p) => p.policy.tpa?.name ?? p.policy.insurer?.name ?? "—" },
    { key: "admission", header: "Admission", cell: (p) => <span className="font-mono">{p.admissionNumber ?? "—"}</span> },
    { key: "requested", header: "Asked for", sortKey: "requestedMinor", numeric: true, cell: (p) => formatMoney(p.requestedMinor) },
    { key: "approved", header: "Approved", numeric: true, cell: (p) => (p.approvedMinor === null ? "—" : formatMoney(p.approvedMinor)) },
    { key: "created", header: "Raised", sortKey: "createdAt", cell: (p) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(p.createdAt, hospital.timezone)}</span> },
    { key: "status", header: "Status", cell: (p) => <StatusPill tone={PREAUTH_STATUS[p.status].tone}>{PREAUTH_STATUS[p.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Pre-authorisations"
        description="Cashless approvals asked of insurers and TPAs for admissions."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> New pre-auth
            </Button>
          )
        }
      />
      <DataTable
        caption="Pre-authorisations"
        columns={columns}
        rows={preauths.data?.data}
        rowKey={(p) => p.id}
        rowHref={(p) => `/insurance/preauths/${p.id}`}
        loading={preauths.isPending}
        busy={preauths.isPlaceholderData}
        error={preauths.error?.message}
        emptyMessage="No pre-authorisation matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a pre-auth" placeholder="Number, admission or patient" value={list.search} onChange={list.setSearch} />
            <Field label="Status" htmlFor="pa-filter-status">
              <Select id="pa-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="">Any</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PREAUTH_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={preauths.data && { ...preauths.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewPreauthDialog onClose={() => setCreating(false)} />}
    </>
  );
}
