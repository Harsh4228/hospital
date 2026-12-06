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
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useListState } from "@/shared/hooks/use-list-state";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAdmitBody, useMortuaryBoard, useMortuaryCases } from "../hooks/use-mortuary";
import { admitSchema, admitToBody, type AdmitFormInput, type AdmitFormValues } from "../schemas/mortuary-schemas";
import { CASE_SOURCES, CASE_STATUS, SOURCE_LABELS, type CaseStatus, type MortuaryCase } from "../types";

export function AdmitBodyDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const admit = useAdmitBody();
  const board = useMortuaryBoard();
  const [mode, setMode] = useState<"patient" | "unknown" | null>(null);
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<AdmitFormInput, unknown, AdmitFormValues>({
    resolver: zodResolver(admitSchema),
    defaultValues: { unknownDescription: "", timeOfDeath: "", causeOfDeath: "", source: "IPD_DEATH", isMlc: false, policeStation: "", firNumber: "", emergencyCaseId: "", chamberId: "", postMortemRequested: false },
  });
  const isMlc = watch("isMlc");
  const free = (board.data ?? []).filter((c) => c.status === "FREE");
  const submit = handleSubmit((values) => {
    if (mode === "unknown" && !values.unknownDescription) {
      setError("unknownDescription", { message: "Describe the person" });
      return;
    }
    setFormError(null);
    admit.mutate(admitToBody(values, mode === "patient" ? (patient?.id ?? null) : null), {
      onSuccess: (c) => {
        toast(`Body admitted as ${c.caseNumber}`);
        onClose();
        router.push(`/mortuary/cases/${c.id}`);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["unknownDescription", "timeOfDeath", "policeStation", "emergencyCaseId", "chamberId"])),
    });
  });
  const ready = mode === "unknown" || (mode === "patient" && !!patient);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Admit a body"
      description="A registered patient is marked as deceased at the time of death."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="admit-form" disabled={!ready || admit.isPending}>
            Admit body
          </Button>
        </>
      }
    >
      {mode === null ? (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setMode("patient")}>A registered patient</Button>
          <Button variant="secondary" onClick={() => setMode("unknown")}>
            An unknown person
          </Button>
        </div>
      ) : mode === "patient" && !patient ? (
        <PatientPicker title="Whose body is it?" onPick={setPatient} />
      ) : (
        <form id="admit-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
          {patient && (
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
              <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
                Change patient
              </Button>
            </p>
          )}
          {formError && (
            <Alert tone="warning" title="Not admitted">
              {formError}
            </Alert>
          )}
          {mode === "unknown" && (
            <Field label="Description" htmlFor="adm-desc" required error={errors.unknownDescription?.message} hint="e.g. Unknown male, about 40, brought by 108 ambulance">
              <Textarea id="adm-desc" rows={2} invalid={!!errors.unknownDescription} {...register("unknownDescription")} />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Time of death" htmlFor="adm-tod" required error={errors.timeOfDeath?.message}>
              <DateTimePicker id="adm-tod" className="font-mono" invalid={!!errors.timeOfDeath} {...register("timeOfDeath")} />
            </Field>
            <Field label="Source" htmlFor="adm-source">
              <Select id="adm-source" {...register("source")}>
                {CASE_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Chamber" htmlFor="adm-chamber" error={errors.chamberId?.message} hint={free.length === 0 ? "No chamber is free" : undefined}>
              <Select id="adm-chamber" {...register("chamberId")}>
                <option value="">Assign later</option>
                {free.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Cause of death (optional)" htmlFor="adm-cause">
            <Textarea id="adm-cause" rows={2} {...register("causeOfDeath")} />
          </Field>
          <Checkbox id="adm-pm" label="Post-mortem requested" {...register("postMortemRequested")} />
          <Checkbox id="adm-mlc" label="Medico-legal case" description="Police details are needed, and a police NOC before release." {...register("isMlc")} />
          {isMlc && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Police station" htmlFor="adm-ps" required error={errors.policeStation?.message}>
                <Input id="adm-ps" invalid={!!errors.policeStation} {...register("policeStation")} />
              </Field>
              <Field label="FIR number (optional)" htmlFor="adm-fir">
                <Input id="adm-fir" className="font-mono" {...register("firNumber")} />
              </Field>
              {patient && (
                <Field label="Emergency case id (optional)" htmlFor="adm-er" error={errors.emergencyCaseId?.message} hint="Links the emergency MLC record">
                  <Input id="adm-er" className="font-mono" invalid={!!errors.emergencyCaseId} {...register("emergencyCaseId")} />
                </Field>
              )}
            </div>
          )}
        </form>
      )}
    </Dialog>
  );
}

const STATUS_FILTERS: { value: CaseStatus | ""; label: string }[] = [
  { value: "IN_STORAGE", label: "In storage" },
  { value: "RELEASED", label: "Released" },
  { value: "", label: "All bodies" },
];

// The body register.
export function MortuaryCasesPage() {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("mortuary.manage");
  const list = useListState({ filters: { status: "IN_STORAGE" } });
  const cases = useMortuaryCases({ ...list.query, status: (list.filters.status || undefined) as CaseStatus | undefined });
  const [admitting, setAdmitting] = useState(false);

  const columns: Column<MortuaryCase>[] = [
    { key: "number", header: "Case", sortKey: "caseNumber", cell: (c) => <span className="font-mono">{c.caseNumber}</span> },
    {
      key: "who",
      header: "Deceased",
      cell: (c) => (
        <span className="flex flex-col">
          <span>{c.displayName}</span>
          {c.patient && <span className="font-mono text-caption text-ink-muted">{c.patient.mrn}</span>}
        </span>
      ),
    },
    { key: "tod", header: "Time of death", sortKey: "timeOfDeath", cell: (c) => <span className="font-mono text-label whitespace-nowrap">{formatDateTime(c.timeOfDeath, hospital.timezone)}</span> },
    { key: "chamber", header: "Chamber", cell: (c) => <span className="font-mono">{c.chamber?.code ?? "None"}</span> },
    { key: "days", header: "Days", numeric: true, cell: (c) => c.daysInStorage },
    { key: "mlc", header: "MLC", cell: (c) => (c.isMlc ? <StatusPill tone="warning">MLC</StatusPill> : "No") },
    { key: "status", header: "Status", sortKey: "admittedAt", cell: (c) => <StatusPill tone={CASE_STATUS[c.status].tone}>{CASE_STATUS[c.status].label}</StatusPill> },
  ];

  return (
    <>
      <PageHeader
        title="Body register"
        description="Bodies admitted to the mortuary. Open one for handover and death certificate details."
        actions={
          canManage && (
            <Button onClick={() => setAdmitting(true)}>
              <Plus size={18} aria-hidden /> Admit body
            </Button>
          )
        }
      />
      <DataTable
        caption="Body register"
        columns={columns}
        rows={cases.data?.data}
        rowKey={(c) => c.id}
        rowHref={(c) => `/mortuary/cases/${c.id}`}
        loading={cases.isPending}
        busy={cases.isPlaceholderData}
        error={cases.error?.message}
        emptyMessage="No body matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a body" placeholder="Case number, name or MRN" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="mrt-filter-status">
              <Select id="mrt-filter-status" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                {STATUS_FILTERS.map((f) => (
                  <option key={f.value || "all"} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        }
        pagination={cases.data && { ...cases.data.meta, onPageChange: list.setPage }}
      />
      {admitting && <AdmitBodyDialog onClose={() => setAdmitting(false)} />}
    </>
  );
}
