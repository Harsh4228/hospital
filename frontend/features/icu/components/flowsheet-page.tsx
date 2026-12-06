"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select, Textarea } from "@/shared/components/field";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDateTime, formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddIcuEntry, useFlowsheet, useMarkIcuEntryError } from "../hooks/use-icu";
import { icuEntrySchema, markErrorSchema, recentHours, toEntryBody, type IcuEntryFormInput, type IcuEntryFormValues } from "../schemas/icu-schemas";
import { FLAG_WORD, FLOWSHEET_ROWS, VENT_MODES, type FlaggedReading, type IcuEntry } from "../types";

const clock = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

const FIELDS: { name: Exclude<keyof IcuEntryFormInput, "recordedAt" | "ventMode" | "note">; label: string; unit: string }[] = [
  { name: "heartRate", label: "Heart rate", unit: "/min" },
  { name: "systolic", label: "BP systolic", unit: "mmHg" },
  { name: "diastolic", label: "BP diastolic", unit: "mmHg" },
  { name: "spo2", label: "SpO2", unit: "%" },
  { name: "respRate", label: "Resp. rate", unit: "/min" },
  { name: "temperatureC", label: "Temperature", unit: "°C" },
  { name: "gcs", label: "GCS", unit: "3 to 15" },
  { name: "urineMl", label: "Urine this hour", unit: "ml" },
];

const VENT_FIELDS: typeof FIELDS = [
  { name: "fio2", label: "FiO2", unit: "%" },
  { name: "peep", label: "PEEP", unit: "cmH2O" },
  { name: "tidalVolumeMl", label: "Tidal volume", unit: "ml" },
  { name: "ventRate", label: "Vent rate", unit: "/min" },
];

function ChartHourDialog({ admissionId, open, onClose, timeZone }: { admissionId: string; open: boolean; onClose: () => void; timeZone: string }) {
  const add = useAddIcuEntry(admissionId);
  const [formError, setFormError] = useState<string | null>(null);
  // Fixed when the dialog opens (it mounts on open), so the hour options do not shift mid-entry.
  const [hours] = useState(() => recentHours(timeZone, new Date(), 24));
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<IcuEntryFormInput, unknown, IcuEntryFormValues>({
    resolver: zodResolver(icuEntrySchema),
    defaultValues: { recordedAt: hours[0]!.toISOString(), heartRate: "", systolic: "", diastolic: "", spo2: "", respRate: "", temperatureC: "", gcs: "", urineMl: "", ventMode: "", fio2: "", peep: "", tidalVolumeMl: "", ventRate: "", note: "" },
  });

  const submit = handleSubmit((values) => {
    setFormError(null);
    add.mutate(toEntryBody(values), {
      onSuccess: () => {
        toast("Hour charted");
        reset();
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["recordedAt", ...FIELDS.map((f) => f.name), ...VENT_FIELDS.map((f) => f.name), "ventMode", "note"])),
    });
  });

  const numberField = (f: (typeof FIELDS)[number]) => (
    <Field key={f.name} label={f.label} htmlFor={`icu-${f.name}`} hint={f.unit} error={errors[f.name]?.message}>
      <Input id={`icu-${f.name}`} inputMode="decimal" className="font-mono" autoComplete="off" invalid={!!errors[f.name]} {...register(f.name)} />
    </Field>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Chart the hour"
      description="Leave a reading empty if it was not measured. Values outside the normal range are saved and flagged."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="icu-entry-form" disabled={add.isPending}>
            Save readings
          </Button>
        </>
      }
    >
      <form id="icu-entry-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Readings not saved">
            {formError}
          </Alert>
        )}
        <Field label="Hour" htmlFor="icu-hour" required error={errors.recordedAt?.message}>
          <Select id="icu-hour" className="font-mono" {...register("recordedAt")}>
            {hours.map((h) => (
              <option key={h.toISOString()} value={h.toISOString()}>
                {formatDateTime(h.toISOString(), timeZone)}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="grid gap-4 sm:grid-cols-4">
          <legend className="mb-2 text-label font-semibold text-ink">Vitals and output</legend>
          {FIELDS.map(numberField)}
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-5">
          <legend className="mb-2 text-label font-semibold text-ink">Ventilator, if ventilated</legend>
          <Field label="Mode" htmlFor="icu-ventMode">
            <Select id="icu-ventMode" {...register("ventMode")}>
              <option value="">Not ventilated</option>
              {VENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          {VENT_FIELDS.map(numberField)}
        </fieldset>
        <Field label="Note" htmlFor="icu-note" error={errors.note?.message}>
          <Textarea id="icu-note" rows={2} maxLength={500} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function MarkErrorDialog({ admissionId, entry, onClose, timeZone }: { admissionId: string; entry: IcuEntry | null; onClose: () => void; timeZone: string }) {
  const mark = useMarkIcuEntryError(admissionId);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(markErrorSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) => {
    if (!entry) return;
    mark.mutate(
      { entry, reason },
      {
        onSuccess: () => {
          toast("Entry marked entered in error");
          reset();
          onClose();
        },
      },
    );
  });
  return (
    <Dialog
      open={entry !== null}
      onClose={onClose}
      title="Mark entered in error"
      description={entry ? `The ${clock(entry.recordedAt, timeZone)} readings stay on the chart, struck out, with your reason.` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="icu-error-form" disabled={mark.isPending}>
            Mark in error
          </Button>
        </>
      }
    >
      <form id="icu-error-form" onSubmit={submit} noValidate>
        {mark.error && (
          <Alert tone="warning" title="Not marked">
            {mark.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="icu-error-reason" required error={errors.reason?.message}>
          <Input id="icu-error-reason" maxLength={300} invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

function Cell({ entry, row }: { entry: IcuEntry; row: (typeof FLOWSHEET_ROWS)[number] }) {
  const value = entry[row.key];
  if (value === null || value === undefined || value === "") return <span className="text-ink-muted">·</span>;
  const flag = entry.flags[row.key as FlaggedReading];
  const content: ReactNode = (
    <span className={entry.enteredInError ? "text-ink-muted line-through" : flag ? "font-semibold text-ink" : undefined}>
      {String(value)}
    </span>
  );
  if (!flag || entry.enteredInError) return content;
  // Never colour alone: the flag word sits under the value.
  return (
    <span className="flex flex-col items-end">
      {content}
      <span className="rounded-sm bg-warning-soft px-1 text-[11px] font-medium text-ink">{FLAG_WORD[flag]}</span>
    </span>
  );
}

// The hourly flowsheet: hours across, readings down, values in mono. Out-of-range readings carry
// "Low" or "High"; entries in error stay struck out.
export function FlowsheetPage({ admissionId, renderPatient }: { admissionId: string; renderPatient?: (patientId: string) => ReactNode }) {
  const { hospital } = useSessionInfo();
  const today = todayIn(hospital.timezone);
  const [day, setDay] = useState(today);
  const [charting, setCharting] = useState(false);
  const [inError, setInError] = useState<IcuEntry | null>(null);
  const canChart = usePermission("icu.chart");
  const { data, isPending, error, isFetching } = useFlowsheet(admissionId, day);

  if (isPending) return <ContentSkeleton />;
  if (error || !data)
    return (
      <Alert tone="warning" title="The chart could not be loaded">
        Check the admission and try again.
      </Alert>
    );

  const open = data.admission.status === "ADMITTED";
  const entries = data.entries;
  const groups: { key: "vitals" | "output" | "ventilator"; label: string }[] = [
    { key: "vitals", label: "Vitals" },
    { key: "output", label: "Output" },
    { key: "ventilator", label: "Ventilator" },
  ];

  return (
    <div className="flex flex-col gap-6">
      {data.patient.id && renderPatient?.(data.patient.id)}
      <PageHeader
        title="ICU flowsheet"
        description={`${data.admission.wardName}, bed ${data.admission.bedCode}. Admission ${data.admission.admissionNumber}.`}
        actions={
          canChart && open ? (
            <Button onClick={() => setCharting(true)}>
              <Plus size={18} aria-hidden /> Chart the hour
            </Button>
          ) : undefined
        }
      />
      {!open && (
        <Alert tone="info" title="Chart closed">
          This patient has been discharged. The chart can be read but not added to.
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">
            <ChevronLeft size={18} aria-hidden />
          </Button>
          <span className="min-w-32 text-center font-medium">{day === today ? `Today, ${formatDay(day)}` : formatDay(day)}</span>
          <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, 1))} disabled={day >= today} aria-label="Next day">
            <ChevronRight size={18} aria-hidden />
          </Button>
          {isFetching && <span className="text-label text-ink-muted">Updating…</span>}
        </div>
        <dl className="flex gap-6 text-label">
          <div>
            <dt className="text-ink-muted">Hours charted</dt>
            <dd className="font-mono text-body">{data.totals.hoursCharted}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Urine today</dt>
            <dd className="font-mono text-body">{data.totals.urineMl} ml</dd>
          </div>
        </dl>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-md border border-border p-8 text-center text-ink-muted">
          Nothing charted on this day.{canChart && open && day === today ? " Use Chart the hour to add the first readings." : ""}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-max min-w-full border-collapse text-body">
            <caption className="sr-only">ICU flowsheet for {formatDay(day)}</caption>
            <thead>
              <tr className="border-b border-border bg-surface-sunken">
                <th scope="col" className="sticky left-0 z-10 bg-surface-sunken px-3 py-2 text-left text-label font-semibold">
                  Reading
                </th>
                {entries.map((e) => (
                  <th key={e.id} scope="col" className="px-3 py-2 text-right align-bottom">
                    <span className={`block font-mono text-label ${e.enteredInError ? "text-ink-muted line-through" : ""}`}>{clock(e.recordedAt, data.timezone)}</span>
                    {e.enteredInError ? (
                      <StatusPill tone="neutral">In error</StatusPill>
                    ) : (
                      canChart &&
                      open && (
                        <Button variant="ghost" size="sm" onClick={() => setInError(e)} className="mt-1">
                          Mark in error
                        </Button>
                      )
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => {
              const rows = FLOWSHEET_ROWS.filter((r) => r.group === g.key);
              if (g.key === "ventilator" && !entries.some((e) => e.ventMode)) return null;
              return (
                <tbody key={g.key} className="border-b border-border last:border-b-0">
                  <tr>
                    <th colSpan={entries.length + 1} scope="colgroup" className="sticky left-0 bg-surface px-3 pt-3 pb-1 text-left text-label font-semibold text-ink-muted">
                      {g.label}
                    </th>
                  </tr>
                  {rows.map((row) => (
                    <tr key={row.key} className="border-t border-border/60">
                      <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-1.5 text-left font-normal whitespace-nowrap">
                        {row.label} {row.unit && <span className="text-label text-ink-muted">{row.unit}</span>}
                      </th>
                      {entries.map((e) => (
                        <td key={e.id} className="px-3 py-1.5 text-right font-mono">
                          <Cell entry={e} row={row} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {entries.some((e) => e.note || e.errorReason) && (
        <section aria-labelledby="icu-notes" className="flex flex-col gap-2">
          <h2 id="icu-notes" className="text-body font-semibold">
            Notes
          </h2>
          <ul className="flex flex-col gap-1">
            {entries
              .filter((e) => e.note || e.errorReason)
              .map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="font-mono text-label text-ink-muted">{clock(e.recordedAt, data.timezone)}</span>
                  <span>
                    {e.note}
                    {e.errorReason && <span className="text-ink-muted"> Entered in error: {e.errorReason}</span>}
                    {e.recordedBy && <span className="text-label text-ink-muted"> by {e.recordedBy}</span>}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {canChart && open && <ChartHourDialog admissionId={admissionId} open={charting} onClose={() => setCharting(false)} timeZone={hospital.timezone} />}
      <MarkErrorDialog admissionId={admissionId} entry={inError} onClose={() => setInError(null)} timeZone={hospital.timezone} />
    </div>
  );
}
