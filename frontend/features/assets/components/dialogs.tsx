"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useActiveDepartments } from "@/features/settings";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/components/field";
import { DatePicker } from "@/shared/components/date-picker";
import { applyApiErrors } from "@/shared/lib/forms";
import { toast } from "@/shared/lib/toast";
import { useAssets, useAssignBreakdown, useCondemnAsset, useCreateAsset, useCreateSchedule, useRecordCalibration, useRecordVisit, useReportBreakdown, useResolveBreakdown } from "../hooks/use-assets";
import {
  assetSchema,
  assetToBody,
  assignSchema,
  calibrationSchema,
  calibrationToBody,
  reasonSchema,
  reportSchema,
  resolveSchema,
  resolveToBody,
  scheduleSchema,
  scheduleToBody,
  visitSchema,
  visitToBody,
  type AssetFormInput,
  type AssetFormValues,
  type CalibrationFormInput,
  type CalibrationFormValues,
  type ResolveFormInput,
  type ResolveFormValues,
  type ScheduleFormInput,
  type ScheduleFormValues,
  type VisitFormInput,
  type VisitFormValues,
} from "../schemas/assets-schemas";
import { CATEGORIES, CATEGORY_LABELS, type Asset, type AssetCategory, type Breakdown, type PmSchedule } from "../types";

function Footer({ form, label, pending, onClose, danger = false }: { form: string; label: string; pending: boolean; onClose: () => void; danger?: boolean }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" form={form} variant={danger ? "danger" : "primary"} disabled={pending}>
        {label}
      </Button>
    </>
  );
}

function FormError({ title, message }: { title: string; message: string | null | undefined }) {
  return message ? (
    <Alert tone="warning" title={title}>
      {message}
    </Alert>
  ) : null;
}

// ---- Register asset ----------------------------------------------------------------------------

export function RegisterAssetDialog({ onClose }: { onClose: (asset?: Asset) => void }) {
  const create = useCreateAsset();
  const departments = useActiveDepartments();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AssetFormInput, unknown, AssetFormValues>({
    resolver: zodResolver(assetSchema),
    defaultValues: {
      name: "",
      category: "" as AssetCategory,
      make: "",
      model: "",
      serialNumber: "",
      departmentId: "",
      location: "",
      supplier: "",
      purchaseDate: "",
      cost: "",
      salvage: "",
      usefulLifeYears: "",
      warrantyEndsOn: "",
      amcEndsOn: "",
    },
  });
  const submit = handleSubmit((values) => {
    setFormError(null);
    create.mutate(assetToBody(values), {
      onSuccess: (a) => {
        toast(`Asset ${a.assetTag} registered`);
        onClose(a);
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["name", "category", "purchaseDate", "warrantyEndsOn"])),
    });
  });
  return (
    <Dialog open onClose={() => onClose()} title="Register asset" description="The asset tag is given on saving." footer={<Footer form="asset-form" label="Register asset" pending={create.isPending} onClose={() => onClose()} />}>
      <form id="asset-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Asset not registered" message={formError} />
        <Field label="Name" htmlFor="asset-name" required error={errors.name?.message}>
          <Input id="asset-name" invalid={!!errors.name} {...register("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="asset-category" required error={errors.category?.message}>
            <Select id="asset-category" invalid={!!errors.category} {...register("category")}>
              <option value="">Choose</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Department" htmlFor="asset-dept">
            <Select id="asset-dept" {...register("departmentId")}>
              <option value="">None</option>
              {departments.data?.data.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Make" htmlFor="asset-make">
            <Input id="asset-make" {...register("make")} />
          </Field>
          <Field label="Model" htmlFor="asset-model">
            <Input id="asset-model" {...register("model")} />
          </Field>
          <Field label="Serial number" htmlFor="asset-serial">
            <Input id="asset-serial" className="font-mono" {...register("serialNumber")} />
          </Field>
          <Field label="Location" htmlFor="asset-location">
            <Input id="asset-location" {...register("location")} />
          </Field>
          <Field label="Supplier" htmlFor="asset-supplier">
            <Input id="asset-supplier" {...register("supplier")} />
          </Field>
          <Field label="Purchase date" htmlFor="asset-purchased" error={errors.purchaseDate?.message}>
            <DatePicker id="asset-purchased" className="font-mono" {...register("purchaseDate")} />
          </Field>
          <Field label="Cost (Rs)" htmlFor="asset-cost" error={errors.cost?.message}>
            <Input id="asset-cost" inputMode="decimal" className="font-mono" invalid={!!errors.cost} {...register("cost")} />
          </Field>
          <Field label="Salvage value (Rs)" htmlFor="asset-salvage" error={errors.salvage?.message}>
            <Input id="asset-salvage" inputMode="decimal" className="font-mono" invalid={!!errors.salvage} {...register("salvage")} />
          </Field>
          <Field label="Useful life (years)" htmlFor="asset-life" hint="For straight-line depreciation" error={errors.usefulLifeYears?.message}>
            <Input id="asset-life" inputMode="numeric" className="font-mono" {...register("usefulLifeYears")} />
          </Field>
          <Field label="Warranty ends" htmlFor="asset-warranty" error={errors.warrantyEndsOn?.message}>
            <DatePicker id="asset-warranty" className="font-mono" {...register("warrantyEndsOn")} />
          </Field>
          <Field label="AMC ends" htmlFor="asset-amc">
            <DatePicker id="asset-amc" className="font-mono" {...register("amcEndsOn")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

// ---- Condemn -----------------------------------------------------------------------------------

export function CondemnAssetDialog({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const condemn = useCondemnAsset();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof reasonSchema>, unknown, z.output<typeof reasonSchema>>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) =>
    condemn.mutate(
      { asset, reason },
      {
        onSuccess: () => {
          toast(`${asset.assetTag} condemned`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Condemn ${asset.assetTag}?`}
      description="It is taken out of service for good. It stays on the register with your reason."
      footer={<Footer form="condemn-form" label="Condemn asset" danger pending={condemn.isPending} onClose={onClose} />}
    >
      <form id="condemn-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        <FormError title="Not condemned" message={condemn.error?.message} />
        <Field label="Reason" htmlFor="condemn-reason" required error={errors.reason?.message} hint="e.g. Beyond economical repair">
          <Input id="condemn-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// ---- PM schedule and visit ---------------------------------------------------------------------

export function AddScheduleDialog({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const create = useCreateSchedule(asset.id);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ScheduleFormInput, unknown, ScheduleFormValues>({ resolver: zodResolver(scheduleSchema), defaultValues: { title: "", frequencyDays: "90", nextDueOn: "", checklist: "" } });
  const submit = handleSubmit((values) =>
    create.mutate(scheduleToBody(values), {
      onSuccess: () => {
        toast("Maintenance schedule added");
        onClose();
      },
    }),
  );
  return (
    <Dialog open onClose={onClose} title={`Add maintenance: ${asset.assetTag}`} footer={<Footer form="schedule-form" label="Add schedule" pending={create.isPending} onClose={onClose} />}>
      <form id="schedule-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Not added" message={create.error?.message} />
        <Field label="Maintenance" htmlFor="pm-title" required error={errors.title?.message} hint="e.g. Quarterly preventive maintenance">
          <Input id="pm-title" invalid={!!errors.title} {...register("title")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Every (days)" htmlFor="pm-freq" required error={errors.frequencyDays?.message}>
            <Input id="pm-freq" inputMode="numeric" className="font-mono" {...register("frequencyDays")} />
          </Field>
          <Field label="First due" htmlFor="pm-due" required error={errors.nextDueOn?.message}>
            <DatePicker id="pm-due" className="font-mono" {...register("nextDueOn")} />
          </Field>
        </div>
        <Field label="Checklist" htmlFor="pm-checklist" hint="One check per line">
          <Textarea id="pm-checklist" {...register("checklist")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function RecordVisitDialog({ schedule, today, onClose }: { schedule: PmSchedule; today: string; onClose: () => void }) {
  const record = useRecordVisit(schedule.id);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<VisitFormInput, unknown, VisitFormValues>({
    resolver: zodResolver(visitSchema),
    defaultValues: { doneOn: today, results: schedule.checklist.map((item) => ({ item, ok: true })), vendor: "", cost: "", notes: "" },
  });
  const submit = handleSubmit((values) =>
    record.mutate(visitToBody(values, schedule.version), {
      onSuccess: (s) => {
        toast(`Maintenance recorded. Next due ${s.nextDueOn}`);
        onClose();
      },
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Record maintenance: ${schedule.asset.assetTag}`}
      description={`${schedule.title}, every ${schedule.frequencyDays} days. The next due date moves on from the visit date.`}
      footer={<Footer form="visit-form" label="Record visit" pending={record.isPending} onClose={onClose} />}
    >
      <form id="visit-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Visit not recorded" message={record.error?.message} />
        <Field label="Done on" htmlFor="visit-date" required error={errors.doneOn?.message}>
          <DatePicker id="visit-date" className="font-mono" {...register("doneOn")} />
        </Field>
        {schedule.checklist.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-label font-medium">Checks passed</legend>
            {schedule.checklist.map((item, i) => (
              <Checkbox key={item} id={`visit-check-${i}`} label={item} {...register(`results.${i}.ok`)} />
            ))}
          </fieldset>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vendor (optional)" htmlFor="visit-vendor">
            <Input id="visit-vendor" {...register("vendor")} />
          </Field>
          <Field label="Cost (Rs)" htmlFor="visit-cost" error={errors.cost?.message}>
            <Input id="visit-cost" inputMode="decimal" className="font-mono" invalid={!!errors.cost} {...register("cost")} />
          </Field>
        </div>
        <Field label="Notes (optional)" htmlFor="visit-notes">
          <Input id="visit-notes" {...register("notes")} />
        </Field>
      </form>
    </Dialog>
  );
}

// ---- Breakdowns --------------------------------------------------------------------------------

export function ReportBreakdownDialog({ asset, onClose }: { asset?: Asset; onClose: () => void }) {
  const report = useReportBreakdown();
  const [search, setSearch] = useState("");
  const options = useAssets({ page: 1, pageSize: 50, search: search || undefined }, !asset);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof reportSchema>, unknown, z.output<typeof reportSchema>>({ resolver: zodResolver(reportSchema), defaultValues: { assetId: asset?.id ?? "", description: "" } });
  const submit = handleSubmit((values) =>
    report.mutate(values, {
      onSuccess: (b) => {
        toast(`Breakdown of ${b.asset.assetTag} reported`);
        onClose();
      },
    }),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title="Report a breakdown"
      description="Biomedical engineering is told at once. A working asset is marked out of order."
      footer={<Footer form="report-form" label="Report breakdown" pending={report.isPending} onClose={onClose} />}
    >
      <form id="report-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Not reported" message={report.error?.message} />
        {asset ? (
          <p className="text-label">
            <span className="font-mono">{asset.assetTag}</span> {asset.name}
          </p>
        ) : (
          <>
            <Field label="Find the asset" htmlFor="report-search">
              <Input id="report-search" placeholder="Tag, name or serial number" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
            <Field label="Asset" htmlFor="report-asset" required error={errors.assetId?.message}>
              <Select id="report-asset" invalid={!!errors.assetId} {...register("assetId")}>
                <option value="">Choose</option>
                {options.data?.data
                  .filter((a) => a.status !== "CONDEMNED")
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.assetTag} {a.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </>
        )}
        <Field label="What is wrong" htmlFor="report-description" required error={errors.description?.message}>
          <Textarea id="report-description" rows={3} {...register("description")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function AssignBreakdownDialog({ breakdown, onClose }: { breakdown: Breakdown; onClose: () => void }) {
  const assign = useAssignBreakdown();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof assignSchema>, unknown, z.output<typeof assignSchema>>({ resolver: zodResolver(assignSchema), defaultValues: { assignedTo: breakdown.assignedTo ?? "" } });
  const submit = handleSubmit(({ assignedTo }) =>
    assign.mutate(
      { breakdown, assignedTo },
      {
        onSuccess: () => {
          toast("Breakdown assigned");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog open onClose={onClose} title={`Assign: ${breakdown.asset.assetTag}`} footer={<Footer form="assign-form" label="Assign" pending={assign.isPending} onClose={onClose} />}>
      <form id="assign-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        <FormError title="Not assigned" message={assign.error?.message} />
        <Field label="Engineer or vendor" htmlFor="assign-to" required error={errors.assignedTo?.message}>
          <Input id="assign-to" invalid={!!errors.assignedTo} {...register("assignedTo")} />
        </Field>
      </form>
    </Dialog>
  );
}

export function ResolveBreakdownDialog({ breakdown, onClose }: { breakdown: Breakdown; onClose: () => void }) {
  const resolve = useResolveBreakdown();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResolveFormInput, unknown, ResolveFormValues>({ resolver: zodResolver(resolveSchema), defaultValues: { resolution: "", vendor: breakdown.assignedTo ?? "", cost: "" } });
  const submit = handleSubmit((values) =>
    resolve.mutate(
      { id: breakdown.id, body: resolveToBody(values, breakdown.version) },
      {
        onSuccess: (b) => {
          toast(`Breakdown resolved after ${b.downtimeMinutes ?? 0} minutes`);
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Resolve: ${breakdown.asset.assetTag}`}
      description="Downtime is counted from the report to now."
      footer={<Footer form="resolve-form" label="Resolve breakdown" pending={resolve.isPending} onClose={onClose} />}
    >
      <form id="resolve-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Not resolved" message={resolve.error?.message} />
        <Field label="What was done" htmlFor="resolve-text" required error={errors.resolution?.message}>
          <Textarea id="resolve-text" rows={3} {...register("resolution")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vendor (optional)" htmlFor="resolve-vendor">
            <Input id="resolve-vendor" {...register("vendor")} />
          </Field>
          <Field label="Repair cost (Rs)" htmlFor="resolve-cost" error={errors.cost?.message}>
            <Input id="resolve-cost" inputMode="decimal" className="font-mono" invalid={!!errors.cost} {...register("cost")} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

// ---- Calibration -------------------------------------------------------------------------------

export function RecordCalibrationDialog({ asset, today, onClose }: { asset: Asset; today: string; onClose: () => void }) {
  const record = useRecordCalibration(asset.id);
  const [file, setFile] = useState<File | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CalibrationFormInput, unknown, CalibrationFormValues>({
    resolver: zodResolver(calibrationSchema),
    defaultValues: { calibratedOn: today, dueOn: "", agency: "", certificateNumber: "", result: "" as "PASS", notes: "" },
  });
  const submit = handleSubmit((values) =>
    record.mutate(
      { body: calibrationToBody(values), file },
      {
        onSuccess: () => {
          toast("Calibration recorded");
          onClose();
        },
      },
    ),
  );
  return (
    <Dialog open onClose={onClose} title={`Record calibration: ${asset.assetTag}`} footer={<Footer form="calibration-form" label="Record calibration" pending={record.isPending} onClose={onClose} />}>
      <form id="calibration-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError title="Calibration not recorded" message={record.error?.message} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Calibrated on" htmlFor="cal-on" required error={errors.calibratedOn?.message}>
            <DatePicker id="cal-on" className="font-mono" {...register("calibratedOn")} />
          </Field>
          <Field label="Next due" htmlFor="cal-due" required error={errors.dueOn?.message}>
            <DatePicker id="cal-due" className="font-mono" {...register("dueOn")} />
          </Field>
          <Field label="Result" htmlFor="cal-result" required error={errors.result?.message}>
            <Select id="cal-result" invalid={!!errors.result} {...register("result")}>
              <option value="">Choose</option>
              <option value="PASS">Pass</option>
              <option value="FAIL">Fail</option>
            </Select>
          </Field>
          <Field label="Agency" htmlFor="cal-agency">
            <Input id="cal-agency" {...register("agency")} />
          </Field>
          <Field label="Certificate number" htmlFor="cal-cert">
            <Input id="cal-cert" className="font-mono" {...register("certificateNumber")} />
          </Field>
          <Field label="Certificate file (PDF, JPEG or PNG)" htmlFor="cal-file">
            <Input id="cal-file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        </div>
        <Field label="Notes (optional)" htmlFor="cal-notes">
          <Input id="cal-notes" {...register("notes")} />
        </Field>
      </form>
    </Dialog>
  );
}
