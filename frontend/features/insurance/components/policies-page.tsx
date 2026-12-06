"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { PatientHeader, PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, formatMoney, minorToInput } from "@/shared/lib/format";
import { toast } from "@/shared/lib/toast";
import { usePolicies, useSavePolicy } from "../hooks/use-insurance";
import { policySchema, policyToBody, type PolicyFormInput, type PolicyFormValues } from "../schemas/insurance-schemas";
import { RELATIONSHIP_LABELS, RELATIONSHIPS, type InsurancePolicy } from "../types";
import { PayerSelect } from "./payer-select";

export function PolicyDialog({ patientId, policy, onClose }: { patientId: string; policy: InsurancePolicy | null; onClose: () => void }) {
  const save = useSavePolicy(patientId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<PolicyFormInput, unknown, PolicyFormValues>({
    resolver: zodResolver(policySchema(!!policy)),
    defaultValues: {
      insurerId: policy?.insurer?.id ?? "",
      tpaId: policy?.tpa?.id ?? "",
      policyNumber: "",
      memberId: policy?.memberId ?? "",
      sumInsured: policy ? minorToInput(policy.sumInsuredMinor) : "",
      validFrom: policy?.validFrom ?? "",
      validTo: policy?.validTo ?? "",
      relationship: policy?.relationship ?? "SELF",
      primaryHolderName: policy?.primaryHolderName ?? "",
      isActive: policy?.isActive ?? true,
    },
  });
  const relationship = useWatch({ control, name: "relationship" });
  const submit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { policy, body: policyToBody(values), policyNumber: values.policyNumber, isActive: values.isActive },
      {
        onSuccess: (p) => {
          toast(`Policy ending ${p.policyNumberLast4} saved`);
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["insurerId", "tpaId", "policyNumber", "memberId", "validFrom", "validTo", "primaryHolderName"])),
      },
    );
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={policy ? `Edit policy ending ${policy.policyNumberLast4}` : "Add policy"}
      description="The policy number is stored encrypted; only its last 4 characters are shown."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="policy-form" disabled={save.isPending}>
            Save policy
          </Button>
        </>
      }
    >
      <form id="policy-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Not saved">
            {formError}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Insurer" htmlFor="pol-insurer" required error={errors.insurerId?.message}>
            <PayerSelect id="pol-insurer" kind="INSURER" emptyLabel="Choose" invalid={!!errors.insurerId} {...register("insurerId")} />
          </Field>
          <Field label="TPA (optional)" htmlFor="pol-tpa">
            <PayerSelect id="pol-tpa" kind="TPA" emptyLabel="None" {...register("tpaId")} />
          </Field>
          <Field label="Policy number" htmlFor="pol-number" required={!policy} error={errors.policyNumber?.message} hint={policy ? "Leave blank to keep the stored number" : undefined}>
            <Input id="pol-number" className="font-mono" autoComplete="off" invalid={!!errors.policyNumber} {...register("policyNumber")} />
          </Field>
          <Field label="Member ID (optional)" htmlFor="pol-member">
            <Input id="pol-member" className="font-mono" {...register("memberId")} />
          </Field>
          <Field label="Sum insured (Rs)" htmlFor="pol-sum" required error={errors.sumInsured?.message}>
            <Input id="pol-sum" inputMode="decimal" className="font-mono" invalid={!!errors.sumInsured} {...register("sumInsured")} />
          </Field>
          <Field label="Relationship to holder" htmlFor="pol-rel">
            <Select id="pol-rel" {...register("relationship")}>
              {RELATIONSHIPS.map((r) => (
                <option key={r} value={r}>
                  {RELATIONSHIP_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Valid from" htmlFor="pol-from" required error={errors.validFrom?.message}>
            <DatePicker id="pol-from" invalid={!!errors.validFrom} {...register("validFrom")} />
          </Field>
          <Field label="Valid to" htmlFor="pol-to" required error={errors.validTo?.message}>
            <DatePicker id="pol-to" invalid={!!errors.validTo} {...register("validTo")} />
          </Field>
        </div>
        {relationship !== "SELF" && (
          <Field label="Primary holder's name" htmlFor="pol-holder" required error={errors.primaryHolderName?.message}>
            <Input id="pol-holder" invalid={!!errors.primaryHolderName} {...register("primaryHolderName")} />
          </Field>
        )}
        {policy && <Checkbox id="pol-active" label="Active" {...register("isActive")} />}
      </form>
    </Dialog>
  );
}

function PatientPolicies({ patientId }: { patientId: string }) {
  const canManage = usePermission("insurance.manage");
  const policies = usePolicies(patientId);
  const [editing, setEditing] = useState<InsurancePolicy | null | "new">(null);
  const reg = policies.data?.registration;

  const columns: Column<InsurancePolicy>[] = [
    { key: "insurer", header: "Insurer", cell: (p) => p.insurer?.name ?? "—" },
    { key: "tpa", header: "TPA", cell: (p) => p.tpa?.name ?? "—" },
    { key: "number", header: "Policy", cell: (p) => <span className="font-mono">ending {p.policyNumberLast4}</span> },
    { key: "sum", header: "Sum insured", numeric: true, cell: (p) => formatMoney(p.sumInsuredMinor) },
    { key: "valid", header: "Valid", cell: (p) => <span className="font-mono text-label whitespace-nowrap">{`${formatDay(p.validFrom)} to ${formatDay(p.validTo)}`}</span> },
    { key: "rel", header: "Holder", cell: (p) => (p.relationship === "SELF" ? "Self" : `${RELATIONSHIP_LABELS[p.relationship]} of ${p.primaryHolderName ?? "—"}`) },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusPill tone={p.inForce ? "success" : "neutral"}>{p.inForce ? "In force" : p.isActive ? "Not in force" : "Inactive"}</StatusPill>,
    },
  ];

  return (
    <>
      <PatientHeader patientId={patientId} />
      {reg?.insurerName && (
        <Alert tone="info" title="Insurance entered at registration">
          {reg.insurerName}. Add it below as a policy to use it for pre-authorisations and claims.
        </Alert>
      )}
      <Card
        title="Policies"
        action={
          canManage && (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus size={18} aria-hidden /> Add policy
            </Button>
          )
        }
      >
        <DataTable
          caption="Insurance policies"
          columns={columns}
          rows={policies.data?.data}
          rowKey={(p) => p.id}
          loading={policies.isPending}
          error={policies.error?.message}
          emptyMessage="No policies on file."
          actions={
            canManage
              ? (p) => (
                  <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                    Edit
                  </Button>
                )
              : undefined
          }
        />
      </Card>
      {editing && <PolicyDialog patientId={patientId} policy={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function PoliciesPage({ patientId: initial }: { patientId?: string }) {
  const [patientId, setPatientId] = useState(initial ?? "");
  return (
    <>
      <PageHeader
        title="Patient policies"
        description="A patient's health insurance policies."
        actions={
          patientId && (
            <Button variant="secondary" onClick={() => setPatientId("")}>
              Choose another patient
            </Button>
          )
        }
      />
      {patientId ? <PatientPolicies key={patientId} patientId={patientId} /> : <PatientPicker title="Whose policies?" onPick={(p: PickedPatient) => setPatientId(p.id)} />}
    </>
  );
}
