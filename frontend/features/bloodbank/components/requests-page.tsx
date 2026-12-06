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
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useBloodRequests, useCreateBloodRequest } from "../hooks/use-bloodbank";
import { requestSchema, requestToBody, type RequestFormInput, type RequestFormValues } from "../schemas/bloodbank-schemas";
import {
  BLOOD_GROUPS,
  COMPONENT_LABELS,
  COMPONENTS,
  GROUP_LABELS,
  REQUEST_STATUS,
  URGENCIES,
  URGENCY,
  type BloodComponent,
  type BloodGroup,
  type BloodRequest,
  type RequestStatus,
  type Urgency,
} from "../types";

export function NewRequestDialog({ onClose, patient: initialPatient }: { onClose: () => void; patient: PickedPatient | null }) {
  const router = useRouter();
  const create = useCreateBloodRequest();
  const [patient, setPatient] = useState<PickedPatient | null>(initialPatient);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RequestFormInput, unknown, RequestFormValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { bloodGroup: "" as BloodGroup, component: "PRBC", units: "1", urgency: "ROUTINE", indication: "" },
  });
  const submit = handleSubmit((values) => {
    if (!patient) return;
    setFormError(null);
    create.mutate(requestToBody(values, patient.id), {
      onSuccess: (r) => {
        toast(`Request ${r.requestNumber} sent to the blood bank`);
        onClose();
        router.push(`/bloodbank/requests/${r.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["bloodGroup", "component", "units", "urgency", "indication"])),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Request blood"
      description="The blood bank cross-matches bags against the patient's sample, then issues them."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="request-form" disabled={!patient || create.isPending}>
            Send request
          </Button>
        </>
      }
    >
      {!patient ? (
        <PatientPicker title="Who is the blood for?" onPick={setPatient} />
      ) : (
        <form id="request-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2">
            For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            {!initialPatient && (
              <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
                Change patient
              </Button>
            )}
          </p>
          {formError && (
            <Alert tone="warning" title="Request not sent">
              {formError}
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Patient's blood group" htmlFor="req-group" required error={errors.bloodGroup?.message} hint="As grouped by the blood bank">
              <Select id="req-group" invalid={!!errors.bloodGroup} {...register("bloodGroup")}>
                <option value="">Choose</option>
                {BLOOD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABELS[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Component" htmlFor="req-component" required error={errors.component?.message}>
              <Select id="req-component" invalid={!!errors.component} {...register("component")}>
                {COMPONENTS.map((c) => (
                  <option key={c} value={c}>
                    {COMPONENT_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Units" htmlFor="req-units" required error={errors.units?.message}>
              <Input id="req-units" inputMode="numeric" className="font-mono" invalid={!!errors.units} {...register("units")} />
            </Field>
            <Field label="Urgency" htmlFor="req-urgency">
              <Select id="req-urgency" {...register("urgency")}>
                {URGENCIES.map((u) => (
                  <option key={u} value={u}>
                    {URGENCY[u].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Indication (optional)" htmlFor="req-indication" hint="e.g. Hb 6.2, surgery tomorrow">
            <Input id="req-indication" {...register("indication")} />
          </Field>
        </form>
      )}
    </Dialog>
  );
}

const STATUS_FILTERS: { value: RequestStatus | ""; label: string }[] = [
  { value: "OPEN", label: "Open" },
  { value: "FULFILLED", label: "Issued" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "", label: "All requests" },
];

export function BloodRequestsPage() {
  const { hospital } = useSessionInfo();
  const canCreate = usePermission("bloodbank.requests.create");
  const list = useListState({ filters: { status: "OPEN", urgency: "" } });
  const requests = useBloodRequests({
    ...list.query,
    status: (list.filters.status || undefined) as RequestStatus | undefined,
    urgency: (list.filters.urgency || undefined) as Urgency | undefined,
  });
  const [creating, setCreating] = useState(false);

  const columns: Column<BloodRequest>[] = [
    { key: "number", header: "Request", sortKey: "requestNumber", cell: (r) => <span className="font-mono">{r.requestNumber}</span> },
    {
      key: "patient",
      header: "Patient",
      cell: (r) => (
        <span className="flex flex-col">
          <span>{r.patient.fullName}</span>
          <span className="font-mono text-caption text-ink-muted">{r.patient.mrn}</span>
        </span>
      ),
    },
    {
      key: "what",
      header: "Asked for",
      cell: (r) => (
        <span>
          <span className="font-mono font-semibold">{GROUP_LABELS[r.bloodGroup]}</span> {COMPONENT_LABELS[r.component as BloodComponent]}
        </span>
      ),
    },
    { key: "units", header: "Issued", numeric: true, cell: (r) => `${r.unitsIssued} of ${r.unitsRequested}` },
    { key: "urgency", header: "Urgency", sortKey: "urgency", cell: (r) => <StatusPill tone={URGENCY[r.urgency].tone}>{URGENCY[r.urgency].label}</StatusPill> },
    { key: "created", header: "Asked at", sortKey: "createdAt", cell: (r) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(r.createdAt, hospital.timezone)}</span> },
    { key: "status", header: "Status", cell: (r) => <StatusPill tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Blood requests"
        description="Blood asked for patients. Open one to cross-match bags and issue them."
        actions={
          canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Request blood
            </Button>
          )
        }
      />
      <DataTable
        caption="Blood requests"
        columns={columns}
        rows={requests.data?.data}
        rowKey={(r) => r.id}
        rowHref={(r) => `/bloodbank/requests/${r.id}`}
        loading={requests.isPending}
        busy={requests.isPlaceholderData}
        error={requests.error?.message}
        emptyMessage={list.filters.status === "OPEN" ? "No open requests." : "No request matches."}
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a request" placeholder="Request number or patient" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="req-filter-status">
              <Select id="req-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                {STATUS_FILTERS.map((f) => (
                  <option key={f.value || "all"} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Urgency" htmlFor="req-filter-urgency">
              <Select id="req-filter-urgency" value={list.filters.urgency} onChange={(e) => list.setFilter("urgency", e.target.value)}>
                <option value="">Any</option>
                {URGENCIES.map((u) => (
                  <option key={u} value={u}>
                    {URGENCY[u].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={requests.data && { ...requests.data.meta, onPageChange: list.setPage }}
      />
      {creating && <NewRequestDialog onClose={() => setCreating(false)} patient={null} />}
    </>
  );
}
