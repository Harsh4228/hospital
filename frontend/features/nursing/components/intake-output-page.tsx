"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert } from "@/shared/components/alert";
import { Button } from "@/shared/components/button";
import { DataTable, type Column } from "@/shared/components/data-table";
import { Dialog } from "@/shared/components/dialog";
import { Field, Input, Select } from "@/shared/components/field";
import { DateTimePicker } from "@/shared/components/date-picker";
import { PageHeader } from "@/shared/components/page-header";
import { ContentSkeleton } from "@/shared/components/skeleton";
import { StatusPill } from "@/shared/components/status-pill";
import { usePermission } from "@/shared/hooks/use-permission";
import { applyApiErrors } from "@/shared/lib/forms";
import { formatDay, todayIn } from "@/shared/lib/format";
import { useSessionInfo } from "@/shared/lib/session-context";
import { toast } from "@/shared/lib/toast";
import { useAddIoEntry, useIoChart, useMarkIoError } from "../hooks/use-nursing";
import { instantToLocal, ioEntrySchema, markErrorSchema, toIoEntryBody, type IoEntryFormInput, type IoEntryFormValues } from "../schemas/nursing-schemas";
import { INTAKE_ROUTES, IO_KIND_LABELS, IO_KINDS, IO_ROUTE_LABELS, MAX_ENTRY_ML, OUTPUT_ROUTES, ROUTES_FOR, type IoChart, type IoEntry, type IoKind } from "../types";

const clock = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));
const ml = (n: number) => `${n.toLocaleString("en-IN")} ml`;

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

function AddEntryDialog({ admissionId, onClose, timeZone }: { admissionId: string; onClose: () => void; timeZone: string }) {
  const add = useAddIoEntry(admissionId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<IoEntryFormInput, unknown, IoEntryFormValues>({
    resolver: zodResolver(ioEntrySchema),
    defaultValues: { recordedAt: instantToLocal(new Date(), timeZone), kind: "INTAKE", route: "ORAL", volumeMl: "", note: "" },
  });
  const kind = useWatch({ control, name: "kind" }) as IoKind;

  const submit = handleSubmit((values) => {
    setFormError(null);
    add.mutate(toIoEntryBody(values, timeZone), {
      onSuccess: (e) => {
        toast(`${IO_KIND_LABELS[e.kind]} ${ml(e.volumeMl)} charted`);
        onClose();
      },
      onError: (error) => setFormError(applyApiErrors(error, setError, ["recordedAt", "kind", "route", "volumeMl", "note"])),
    });
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add intake or output"
      description="One measurement per entry. Times are hospital time."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="io-form" disabled={add.isPending}>
            Save entry
          </Button>
        </>
      }
    >
      <form id="io-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && (
          <Alert tone="warning" title="Entry not saved">
            {formError}
          </Alert>
        )}
        <Field label="Time" htmlFor="io-time" required error={errors.recordedAt?.message} hint="Up to 48 hours back">
          <DateTimePicker id="io-time" className="font-mono" invalid={!!errors.recordedAt} {...register("recordedAt")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Kind" htmlFor="io-kind" required>
            <Select id="io-kind" {...register("kind", { onChange: (e) => setValue("route", ROUTES_FOR[e.target.value as IoKind][0]!) })}>
              {IO_KINDS.map((k) => (
                <option key={k} value={k}>
                  {IO_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Route" htmlFor="io-route" required error={errors.route?.message}>
            <Select id="io-route" invalid={!!errors.route} {...register("route")}>
              {ROUTES_FOR[kind].map((r) => (
                <option key={r} value={r}>
                  {IO_ROUTE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Volume (ml)" htmlFor="io-volume" required error={errors.volumeMl?.message} hint={`1 to ${MAX_ENTRY_ML}`}>
            <Input id="io-volume" inputMode="numeric" className="font-mono" autoComplete="off" invalid={!!errors.volumeMl} {...register("volumeMl")} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="io-note" error={errors.note?.message} hint="e.g. colour, IV fluid name">
          <Input id="io-note" maxLength={300} {...register("note")} />
        </Field>
      </form>
    </Dialog>
  );
}

function MarkErrorDialog({ admissionId, entry, onClose, timeZone }: { admissionId: string; entry: IoEntry; onClose: () => void; timeZone: string }) {
  const mark = useMarkIoError(admissionId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(markErrorSchema), defaultValues: { reason: "" } });
  const submit = handleSubmit(({ reason }) => mark.mutate({ entry, reason }, { onSuccess: () => (toast("Entry marked entered in error"), onClose()) }));
  return (
    <Dialog
      open
      onClose={onClose}
      title="Mark entered in error"
      description={`The ${clock(entry.recordedAt, timeZone)} entry of ${ml(entry.volumeMl)} stays on the chart, struck out, with your reason. It leaves the totals.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="io-error-form" disabled={mark.isPending}>
            Mark in error
          </Button>
        </>
      }
    >
      <form id="io-error-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {mark.error && (
          <Alert tone="warning" title="Not marked">
            {mark.error.message}
          </Alert>
        )}
        <Field label="Reason" htmlFor="io-error-reason" required error={errors.reason?.message}>
          <Input id="io-error-reason" invalid={!!errors.reason} {...register("reason")} />
        </Field>
      </form>
    </Dialog>
  );
}

// 24-hour totals and the balance. The balance is shown with its sign and a word, never colour alone.
function Totals({ chart }: { chart: IoChart }) {
  const { intake, output, balanceMl } = chart.totals;
  const balanceWord = balanceMl > 0 ? "Positive" : balanceMl < 0 ? "Negative" : "Even";
  const row = (label: string, value: number) => (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-mono">{ml(value)}</dd>
    </div>
  );
  return (
    <section aria-label="24-hour totals" className="grid gap-4 rounded-md border border-border bg-surface p-4 sm:grid-cols-3">
      <dl className="flex flex-col gap-1 text-label">
        <div className="flex justify-between gap-4 text-body font-semibold">
          <dt>Intake</dt>
          <dd className="font-mono">{ml(intake.total)}</dd>
        </div>
        {INTAKE_ROUTES.map((r) => row(IO_ROUTE_LABELS[r], intake[r]))}
      </dl>
      <dl className="flex flex-col gap-1 text-label">
        <div className="flex justify-between gap-4 text-body font-semibold">
          <dt>Output</dt>
          <dd className="font-mono">{ml(output.total)}</dd>
        </div>
        {OUTPUT_ROUTES.map((r) => row(IO_ROUTE_LABELS[r], output[r]))}
      </dl>
      <div className="flex flex-col gap-2">
        <span className="text-label text-ink-muted">Balance (intake minus output)</span>
        <span className="font-mono text-section-title">
          {balanceMl > 0 ? "+" : ""}
          {ml(balanceMl)}
        </span>
        <span>
          <StatusPill tone={balanceMl === 0 ? "neutral" : "info"}>{balanceWord} balance</StatusPill>
        </span>
      </div>
    </section>
  );
}

// The intake/output chart of one admission for one local day (midnight to midnight, hospital
// time), with 24-hour totals and the balance. `banner` is the patients feature's PatientBanner.
export function IntakeOutputPage({ admissionId, banner }: { admissionId: string; banner?: ReactNode }) {
  const { hospital } = useSessionInfo();
  const tz = hospital.timezone;
  const today = todayIn(tz);
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState(false);
  const [inError, setInError] = useState<IoEntry | null>(null);
  const canChart = usePermission("nursing.io.chart");
  const chart = useIoChart(admissionId, day);
  const data = chart.data;

  if (chart.isPending)
    return (
      <div className="flex flex-col gap-6">
        {banner}
        <ContentSkeleton />
      </div>
    );
  if (chart.isError || !data)
    return (
      <div className="flex flex-col gap-6">
        {banner}
        <Alert tone="warning" title="The chart could not be loaded">
          {chart.error?.message ?? "Check the admission and try again."}
        </Alert>
      </div>
    );

  const open = data.admission.status === "ADMITTED";
  const columns: Column<IoEntry>[] = [
    { key: "time", header: "Time", cell: (e) => <span className={`font-mono ${e.enteredInError ? "text-ink-muted line-through" : ""}`}>{clock(e.recordedAt, data.timezone)}</span> },
    { key: "kind", header: "Kind", cell: (e) => <span className={e.enteredInError ? "text-ink-muted line-through" : ""}>{IO_KIND_LABELS[e.kind]}</span> },
    { key: "route", header: "Route", cell: (e) => <span className={e.enteredInError ? "text-ink-muted line-through" : ""}>{IO_ROUTE_LABELS[e.route]}</span> },
    { key: "volume", header: "Volume", numeric: true, cell: (e) => <span className={`font-mono ${e.enteredInError ? "text-ink-muted line-through" : ""}`}>{ml(e.volumeMl)}</span> },
    {
      key: "note",
      header: "Note",
      cell: (e) => (
        <span className="flex flex-col gap-0.5">
          {e.note && <span>{e.note}</span>}
          {e.enteredInError && (
            <span className="flex flex-wrap items-center gap-2">
              <StatusPill tone="neutral">Entered in error</StatusPill>
              <span className="text-caption text-ink-muted">{e.errorReason}</span>
            </span>
          )}
          {e.recordedBy && <span className="text-caption text-ink-muted">by {e.recordedBy}</span>}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {banner}
      <PageHeader
        title="Intake and output"
        description={`${data.admission.wardName}, bed ${data.admission.bedCode}. Admission ${data.admission.admissionNumber}.`}
        actions={
          canChart && open ? (
            <Button onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> Add entry
            </Button>
          ) : undefined
        }
      />
      {!open && (
        <Alert tone="info" title="Chart closed">
          This patient has been discharged. The chart can be read but not added to.
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">
          <ChevronLeft size={18} aria-hidden />
        </Button>
        <span className="min-w-32 text-center font-medium">{day === today ? `Today, ${formatDay(day)}` : formatDay(day)}</span>
        <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, 1))} disabled={day >= today} aria-label="Next day">
          <ChevronRight size={18} aria-hidden />
        </Button>
        <span className="text-label text-ink-muted">
          <span className="font-mono">00:00</span> to <span className="font-mono">24:00</span> hospital time
        </span>
      </div>
      <Totals chart={data} />
      <DataTable
        caption={`Intake and output on ${formatDay(day)}`}
        columns={columns}
        rows={data.entries}
        rowKey={(e) => e.id}
        busy={chart.isPlaceholderData}
        emptyMessage={canChart && open && day === today ? "Nothing charted today. Use Add entry for the first measurement." : "Nothing charted on this day."}
        actions={canChart && open ? (e) => (!e.enteredInError ? <Button size="sm" variant="ghost" onClick={() => setInError(e)}>Mark in error</Button> : null) : undefined}
      />
      {adding && <AddEntryDialog admissionId={admissionId} onClose={() => setAdding(false)} timeZone={tz} />}
      {inError && <MarkErrorDialog key={inError.id} admissionId={admissionId} entry={inError} onClose={() => setInError(null)} timeZone={tz} />}
    </div>
  );
}
