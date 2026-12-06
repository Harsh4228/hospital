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
import { formatDateTime, formatMoney, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useClaims, useCreateClaim, useFinalBills, usePolicies, usePreauths } from "../hooks/use-insurance";
import { claimSchema, type ClaimFormInput, type ClaimFormValues } from "../schemas/insurance-schemas";
import { CLAIM_STATUS, type ClaimStatus, type InsuranceClaim } from "../types";

export function NewClaimForm({ patient, onClose }: { patient: PickedPatient; onClose: () => void }) {
  const router = useRouter();
  const create = useCreateClaim();
  const policies = usePolicies(patient.id);
  const bills = useFinalBills(patient.id);
  const preauths = usePreauths({ page: 1, pageSize: 50, patientId: patient.id });
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<ClaimFormInput, unknown, ClaimFormValues>({
    resolver: zodResolver(claimSchema),
    defaultValues: { policyId: "", billId: "", preauthId: "", claimed: "" },
  });
  const submit = handleSubmit((v) => {
    setFormError(null);
    create.mutate(
      { policyId: v.policyId, billId: v.billId, preauthId: v.preauthId, claimedMinor: v.claimed },
      {
        onSuccess: (c) => {
          toast(`Claim ${c.claimNumber} submitted`);
          onClose();
          router.push(`/insurance/claims/${c.id}`);
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["policyId", "billId", "preauthId"])),
      },
    );
  });
  const approved = preauths.data?.data.filter((p) => p.status === "APPROVED" || p.status === "PARTIALLY_APPROVED") ?? [];
  const billField = register("billId");
  return (
    <form id="claim-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p>
        For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
      </p>
      {formError && (
        <Alert tone="warning" title="Claim not submitted">
          {formError}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Policy" htmlFor="clm-policy" required error={errors.policyId?.message}>
          <Select id="clm-policy" invalid={!!errors.policyId} {...register("policyId")}>
            <option value="">Choose</option>
            {policies.data?.data
              .filter((p) => p.isActive)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {`${p.insurer?.name ?? "Insurer"} ending ${p.policyNumberLast4}`}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Final bill" htmlFor="clm-bill" required error={errors.billId?.message}>
          <Select
            id="clm-bill"
            invalid={!!errors.billId}
            {...billField}
            onChange={(e) => {
              void billField.onChange(e);
              const bill = bills.data?.data.find((b) => b.id === e.target.value);
              if (bill) setValue("claimed", minorToInput(bill.totalMinor));
            }}
          >
            <option value="">Choose</option>
            {bills.data?.data.map((b) => (
              <option key={b.id} value={b.id}>
                {`${b.billNumber ?? "Bill"}, ${formatMoney(b.totalMinor)}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Pre-authorisation (optional)" htmlFor="clm-preauth">
          <Select id="clm-preauth" {...register("preauthId")}>
            <option value="">None</option>
            {approved.map((p) => (
              <option key={p.id} value={p.id}>
                {`${p.preauthNumber}, approved ${formatMoney(p.approvedMinor ?? 0)}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount claimed (Rs)" htmlFor="clm-amount" required error={errors.claimed?.message}>
          <Input id="clm-amount" inputMode="decimal" className="font-mono" invalid={!!errors.claimed} {...register("claimed")} />
        </Field>
      </div>
    </form>
  );
}

function NewClaimDialog({ onClose }: { onClose: () => void }) {
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Submit a claim"
      description="Claims a final bill from the patient's insurer or TPA."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="claim-form" disabled={!patient}>
            Submit claim
          </Button>
        </>
      }
    >
      {patient ? <NewClaimForm patient={patient} onClose={onClose} /> : <PatientPicker title="Which patient?" onPick={setPatient} />}
    </Dialog>
  );
}

const STATUSES = Object.keys(CLAIM_STATUS) as ClaimStatus[];

export function ClaimsPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("insurance.manage");
  const list = useListState({ filters: { status: "OPEN" } });
  const open = list.filters.status === "OPEN";
  const claims = useClaims({ ...list.query, open: open || undefined, status: open ? undefined : ((list.filters.status || undefined) as ClaimStatus | undefined) });
  const [creating, setCreating] = useState(false);

  const columns: Column<InsuranceClaim>[] = [
    { key: "number", header: "Claim", sortKey: "claimNumber", cell: (c) => <span className="font-mono">{c.claimNumber}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (c) => (
        <span className="flex flex-col">
          <span>{c.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{c.patient.mrn}</span>
        </span>
      ),
    },
    { key: "payer", header: "Payer", cell: (c) => c.policy.tpa?.name ?? c.policy.insurer?.name ?? "—" },
    { key: "bill", header: "Bill", cell: (c) => <span className="font-mono">{c.billNumber}</span> },
    { key: "claimed", header: "Claimed", sortKey: "claimedMinor", numeric: true, cell: (c) => formatMoney(c.claimedMinor) },
    { key: "settled", header: "Settled", numeric: true, cell: (c) => (c.settledMinor === null ? "—" : formatMoney(c.settledMinor)) },
    { key: "submitted", header: "Submitted", sortKey: "submittedAt", cell: (c) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(c.submittedAt, hospital.timezone)}</span> },
    { key: "age", header: "Age", numeric: true, cell: (c) => <span className="font-mono">{`${c.ageDays} d`}</span> },
    { key: "status", header: "Status", cell: (c) => <StatusPill tone={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Insurance claims"
        description="Claims on final bills. Age is the days since submission, or the days it took to close."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Submit claim
            </Button>
          )
        }
      />
      <DataTable
        caption="Insurance claims"
        columns={columns}
        rows={claims.data?.data}
        rowKey={(c) => c.id}
        rowHref={(c) => `/insurance/claims/${c.id}`}
        loading={claims.isPending}
        busy={claims.isPlaceholderData}
        error={claims.error?.message}
        emptyMessage={open ? "No claims waiting on a payer." : "No claim matches."}
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a claim" placeholder="Claim, bill or patient" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="clm-filter-status">
              <Select id="clm-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="OPEN">Waiting on payer</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CLAIM_STATUS[s].label}
                  </option>
                ))}
                <option value="">All claims</option>
              </Select>
            </Field>
          </div>
        }
        pagination={claims.data && { ...claims.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewClaimDialog onClose={() => setCreating(false)} />}
    </>
  );
}
