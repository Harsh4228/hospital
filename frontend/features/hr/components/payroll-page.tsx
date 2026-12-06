"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { useHospital } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button, buttonClass } from "@/shared/components/button";
import { Card } from "@/shared/components/card";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input } from "@/shared/components/field";
import { MonthPicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { PrintLayout } from "@/shared/components/print-layout";
import { PageSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { useMinimumLoading } from "@/shared/hooks/use-minimum-loading";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatMoney, formatRate, minorToInput } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useCreateRun, usePayslip, useRun, useRunAction, useRuns, useSaveStructure, useStructures } from "../hooks/use-hr";
import { runSchema, runToBody, structureSchema, structureToBody, type RunFormValues, type StructureFormInput, type StructureFormValues } from "../schemas/hr-schemas";
import { MONTH_NAMES, type HrPayrollRun, type HrPayslip, type HrSalaryStructure } from "../types";
import { StaffPicker } from "./staff-picker";

const periodLabel = (r: { year: number; month: number }) => `${MONTH_NAMES[r.month - 1]} ${r.year}`;
const bpToPercent = (bp: number) => (bp === 0 ? "" : String(bp / 100));

export function SalaryStructureDialog({ structure, onClose }: { structure: HrSalaryStructure | null; onClose: () => void }) {
  const save = useSaveStructure();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<StructureFormInput, unknown, StructureFormValues>({
    resolver: zodResolver(structureSchema),
    defaultValues: {
      staffId: structure?.staff.id ?? "",
      basic: structure ? minorToInput(structure.basicMinor) : "",
      allowances: structure?.allowances.map((a) => ({ name: a.name, amount: minorToInput(a.amountMinor) })) ?? [],
      deductions: structure?.deductions.map((d) => ({ name: d.name, amount: minorToInput(d.amountMinor) })) ?? [],
      pfPercent: structure ? bpToPercent(structure.pfRateBp) : "12",
      esiPercent: structure ? bpToPercent(structure.esiRateBp) : "",
    },
  });
  const allowances = useFieldArray({ control, name: "allowances" });
  const deductions = useFieldArray({ control, name: "deductions" });
  const submit = handleSubmit((values) => {
    setFormError(null);
    save.mutate(
      { staffId: values.staffId, body: structureToBody(values, structure?.version) },
      {
        onSuccess: () => {
          toast("Salary structure saved");
          onClose();
        },
        onError: (error) => setFormError(applyApiErrors(error, setError, ["basic", "pfPercent", "esiPercent"])),
      },
    );
  });
  const lines = (name: "allowances" | "deductions", array: { fields: { id: string }[]; remove: (i: number) => void; append: (v: { name: string; amount: string }) => void }, label: string) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-label font-medium">{label}</legend>
      {array.fields.map((f, i) => (
        <div key={f.id} className="grid grid-cols-[1fr_9rem_auto] items-end gap-2">
          <Field label={`${label} ${i + 1} name`} htmlFor={`${name}-${i}-name`} error={errors[name]?.[i]?.name?.message}>
            <Input id={`${name}-${i}-name`} {...register(`${name}.${i}.name`)} />
          </Field>
          <Field label="Monthly amount" htmlFor={`${name}-${i}-amount`} error={errors[name]?.[i]?.amount?.message}>
            <Input id={`${name}-${i}-amount`} inputMode="decimal" className="font-mono" {...register(`${name}.${i}.amount`)} />
          </Field>
          <Button variant="ghost" size="sm" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => array.remove(i)}>
            <Trash2 size={16} aria-hidden />
          </Button>
        </div>
      ))}
      <Button variant="secondary" size="sm" onClick={() => array.append({ name: "", amount: "" })}>
        <Plus size={16} aria-hidden /> Add {label.toLowerCase().replace(/s$/, "")}
      </Button>
    </fieldset>
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={structure ? `Salary structure: ${structure.staff.name ?? ""}` : "Set salary structure"}
      description="Monthly amounts in rupees. Earnings are prorated by payable days; PF is on the earned basic, ESI on the earned gross."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="structure-form" disabled={save.isPending}>
            Save salary structure
          </Button>
        </>
      }
    >
      <form id="structure-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Salary structure not saved">
            {formError}
          </Alert>
        )}
        {!structure && (
          <Field label="Staff member" htmlFor="struct-staff" required error={errors.staffId?.message}>
            <Controller control={control} name="staffId" render={({ field }) => <StaffPicker id="struct-staff" value={field.value} invalid={!!errors.staffId} onChange={(id) => field.onChange(id)} />} />
          </Field>
        )}
        <Field label="Basic (monthly)" htmlFor="struct-basic" required error={errors.basic?.message}>
          <Input id="struct-basic" inputMode="decimal" className="font-mono" invalid={!!errors.basic} {...register("basic")} />
        </Field>
        {lines("allowances", allowances, "Allowances")}
        {lines("deductions", deductions, "Deductions")}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="PF (% of basic)" htmlFor="struct-pf" error={errors.pfPercent?.message}>
            <Input id="struct-pf" inputMode="decimal" className="font-mono" invalid={!!errors.pfPercent} {...register("pfPercent")} />
          </Field>
          <Field label="ESI (% of gross)" htmlFor="struct-esi" error={errors.esiPercent?.message}>
            <Input id="struct-esi" inputMode="decimal" className="font-mono" invalid={!!errors.esiPercent} {...register("esiPercent")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

function NewRunDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const create = useCreateRun();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RunFormValues>({ resolver: zodResolver(runSchema), defaultValues: { month: "" } });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(runToBody(values), {
      onSuccess: (run) => {
        toast(`Payroll ${run.runNumber} computed`);
        onCreated(run.id);
      },
      onError: (error) => setFormError(error.message),
    });
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Run payroll"
      description="Makes a draft payslip for everyone with a salary structure, from the month's attendance and leave."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="run-form" disabled={create.isPending}>
            Run payroll
          </Button>
        </>
      }
    >
      <form id="run-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Payroll not run">
            {formError}
          </Alert>
        )}
        <Field label="Month" htmlFor="run-month" required error={errors.month?.message}>
          <MonthPicker id="run-month" className="font-mono" invalid={!!errors.month} {...register("month")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function PayrollPage() {
  const router = useRouter();
  const onOpenRun = (id: string) => router.push(`/hr/payroll/${id}`);
  const { hospital } = useSessionInfo();
  const canManage = usePermission("hr.payroll.manage");
  const [runPage, setRunPage] = useState(1);
  const [structPage, setStructPage] = useState(1);
  const runs = useRuns({ page: runPage, pageSize: 12 });
  const structures = useStructures({ page: structPage, pageSize: 25 });
  const [editing, setEditing] = useState<HrSalaryStructure | null | undefined>(undefined);
  const [running, setRunning] = useState(false);
  const money = (m: number) => formatMoney(m, hospital.currency);
  const runColumns: Column<HrPayrollRun>[] = [
    { key: "no", header: "Run", cell: (r) => <span className="font-mono">{r.runNumber}</span> },
    { key: "period", header: "Month", cell: periodLabel },
    { key: "status", header: "Status", cell: (r) => <StatusPill tone={r.status === "FINALISED" ? "success" : "warning"}>{r.status === "FINALISED" ? "Finalised" : "Draft"}</StatusPill> },
    { key: "gross", header: "Gross", numeric: true, cell: (r) => money(r.grossMinor) },
    { key: "net", header: "Net", numeric: true, cell: (r) => money(r.netMinor) },
  ];
  const structColumns: Column<HrSalaryStructure>[] = [
    { key: "staff", header: "Staff", cell: (s) => <span className="font-medium">{s.staff.name ?? "—"}</span> },
    { key: "basic", header: "Basic", numeric: true, cell: (s) => money(s.basicMinor) },
    { key: "allow", header: "Allowances", numeric: true, cell: (s) => money(s.allowances.reduce((a, b) => a + b.amountMinor, 0)) },
    { key: "pf", header: "PF", cell: (s) => formatRate(s.pfRateBp) },
    { key: "esi", header: "ESI", cell: (s) => formatRate(s.esiRateBp) },
  ];
  return (
    <>
      <PageHeader
        title="Payroll"
        description="Monthly runs are drafts until finalised; a finalised run is locked."
        actions={
          canManage && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>
                <Plus size={18} aria-hidden /> Set salary structure
              </Button>
              <Button onClick={() => setRunning(true)}>Run payroll</Button>
            </div>
          )
        }
      />
      <DataTable
        caption="Payroll runs"
        columns={runColumns}
        rows={runs.data?.data}
        rowKey={(r) => r.id}
        loading={runs.isPending}
        error={runs.error?.message}
        emptyMessage="No payroll has been run yet."
        actions={(r) => (
          <Button size="sm" variant="secondary" onClick={() => onOpenRun(r.id)}>
            Open
          </Button>
        )}
        pagination={runs.data && { ...runs.data.meta, onPageChange: setRunPage }}
      />
      <DataTable
        caption="Salary structures"
        columns={structColumns}
        rows={structures.data?.data}
        rowKey={(s) => s.id}
        loading={structures.isPending}
        error={structures.error?.message}
        emptyMessage="No salary structures yet. Set one for each paid staff member."
        actions={(s) =>
          canManage ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>
              Edit
            </Button>
          ) : null
        }
        pagination={structures.data && { ...structures.data.meta, onPageChange: setStructPage }}
      />
      {editing !== undefined && <SalaryStructureDialog structure={editing} onClose={() => setEditing(undefined)} />}
      {running && (
        <NewRunDialog
          onClose={() => setRunning(false)}
          onCreated={(id) => {
            setRunning(false);
            onOpenRun(id);
          }}
        />
      )}
    </>
  );
}

export function PayrollRunPage({ runId }: { runId: string }) {
  const { hospital } = useSessionInfo();
  const canManage = usePermission("hr.payroll.manage");
  const run = useRun(runId);
  const action = useRunAction();
  const [error, setError] = useState<string | null>(null);
  const showLoading = useMinimumLoading(run.isPending);
  if (showLoading || run.isPending) return <PageSkeleton />;
  if (run.error) return <Alert tone="critical" title="Payroll run could not load">{run.error.message}</Alert>;
  const r = run.data;
  const money = (m: number) => formatMoney(m, hospital.currency);
  const act = (kind: "recompute" | "finalise") => {
    setError(null);
    action.mutate({ run: r, action: kind }, { onSuccess: () => toast(kind === "recompute" ? "Payroll recomputed" : "Payroll finalised"), onError: (e) => setError(e.message) });
  };
  const columns: Column<HrPayslip>[] = [
    { key: "staff", header: "Staff", cell: (p) => <span className="font-medium">{p.staffName}</span> },
    { key: "days", header: "Payable days", numeric: true, cell: (p) => `${p.payableDays} / ${p.daysInMonth}` },
    { key: "absent", header: "Absent", numeric: true, cell: (p) => p.absentDays },
    { key: "unpaid", header: "Unpaid leave", numeric: true, cell: (p) => p.unpaidLeaveDays },
    { key: "gross", header: "Gross", numeric: true, cell: (p) => money(p.grossMinor) },
    { key: "ded", header: "Deductions", numeric: true, cell: (p) => money(p.totalDeductionsMinor) },
    { key: "net", header: "Net pay", numeric: true, cell: (p) => <span className="font-semibold">{money(p.netMinor)}</span> },
  ];
  return (
    <>
      <PageHeader
        title={`Payroll ${periodLabel(r)}`}
        description={`${r.runNumber}. ${r.status === "FINALISED" ? `Finalised ${formatDateTime(r.finalisedAt, hospital.timezone)}; locked.` : "Draft: recompute after correcting attendance or leave, then finalise."}`}
        actions={
          <div className="flex gap-2">
            <Link href="/hr/payroll" className={buttonClass("secondary")}>
              Back to payroll
            </Link>
            {canManage && r.status === "DRAFT" && (
              <>
                <Button variant="secondary" onClick={() => act("recompute")} disabled={action.isPending}>
                  Recompute
                </Button>
                <Button onClick={() => act("finalise")} disabled={action.isPending}>
                  Finalise payroll
                </Button>
              </>
            )}
          </div>
        }
      />
      {error && (
        <Alert tone="warning" title="Not changed">
          {error}
        </Alert>
      )}
      <Card title="Totals">
        <p className="font-mono">
          Gross {money(r.grossMinor)}, net {money(r.netMinor)}, {r.payslips.length} payslips
        </p>
      </Card>
      <DataTable
        caption="Payslips"
        columns={columns}
        rows={r.payslips}
        rowKey={(p) => p.id}
        emptyMessage="No payslips. Set salary structures, then recompute."
        rowHref={(p) => `/hr/payroll/payslips/${p.id}`}
      />
    </>
  );
}

export function PayslipPrintPage({ payslipId }: { payslipId: string }) {
  const { hospital: session } = useSessionInfo();
  const payslip = usePayslip(payslipId);
  const hospital = useHospital();
  const showLoading = useMinimumLoading(payslip.isPending || hospital.isPending);
  if (showLoading || payslip.isPending || hospital.isPending) return <PageSkeleton />;
  if (payslip.error || hospital.error) return <Alert tone="critical" title="Payslip could not load">{(payslip.error ?? hospital.error)?.message}</Alert>;
  const p = payslip.data;
  const money = (m: number) => formatMoney(m, session.currency);
  return (
    <PrintLayout hospital={hospital.data} title="Payslip" subtitle={`${periodLabel(p.run)}${p.run.status === "DRAFT" ? " (draft)" : ""}`} backHref={`/hr/payroll/${p.runId}`} backLabel="Back to payroll run">
      <div className="flex flex-col gap-4 text-[10pt]">
        <p>
          <span className="font-semibold">{p.staffName}</span>. Payable days {p.payableDays} of {p.daysInMonth} (absent {p.absentDays}, unpaid leave {p.unpaidLeaveDays}).
        </p>
        <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          {[
            { title: "Earnings", items: p.earnings, total: p.grossMinor, totalLabel: "Gross" },
            { title: "Deductions", items: p.deductions, total: p.totalDeductionsMinor, totalLabel: "Total deductions" },
          ].map((section) => (
            <table key={section.title} className="w-full border border-border">
              <caption className="p-1 text-left font-semibold">{section.title}</caption>
              <tbody>
                {section.items.map((i) => (
                  <tr key={i.name} className="border-t border-border">
                    <td className="p-1">{i.name}</td>
                    <td className="p-1 text-right font-mono">{money(i.amountMinor)}</td>
                  </tr>
                ))}
                <tr className="border-t border-border font-semibold">
                  <td className="p-1">{section.totalLabel}</td>
                  <td className="p-1 text-right font-mono">{money(section.total)}</td>
                </tr>
              </tbody>
            </table>
          ))}
        </div>
        <p className="text-right text-[12pt] font-semibold">
          Net pay <span className="font-mono">{money(p.netMinor)}</span>
        </p>
      </div>
    </PrintLayout>
  );
}
