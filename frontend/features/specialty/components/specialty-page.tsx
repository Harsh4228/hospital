"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { PatientPicker, type PickedPatient } from "@/features/patients";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { SearchInput } from "@/shared/components/search-input";
import { StatusPill } from "@/shared/components/status-pill";
import { Tabs } from "@/shared/components/tabs";
import { useListState } from "@/shared/hooks/use-list-state";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateDialysis, useCreatePlan, useCreatePregnancy, useDialysisSessions, usePhysioPlans, usePregnancies } from "../hooks/use-specialty";
import {
  dialysisSchema,
  dialysisToBody,
  eddFromLmp,
  planSchema,
  planToBody,
  pregnancySchema,
  pregnancyToBody,
  weightLoss,
  type DialysisFormInput,
  type DialysisFormValues,
  type PlanFormInput,
  type PlanFormValues,
  type PregnancyFormInput,
  type PregnancyFormValues,
} from "../schemas/specialty-schemas";
import {
  ACCESS_LABELS,
  ACCESS_TYPES,
  formatGestation,
  PLAN_STATUS,
  PREGNANCY_STATUS,
  RISK_FLAGS,
  RISK_LABELS,
  type DialysisSession,
  type PhysioPlan,
  type PlanStatus,
  type Pregnancy,
  type PregnancyStatus,
} from "../types";

type TabKey = "anc" | "dialysis" | "physio";

const patientCell = (p: { fullName: string; mrn: string }) => (
  <span className="flex flex-col">
    <span>{p.fullName}</span>
    <span className="font-mono text-caption text-ink-muted">{p.mrn}</span>
  </span>
);

const errorPill = (row: { enteredInError: boolean }) => (row.enteredInError ? <StatusPill tone="neutral">Entered in error</StatusPill> : null);

// A dialog that first asks for the patient, then shows the form.
function PatientFormDialog({
  title,
  formId,
  submitLabel,
  pending,
  onClose,
  children,
}: {
  title: string;
  formId: string;
  submitLabel: string;
  pending: boolean;
  onClose: () => void;
  children: (patient: PickedPatient) => ReactNode;
}) {
  const [patient, setPatient] = useState<PickedPatient | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={!patient || pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {!patient ? (
        <PatientPicker title="Which patient?" onPick={setPatient} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="flex flex-wrap items-center gap-2">
            For <span className="font-semibold">{patient.fullName}</span> <span className="font-mono text-label text-ink-muted">{patient.mrn}</span>
            <Button variant="ghost" size="sm" onClick={() => setPatient(null)}>
              Change patient
            </Button>
          </p>
          {children(patient)}
        </div>
      )}
    </Dialog>
  );
}

// ---- ANC ---------------------------------------------------------------------------------------

function PregnancyForm({ patient, onDone }: { patient: PickedPatient; onDone: (p: Pregnancy) => void }) {
  const create = useCreatePregnancy();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<PregnancyFormInput, unknown, PregnancyFormValues>({
    resolver: zodResolver(pregnancySchema),
    defaultValues: { lmp: "", edd: "", gravida: "1", para: "0", living: "0", abortions: "0", riskFlags: [], note: "" },
  });
  const lmp = watch("lmp");
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(pregnancyToBody(values, patient.id), {
      onSuccess: (p) => {
        toast("Antenatal record started");
        onDone(p);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["lmp", "edd", "gravida", "para", "living", "abortions", "note"])),
    });
  });
  return (
    <form id="pregnancy-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && (
        <Alert tone="warning" title="Not saved">
          {formError}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Last menstrual period" htmlFor="preg-lmp" required error={errors.lmp?.message}>
          <DatePicker id="preg-lmp" invalid={!!errors.lmp} {...register("lmp")} />
        </Field>
        <Field label="EDD (optional)" htmlFor="preg-edd" error={errors.edd?.message} hint={lmp ? `LMP + 280 days: ${formatDay(eddFromLmp(lmp))}` : "Leave empty for LMP + 280 days"}>
          <DatePicker id="preg-edd" invalid={!!errors.edd} {...register("edd")} />
        </Field>
        <Field label="Gravida" htmlFor="preg-g" required error={errors.gravida?.message}>
          <Input id="preg-g" inputMode="numeric" className="font-mono" invalid={!!errors.gravida} {...register("gravida")} />
        </Field>
        <Field label="Para" htmlFor="preg-p" required error={errors.para?.message}>
          <Input id="preg-p" inputMode="numeric" className="font-mono" invalid={!!errors.para} {...register("para")} />
        </Field>
        <Field label="Living" htmlFor="preg-l" required error={errors.living?.message}>
          <Input id="preg-l" inputMode="numeric" className="font-mono" invalid={!!errors.living} {...register("living")} />
        </Field>
        <Field label="Abortions" htmlFor="preg-a" required error={errors.abortions?.message}>
          <Input id="preg-a" inputMode="numeric" className="font-mono" invalid={!!errors.abortions} {...register("abortions")} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-label font-semibold">Risk factors</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {RISK_FLAGS.map((f) => (
            <Checkbox key={f} id={`preg-risk-${f}`} label={RISK_LABELS[f]} value={f} {...register("riskFlags")} />
          ))}
        </div>
      </fieldset>
      <Field label="Note (optional)" htmlFor="preg-note">
        <Textarea id="preg-note" rows={2} {...register("note")} />
      </Field>
    </form>
  );
}

function AncTab() {
  const router = useRouter();
  const canManage = usePermission("specialty.manage");
  const list = useListState({ filters: { status: "ONGOING" } });
  const q = usePregnancies({ ...list.query, status: (list.filters.status || undefined) as PregnancyStatus | undefined });
  const [creating, setCreating] = useState(false);
  const create = useCreatePregnancy();

  const columns: Column<Pregnancy>[] = [
    { key: "patient", header: "Patient", cell: (p) => patientCell(p.patient) },
    { key: "gpla", header: "G P L A", cell: (p) => <span className="font-mono">{`G${p.gravida} P${p.para} L${p.living} A${p.abortions}`}</span> },
    { key: "edd", header: "EDD", sortKey: "edd", cell: (p) => <span className="font-mono whitespace-nowrap">{formatDay(p.edd)}</span> },
    { key: "ga", header: "Gestation today", cell: (p) => <span className="font-mono">{formatGestation(p.gestationToday)}</span> },
    { key: "visits", header: "Visits", numeric: true, cell: (p) => p.visitCount },
    {
      key: "flags",
      header: "Flags",
      cell: (p) => (
        <span className="flex flex-wrap gap-1">
          {p.highBpVisits > 0 && <StatusPill tone="critical">High BP</StatusPill>}
          {p.riskFlags.length > 0 && <StatusPill tone="warning">{`${p.riskFlags.length} risk factor${p.riskFlags.length > 1 ? "s" : ""}`}</StatusPill>}
        </span>
      ),
    },
    { key: "status", header: "Status", cell: (p) => errorPill(p) ?? <StatusPill tone={PREGNANCY_STATUS[p.status].tone}>{PREGNANCY_STATUS[p.status].label}</StatusPill> },
  ];

  return (
    <>
      <DataTable
        caption="Antenatal care"
        columns={columns}
        rows={q.data?.data}
        rowKey={(p) => p.id}
        rowHref={(p) => `/specialty/anc/${p.id}`}
        loading={q.isPending}
        busy={q.isPlaceholderData}
        error={q.error?.message}
        emptyMessage="No pregnancy matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a patient" placeholder="Name or MRN" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="anc-filter">
              <Select id="anc-filter" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="ONGOING">Ongoing</option>
                <option value="DELIVERED">Delivered</option>
                <option value="CLOSED">Closed</option>
                <option value="">All</option>
              </Select>
            </Field>
            {canManage && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden /> Start antenatal record
              </Button>
            )}
          </div>
        }
        pagination={q.data && { ...q.data.meta, onPageChange: list.setPage }}
      />
      {creating && (
        <PatientFormDialog title="Start antenatal record" formId="pregnancy-form" submitLabel="Start record" pending={create.isPending} onClose={() => setCreating(false)}>
          {(patient) => <PregnancyForm patient={patient} onDone={(p) => router.push(`/specialty/anc/${p.id}`)} />}
        </PatientFormDialog>
      )}
    </>
  );
}

// ---- Dialysis ----------------------------------------------------------------------------------

function DialysisForm({ patient, onDone }: { patient: PickedPatient; onDone: (s: DialysisSession) => void }) {
  const { hospital } = useSessionInfo();
  const create = useCreateDialysis();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<DialysisFormInput, unknown, DialysisFormValues>({
    resolver: zodResolver(dialysisSchema),
    defaultValues: {
      sessionDate: todayIn(hospital.timezone),
      machine: "",
      accessType: "" as "AV_FISTULA",
      preWeightKg: "",
      postWeightKg: "",
      preBpSystolic: "",
      preBpDiastolic: "",
      postBpSystolic: "",
      postBpDiastolic: "",
      ufGoalMl: "",
      ufRemovedMl: "",
      durationMinutes: "",
      heparinUnits: "",
      complications: "",
      note: "",
    },
  });
  const loss = weightLoss(Number(watch("preWeightKg")) || null, Number(watch("postWeightKg")) || null);
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(dialysisToBody(values, patient.id), {
      onSuccess: (s) => {
        toast("Dialysis session recorded");
        onDone(s);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["sessionDate", "accessType", "preWeightKg", "postWeightKg"])),
    });
  });
  const num = (name: keyof DialysisFormInput, label: string, hint?: string) => (
    <Field label={label} htmlFor={`dia-${name}`} hint={hint} error={errors[name]?.message}>
      <Input id={`dia-${name}`} inputMode="decimal" className="font-mono" invalid={!!errors[name]} {...register(name)} />
    </Field>
  );
  return (
    <form id="dialysis-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && (
        <Alert tone="warning" title="Not saved">
          {formError}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" htmlFor="dia-date" required error={errors.sessionDate?.message}>
          <DatePicker id="dia-date" invalid={!!errors.sessionDate} {...register("sessionDate")} />
        </Field>
        <Field label="Access" htmlFor="dia-access" required error={errors.accessType?.message}>
          <Select id="dia-access" invalid={!!errors.accessType} {...register("accessType")}>
            <option value="">Choose</option>
            {ACCESS_TYPES.map((a) => (
              <option key={a} value={a}>
                {ACCESS_LABELS[a]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Machine (optional)" htmlFor="dia-machine">
          <Input id="dia-machine" {...register("machine")} />
        </Field>
        {num("durationMinutes", "Duration", "minutes")}
        {num("preWeightKg", "Weight before", "kg")}
        {num("postWeightKg", "Weight after", loss !== null ? `kg; ${loss} kg off` : "kg")}
        {num("preBpSystolic", "BP before, systolic")}
        {num("preBpDiastolic", "BP before, diastolic")}
        {num("postBpSystolic", "BP after, systolic")}
        {num("postBpDiastolic", "BP after, diastolic")}
        {num("ufGoalMl", "UF goal", "ml")}
        {num("ufRemovedMl", "UF removed", "ml")}
        {num("heparinUnits", "Heparin", "units")}
      </div>
      <Field label="Complications (optional)" htmlFor="dia-comp">
        <Input id="dia-comp" {...register("complications")} />
      </Field>
      <Field label="Note (optional)" htmlFor="dia-note">
        <Textarea id="dia-note" rows={2} {...register("note")} />
      </Field>
      <p className="text-caption text-ink-muted">Recorded under your name as the nurse who ran the session.</p>
    </form>
  );
}

function DialysisTab() {
  const router = useRouter();
  const canManage = usePermission("specialty.manage");
  const list = useListState();
  const q = useDialysisSessions(list.query);
  const [creating, setCreating] = useState(false);
  const create = useCreateDialysis();

  const columns: Column<DialysisSession>[] = [
    { key: "date", header: "Date", sortKey: "sessionDate", cell: (s) => <span className="font-mono whitespace-nowrap">{formatDay(s.sessionDate)}</span> },
    { key: "patient", header: "Patient", cell: (s) => patientCell(s.patient) },
    { key: "access", header: "Access", cell: (s) => ACCESS_LABELS[s.accessType] },
    { key: "weight", header: "Weight off", numeric: true, cell: (s) => <span className="font-mono">{s.weightLossKg === null ? "—" : `${s.weightLossKg} kg`}</span> },
    { key: "uf", header: "UF removed", numeric: true, cell: (s) => <span className="font-mono">{s.ufRemovedMl === null ? "—" : `${s.ufRemovedMl} ml`}</span> },
    { key: "nurse", header: "Nurse", cell: (s) => s.nurse.name ?? "Unknown" },
    { key: "state", header: "", cell: (s) => errorPill(s) ?? (s.complications ? <StatusPill tone="warning">Complication</StatusPill> : null) },
  ];

  return (
    <>
      <DataTable
        caption="Dialysis sessions"
        columns={columns}
        rows={q.data?.data}
        rowKey={(s) => s.id}
        rowHref={(s) => `/specialty/dialysis/${s.id}`}
        loading={q.isPending}
        busy={q.isPlaceholderData}
        error={q.error?.message}
        emptyMessage="No dialysis session matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a patient" placeholder="Name or MRN" value={list.search} onChange={list.setSearch} />
            {canManage && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden /> Record dialysis session
              </Button>
            )}
          </div>
        }
        pagination={q.data && { ...q.data.meta, onPageChange: list.setPage }}
      />
      {creating && (
        <PatientFormDialog title="Record dialysis session" formId="dialysis-form" submitLabel="Record session" pending={create.isPending} onClose={() => setCreating(false)}>
          {(patient) => <DialysisForm patient={patient} onDone={(s) => router.push(`/specialty/dialysis/${s.id}`)} />}
        </PatientFormDialog>
      )}
    </>
  );
}

// ---- Physiotherapy -----------------------------------------------------------------------------

function PlanForm({ patient, onDone }: { patient: PickedPatient; onDone: (p: PhysioPlan) => void }) {
  const { hospital } = useSessionInfo();
  const create = useCreatePlan();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PlanFormInput, unknown, PlanFormValues>({
    resolver: zodResolver(planSchema),
    defaultValues: { startDate: todayIn(hospital.timezone), diagnosis: "", goals: "", frequency: "", plannedSessions: "10", note: "" },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(planToBody(values, patient.id), {
      onSuccess: (p) => {
        toast("Physiotherapy plan started");
        onDone(p);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["startDate", "diagnosis", "goals", "frequency", "plannedSessions", "note"])),
    });
  });
  return (
    <form id="plan-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && (
        <Alert tone="warning" title="Not saved">
          {formError}
        </Alert>
      )}
      <Field label="Diagnosis" htmlFor="plan-dx" required error={errors.diagnosis?.message}>
        <Input id="plan-dx" invalid={!!errors.diagnosis} {...register("diagnosis")} />
      </Field>
      <Field label="Goals" htmlFor="plan-goals" required error={errors.goals?.message}>
        <Textarea id="plan-goals" rows={2} invalid={!!errors.goals} {...register("goals")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Start date" htmlFor="plan-start" required error={errors.startDate?.message}>
          <DatePicker id="plan-start" invalid={!!errors.startDate} {...register("startDate")} />
        </Field>
        <Field label="Frequency" htmlFor="plan-freq" required hint="e.g. 3 times a week" error={errors.frequency?.message}>
          <Input id="plan-freq" invalid={!!errors.frequency} {...register("frequency")} />
        </Field>
        <Field label="Planned sessions" htmlFor="plan-n" required error={errors.plannedSessions?.message}>
          <Input id="plan-n" inputMode="numeric" className="font-mono" invalid={!!errors.plannedSessions} {...register("plannedSessions")} />
        </Field>
      </div>
      <Field label="Note (optional)" htmlFor="plan-note">
        <Input id="plan-note" {...register("note")} />
      </Field>
    </form>
  );
}

function PhysioTab() {
  const router = useRouter();
  const canManage = usePermission("specialty.manage");
  const list = useListState({ filters: { status: "ACTIVE" } });
  const q = usePhysioPlans({ ...list.query, status: (list.filters.status || undefined) as PlanStatus | undefined });
  const [creating, setCreating] = useState(false);
  const create = useCreatePlan();

  const columns: Column<PhysioPlan>[] = [
    { key: "patient", header: "Patient", cell: (p) => patientCell(p.patient) },
    { key: "dx", header: "Diagnosis", cell: (p) => p.diagnosis },
    { key: "start", header: "Started", sortKey: "startDate", cell: (p) => <span className="font-mono whitespace-nowrap">{formatDay(p.startDate)}</span> },
    { key: "freq", header: "Frequency", cell: (p) => p.frequency },
    { key: "progress", header: "Progress", cell: (p) => <span className="font-mono">{`${p.sessionsDone} of ${p.plannedSessions}`}</span> },
    { key: "status", header: "Status", cell: (p) => errorPill(p) ?? <StatusPill tone={PLAN_STATUS[p.status].tone}>{PLAN_STATUS[p.status].label}</StatusPill> },
  ];

  return (
    <>
      <DataTable
        caption="Physiotherapy plans"
        columns={columns}
        rows={q.data?.data}
        rowKey={(p) => p.id}
        rowHref={(p) => `/specialty/physio/${p.id}`}
        loading={q.isPending}
        busy={q.isPlaceholderData}
        error={q.error?.message}
        emptyMessage="No plan matches."
        sort={list.sort}
        onSortChange={list.setSort}
        toolbar={
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Find a patient" placeholder="Name or MRN" value={list.search} onChange={list.setSearch} />
            <Field label="Show" htmlFor="physio-filter">
              <Select id="physio-filter" value={list.filters.status} onChange={(e) => list.setFilter("status", e.target.value)}>
                <option value="ACTIVE">Active</option>
                <option value="COMPLETED">Completed</option>
                <option value="DISCONTINUED">Discontinued</option>
                <option value="">All</option>
              </Select>
            </Field>
            {canManage && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden /> Start physiotherapy plan
              </Button>
            )}
          </div>
        }
        pagination={q.data && { ...q.data.meta, onPageChange: list.setPage }}
      />
      {creating && (
        <PatientFormDialog title="Start physiotherapy plan" formId="plan-form" submitLabel="Start plan" pending={create.isPending} onClose={() => setCreating(false)}>
          {(patient) => <PlanForm patient={patient} onDone={(p) => router.push(`/specialty/physio/${p.id}`)} />}
        </PatientFormDialog>
      )}
    </>
  );
}

export function SpecialtyPage() {
  const [tab, setTab] = useState<TabKey>("anc");
  return (
    <>
      <PageHeader title="Specialty clinics" description="Antenatal care, dialysis sessions and physiotherapy plans. Open a row for the patient's record." />
      <Tabs<TabKey>
        label="Specialty clinics"
        active={tab}
        onChange={setTab}
        tabs={[
          { key: "anc", label: "Antenatal care", content: <AncTab /> },
          { key: "dialysis", label: "Dialysis", content: <DialysisTab /> },
          { key: "physio", label: "Physiotherapy", content: <PhysioTab /> },
        ]}
      />
    </>
  );
}
